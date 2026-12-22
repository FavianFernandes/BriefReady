import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  CircleHelp,
  ClipboardList,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  Image,
  Layers3,
  Lock,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  Type,
  X,
} from "lucide-react";
import {
  approveProject,
  createStarterPolls,
  DELIVERABLE_CATEGORIES,
  fetchActivity,
  fetchProject,
  formatDisplayDate,
  isFutureIso,
  isSafeHttpUrl,
  isValidHexColor,
  reopenProject,
  requestAccess,
  toIsoWithOffset,
  updateProject,
} from "../services/portalApi";
import "./ProjectDashboard.css";

const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };
const POLL_INTERVAL_MS = 12000;
const AUTOSAVE_DELAY_MS = 1500;

function normalizeStatus(status = "") {
  const clean = String(status).toLowerCase().replace(/\s+/g, "_");
  if (clean === "confirmed" || clean === "missing") return clean;
  return "unclear";
}

function normalizePriority(priority = "") {
  const clean = String(priority).toLowerCase().trim();
  if (clean === "high" || clean === "low") return clean;
  return "medium";
}

function cloneContent(content) {
  return JSON.parse(JSON.stringify(content));
}

function renderStatusIcon(status) {
  if (status === "confirmed") return <CheckCircle2 size={12} />;
  if (status === "missing") return <AlertCircle size={12} />;
  return <CircleHelp size={12} />;
}

export default function ProjectDashboard({ projectId, token, onBackHome }) {
  const [project, setProject] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadErrorStatus, setLoadErrorStatus] = useState(0);

  const [saveState, setSaveState] = useState("idle"); // idle | dirty | saving | saved | error | conflict
  const [saveError, setSaveError] = useState("");
  const [conflictServer, setConflictServer] = useState(null);

  const [actionBusy, setActionBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const [showReopenPanel, setShowReopenPanel] = useState(false);
  const [reopenDeadlineLocal, setReopenDeadlineLocal] = useState("");

  const [activityEvents, setActivityEvents] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showActivity, setShowActivity] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [remoteUpdateNotice, setRemoteUpdateNotice] = useState(false);

  // Requirement forms
  const [isAddingReq, setIsAddingReq] = useState(false);
  const [newReq, setNewReq] = useState({
    title: "",
    status: "unclear",
    category: "feature",
    detail: "",
  });
  const [editingReqId, setEditingReqId] = useState(null);
  const [editReq, setEditReq] = useState({
    title: "",
    status: "confirmed",
    category: "feature",
    detail: "",
  });

  // Brief add form
  const [isAddingBrief, setIsAddingBrief] = useState(false);
  const [newBrief, setNewBrief] = useState({ label: "", value: "", status: "to_be_confirmed" });

  // Deliverable add/edit forms
  const [newDeliverable, setNewDeliverable] = useState("");
  const [editingDelId, setEditingDelId] = useState(null);
  const [editDelText, setEditDelText] = useState("");

  // Question add/edit forms
  const [isAddingQ, setIsAddingQ] = useState(false);
  const [newQ, setNewQ] = useState({ question: "", priority: "high" });
  const [editingQId, setEditingQId] = useState(null);
  const [editQ, setEditQ] = useState({ question: "", priority: "medium" });

  // Poll add form
  const [isAddingPoll, setIsAddingPoll] = useState(false);
  const [newPollQuestion, setNewPollQuestion] = useState("");
  const [newPollOptionsText, setNewPollOptionsText] = useState("");
  const [pollFormError, setPollFormError] = useState("");

  // Reference add form
  const [isAddingRef, setIsAddingRef] = useState(false);
  const [newRef, setNewRef] = useState({ kind: "website", label: "", value: "" });
  const [refFormError, setRefFormError] = useState("");

  const projectRef = useRef(null);
  const draftRef = useRef(null);
  const editSeqRef = useRef(0);
  const isDirtyRef = useRef(false);
  const isSavingRef = useRef(false);
  const saveTimerRef = useRef(null);
  const pendingFollowupRef = useRef(false);
  const conflictRef = useRef(false);
  const cursorRef = useRef(0);
  const activeTabRef = useRef(true);
  const inFlightSaveRef = useRef(null);
  const isPollingRef = useRef(false);
  const seenEventIdsRef = useRef(new Set());

  const pushToast = useCallback((message, tone = "info") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  const syncServerProject = useCallback((serverProject, resetDraft = true) => {
    projectRef.current = serverProject;
    setProject(serverProject);
    if (resetDraft) {
      const nextDraft = cloneContent(serverProject.content);
      draftRef.current = nextDraft;
      setDraft(nextDraft);
      isDirtyRef.current = false;
      setSaveState("saved");
      setSaveError("");
      setRemoteUpdateNotice(false);
    }
  }, []);

  const clearAutosaveTimer = () => {
  
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  };
  const jumpTo = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const performSave = useCallback(async (overrideRevision = null, overrideContent = null) => {
    clearAutosaveTimer();
    const currentProject = projectRef.current;
    const payloadContent = overrideContent || draftRef.current;
    if (!currentProject || !payloadContent) return null;

    if (isSavingRef.current) {
      pendingFollowupRef.current = true;
      return null;
    }

    isSavingRef.current = true;
    const saveSeq = editSeqRef.current;
    const expectedRevision = overrideRevision ?? currentProject.revision;
    setSaveState("saving");
    setSaveError("");

    const savePromise = (async () => {
      try {
        const saved = await updateProject(projectId, token, {
          expectedRevision,
          content: payloadContent,
        });

        projectRef.current = saved;
        setProject(saved);
        conflictRef.current = false;
        setConflictServer(null);
        setRemoteUpdateNotice(false);

        if (editSeqRef.current === saveSeq) {
          const synced = cloneContent(saved.content);
          draftRef.current = synced;
          setDraft(synced);
          isDirtyRef.current = false;
          setSaveState("saved");
        } else {
          isDirtyRef.current = true;
          setSaveState("dirty");
          pendingFollowupRef.current = true;
        }

        isSavingRef.current = false;
        if (pendingFollowupRef.current && activeTabRef.current) {
          pendingFollowupRef.current = false;
          saveTimerRef.current = setTimeout(() => {
            performSave();
          }, 400);
        }
        return saved;
      } catch (err) {
        isSavingRef.current = false;
        pendingFollowupRef.current = false;
        if (err.status === 409) {
          conflictRef.current = true;
          setConflictServer(null);
          setSaveState("conflict");
          setSaveError(err.message);
          pushToast("Revision conflict detected. Your unsaved draft was preserved.", "warn");
        } else if (err.status === 423) {
          setSaveState("error");
          setSaveError(err.message);
          try {
            const latest = await fetchProject(projectId, token);
            projectRef.current = latest;
            setProject(latest);
          } catch {
            // keep current view
          }
        } else {
          setSaveState("error");
          setSaveError(err.message || "Could not save changes.");
        }
        return null;
      }
    })().finally(() => {
      inFlightSaveRef.current = null;
    });

    inFlightSaveRef.current = savePromise;
    return savePromise;
  }, [projectId, token, pushToast]);

  const applyDraftChange = useCallback((updater) => {
    const currentProject = projectRef.current;
    if (!currentProject?.can_edit || !draftRef.current) return;

    const next = updater(cloneContent(draftRef.current));
    draftRef.current = next;
    editSeqRef.current += 1;
    isDirtyRef.current = true;
    setDraft(next);
    setActionError("");
    if (!conflictRef.current) {
      setSaveState("dirty");
      clearAutosaveTimer();
      saveTimerRef.current = setTimeout(() => {
        performSave();
      }, AUTOSAVE_DELAY_MS);
    }
  }, [performSave]);

  const drainActivity = useCallback(async (isInitial) => {
    if (isPollingRef.current) return;
    isPollingRef.current = true;
    try {
      let pages = 0;
      const collected = [];
      let hasMore = true;

      while (hasMore && pages < 10) {
        const page = await fetchActivity(projectId, token, cursorRef.current);
        const events = Array.isArray(page?.events) ? page.events : [];
        if (events.length > 0) {
          collected.push(...events);
        }
        if (typeof page?.next_after === "number" && page.next_after >= cursorRef.current) {
          cursorRef.current = page.next_after;
        }
        hasMore = Boolean(page?.has_more);
        pages += 1;
      }

      if (!activeTabRef.current || collected.length === 0) return;

      const fresh = [];
      for (const e of collected) {
        if (e?.id != null && !seenEventIdsRef.current.has(e.id)) {
          seenEventIdsRef.current.add(e.id);
          fresh.push(e);
        }
      }
      if (fresh.length === 0) return;
      setActivityEvents((prev) => [...prev, ...fresh]);

      if (isInitial) return;

      const myRole = projectRef.current?.role;
      const otherPartyEvents = fresh.filter((e) => e.actor && e.actor !== myRole);

      if (otherPartyEvents.length > 0) {
        setUnreadCount((c) => c + otherPartyEvents.length);
        const latest = otherPartyEvents[otherPartyEvents.length - 1];
        const summary =
          Array.isArray(latest.changes) && latest.changes.length > 0
            ? latest.changes[0]
            : latest.action || "updated the project";
        const actorLabel = latest.actor === "developer" ? "Developer" : "Client";
        pushToast(`${actorLabel}: ${summary}`, "info");

        if (!isDirtyRef.current && !isSavingRef.current && !conflictRef.current) {
          try {
            const refreshed = await fetchProject(projectId, token);
            if (activeTabRef.current && !isDirtyRef.current && !isSavingRef.current && !conflictRef.current) {
              syncServerProject(refreshed, true);
            }
          } catch {
            // next poll retries
          }
        } else {
          setRemoteUpdateNotice(true);
        }
      }
    } finally {
      isPollingRef.current = false;
    }
  }, [projectId, token, pushToast, syncServerProject]);

  const loadInitial = useCallback(async () => {
    if (!token) {
      setLoading(false);
      setLoadError("Missing access token in the link fragment (#token=...). Use your full developer or client link.");
      setLoadErrorStatus(401);
      return;
    }

    setLoading(true);
    setLoadError("");
    setLoadErrorStatus(0);
    cursorRef.current = 0;
    seenEventIdsRef.current = new Set();
    setActivityEvents([]);

    try {
      const data = await fetchProject(projectId, token);
      if (!activeTabRef.current) return;
      syncServerProject(data, true);
      try {
        await drainActivity(true);
      } catch {
        // non-blocking on initial open
      }
    } catch (err) {
      if (!activeTabRef.current) return;
      setLoadError(err.message || "Failed to load project dashboard.");
      setLoadErrorStatus(err.status || 0);
    } finally {
      if (activeTabRef.current) setLoading(false);
    }
  }, [projectId, token, syncServerProject, drainActivity]);

  useEffect(() => {
    activeTabRef.current = true;
    loadInitial();
    return () => {
      activeTabRef.current = false;
      clearAutosaveTimer();
    };
  }, [loadInitial]);

  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (isDirtyRef.current || isSavingRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  const handleBackHomeClick = async () => {
    if (isDirtyRef.current && projectRef.current?.can_edit && !conflictRef.current) {
      const saved = await performSave();
      if (!saved && !window.confirm("Your latest changes could not be saved. Leave anyway?")) {
        return;
      }
    } else if (
      (isDirtyRef.current || isSavingRef.current) &&
      !window.confirm("You have unsaved changes. Leave this dashboard anyway?")
    ) {
      return;
    }
    onBackHome();
  };

  const hasProject = Boolean(project);

  useEffect(() => {
    if (!hasProject || !token) return undefined;

    const poll = () => {
      if (document.visibilityState === "visible") {
        drainActivity(false).catch(() => {});
      }
    };

    const intervalId = setInterval(poll, POLL_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") poll();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [hasProject, token, drainActivity]);

  const handleManualRefresh = async () => {
    if (isDirtyRef.current && !window.confirm("Discard unsaved local edits and load the latest server version?")) {
      return;
    }
    try {
      const latest = await fetchProject(projectId, token);
      conflictRef.current = false;
      setConflictServer(null);
      syncServerProject(latest, true);
      drainActivity(false).catch(() => {});
      pushToast(`Synced latest version (Rev ${latest.revision}).`, "ok");
    } catch (err) {
      setActionError(err.message || "Could not refresh project.");
    }
  };

  const handleLoadConflictServer = async () => {
    try {
      const latest = await fetchProject(projectId, token);
      setConflictServer(latest);
    } catch (err) {
      setSaveError(err.message || "Failed to fetch latest server copy.");
    }
  };

  const handleAcceptServerVersion = async () => {
    try {
      const latest = conflictServer || (await fetchProject(projectId, token));
      conflictRef.current = false;
      setConflictServer(null);
      syncServerProject(latest, true);
      pushToast("Loaded latest server version.", "ok");
    } catch (err) {
      setSaveError(err.message || "Could not load server version.");
    }
  };

  const handleReapplyDraft = async () => {
    if (!conflictServer || !draftRef.current) return;
    const saved = await performSave(conflictServer.revision, draftRef.current);
    if (saved) {
      pushToast(`Saved your reviewed draft as Revision ${saved.revision}.`, "ok");
    }
  };

  const handleApprove = async () => {
    if (!project || actionBusy) return;
    setActionBusy("approve");
    setActionError("");

    try {
      let revisionToApprove = projectRef.current.revision;
      if (inFlightSaveRef.current) {
        await inFlightSaveRef.current;
        revisionToApprove = projectRef.current.revision;
      }
      if (conflictRef.current) {
        setActionError("Resolve the revision conflict before approving this project.");
        setActionBusy("");
        return;
      }
      if (isDirtyRef.current) {
        const saved = await performSave();
        if (!saved) {
          setActionBusy("");
          return;
        }
        revisionToApprove = saved.revision;
      }
      if (isDirtyRef.current) {
        setActionError("You made edits while saving. Wait until saved, then click Approve again.");
        setActionBusy("");
        return;
      }

      const updated = await approveProject(projectId, token, revisionToApprove);
      syncServerProject(updated, true);
      pushToast(
        updated.locked
          ? "Both parties approved — project is now locked!"
          : "Your approval is recorded.",
        "ok"
      );
      drainActivity(false).catch(() => {});
    } catch (err) {
      setActionError(err.message || "Could not approve project.");
    } finally {
      setActionBusy("");
    }
  };

  const handleRequestAccess = async () => {
    if (!project || actionBusy) return;
    setActionBusy("request-access");
    setActionError("");
    try {
      const updated = await requestAccess(projectId, token);
      syncServerProject(updated, false);
      pushToast("Access request sent to the developer.", "ok");
      drainActivity(false).catch(() => {});
    } catch (err) {
      setActionError(err.message || "Could not send access request.");
    } finally {
      setActionBusy("");
    }
  };

  const handleReopen = async (e) => {
    e.preventDefault();
    if (!project || actionBusy) return;

    if (
      isDirtyRef.current &&
      !window.confirm("You have unsaved local edits. Reopening will reload from the server and discard them. Continue?")
    ) {
      return;
    }

    let editDeadline = null;
    if (reopenDeadlineLocal.trim()) {
      editDeadline = toIsoWithOffset(reopenDeadlineLocal);
      if (!editDeadline || !isFutureIso(editDeadline)) {
        setActionError("New deadline must be a future date and time.");
        return;
      }
    }

    setActionBusy("reopen");
    setActionError("");
    try {
      const updated = await reopenProject(projectId, token, {
        expectedRevision: projectRef.current.revision,
        editDeadline,
      });
      conflictRef.current = false;
      setConflictServer(null);
      syncServerProject(updated, true);
      setShowReopenPanel(false);
      setReopenDeadlineLocal("");
      pushToast(`Project reopened (Revision ${updated.revision}).`, "ok");
      drainActivity(false).catch(() => {});
    } catch (err) {
      setActionError(err.message || "Could not reopen project.");
    } finally {
      setActionBusy("");
    }
  };

  // Requirement handlers
  const handleAddRequirement = () => {
    if (!newReq.title.trim()) return;
    applyDraftChange((next) => {
      next.report.requirements = [
        ...next.report.requirements,
        {
          id: `R-manual-${Date.now()}`,
          category: newReq.category,
          title: newReq.title.trim(),
          detail: newReq.detail.trim(),
          status: newReq.status,
          evidence: null,
        },
      ];
      return next;
    });
    setNewReq({ title: "", status: "unclear", category: "feature", detail: "" });
    setIsAddingReq(false);
  };

  const handleSaveEditReq = (id) => {
    if (!editReq.title.trim()) return;
    applyDraftChange((next) => {
      next.report.requirements = next.report.requirements.map((r) =>
        r.id === id
          ? {
              ...r,
              title: editReq.title.trim(),
              status: editReq.status,
              category: editReq.category,
              detail: editReq.detail.trim(),
              evidence: editReq.status === "missing" ? null : r.evidence,
            }
          : r
      );
      return next;
    });
    setEditingReqId(null);
  };

  const handleDeleteReq = (id) => {
    applyDraftChange((next) => {
      next.report.requirements = next.report.requirements.filter((r) => r.id !== id);
      return next;
    });
    if (editingReqId === id) setEditingReqId(null);
  };

  // Brief handlers
  const handleAddBriefField = () => {
    if (!newBrief.label.trim()) return;
    applyDraftChange((next) => {
      next.report.draft_brief = [
        ...next.report.draft_brief,
        {
          label: newBrief.label.trim(),
          value: newBrief.value,
          status: newBrief.status,
          requirement_id: "",
        },
      ];
      return next;
    });
    setNewBrief({ label: "", value: "", status: "to_be_confirmed" });
    setIsAddingBrief(false);
  };

  // Deliverable handlers
  const handleAddDeliverable = () => {
    const text = newDeliverable.trim();
    if (!text) return;
    applyDraftChange((next) => {
      next.report.checklist = [
        ...next.report.checklist,
        { id: `D-user-${Date.now()}`, text, requirement_id: "", checked: false },
      ];
      return next;
    });
    setNewDeliverable("");
  };

  const handleSyncDeliverables = () => {
    applyDraftChange((next) => {
      const confirmedReqs = next.report.requirements.filter(
        (r) =>
          normalizeStatus(r.status) === "confirmed" &&
          DELIVERABLE_CATEGORIES.has(String(r.category || "").toLowerCase().trim())
      );
      const current = next.report.checklist;
      const matchedIds = new Set();

      const synced = confirmedReqs.map((req) => {
        const existing = current.find(
          (item) =>
            !matchedIds.has(item.id) &&
            ((item.requirement_id && item.requirement_id === req.id) ||
              item.text.trim().toLowerCase() === req.title.trim().toLowerCase())
        );
        if (existing) matchedIds.add(existing.id);
        return {
          id: existing?.id || `D-sync-${req.id}`,
          text: existing?.text || req.title.trim(),
          requirement_id: req.id,
          checked: Boolean(existing?.checked),
        };
      });

      const customUnlinked = current.filter(
        (item) => !matchedIds.has(item.id) && !item.requirement_id
      );
      next.report.checklist = [...synced, ...customUnlinked];
      return next;
    });
    pushToast("Checklist synced with confirmed deliverables & features.", "ok");
  };

  // Question handlers
  const handleAddQuestion = () => {
    if (!newQ.question.trim()) return;
    applyDraftChange((next) => {
      next.report.questions = [
        ...next.report.questions,
        {
          id: `Q-user-${Date.now()}`,
          question: newQ.question.trim(),
          priority: newQ.priority,
          requirement_id: "",
        },
      ];
      return next;
    });
    setNewQ({ question: "", priority: "high" });
    setIsAddingQ(false);
  };

  const handleDeleteQuestion = (id) => {
    applyDraftChange((next) => {
      next.report.questions = next.report.questions.filter((q) => q.id !== id);
      if (next.answers && Object.prototype.hasOwnProperty.call(next.answers, id)) {
        delete next.answers[id];
      }
      return next;
    });
    if (editingQId === id) setEditingQId(null);
  };

  // Poll handlers
  const handleAddPoll = () => {
    const q = newPollQuestion.trim();
    const opts = newPollOptionsText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .filter((o, i, arr) => arr.indexOf(o) === i);

    if (!q) {
      setPollFormError("Enter a poll question.");
      return;
    }
    if (opts.length < 2 || opts.length > 10) {
      setPollFormError("Provide between 2 and 10 unique options (one per line).");
      return;
    }

    applyDraftChange((next) => {
      next.polls = [
        ...(Array.isArray(next.polls) ? next.polls : []),
        { id: `P-${Date.now()}`, question: q, options: opts, selected_option: null },
      ];
      return next;
    });
    setNewPollQuestion("");
    setNewPollOptionsText("");
    setPollFormError("");
    setIsAddingPoll(false);
  };

  const handleSelectPollOption = (pollId, option) => {
    applyDraftChange((next) => {
      next.polls = (next.polls || []).map((p) => {
        if (p.id !== pollId) return p;
        return { ...p, selected_option: p.selected_option === option ? null : option };
      });
      return next;
    });
  };

  // Reference handlers
  const handleAddReference = () => {
    const label = newRef.label.trim();
    const value = newRef.value.trim();
    if (!label) {
      setRefFormError("Enter a short label for this reference.");
      return;
    }
    if ((newRef.kind === "website" || newRef.kind === "image") && !isSafeHttpUrl(value)) {
      setRefFormError("Enter a valid URL starting with https:// or http://");
      return;
    }
    if (newRef.kind === "color" && !isValidHexColor(value)) {
      setRefFormError("Enter a 6-digit hex colour such as #185C45.");
      return;
    }
    if (newRef.kind === "font" && !value) {
      setRefFormError("Enter a font name such as Inter or Space Grotesk.");
      return;
    }

    applyDraftChange((next) => {
      next.references = [
        ...(Array.isArray(next.references) ? next.references : []),
        {
          id: `REF-${Date.now()}`,
          kind: newRef.kind,
          label,
          value: newRef.kind === "color" ? value.toUpperCase() : value,
        },
      ];
      return next;
    });
    setNewRef({ kind: newRef.kind, label: "", value: newRef.kind === "color" ? "#116466" : "" });
    setRefFormError("");
    setIsAddingRef(false);
  };

  const stats = useMemo(() => {
    const reqs = draft?.report?.requirements || [];
    const checklist = draft?.report?.checklist || [];
    const qs = draft?.report?.questions || [];
    const ans = draft?.answers || {};
    return {
      confirmed: reqs.filter((r) => normalizeStatus(r.status) === "confirmed").length,
      unclear: reqs.filter((r) => normalizeStatus(r.status) === "unclear").length,
      missing: reqs.filter((r) => normalizeStatus(r.status) === "missing").length,
      delDone: checklist.filter((c) => Boolean(c.checked)).length,
      delTotal: checklist.length,
      qAnswered: qs.filter((q) => String(ans[q.id] || "").trim().length > 0).length,
      qTotal: qs.length,
    };
  }, [draft]);

  const sortedQuestions = useMemo(() => {
    const list = draft?.report?.questions || [];
    return [...list].sort((a, b) => {
      const ra = PRIORITY_RANK[normalizePriority(a.priority)] ?? 1;
      const rb = PRIORITY_RANK[normalizePriority(b.priority)] ?? 1;
      return ra - rb;
    });
  }, [draft]);

  const reversedActivity = useMemo(
    () => [...activityEvents].reverse(),
    [activityEvents]
  );

  if (loading) {
    return (
      <main className="portal-shell">
        <div className="portal-state-card">
          <span className="portal-spinner" />
          <h2>Loading project workspace...</h2>
          <p>Connecting to the BriefReady client portal.</p>
        </div>
      </main>
    );
  }

  if (loadError || !project || !draft) {
    return (
      <main className="portal-shell">
        <div className="portal-state-card error">
          <AlertCircle size={28} />
          <h2>Unable to open dashboard</h2>
          <p>{loadError || "Project data unavailable."}</p>
          {loadErrorStatus > 0 && <small>HTTP {loadErrorStatus}</small>}
          <div className="portal-state-actions">
            {token && (
              <button type="button" className="portal-btn primary" onClick={loadInitial}>
                <RefreshCw size={14} /> Retry
              </button>
            )}
            <button type="button" className="portal-btn ghost" onClick={onBackHome}>
              <ArrowLeft size={14} /> Back to BriefReady
            </button>
          </div>
        </div>
      </main>
    );
  }

  const canEdit = Boolean(project.can_edit);
  const myApproved =
    project.role === "developer" ? project.developer_approved : project.client_approved;

  const saveLabel =
    saveState === "saving"
      ? "Saving..."
      : saveState === "dirty"
        ? "Unsaved changes"
        : saveState === "conflict"
          ? "Revision conflict"
          : saveState === "error"
            ? "Save failed"
            : "Saved";

  return (
    <main className="portal-shell">
      {/* Top sticky bar */}
      <header className="portal-topbar">
        <div className="portal-topbar-inner">
          <div className="portal-topbar-left">
            <button type="button" className="portal-home-btn" onClick={handleBackHomeClick}>
              <Layers3 size={16} /> BRIEF<strong>READY</strong>
            </button>
            <span className={`portal-role-pill ${project.role}`}>
              {project.role === "developer" ? "DEVELOPER" : "CLIENT"}
            </span>
            <span className="portal-rev-pill">REV {project.revision}</span>
          </div>

          <div className="portal-topbar-right">
            <span className={`portal-save-chip ${saveState}`}>{saveLabel}</span>

            {canEdit && (saveState === "dirty" || saveState === "error") && (
              <button
                type="button"
                className="portal-btn secondary small"
                onClick={() => performSave()}
              >
                <Save size={13} /> Save now
              </button>
            )}

            <button
              type="button"
              className="portal-icon-btn"
              onClick={handleManualRefresh}
              title="Refresh latest saved version"
              aria-label="Refresh project"
            >
              <RefreshCw size={15} />
            </button>

            <button
              type="button"
              className={`portal-icon-btn bell ${unreadCount > 0 ? "has-unread" : ""}`}
              onClick={() => {
                setShowActivity((v) => {
                  const next = !v;
                  if (next) setUnreadCount(0);
                  return next;
                });
              }}
              aria-label="Toggle activity notifications"
            >
              <Bell size={15} />
              {unreadCount > 0 && <span className="portal-bell-count">{unreadCount}</span>}
            </button>
          </div>
        </div>
      </header>

      {/* Activity Drawer */}
      {showActivity && (
        <aside className="portal-activity-drawer" aria-label="Activity notifications">
          <div className="portal-activity-head">
            <h3><Bell size={15} /> Change History</h3>
            <button
              type="button"
              className="portal-icon-close"
              onClick={() => setShowActivity(false)}
              aria-label="Close activity"
            >
              <X size={16} />
            </button>
          </div>
          {reversedActivity.length === 0 ? (
            <p className="portal-empty">No activity recorded yet.</p>
          ) : (
            <div className="portal-activity-list">
              {reversedActivity.map((ev) => (
                <div className="portal-activity-item" key={ev.id}>
                  <div className="portal-activity-meta">
                    <span className={`portal-role-pill ${ev.actor}`}>{ev.actor}</span>
                    <span>REV {ev.revision}</span>
                    <small>{formatDisplayDate(ev.created_at)}</small>
                  </div>
                  <strong>{ev.action}</strong>
                  {Array.isArray(ev.changes) && ev.changes.length > 0 && (
                    <ul>
                      {ev.changes.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </aside>
      )}

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="portal-toast-stack" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`portal-toast ${t.tone}`}>
              <span>{t.message}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                aria-label="Dismiss notification"
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="portal-container">
        {/* Banners: remote updates, conflict, errors */}
        {remoteUpdateNotice && saveState !== "conflict" && (
          <div className="portal-alert warn">
            <Bell size={15} />
            <span>
              The other party saved a newer revision. Save your changes or refresh to view their updates.
            </span>
            <button type="button" className="portal-btn ghost small" onClick={handleManualRefresh}>
              Refresh
            </button>
          </div>
        )}

        {saveState === "conflict" && (
          <div className="portal-conflict-box" role="alert">
            <div className="portal-conflict-head">
              <AlertCircle size={17} />
              <strong>Revision conflict — your unsaved edits were NOT overwritten</strong>
            </div>
            <p>
              {saveError ||
                "Another update was saved before yours. Fetch the latest copy to compare and reconcile."}
            </p>
            {conflictServer && (
              <div className="portal-conflict-meta">
                Latest server version: <strong>Revision {conflictServer.revision}</strong> (updated{" "}
                {formatDisplayDate(conflictServer.updated_at)}). Your draft still contains your
                unsaved changes.
              </div>
            )}
            <div className="portal-conflict-actions">
              {!conflictServer ? (
                <button type="button" className="portal-btn secondary" onClick={handleLoadConflictServer}>
                  <RefreshCw size={13} /> Review latest server version
                </button>
              ) : (
                <button type="button" className="portal-btn primary" onClick={handleReapplyDraft}>
                  <Save size={13} /> Re-apply my draft on Rev {conflictServer.revision}
                </button>
              )}
              <button type="button" className="portal-btn ghost" onClick={handleAcceptServerVersion}>
                Load latest (discard my draft)
              </button>
            </div>
          </div>
        )}

        {saveState === "error" && saveError && (
          <div className="portal-alert error" role="alert">
            <AlertCircle size={15} />
            <span>{saveError}</span>
            {canEdit && (
              <button type="button" className="portal-btn ghost small" onClick={() => performSave()}>
                Retry Save
              </button>
            )}
          </div>
        )}

        {actionError && (
          <div className="portal-alert error" role="alert">
            <AlertCircle size={15} />
            <span>{actionError}</span>
            <button type="button" className="portal-icon-close" onClick={() => setActionError("")}>
              <X size={14} />
            </button>
          </div>
        )}

        {/* Approval & Access Control Bar */}
        <section className={`portal-status-bar ${project.locked ? "is-locked" : ""}`}>
          <div className="portal-status-info">
            <div className="portal-status-badges">
              {project.locked ? (
                <span className="portal-state-pill locked">
                  <Lock size={12} /> Locked · Mutually Approved
                </span>
              ) : project.editing_expired ? (
                <span className="portal-state-pill expired">
                  <Clock size={12} /> Editing Deadline Passed
                </span>
              ) : canEdit ? (
                <span className="portal-state-pill active">
                  <ShieldCheck size={12} /> Active · Editing Enabled
                </span>
              ) : (
                <span className="portal-state-pill expired">
                  <Lock size={12} /> Read-Only
                </span>
              )}

              <span className={`portal-approval-pill ${project.developer_approved ? "yes" : ""}`}>
                {project.developer_approved ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                Developer: {project.developer_approved ? "Approved" : "Pending"}
              </span>

              <span className={`portal-approval-pill ${project.client_approved ? "yes" : ""}`}>
                {project.client_approved ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                Client: {project.client_approved ? "Approved" : "Pending"}
              </span>

              {project.access_requested && (
                <span className="portal-state-pill access">
                  <Bell size={12} /> Client requested access
                </span>
              )}
            </div>

            <div className="portal-deadline-line">
              <Calendar size={13} />
              <span>
                Editing deadline: <strong>{formatDisplayDate(project.edit_deadline)}</strong>
              </span>
              {canEdit && (project.developer_approved || project.client_approved) && (
                <small className="portal-approval-note">
                  Saving content edits clears previous approvals.
                </small>
              )}
            </div>
          </div>

          <div className="portal-status-actions">
            {canEdit && (
              <button
                type="button"
                className="portal-btn primary"
                disabled={Boolean(actionBusy) || myApproved}
                onClick={handleApprove}
              >
                <CheckCircle2 size={14} />
                {actionBusy === "approve"
                  ? "Approving..."
                  : myApproved
                    ? "You Approved"
                    : "Approve Project"}
              </button>
            )}

            {project.role === "client" &&
              (project.locked || project.editing_expired) &&
              !project.access_requested && (
                <button
                  type="button"
                  className="portal-btn secondary"
                  disabled={Boolean(actionBusy)}
                  onClick={handleRequestAccess}
                >
                  <Bell size={14} />
                  {actionBusy === "request-access" ? "Sending..." : "Request Access"}
                </button>
              )}

            {project.role === "developer" &&
              (project.locked || project.editing_expired || project.access_requested) && (
                <button
                  type="button"
                  className="portal-btn secondary"
                  disabled={Boolean(actionBusy)}
                  onClick={() => setShowReopenPanel((v) => !v)}
                >
                  <RefreshCw size={14} /> Reopen Project
                </button>
              )}
          </div>

          {showReopenPanel && project.role === "developer" && (
            <form className="portal-reopen-panel" onSubmit={handleReopen}>
              <label className="portal-field inline">
                <span>New editing deadline (optional)</span>
                <input
                  type="datetime-local"
                  value={reopenDeadlineLocal}
                  onChange={(e) => setReopenDeadlineLocal(e.target.value)}
                />
              </label>
              <div className="portal-reopen-btns">
                <button type="submit" className="portal-btn primary small" disabled={Boolean(actionBusy)}>
                  {actionBusy === "reopen" ? "Reopening..." : "Confirm Reopen"}
                </button>
                <button
                  type="button"
                  className="portal-btn ghost small"
                  onClick={() => setShowReopenPanel(false)}
                >
                  Cancel
                </button>
              </div>
              <small>Reopening clears approvals and pending access requests, and unlocks editing.</small>
            </form>
          )}
        </section>

        {/* Quick Section Nav */}
        <nav className="portal-jump-nav" aria-label="Dashboard sections">
          <button type="button" onClick={() => jumpTo("pd-overview")}>Overview</button>
          <button type="button" onClick={() => jumpTo("pd-requirements")}>Requirements</button>
          <button type="button" onClick={() => jumpTo("pd-brief")}>Brief &amp; Deliverables</button>
          <button type="button" onClick={() => jumpTo("pd-questions")}>Questions &amp; Answers</button>
          <button type="button" onClick={() => jumpTo("pd-design")}>Design &amp; References</button>
        </nav>

        {/* 1. Overview */}
        <section className="portal-card" id="pd-overview">
          <div className="portal-title-row">
            {canEdit ? (
              <input
                type="text"
                className="portal-title-input"
                maxLength={120}
                value={draft.title}
                onChange={(e) =>
                  applyDraftChange((next) => {
                    next.title = e.target.value;
                    return next;
                  })
                }
                aria-label="Project title"
              />
            ) : (
              <h1 className="portal-title-static">{draft.title}</h1>
            )}
          </div>

          <div className="portal-stats-grid">
            <div className="portal-stat ok">
              <strong>{stats.confirmed}</strong>
              <span>Confirmed</span>
            </div>
            <div className="portal-stat warn">
              <strong>{stats.unclear}</strong>
              <span>Unclear</span>
            </div>
            <div className="portal-stat miss">
              <strong>{stats.missing}</strong>
              <span>Missing</span>
            </div>
            <div className="portal-stat info">
              <strong>{stats.delDone}/{stats.delTotal}</strong>
              <span>Deliverables</span>
            </div>
            <div className="portal-stat info">
              <strong>{stats.qAnswered}/{stats.qTotal}</strong>
              <span>Answered</span>
            </div>
          </div>

          <div className="portal-original-box">
            <span className="portal-mini-label">ORIGINAL CLIENT REQUEST · READ-ONLY</span>
            <p>{draft.report.original_request || "No original request recorded."}</p>
          </div>
        </section>

        {/* 2. Requirements */}
        <section className="portal-card" id="pd-requirements">
          <div className="portal-card-head">
            <h2><Target size={18} /> Requirements</h2>
            {canEdit && (
              <button
                type="button"
                className="portal-btn secondary small"
                onClick={() => setIsAddingReq(true)}
                disabled={isAddingReq}
              >
                <Plus size={13} /> Add requirement
              </button>
            )}
          </div>

          {isAddingReq && canEdit && (
            <div className="portal-inline-form">
              <div className="portal-inline-grid">
                <input
                  type="text"
                  value={newReq.title}
                  onChange={(e) => setNewReq((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Requirement title"
                />
                <select
                  value={newReq.status}
                  onChange={(e) => setNewReq((p) => ({ ...p, status: e.target.value }))}
                >
                  <option value="confirmed">Confirmed</option>
                  <option value="unclear">Unclear</option>
                  <option value="missing">Missing</option>
                </select>
                <select
                  value={newReq.category}
                  onChange={(e) => setNewReq((p) => ({ ...p, category: e.target.value }))}
                >
                  <option value="deliverable">Deliverable</option>
                  <option value="feature">Feature</option>
                  <option value="content">Content</option>
                  <option value="design">Design</option>
                  <option value="timeline">Timeline</option>
                  <option value="budget">Budget</option>
                  <option value="constraint">Constraint</option>
                  <option value="responsibility">Responsibility</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={newReq.detail}
                onChange={(e) => setNewReq((p) => ({ ...p, detail: e.target.value }))}
                placeholder="Explanation / details"
              />
              <small className="portal-hint">Saved as manually entered (no fabricated client quote).</small>
              <div className="portal-inline-actions">
                <button
                  type="button"
                  className="portal-btn primary small"
                  disabled={!newReq.title.trim()}
                  onClick={handleAddRequirement}
                >
                  <Check size={13} /> Save
                </button>
                <button
                  type="button"
                  className="portal-btn ghost small"
                  onClick={() => setIsAddingReq(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {draft.report.requirements.length === 0 ? (
            <p className="portal-empty">No requirements listed.</p>
          ) : (
            draft.report.requirements.map((r) => {
              const st = normalizeStatus(r.status);
              const isEditing = editingReqId === r.id;
              return (
                <div className="portal-row" key={r.id}>
                  {isEditing && canEdit ? (
                    <div className="portal-inline-form full">
                      <div className="portal-inline-grid">
                        <input
                          type="text"
                          value={editReq.title}
                          onChange={(e) => setEditReq((p) => ({ ...p, title: e.target.value }))}
                        />
                        <select
                          value={editReq.status}
                          onChange={(e) => setEditReq((p) => ({ ...p, status: e.target.value }))}
                        >
                          <option value="confirmed">Confirmed</option>
                          <option value="unclear">Unclear</option>
                          <option value="missing">Missing</option>
                        </select>
                        <select
                          value={editReq.category}
                          onChange={(e) => setEditReq((p) => ({ ...p, category: e.target.value }))}
                        >
                          <option value="deliverable">Deliverable</option>
                          <option value="feature">Feature</option>
                          <option value="content">Content</option>
                          <option value="design">Design</option>
                          <option value="timeline">Timeline</option>
                          <option value="budget">Budget</option>
                          <option value="constraint">Constraint</option>
                          <option value="responsibility">Responsibility</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                      <textarea
                        rows={2}
                        value={editReq.detail}
                        onChange={(e) => setEditReq((p) => ({ ...p, detail: e.target.value }))}
                      />
                      <div className="portal-readonly-quote">
                        Source quote (read-only):{" "}
                        {r.evidence ? `\u201C${r.evidence}\u201D` : "Manually entered / not specified"}
                      </div>
                      <div className="portal-inline-actions">
                        <button
                          type="button"
                          className="portal-btn primary small"
                          disabled={!editReq.title.trim()}
                          onClick={() => handleSaveEditReq(r.id)}
                        >
                          <Check size={13} /> Save
                        </button>
                        <button
                          type="button"
                          className="portal-btn ghost small"
                          onClick={() => setEditingReqId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="portal-row-main">
                        <div className="portal-row-head">
                          <strong>{r.title}</strong>
                          <span className={`portal-pill ${st}`}>
                            {renderStatusIcon(st)} {st}
                          </span>
                          {r.category && <span className="portal-tag">{r.category}</span>}
                        </div>
                        {r.detail && <p className="portal-row-detail">{r.detail}</p>}
                        <small className="portal-quote">
                          {st === "missing"
                            ? "Source: Not specified (To be confirmed)"
                            : r.evidence
                              ? `Source quote: \u201C${r.evidence}\u201D`
                              : "Source: Manually entered"}
                        </small>
                      </div>
                      {canEdit && (
                        <div className="portal-row-actions">
                          <button
                            type="button"
                            className="portal-btn ghost small"
                            onClick={() => {
                              setEditingReqId(r.id);
                              setEditReq({
                                title: r.title,
                                status: st,
                                category: r.category || "other",
                                detail: r.detail || "",
                              });
                            }}
                          >
                            <Pencil size={12} /> Edit
                          </button>
                          <button
                            type="button"
                            className="portal-btn danger small"
                            onClick={() => handleDeleteReq(r.id)}
                          >
                            <Trash2 size={12} /> Delete
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })
          )}
        </section>

        {/* 3. Brief & Deliverables */}
        <div className="portal-two-col" id="pd-brief">
          <section className="portal-card">
            <div className="portal-card-head">
              <h2><FileText size={18} /> Project Brief</h2>
              {canEdit && (
                <button
                  type="button"
                  className="portal-btn secondary small"
                  onClick={() => setIsAddingBrief(true)}
                  disabled={isAddingBrief}
                >
                  <Plus size={13} /> Add field
                </button>
              )}
            </div>

            {isAddingBrief && canEdit && (
              <div className="portal-inline-form">
                <input
                  type="text"
                  value={newBrief.label}
                  onChange={(e) => setNewBrief((p) => ({ ...p, label: e.target.value }))}
                  placeholder="Field label (e.g. Launch window)"
                />
                <textarea
                  rows={2}
                  value={newBrief.value}
                  onChange={(e) => setNewBrief((p) => ({ ...p, value: e.target.value }))}
                  placeholder="Value"
                />
                <select
                  value={newBrief.status}
                  onChange={(e) => setNewBrief((p) => ({ ...p, status: e.target.value }))}
                >
                  <option value="confirmed">Confirmed</option>
                  <option value="to_be_confirmed">To be confirmed</option>
                </select>
                <div className="portal-inline-actions">
                  <button
                    type="button"
                    className="portal-btn primary small"
                    disabled={!newBrief.label.trim()}
                    onClick={handleAddBriefField}
                  >
                    <Check size={13} /> Save
                  </button>
                  <button
                    type="button"
                    className="portal-btn ghost small"
                    onClick={() => setIsAddingBrief(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {draft.report.draft_brief.length === 0 ? (
              <p className="portal-empty">No brief fields yet.</p>
            ) : (
              draft.report.draft_brief.map((b, idx) => (
                <div className="portal-brief-item" key={`${b.label}-${idx}`}>
                  <div className="portal-brief-head">
                    <label>{b.label}</label>
                    <div className="portal-brief-controls">
                      {canEdit ? (
                        <>
                          <select
                            value={b.status === "confirmed" ? "confirmed" : "to_be_confirmed"}
                            onChange={(e) =>
                              applyDraftChange((next) => {
                                next.report.draft_brief[idx].status = e.target.value;
                                return next;
                              })
                            }
                            aria-label={`${b.label} status`}
                          >
                            <option value="confirmed">Confirmed</option>
                            <option value="to_be_confirmed">To be confirmed</option>
                          </select>
                          <button
                            type="button"
                            className="portal-icon-close"
                            title="Delete field"
                            onClick={() =>
                              applyDraftChange((next) => {
                                next.report.draft_brief.splice(idx, 1);
                                return next;
                              })
                            }
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      ) : (
                        <span className={`portal-pill ${b.status === "confirmed" ? "confirmed" : "unclear"}`}>
                          {b.status === "confirmed" ? "Confirmed" : "To be confirmed"}
                        </span>
                      )}
                    </div>
                  </div>
                  {canEdit ? (
                    <textarea
                      rows={2}
                      value={b.value ?? ""}
                      onChange={(e) =>
                        applyDraftChange((next) => {
                          next.report.draft_brief[idx].value = e.target.value;
                          return next;
                        })
                      }
                      placeholder="To be confirmed"
                    />
                  ) : (
                    <p className="portal-readonly-text">{b.value || "To be confirmed"}</p>
                  )}
                </div>
              ))
            )}
          </section>

          <section className="portal-card">
            <div className="portal-card-head">
              <h2><ClipboardList size={18} /> Deliverables</h2>
              {canEdit && (
                <button
                  type="button"
                  className="portal-btn secondary small"
                  onClick={handleSyncDeliverables}
                >
                  <Layers3 size={13} /> Sync
                </button>
              )}
            </div>

            {canEdit && (
              <div className="portal-add-bar">
                <input
                  type="text"
                  value={newDeliverable}
                  onChange={(e) => setNewDeliverable(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleAddDeliverable();
                  }}
                  placeholder="Add a deliverable item..."
                />
                <button
                  type="button"
                  className="portal-btn primary small"
                  disabled={!newDeliverable.trim()}
                  onClick={handleAddDeliverable}
                >
                  <Plus size={13} /> Add
                </button>
              </div>
            )}

            {draft.report.checklist.length === 0 ? (
              <p className="portal-empty">No deliverables yet.</p>
            ) : (
              draft.report.checklist.map((item) => (
                <div className="portal-del-row" key={item.id}>
                  {editingDelId === item.id && canEdit ? (
                    <div className="portal-add-bar full">
                      <input
                        type="text"
                        value={editDelText}
                        onChange={(e) => setEditDelText(e.target.value)}
                      />
                      <button
                        type="button"
                        className="portal-btn primary small"
                        disabled={!editDelText.trim()}
                        onClick={() => {
                          applyDraftChange((next) => {
                            next.report.checklist = next.report.checklist.map((c) =>
                              c.id === item.id ? { ...c, text: editDelText.trim() } : c
                            );
                            return next;
                          });
                          setEditingDelId(null);
                        }}
                      >
                        <Check size={13} />
                      </button>
                      <button
                        type="button"
                        className="portal-btn ghost small"
                        onClick={() => setEditingDelId(null)}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <label className="portal-check-item">
                        <input
                          type="checkbox"
                          checked={Boolean(item.checked)}
                          disabled={!canEdit}
                          onChange={() =>
                            applyDraftChange((next) => {
                              next.report.checklist = next.report.checklist.map((c) =>
                                c.id === item.id ? { ...c, checked: !c.checked } : c
                              );
                              return next;
                            })
                          }
                        />
                        <span className={item.checked ? "is-done" : ""}>{item.text}</span>
                      </label>
                      {canEdit && (
                        <div className="portal-row-actions compact">
                          <button
                            type="button"
                            className="portal-icon-close"
                            onClick={() => {
                              setEditingDelId(item.id);
                              setEditDelText(item.text);
                            }}
                            aria-label="Edit deliverable"
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            className="portal-icon-close danger"
                            onClick={() =>
                              applyDraftChange((next) => {
                                next.report.checklist = next.report.checklist.filter(
                                  (c) => c.id !== item.id
                                );
                                return next;
                              })
                            }
                            aria-label="Delete deliverable"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ))
            )}
          </section>
        </div>

        {/* 4. Questions & Client Answers */}
        <section className="portal-card" id="pd-questions">
          <div className="portal-card-head">
            <h2><CircleHelp size={18} /> Clarification Questions &amp; Answers</h2>
            {canEdit && (
              <button
                type="button"
                className="portal-btn secondary small"
                onClick={() => setIsAddingQ(true)}
                disabled={isAddingQ}
              >
                <Plus size={13} /> Add question
              </button>
            )}
          </div>

          {isAddingQ && canEdit && (
            <div className="portal-inline-form">
              <textarea
                rows={2}
                value={newQ.question}
                onChange={(e) => setNewQ((p) => ({ ...p, question: e.target.value }))}
                placeholder="Write a clarification question..."
              />
              <div className="portal-inline-actions">
                <select
                  value={newQ.priority}
                  onChange={(e) => setNewQ((p) => ({ ...p, priority: e.target.value }))}
                >
                  <option value="high">High priority</option>
                  <option value="medium">Medium priority</option>
                  <option value="low">Low priority</option>
                </select>
                <button
                  type="button"
                  className="portal-btn primary small"
                  disabled={!newQ.question.trim()}
                  onClick={handleAddQuestion}
                >
                  <Check size={13} /> Save
                </button>
                <button
                  type="button"
                  className="portal-btn ghost small"
                  onClick={() => setIsAddingQ(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {sortedQuestions.length === 0 ? (
            <p className="portal-empty">No clarification questions yet.</p>
          ) : (
            sortedQuestions.map((q, idx) => {
              const prio = normalizePriority(q.priority);
              const ans = draft.answers?.[q.id] ?? "";
              return (
                <div className="portal-q-card" key={q.id}>
                  {editingQId === q.id && canEdit ? (
                    <div className="portal-inline-form full">
                      <textarea
                        rows={2}
                        value={editQ.question}
                        onChange={(e) => setEditQ((p) => ({ ...p, question: e.target.value }))}
                      />
                      <div className="portal-inline-actions">
                        <select
                          value={editQ.priority}
                          onChange={(e) => setEditQ((p) => ({ ...p, priority: e.target.value }))}
                        >
                          <option value="high">High</option>
                          <option value="medium">Medium</option>
                          <option value="low">Low</option>
                        </select>
                        <button
                          type="button"
                          className="portal-btn primary small"
                          disabled={!editQ.question.trim()}
                          onClick={() => {
                            applyDraftChange((next) => {
                              next.report.questions = next.report.questions.map((x) =>
                                x.id === q.id
                                  ? { ...x, question: editQ.question.trim(), priority: editQ.priority }
                                  : x
                              );
                              return next;
                            });
                            setEditingQId(null);
                          }}
                        >
                          <Check size={13} /> Save
                        </button>
                        <button
                          type="button"
                          className="portal-btn ghost small"
                          onClick={() => setEditingQId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="portal-q-head">
                        <div className="portal-row-head">
                          <span className="portal-q-num">{idx + 1}.</span>
                          <span className={`portal-prio ${prio}`}>{prio}</span>
                          <strong>{q.question}</strong>
                        </div>
                        {canEdit && (
                          <div className="portal-row-actions compact">
                            <button
                              type="button"
                              className="portal-icon-close"
                              onClick={() => {
                                setEditingQId(q.id);
                                setEditQ({ question: q.question, priority: prio });
                              }}
                              aria-label="Edit question"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              className="portal-icon-close danger"
                              onClick={() => handleDeleteQuestion(q.id)}
                              aria-label="Delete question"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        )}
                      </div>
                      <label className="portal-answer-box">
                        <span>ANSWER</span>
                        {canEdit ? (
                          <textarea
                            rows={2}
                            value={ans}
                            placeholder="Write the client's answer or decision here..."
                            onChange={(e) => {
                              const val = e.target.value;
                              applyDraftChange((next) => {
                                if (!next.answers) next.answers = {};
                                if (val.length > 0) {
                                  next.answers[q.id] = val;
                                } else {
                                  delete next.answers[q.id];
                                }
                                return next;
                              });
                            }}
                          />
                        ) : (
                          <p className="portal-readonly-text">
                            {ans || "Not answered yet."}
                          </p>
                        )}
                      </label>
                    </>
                  )}
                </div>
              );
            })
          )}
        </section>

        {/* 5. Design Polls & References */}
        <div className="portal-two-col" id="pd-design">
          <section className="portal-card">
            <div className="portal-card-head">
              <h2><Sparkles size={18} /> Design Preference Polls</h2>
              {canEdit && (
                <div className="portal-head-btns">
                  {(!draft.polls || draft.polls.length === 0) && (
                    <button
                      type="button"
                      className="portal-btn ghost small"
                      onClick={() =>
                        applyDraftChange((next) => {
                          next.polls = [...(next.polls || []), ...createStarterPolls()];
                          return next;
                        })
                      }
                    >
                      Load starter polls
                    </button>
                  )}
                  <button
                    type="button"
                    className="portal-btn secondary small"
                    disabled={(draft.polls?.length || 0) >= 30}
                    title={(draft.polls?.length || 0) >= 30 ? "Maximum of 30 polls reached" : undefined}
                    onClick={() => {
                      setIsAddingPoll(true);
                      setPollFormError("");
                    }}
                  >
                    <Plus size={13} /> Add poll
                  </button>
                </div>
              )}
            </div>

            {isAddingPoll && canEdit && (
              <div className="portal-inline-form">
                <input
                  type="text"
                  maxLength={500}
                  value={newPollQuestion}
                  onChange={(e) => setNewPollQuestion(e.target.value)}
                  placeholder="Poll question (e.g. Which layout feels right?)"
                />
                <textarea
                  rows={3}
                  value={newPollOptionsText}
                  onChange={(e) => setNewPollOptionsText(e.target.value)}
                  placeholder={"One option per line (2–10 options)\nMinimal\nClassic\nBold"}
                />
                {pollFormError && <small className="portal-inline-err">{pollFormError}</small>}
                <div className="portal-inline-actions">
                  <button type="button" className="portal-btn primary small" onClick={handleAddPoll}>
                    <Check size={13} /> Create poll
                  </button>
                  <button
                    type="button"
                    className="portal-btn ghost small"
                    onClick={() => {
                      setIsAddingPoll(false);
                      setPollFormError("");
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {(!draft.polls || draft.polls.length === 0) ? (
              <p className="portal-empty">No design preference polls yet.</p>
            ) : (
              draft.polls.map((poll) => (
                <div className="portal-poll-card" key={poll.id}>
                  <div className="portal-poll-head">
                    <strong>{poll.question}</strong>
                    {canEdit && (
                      <button
                        type="button"
                        className="portal-icon-close danger"
                        onClick={() =>
                          applyDraftChange((next) => {
                            next.polls = next.polls.filter((p) => p.id !== poll.id);
                            return next;
                          })
                        }
                        aria-label="Delete poll"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                  <div className="portal-poll-options">
                    {poll.options.map((opt) => {
                      const selected = poll.selected_option === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          disabled={!canEdit}
                          className={`portal-poll-opt ${selected ? "selected" : ""}`}
                          onClick={() => handleSelectPollOption(poll.id, opt)}
                        >
                          {selected ? <CheckCircle2 size={14} /> : <span className="portal-radio-dot" />}
                          <span>{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </section>

          <section className="portal-card">
            <div className="portal-card-head">
              <h2><Palette size={18} /> References, Colours &amp; Fonts</h2>
              {canEdit && (
                <button
                  type="button"
                  className="portal-btn secondary small"
                  disabled={(draft.references?.length || 0) >= 50}
                  title={(draft.references?.length || 0) >= 50 ? "Maximum of 50 references reached" : undefined}
                  onClick={() => {
                    setIsAddingRef(true);
                    setRefFormError("");
                  }}
                >
                  <Plus size={13} /> Add reference
                </button>
              )}
            </div>

            {isAddingRef && canEdit && (
              <div className="portal-inline-form">
                <div className="portal-inline-grid two">
                  <select
                    value={newRef.kind}
                    onChange={(e) => {
                      const kind = e.target.value;
                      setNewRef({
                        kind,
                        label: "",
                        value: kind === "color" ? "#116466" : "",
                      });
                      setRefFormError("");
                    }}
                  >
                    <option value="website">Website link</option>
                    <option value="image">Image link</option>
                    <option value="color">Colour (hex)</option>
                    <option value="font">Font</option>
                  </select>
                  <input
                    type="text"
                    maxLength={160}
                    value={newRef.label}
                    onChange={(e) => setNewRef((p) => ({ ...p, label: e.target.value }))}
                    placeholder="Label (e.g. Primary colour)"
                  />
                </div>
                {newRef.kind === "color" ? (
                  <div className="portal-color-row">
                    <input
                      type="color"
                      value={isValidHexColor(newRef.value) ? newRef.value : "#116466"}
                      onChange={(e) => setNewRef((p) => ({ ...p, value: e.target.value.toUpperCase() }))}
                      aria-label="Pick colour"
                    />
                    <input
                      type="text"
                      value={newRef.value}
                      onChange={(e) => setNewRef((p) => ({ ...p, value: e.target.value }))}
                      placeholder="#185C45"
                    />
                  </div>
                ) : (
                  <input
                    type="text"
                    maxLength={2000}
                    value={newRef.value}
                    onChange={(e) => setNewRef((p) => ({ ...p, value: e.target.value }))}
                    placeholder={
                      newRef.kind === "font"
                        ? "Font name (e.g. Space Grotesk)"
                        : "https://example.com"
                    }
                  />
                )}
                {refFormError && <small className="portal-inline-err">{refFormError}</small>}
                <div className="portal-inline-actions">
                  <button type="button" className="portal-btn primary small" onClick={handleAddReference}>
                    <Check size={13} /> Save
                  </button>
                  <button
                    type="button"
                    className="portal-btn ghost small"
                    onClick={() => {
                      setIsAddingRef(false);
                      setRefFormError("");
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {(!draft.references || draft.references.length === 0) ? (
              <p className="portal-empty">No website, image, colour, or font references yet.</p>
            ) : (
              draft.references.map((ref) => {
                const isLink = ref.kind === "website" || ref.kind === "image";
                const safeLink = isLink && isSafeHttpUrl(ref.value);
                const validHex = ref.kind === "color" && isValidHexColor(ref.value);

                return (
                  <div className="portal-ref-row" key={ref.id}>
                    <div className="portal-ref-icon">
                      {ref.kind === "website" && <Globe size={15} />}
                      {ref.kind === "image" && <Image size={15} />}
                      {ref.kind === "font" && <Type size={15} />}
                      {ref.kind === "color" && (
                        <span
                          className="portal-swatch"
                          style={{ background: validHex ? ref.value : "transparent" }}
                        />
                      )}
                    </div>
                    <div className="portal-ref-main">
                      <strong>{ref.label}</strong>
                      {safeLink ? (
                        <a
                          href={ref.value}
                          target="_blank"
                          rel="noopener noreferrer"
                          referrerPolicy="no-referrer"
                        >
                          {ref.value} <ExternalLink size={11} />
                        </a>
                      ) : (
                        <span className="portal-ref-val">{ref.value}</span>
                      )}
                    </div>
                    <span className="portal-tag">{ref.kind}</span>
                    {canEdit && (
                      <button
                        type="button"
                        className="portal-icon-close danger"
                        onClick={() =>
                          applyDraftChange((next) => {
                            next.references = next.references.filter((x) => x.id !== ref.id);
                            return next;
                          })
                        }
                        aria-label="Delete reference"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
