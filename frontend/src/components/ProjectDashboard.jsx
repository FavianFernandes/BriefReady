import {API_URL} from "../services/portalApi";
import Team from "./Team";
import {Room,Details} from "./Room";
import {color,useLive} from "../services/useLive";
import {Concept,Guide} from "./Visuals";
import {nameForSession} from "../services/member";
import ExecutionPanel from "./ExecutionPanel";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  Clock,
  FileText,
  Layers3,
  Lock,
  Palette,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  approveProject,
  createStarterPolls,
  DELIVERABLE_CATEGORIES,
  fetchActivity,
  sendPresence,
  fetchNotifications,
  markNotificationsRead,
  fetchProject,
  formatDisplayDate,
  isFutureIso,
  reopenProject,
  requestAccess,
  toIsoWithOffset,
  updateProject,
} from "../services/portalApi";
import InteractiveQuestionRenderer from "./interactive/InteractiveQuestionRenderer";
import PrivateImage from "./interactive/PrivateImage";
import ReferenceUploader from "./interactive/ReferenceUploader";
import RevisionHistoryPanel from "./interactive/RevisionHistoryPanel";
import { getCachedSuggestionsForBatch } from "./interactive/questionSuggestCache";
import {
  broadcastProjectSync,
  loadAttributionMap,
  recordAttribution,
  recordChangeComment,
  subscribeCollabSync,
} from "../utils/collabAttribution";
import "./ProjectDashboard.css";

function formatRelativeTime(iso) {
  if (!iso) return "";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function formatAnswerForPrint(raw, control, references = []) {
  if (!raw || !String(raw).trim()) return "Pending client decision";
  const type = control?.type || "text";
  try {
    if (type === "budget") {
      const obj = JSON.parse(raw);
      return `${obj.currency} ${obj.min} – ${obj.max}`;
    }
    if (type === "multiple" || type === "locations") {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr.join(", ");
    }
  } catch {
    // fallback to raw
  }
  if (["image", "website", "palette", "font", "image_reference"].includes(type)) {
    const ref = references.find((r) => r.id === raw);
    if (ref) return `${ref.label} (${ref.value})`;
  }
  return String(raw);
}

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
  const [participants, setParticipants] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [activeTab, setActiveTab] = useState("overview");
  const [reqFilter, setReqFilter] = useState("all");
  const [reqSearch, setReqSearch] = useState("");
  const [openEvidenceIds, setOpenEvidenceIds] = useState(() => new Set());
  const [collapsedReqIds, setCollapsedReqIds] = useState(() => new Set());
  const [suggestedTypes, setSuggestedTypes] = useState({});

  const [sessionId] = useState(()=>crypto.randomUUID());
  const [activeField,setActiveField]=useState(null);
  const [name,setName]=useState(nameForSession);
  const connected=useLive(projectId,token,sessionId,!!project);
  const reader=useRef(null);
  const editing=useRef(false);
  const [guided,setGuided]=useState(false);
  const [currentStep,setStep]=useState(0);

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
  const [newQ, setNewQ] = useState({
    question: "",
    priority: "high",
    type: "text",
    options: [],
    required: true,
  });
  const [editingQId, setEditingQId] = useState(null);
  const [editQ, setEditQ] = useState({ question: "", priority: "medium" });

  // Poll add form
  const [isAddingPoll, setIsAddingPoll] = useState(false);
  const [newPollQuestion, setNewPollQuestion] = useState("");
  const [newPollOptionsText, setNewPollOptionsText] = useState("");
  const [pollFormError, setPollFormError] = useState("");

  // Reference & question suggestion state
  const lastSuggestSigRef = useRef("");

  const projectRef = useRef(null);
  const draftRef = useRef(null);
  const editSeqRef = useRef(0);
  useEffect(()=>{
    editing.current=Boolean(editingReqId||editingDelId||editingQId||isAddingReq||isAddingBrief||isAddingQ||isAddingPoll);
  },[editingReqId,editingDelId,editingQId,isAddingReq,isAddingBrief,isAddingQ,isAddingPoll]);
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
    if(projectRef.current && (serverProject.revision<projectRef.current.revision||
       (serverProject.revision===projectRef.current.revision&&serverProject.updated_at<projectRef.current.updated_at)))return;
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
  const performSave = useCallback(async function performSave(overrideRevision = null, overrideContent = null) {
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
          expectedRevision, sessionId,
          content: payloadContent,
        });

        projectRef.current = saved;
        setProject(saved);
        conflictRef.current = false;
        setConflictServer(null);
        setRemoteUpdateNotice(false);
        broadcastProjectSync(projectId, saved, saved.role);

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
  }, [projectId, token, pushToast,sessionId]);

  const applyDraftChange = useCallback((updater, attrKey = null) => {
    const currentProject = projectRef.current;
    if (!currentProject?.can_edit || !draftRef.current) return;

    if (attrKey) {
      const nextMap = recordAttribution(projectId, attrKey, currentProject.role);
      setItemAttr(nextMap);
    }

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

      const otherPartyEvents = fresh.filter(e=> !e.author_id || e.author_id!==reader.current ||
        (!isSavingRef.current && e.revision>projectRef.current?.revision));
      if (otherPartyEvents.length > 0) {
        setUnreadCount((c) => c + otherPartyEvents.length);
        const latest = otherPartyEvents[otherPartyEvents.length - 1];
        const summary =
          Array.isArray(latest.changes) && latest.changes.length > 0
            ? latest.changes[0]
            : latest.action || "updated the project";
        const actorLabel = latest.person || latest.actor;
        pushToast(`${actorLabel}: ${summary}`, "info");

        if (!editing.current && !document.querySelector("[data-plan-dirty]") && !isDirtyRef.current && !isSavingRef.current && !conflictRef.current) {
          try {
            const refreshed = await fetchProject(projectId, token);
            if (activeTabRef.current && !editing.current && !document.querySelector("[data-plan-dirty]") && !isDirtyRef.current && !isSavingRef.current && !conflictRef.current) {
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
    const start=setTimeout(loadInitial,0);
    return () => {
      clearTimeout(start);
      activeTabRef.current = false;
      clearAutosaveTimer();
    };
  }, [loadInitial]);

  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (isDirtyRef.current || isSavingRef.current || document.querySelector("[data-plan-dirty]")) {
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

    window.addEventListener("br:update",poll);
    const intervalId = setInterval(poll, POLL_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") poll();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.removeEventListener("br:update",poll);
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [hasProject, token, drainActivity]);

  // PHASE 4: Real-time participant presence
  useEffect(() => {
    if (!project?.role || !token) return undefined;

    let stopped = false;
    let timer;

    let pending=false;
    const heartbeat = async () => {
      if(pending)return;
      if (stopped || document.visibilityState !== "visible") return;




      try {
        pending=true;
        const response = await sendPresence(projectId, token, {
          session_id: sessionId,
          name: name || (project.role === "developer" ? "Developer " : "Client ")+sessionId.slice(0,4),
          field: activeField,
        });

        if (!stopped) {
          reader.current=response.reader;
          setParticipants(Array.isArray(response?.people) ? response.people : []);
          if (typeof response?.unread === "number") {
            setUnreadCount(response.unread);
          }
        }
      } catch (error) {
        if(!stopped && [401,403,404].includes(error.status)){
          stopped=true;
          clearAutosaveTimer();
          setLoadError("Access to this project has ended. Ask the developer for a new link.");
          setProject(null);
          setDraft(null);
          draftRef.current=null;
          projectRef.current=null;
        }
      } finally {


        if (!stopped) {
          pending=false;clearTimeout(timer);timer = setTimeout(heartbeat, 12000);
        }
      }
    };

    timer=setTimeout(heartbeat,100);
    function wake(){if(!pending){clearTimeout(timer);timer=setTimeout(heartbeat,150)}}
    window.addEventListener("br:people",wake);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        heartbeat();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stopped = true;
      window.removeEventListener("br:people",wake);
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [projectId, token, project?.role, activeField,sessionId,name]);

  
  // PHASE 4: Fetch collaboration notifications (real unread inbox)
  const loadNotifications = useCallback(async () => {
    if (!projectId || !token) return;
    try {
      const response = await fetchNotifications(projectId, token);
      const events = Array.isArray(response)
        ? response
        : Array.isArray(response?.events)
          ? response.events
          : [];
      setNotifications(events);
      setUnreadCount(events.length);
    } catch (error) {
      console.warn("Notification loading failed:", error.message);
    }
  }, [projectId, token]);

  useEffect(() => {
    if (!project || !token) return undefined;
    const start=setTimeout(loadNotifications,0);
    window.addEventListener("br:update",loadNotifications);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadNotifications();
      }
    }, 12000);

    return () => {
      clearTimeout(start);window.removeEventListener("br:update",loadNotifications);clearInterval(timer);
    };
  }, [project, token, loadNotifications]);

  const handleMarkNotificationsRead = async () => {
    if (!notifications.length || !token) return;
    try {
      const maxId = Math.max(...notifications.map((n) => Number(n.id) || 0));
      if (maxId <= 0) return;
      const res = await markNotificationsRead(projectId, token, maxId);
      setUnreadCount(typeof res?.unread === "number" ? res.unread : 0);
      setNotifications([]);
    } catch (error) {
      console.warn("Mark notifications read failed:", error.message);
    }
  };

  // PHASE 2: Batch-fetch question control suggestions once per question batch (cached)
  const questionsBatchSig = useMemo(() => {
    const qs = draft?.report?.questions || [];
    return qs.map((q) => `${q.id}:${q.question}`).join("|");
  }, [draft?.report?.questions]);

  useEffect(() => {
    const qs = draft?.report?.questions || [];
    if (!questionsBatchSig || qs.length === 0) return;
    if (lastSuggestSigRef.current === questionsBatchSig) return;
    lastSuggestSigRef.current = questionsBatchSig;

    let cancelled = false;
    getCachedSuggestionsForBatch(qs)
      .then((map) => {
        if (cancelled) return;
        setSuggestedTypes((prev) => {
          const next = { ...prev };
          Object.entries(map).forEach(([qid, sug]) => {
            next[qid] = sug.type;
          });
          return next;
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [questionsBatchSig, draft?.report?.questions]);


  const handleManualRefresh = async () => {
    if ((isDirtyRef.current || document.querySelector("[data-plan-dirty]")) && !window.confirm("Discard unsaved local edits and load the latest server version?")) {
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
    if (document.querySelector("[data-plan-dirty]")) {
      setActionError("Save execution details before approving.");
      return;
    }
    if (!project || actionBusy) return;

    const currentDraft = draftRef.current;
    const missingRequired = (currentDraft?.report?.questions || []).filter((q) => {
      const ctrl = currentDraft?.controls?.[q.id];
      const ans = String(currentDraft?.answers?.[q.id] || "").trim();
      return Boolean(ctrl?.required) && !ans;
    });
    if (missingRequired.length > 0) {
      setActiveTab("decisions");
      setActionError(
        `Please answer ${missingRequired.length} required decision${missingRequired.length === 1 ? "" : "s"} before approving.`
      );
      return;
    }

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

      const check=await fetch(API_URL+"/api/projects/"+encodeURIComponent(projectId)+"/readiness",{headers:{Authorization:"Bearer "+token},cache:"no-store"});
      if(!check.ok) throw new Error("Could not check readiness. Refresh before approving.");
      const readiness=await check.json();
      if(readiness.blockers.some(b=>!["approval","lock"].includes(b.code))){
        setActiveTab("execution");
        throw new Error("Resolve the readiness items before approval.");
      }
      const updated = await approveProject(projectId, token, revisionToApprove);
      syncServerProject(updated, true);
      broadcastProjectSync(projectId, updated, updated.role);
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
      const reason=window.prompt("What would you like to change? (optional)","");
      if(reason===null)return;
      const updated = await requestAccess(projectId, token,reason);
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
      broadcastProjectSync(projectId, updated, updated.role);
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
    }, `req:${id}`);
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
    const newId = `Q-user-${Date.now()}`;

    applyDraftChange((next) => {
      next.report.questions = [
        ...next.report.questions,
        {
          id: newId,
          question: newQ.question.trim(),
          priority: newQ.priority,
          requirement_id: "",
        },
      ];
      if (!next.controls) next.controls = {};
      next.controls[newId] = {
        type: newQ.type || "text",
        options: Array.isArray(newQ.options) ? newQ.options : [],
        required: Boolean(newQ.required),
      };
      return next;
    });

    setNewQ({
      question: "",
      priority: "high",
      type: "text",
      options: [],
      required: true,
    });

    setIsAddingQ(false);
  };

  const handleDeleteQuestion = (id) => {
    applyDraftChange((next) => {
      next.report.questions = next.report.questions.filter((q) => q.id !== id);
      if (next.answers && Object.prototype.hasOwnProperty.call(next.answers, id)) {
        delete next.answers[id];
      }
      if (next.controls && Object.prototype.hasOwnProperty.call(next.controls, id)) {
        delete next.controls[id];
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
    }, `poll:${pollId}`);
  };

  // Inspiration Board reference handlers
  const handleAddBoardReference = ({ kind, label, value }) => {
    applyDraftChange((next) => {
      next.references = [
        ...(Array.isArray(next.references) ? next.references : []),
        {
          id: `REF-${Date.now()}`,
          kind,
          label,
          value,
        },
      ];
      return next;
    });
  };

  const handleRemoveBoardReference = (refId) => {
    applyDraftChange((next) => {
      next.references = (next.references || []).filter((x) => x.id !== refId);
      if (next.controls && typeof next.controls === "object") {
        Object.keys(next.controls).forEach((qid) => {
          const ctrl = next.controls[qid];
          if (ctrl && Array.isArray(ctrl.options) && ctrl.options.includes(refId)) {
            ctrl.options = ctrl.options.filter((optId) => optId !== refId);
          }
        });
      }
      if (next.answers && typeof next.answers === "object") {
        Object.keys(next.answers).forEach((qid) => {
          if (next.answers[qid] === refId) {
            delete next.answers[qid];
          }
        });
      }
      return next;
    });
  };

  const handleUploadedProject = (updatedServerProject, autoSelectForQId = null, newRefId = null) => {
    if (!updatedServerProject) return;
    if (isDirtyRef.current && autoSelectForQId && newRefId) {
      // Preserve unsaved local edits while merging new server revision & reference
      projectRef.current = updatedServerProject;
      setProject(updatedServerProject);
      applyDraftChange((next) => {
        const serverRefs = updatedServerProject.content?.references || [];
        const added = serverRefs.find((r) => r.id === newRefId);
        if (added && !(next.references || []).some((r) => r.id === added.id)) {
          next.references = [...(next.references || []), added];
        }
        if (!next.answers) next.answers = {};
        next.answers[autoSelectForQId] = newRefId;
        return next;
      });
      return;
    }

    syncServerProject(updatedServerProject, !isDirtyRef.current);
    broadcastProjectSync(projectId, updatedServerProject, updatedServerProject.role);
    if (autoSelectForQId && newRefId) {
      applyDraftChange((next) => {
        if (!next.answers) next.answers = {};
        next.answers[autoSelectForQId] = newRefId;
        return next;
      }, `ans:${autoSelectForQId}`);
    }
    pushToast(`Image uploaded (Rev ${updatedServerProject.revision}).`, "ok");
  };

  const [itemAttr, setItemAttr] = useState(() => loadAttributionMap(projectId));

  useEffect(() => {
    const unsubscribe = subscribeCollabSync((msg) => {
      if (msg.type === "attr_updated" && msg.scopeKey === projectId && msg.map) {
        setItemAttr(msg.map);
      } else if (msg.type === "project_updated" && msg.projectId === projectId && msg.project) {
        if (!isDirtyRef.current && !isSavingRef.current && !conflictRef.current) {
          fetchProject(projectId, token)
            .then((fresh) => {
              if (!isDirtyRef.current && !isSavingRef.current && !conflictRef.current) {
                syncServerProject(fresh, true);
              } else {
                setRemoteUpdateNotice(true);
              }
            })
            .catch(() => {
              setRemoteUpdateNotice(true);
            });
        } else {
          setRemoteUpdateNotice(true);
        }
      }
    });
    return unsubscribe;
  }, [projectId, token, syncServerProject]);

  const renderAttrBadge = (itemKey) => {
    const info = itemAttr[itemKey] || null;
    if (!info || !info.by) return null;
    const isDev = info.by === "developer";
    return (
      <span
        className={`iq-attr-badge ${isDev ? "dev" : "client"}`}
        title={info.at ? formatDisplayDate(info.at) : undefined}
      >
        {isDev ? "Updated by Developer" : "Updated by Client"}
      </span>
    );
  };

  const renderDevCommentBox = (itemKey) => {
    const info = itemAttr[itemKey];
    if (!info) return null;
    const currentRole = project?.role === "client" ? "client" : "developer";
    const isOverridingByMe =
      info.overrodeBy === currentRole ||
      (currentRole === "developer" && Boolean(info.overrodeClient) && !info.overrodeBy);
    const noteOwner = info.noteBy || info.overrodeBy || info.by || "developer";
    const hasNoteByMe = Boolean(info.note) && noteOwner === currentRole;

    if (canEdit && (isOverridingByMe || hasNoteByMe)) {
      const isClient = currentRole === "client";
      return (
        <div className={`iq-dev-comment-box ${isClient ? "is-client" : "is-dev"}`}>
          <label className="iq-dev-comment-label">
            {isClient
              ? "Client change comment (shown in reports)"
              : "Developer change comment (shown in reports)"}
          </label>
          <input
            type="text"
            className="iq-dev-comment-input"
            value={info.note || ""}
            placeholder={
              isClient
                ? "Explain why you changed the developer's update..."
                : "Explain why you changed the client's update..."
            }
            onChange={(e) => {
              const nextMap = recordChangeComment(projectId, itemKey, e.target.value, currentRole);
              setItemAttr(nextMap);
            }}
          />
        </div>
      );
    }
    if (info.note) {
      const isClientNote = noteOwner === "client";
      return (
        <div className={`iq-dev-comment-note ${isClientNote ? "is-client" : "is-dev"}`}>
          <strong>{isClientNote ? "Client comment:" : "Developer comment:"}</strong> {info.note}
        </div>
      );
    }
    return null;
  };

  const renderPrintComment = (attr) => {
    if (!attr?.note) return null;
    const owner = attr.noteBy || attr.overrodeBy || attr.by || "developer";
    return (
      <div className="print-dev-comment">
        <strong>{owner === "client" ? "Client comment:" : "Developer comment:"}</strong> {attr.note}
      </div>
    );
  };

  const stats = useMemo(() => {
    const reqs = draft?.report?.requirements || [];
    const checklist = draft?.report?.checklist || [];
    const qs = draft?.report?.questions || [];
    const ans = draft?.answers || {};
    const polls = draft?.polls || [];
    const confirmed = reqs.filter((r) => normalizeStatus(r.status) === "confirmed").length;
    const unclear = reqs.filter((r) => normalizeStatus(r.status) === "unclear").length;
    const missing = reqs.filter((r) => normalizeStatus(r.status) === "missing").length;
    const delDone = checklist.filter((c) => Boolean(c.checked)).length;
    const delTotal = checklist.length;
    const qAnswered = qs.filter((q) => String(ans[q.id] || "").trim().length > 0).length;
    const qTotal = qs.length;
    const pollsAnswered = polls.filter((p) => Boolean(p.selected_option)).length;
    const pollsTotal = polls.length;
    const totalDecisions = qTotal + pollsTotal;
    const resolvedDecisions = qAnswered + pollsAnswered;
    const pendingDecisions = Math.max(0, totalDecisions - resolvedDecisions);
    const totalItems = reqs.length + totalDecisions;
    const resolvedItems = confirmed + resolvedDecisions;
    const progressPercent = totalItems > 0 ? Math.round((resolvedItems / totalItems) * 100) : 0;

    return {
      confirmed,
      unclear,
      missing,
      delDone,
      delTotal,
      qAnswered,
      qTotal,
      pollsAnswered,
      pollsTotal,
      pendingDecisions,
      progressPercent,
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

  const filteredRequirements = useMemo(() => {
    const reqs = draft?.report?.requirements || [];
    const needle = reqSearch.trim().toLowerCase();
    return reqs.filter((r) => {
      const st = normalizeStatus(r.status);
      if (reqFilter !== "all" && st !== reqFilter) return false;
      if (!needle) return true;
      return (
        String(r.title || "").toLowerCase().includes(needle) ||
        String(r.detail || "").toLowerCase().includes(needle) ||
        String(r.category || "").toLowerCase().includes(needle)
      );
    });
  }, [draft, reqFilter, reqSearch]);

  const printSummaries = useMemo(() => {
    const qs = draft?.report?.questions || [];
    const controls = draft?.controls || {};
    const ans = draft?.answers || {};
    let budget = "";
    let deliveryDeadline = "";
    for (const q of qs) {
      const c = controls[q.id];
      const raw = ans[q.id];
      if (!c || !raw) continue;
      if (c.type === "budget" && !budget) {
        budget = formatAnswerForPrint(raw, c, draft?.references || []);
      }
      if (c.type === "date" && !deliveryDeadline) {
        deliveryDeadline = raw;
      }
    }
    return { budget, deliveryDeadline };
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
  const canDefine=canEdit && project.role==="developer";
  function fieldProps(key,allowed=canDefine){
    if(!allowed)return {};
    const other=participants.find(p=>p.field===key&&p.session_id!==sessionId);
    return {"data-claim":key,"data-editor":other?.name||undefined,inert:other?true:undefined,
      style:other?{"--person":color(other)}:undefined,
      onFocusCapture:e=>{if(!other&&e.target.matches("input,textarea,select,button"))setActiveField(key)},
      onBlurCapture:e=>{if(!e.currentTarget.contains(e.relatedTarget))setActiveField(null)}}
  }
  const myApproved =
    project.role === "developer" ? project.developer_approved : project.client_approved||project.signed_by_me;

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
            {/* Online participants (advisory presence) */}
            {participants.length > 0 && (
              <div
                className="portal-online-users"
                title="People in this project"
              >
                <span className="portal-online-count">
                  <Users size={12} /> {participants.length} online
                </span>
                {participants.map((p) => {
                  const isSelf = p.session_id === sessionId;
                  const initials = String(p.name || p.role || "?")
                    .split(/\s+/)
                    .map((part) => part[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase();
                  return (
                    <span
                      key={p.session_id}
                      title={`${p.name} (${p.role})${isSelf ? " · You" : ""}${p.field ? ` · editing ${p.field}` : ""}`}
                      style={{background:color(p),color:"#061918"}} className={`portal-online-avatar ${p.role === "client" ? "client" : "dev"}`}
                    >
                      {initials}
                    </span>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              className="portal-btn ghost small"
              onClick={() => window.print()}
              title="Print or save PDF report"
            >
              <Printer size={13} /> Print
            </button>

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
              onClick={() => setShowActivity((previous) => !previous)}
              aria-label="Toggle notifications and activity"
            >
              <Bell size={15} />
              {unreadCount > 0 && <span className="portal-bell-count">{unreadCount}</span>}
            </button>
          </div>
        </div>
      </header>

      {/* Notifications & Activity Dropdown / Drawer */}
      {showActivity && (
        <aside className="portal-activity-drawer" aria-label="Notifications and activity">
          <div className="portal-activity-head">
            <h3>
              <Bell size={15} /> Notifications ({unreadCount})
            </h3>
            <div className="portal-activity-head-actions">
              {notifications.length > 0 && (
                <button
                  type="button"
                  className="portal-btn ghost small"
                  onClick={handleMarkNotificationsRead}
                >
                  Mark read
                </button>
              )}
              <button
                type="button"
                className="portal-icon-close"
                onClick={() => setShowActivity(false)}
                aria-label="Close notifications"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {notifications.length > 0 && (
            <div className="iq-notif-section">
              <div className="iq-notif-list">
                {notifications.map((ev) => (
                  <div className="portal-activity-item unread" key={`notif-${ev.id}`}>
                    <div className="portal-activity-meta">
                      <span className={`portal-role-pill ${ev.actor}`}>{ev.person||ev.actor}</span>
                      <span>REV {ev.revision}</span>
                      <small>{formatRelativeTime(ev.created_at)}</small>
                    </div>
                    <strong>{ev.action.replaceAll("_"," ")}</strong><Details event={ev}/>
                    {Array.isArray(ev.changes) && ev.changes.length > 0 && (
                      <ul>
                        {ev.changes.map((c, i) => (
                          <li key={i}>{c}</li>
                        ))}
                      </ul>
                    )}
                    <button
                      type="button"
                      className="portal-btn ghost small"
                      onClick={() => {
                        setActiveTab("history");
                        setShowActivity(false);
                      }}
                    >
                      View changes
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="iq-notif-divider">Recent Project Activity</div>
          {reversedActivity.length === 0 ? (
            <p className="portal-empty">No activity recorded yet.</p>
          ) : (
            <div className="portal-activity-list">
              {reversedActivity.map((ev) => (
                <div className="portal-activity-item" key={ev.id}>
                  <div className="portal-activity-meta">
                    <span className={`portal-role-pill ${ev.actor}`}>{ev.person||ev.actor}</span>
                    <span>REV {ev.revision}</span>
                    <small>{formatRelativeTime(ev.created_at) || formatDisplayDate(ev.created_at)}</small>
                  </div>
                  <strong>{ev.action.replaceAll("_"," ")}</strong><Details event={ev}/>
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

        <Room people={participants} name={name} onName={setName} connected={connected} session={sessionId} draft={draft}/>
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
                  <Bell size={12} /> Client requested access {project.access_reason && " · "+project.access_reason}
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

        {/* Section Tabs */}
        <nav className="portal-jump-nav" aria-label="Dashboard sections">
          {[
            { id: "overview", label: "Overview" },
            { id: "requirements", label: `Requirements (${draft.report.requirements.length})` },
            {
              id: "decisions",
              label: `Decisions (${stats.pendingDecisions > 0 ? `${stats.pendingDecisions} pending` : "Complete"})`,
            },
            { id: "inspiration", label: `Inspiration Board (${draft.references?.length || 0})` },
            { id: "deliverables", label: `Deliverables (${stats.delTotal})` },
            { id: "team", label:"Team & files" },
            { id: "execution", label: "Readiness & access" },
            { id: "history", label: "History & Approval" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={activeTab === tab.id ? "active" : ""}
              onClick={() => { if(activeTab!==tab.id&&document.querySelector("[data-plan-dirty]")&&!confirm("Leave without saving your execution details?"))return;setActiveField(null);setActiveTab(tab.id); }}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {activeTab==="team"&&<Team project={project} token={token} saved={saveState==="saved"&&!remoteUpdateNotice&&!actionBusy}/>}
        {activeTab === "execution" && <ExecutionPanel project={project} token={token} sessionId={sessionId} planFields={fieldProps("execution")}
          saved={saveState==="saved"&&!remoteUpdateNotice&&!actionBusy}
          onSync={(updated)=>{if(!isDirtyRef.current && updated.revision>=projectRef.current.revision) syncServerProject(updated,true); else setRemoteUpdateNotice(true);}}/>}
        {/* 1. Overview */}
        {activeTab === "overview" && (
          <section className="portal-card" id="pd-overview">
            <div className="portal-title-row">
              {canDefine ? (
                <input
                  type="text"
                  className="portal-title-input" {...fieldProps("title")}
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
              <span className="portal-rev-pill">REV {project.revision}</span>
            </div>

            <div className="iq-overview-progress">
              <div className="iq-overview-progress-head">
                <span>Scope &amp; Decision Progress</span>
                <strong>{stats.progressPercent}%</strong>
              </div>
              <div className="iq-overview-progress-track">
                <div
                  className="iq-overview-progress-fill"
                  style={{ width: `${stats.progressPercent}%` }}
                />
              </div>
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
                <strong>{stats.pendingDecisions}</strong>
                <span>Pending Decisions</span>
              </div>
              <div className="portal-stat info">
                <strong>{stats.delDone}/{stats.delTotal}</strong>
                <span>Deliverables</span>
              </div>
            </div>

            <div className="iq-overview-meta-grid">
              <div className="iq-meta-tile">
                <small>APPROVAL STATE</small>
                <strong>
                  {project.locked
                    ? "Locked · Mutually Approved"
                    : project.developer_approved || project.client_approved
                      ? "Partial Approval"
                      : "In Review"}
                </strong>
              </div>
              <div className="iq-meta-tile">
                <small>PORTAL EDITING DEADLINE</small>
                <strong>{formatDisplayDate(project.edit_deadline)}</strong>
              </div>
              <div className="iq-meta-tile">
                <small>ONLINE PARTICIPANTS (ADVISORY)</small>
                <strong>
                  {participants.length > 0
                    ? participants.map((p) => `${p.name} (${p.role})`).join(", ")
                    : "Only you"}
                </strong>
              </div>
            </div>

            <div className="iq-overview-actions">
              <button
                type="button"
                className="portal-btn primary"
                onClick={() => setActiveTab("decisions")}
              >
                {project.role === "client"
                  ? `Answer Pending Decisions (${stats.pendingDecisions})`
                  : "Review Decisions & Controls"}
              </button>
              <button
                type="button"
                className="portal-btn secondary"
                onClick={() => setActiveTab("inspiration")}
              >
                Open Inspiration Board
              </button>
              <button
                type="button"
                className="portal-btn ghost"
                onClick={() => window.print()}
              >
                <Printer size={14} /> Print / PDF Report
              </button>
            </div>

            <div className="portal-original-box">
              <span className="portal-mini-label">ORIGINAL CLIENT REQUEST · READ-ONLY</span>
              <p>{draft.report.original_request || "No original request recorded."}</p>
            </div>
          </section>
        )}

        {/* 2. Requirements */}
        {activeTab === "requirements" && (
          <section className="portal-card" id="pd-requirements">
            <div className="portal-card-head">
              <h2><Target size={18} /> Requirements</h2>
              {canDefine && (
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

            <div className="iq-filter-bar">
              <div className="iq-search-box">
                <Search size={14} />
                <input
                  type="text"
                  value={reqSearch}
                  onChange={(e) => setReqSearch(e.target.value)}
                  placeholder="Filter requirements..."
                  aria-label="Filter requirements"
                />
              </div>
              <div className="iq-filter-pills">
                {[
                  { id: "all", label: `All (${draft.report.requirements.length})` },
                  { id: "confirmed", label: `Confirmed (${stats.confirmed})` },
                  { id: "unclear", label: `Unclear (${stats.unclear})` },
                  { id: "missing", label: `Missing (${stats.missing})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`iq-chip-btn ${reqFilter === f.id ? "active" : ""}`}
                    onClick={() => setReqFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

          {isAddingReq && canDefine && (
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

          {filteredRequirements.length === 0 ? (
            <p className="portal-empty">
              {draft.report.requirements.length === 0
                ? "No requirements listed."
                : "No requirements match the current filter."}
            </p>
          ) : (
            filteredRequirements.map((r) => {
              const st = normalizeStatus(r.status);
              const isEditing = editingReqId === r.id;
              const isCollapsed = collapsedReqIds.has(r.id);
              const showEvidence = openEvidenceIds.has(r.id);
              return (
                <div className="portal-row" {...fieldProps("req:"+r.id)} key={r.id}>
                  {isEditing && canDefine ? (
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
                          <button
                            type="button"
                            className="iq-collapse-btn"
                            onClick={() =>
                              setCollapsedReqIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(r.id)) next.delete(r.id);
                                else next.add(r.id);
                                return next;
                              })
                            }
                            aria-expanded={!isCollapsed}
                            aria-label={`Toggle details for ${r.title}`}
                          >
                            {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                          </button>
                          <strong>{r.title}</strong>
                          <span className={`portal-pill ${st}`}>
                            {renderStatusIcon(st)} {st}
                          </span>
                          {r.category && <span className="portal-tag">{r.category}</span>}
                          {renderAttrBadge(`req:${r.id}`)}
                        </div>
                        {renderDevCommentBox(`req:${r.id}`)}

                        {!isCollapsed && (
                          <div className="iq-req-body">
                            {r.detail && <p className="portal-row-detail">{r.detail}</p>}
                            <div className="iq-evidence-toggle-row">
                              <button
                                type="button"
                                className="iq-chip-btn ghost"
                                onClick={() =>
                                  setOpenEvidenceIds((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(r.id)) next.delete(r.id);
                                    else next.add(r.id);
                                    return next;
                                  })
                                }
                              >
                                {showEvidence ? "Hide quote" : "Show quote"}
                              </button>
                            </div>
                            {showEvidence && (
                              <small className="portal-quote iq-evidence-drawer">
                                {st === "missing"
                                  ? "Source: Not specified (To be confirmed)"
                                  : r.evidence
                                    ? `Source quote: \u201C${r.evidence}\u201D`
                                    : "Source: Manually entered"}
                              </small>
                            )}
                          </div>
                        )}
                      </div>
                      {canDefine && (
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
        )}

        {/* 3. Brief & Deliverables */}
        {activeTab === "deliverables" && (
        <div className="portal-two-col" id="pd-brief">
          <section className="portal-card">
            <div className="portal-card-head">
              <h2><FileText size={18} /> Project Brief</h2>
              {canDefine && (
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

            {isAddingBrief && canDefine && (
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
                <div className="portal-brief-item" {...fieldProps("brief:"+idx)} key={`${b.label}-${idx}`}>
                  <div className="portal-brief-head">
                    <label>{b.label}</label>
                    <div className="portal-brief-controls">
                      {canDefine ? (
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
                  {canDefine ? (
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
              {canDefine && (
                <button
                  type="button"
                  className="portal-btn secondary small"
                  onClick={handleSyncDeliverables}
                >
                  <Layers3 size={13} /> Sync
                </button>
              )}
            </div>

            {canDefine && (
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
                <div className="portal-del-row" {...fieldProps("task:"+item.id)} key={item.id}>
                  {editingDelId === item.id && canDefine ? (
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
                          disabled={!canDefine}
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
                      {canDefine && (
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
        )}

        {/* 4. Decisions (Interactive Questions + Polls) */}
        {activeTab==="decisions"&&sortedQuestions.length>1&&<Guide {...{guided,setGuided,currentStep,setStep,questions:sortedQuestions,draft}}/>}
        {activeTab === "decisions" && (
        <div className="iq-decisions-stack">
        <section className="portal-card" id="pd-questions">
          <div className="portal-card-head">
            <h2><CircleHelp size={18} /> Interactive Decisions &amp; Questions</h2>
            {canDefine && (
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

          {isAddingQ && canDefine && (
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
              if(guided&&idx!==Math.min(currentStep,sortedQuestions.length-1))return null;
              const prio = normalizePriority(q.priority);
              const ans = draft.answers?.[q.id] ?? "";
              const ctrl = draft.controls?.[q.id] || {
                type: "text",
                options: [],
                required: false,
              };
              const isAnswered = String(ans).trim().length > 0;
              const editor=participants.find(p=>p.session_id!==sessionId && p.field===q.id);
              return (
                <div {...(editingQId===q.id?fieldProps("question:"+q.id):{})} className={`portal-q-card ${isAnswered ? "is-answered" : ""}`} key={q.id}>
                  {editingQId === q.id && canDefine ? (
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
                          {ctrl.required && <span className="iq-required-pill">REQUIRED</span>}
                          <strong>{q.question}</strong>
                          {renderAttrBadge(`q:${q.id}`)}
                          {renderAttrBadge(`ans:${q.id}`)}
                        </div>
                        {canDefine && (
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

                      <div {...fieldProps(q.id,canEdit)} className="portal-answer-box" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setActiveField(null);}}>
                        {editor&&<small role="status">{editor.name} is editing this answer</small>}
                        <InteractiveQuestionRenderer
                          question={q}
                          control={ctrl}
                          suggestedType={suggestedTypes[q.id]}
                          answer={ans}
                          references={draft.references || []}
                          projectId={project.id}
                          token={token}
                          revision={project.revision}
                          role={project.role}
                          canEdit={canEdit&&!editor}
                          onFocusField={() => {
                            setActiveField(q.id);
                          }}
                          onControlChange={(nextCtrl) => {
                            applyDraftChange((next) => {
                              if (!next.controls) next.controls = {};
                              if(next.controls[q.id]?.type!==nextCtrl.type && next.answers) delete next.answers[q.id];
                              next.controls[q.id] = nextCtrl;
                              return next;
                            }, `q:${q.id}`);
                          }}
                          onAnswerChange={(val) => {
                            applyDraftChange((next) => {
                              if (!next.answers) next.answers = {};
                              if (!next.controls) next.controls = {};
                              if (!next.controls[q.id] && ctrl.type && ctrl.type !== "text") {
                                next.controls[q.id] = ctrl;
                              }
                              if (String(val ?? "").length > 0) {
                                next.answers[q.id] = String(val);
                              } else {
                                delete next.answers[q.id];
                              }
                              return next;
                            }, `ans:${q.id}`);
                          }}
                          onUploadedImageForQuestion={(updatedProj, refId) =>
                            handleUploadedProject(updatedProj, q.id, refId)
                          }
                        />
                        {renderDevCommentBox(`ans:${q.id}`)}
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </section>

        <section className="portal-card">
            <div className="portal-card-head">
              <h2><Sparkles size={18} /> Design Preference Polls</h2>
              {canDefine && (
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

            {isAddingPoll && canDefine && (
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
                <div className="portal-poll-card" {...fieldProps("poll:"+poll.id,canEdit)} key={poll.id}>
                  <div className="portal-poll-head">
                    <strong>{poll.question}</strong>
                    {canDefine && (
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
        </div>
        )}

        {/* 5. Inspiration Board */}
        {activeTab==="inspiration"&&canEdit&&<Concept project={project} token={token} onPick={(accent,font)=>applyDraftChange(next=>{
          next.references.push({id:"C"+crypto.randomUUID(),kind:"color",label:"Concept accent",value:accent},{id:"F"+crypto.randomUUID(),kind:"font",label:"Concept font",value:font});
          return next
        })}/>}
        {activeTab === "inspiration" && (
          <section className="portal-card" id="pd-design">
            <div className="portal-card-head">
              <h2><Palette size={18} /> Inspiration Board</h2>
            </div>
            <ReferenceUploader
              projectId={project.id}
              token={token}
              revision={project.revision}
              references={draft.references || []}
              canEdit={canEdit}
              onUploadedProject={(updatedProj) => handleUploadedProject(updatedProj)}
              onAddReference={handleAddBoardReference}
              onRemoveReference={canDefine ? handleRemoveBoardReference : null}
            />
          </section>
        )}

        {/* 6. History & Approval */}
        {activeTab === "history" && (
          <section className="portal-card" id="pd-history">
            <RevisionHistoryPanel
              projectId={project.id}
              token={token}
              currentRevision={project.revision}
              role={project.role}
              canEdit={canEdit}
              locked={project.locked}
              hasUnsavedChanges={saveState === "dirty" || saveState === "error"}
              onRestoredProject={(restoredProj, restoredRev) => {
                syncServerProject(restoredProj, true);
                broadcastProjectSync(projectId, restoredProj, restoredProj.role);
                pushToast(`Restored Revision ${restoredRev} as Revision ${restoredProj.revision}.`, "ok");
                drainActivity(false).catch(() => {});
              }}
            />
          </section>
        )}
      </div>

      {/* Dedicated Print / PDF Export Layout */}
      <section className="portal-print-report" aria-hidden="true">
        <header className="print-head">
          <div className="print-brand-row">
            <div>
              <div className="print-kicker">BRIEFREADY · AGREED SCOPE DOSSIER</div>
              <h1>{draft.title}</h1>
            </div>
            <div className={`print-status-badge ${project.locked ? "locked" : "open"}`}>
              {project.locked ? "LOCKED & MUTUALLY APPROVED" : "IN REVIEW"}
            </div>
          </div>

          <div className="print-meta-grid">
            <div className="print-meta-item">
              <span>REVISION</span>
              <strong>Rev {project.revision}</strong>
            </div>
            <div className="print-meta-item">
              <span>READINESS</span>
              <strong>{stats.readiness}% Ready</strong>
            </div>
            <div className="print-meta-item">
              <span>DEVELOPER SIGN-OFF</span>
              <strong>{project.developer_approved ? "Approved" : "Pending"}</strong>
            </div>
            <div className="print-meta-item">
              <span>CLIENT SIGN-OFF</span>
              <strong>{project.client_approved ? "Approved" : "Pending"}</strong>
            </div>
            {printSummaries.budget && (
              <div className="print-meta-item">
                <span>BUDGET</span>
                <strong>{printSummaries.budget}</strong>
              </div>
            )}
            {printSummaries.deliveryDeadline && (
              <div className="print-meta-item">
                <span>TARGET LAUNCH</span>
                <strong>{printSummaries.deliveryDeadline}</strong>
              </div>
            )}
          </div>
        </header>

        <div className="print-block">
          <h2>Original Client Request</h2>
          <p className="print-quote-box">
            {draft.report.original_request || "No original request recorded."}
          </p>
        </div>

        {draft.report.draft_brief.length > 0 && (
          <div className="print-block">
            <h2>Project Brief</h2>
            <div className="print-brief-grid">
              {draft.report.draft_brief.map((b, i) => {
                const attr = itemAttr[`brief:${i}`];
                return (
                  <div key={i} className="print-brief-card">
                    <div className="print-card-top">
                      <strong>{b.label}</strong>
                      <span className="print-mini-tag">
                        {b.status === "confirmed" ? "Confirmed" : "To be confirmed"}
                      </span>
                    </div>
                    {attr?.by && (
                      <div className="print-attr">
                        Updated by {attr.by === "developer" ? "Developer" : "Client"}
                      </div>
                    )}
                    <p>{b.value || "To be confirmed"}</p>
                    {renderPrintComment(attr)}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="print-block">
          <h2>Requirements Summary ({draft.report.requirements.length})</h2>
          <table className="print-table">
            <thead>
              <tr>
                <th>Requirement</th>
                <th>Category</th>
                <th>Status</th>
                <th>Details &amp; Evidence</th>
              </tr>
            </thead>
            <tbody>
              {draft.report.requirements.map((r) => {
                const attr = itemAttr[`req:${r.id}`];
                return (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.title}</strong>
                      {attr?.by && (
                        <div className="print-attr">
                          Updated by {attr.by === "developer" ? "Developer" : "Client"}
                        </div>
                      )}
                    </td>
                    <td>{r.category}</td>
                    <td className={`print-st-${normalizeStatus(r.status)}`}>
                      {normalizeStatus(r.status).toUpperCase()}
                    </td>
                    <td>
                      {r.detail || "—"}
                      {r.evidence && (
                        <div className="print-ev">Quote: &ldquo;{r.evidence}&rdquo;</div>
                      )}
                      {renderPrintComment(attr)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="print-block">
          <h2>Client Decisions &amp; Answers ({sortedQuestions.length})</h2>
          <div className="print-decisions-list">
            {sortedQuestions.map((q, i) => {
              const ctrl = draft.controls?.[q.id];
              const rawAns = draft.answers?.[q.id] || "";
              const attr = itemAttr[`ans:${q.id}`] || itemAttr[`q:${q.id}`];
              const matchedImgRef =
                (ctrl?.type === "image" || ctrl?.type === "image_reference") && rawAns
                  ? (draft.references || []).find((r) => r.id === rawAns && r.kind === "image")
                  : null;
              const isColor =
                (ctrl?.type === "color" && /^#[0-9A-Fa-f]{6}$/.test(rawAns)) ||
                (ctrl?.type === "palette" && rawAns);
              const matchedColorRef =
                ctrl?.type === "palette" && rawAns
                  ? (draft.references || []).find((r) => r.id === rawAns && r.kind === "color")
                  : null;
              const swatchHex = matchedColorRef ? matchedColorRef.value : isColor ? rawAns : "";

              return (
                <div key={q.id} className="print-decision-row">
                  <div className="print-card-top">
                    <strong>
                      {i + 1}. {q.question}
                    </strong>
                    {attr?.by && (
                      <span className="print-attr">
                        Updated by {attr.by === "developer" ? "Developer" : "Client"}
                      </span>
                    )}
                  </div>
                  <div className="print-decision-ans">
                    {swatchHex && (
                      <span
                        className="print-color-chip"
                        style={{ backgroundColor: swatchHex }}
                      />
                    )}
                    <span>
                      {formatAnswerForPrint(rawAns, ctrl, draft.references || [])}
                    </span>
                  </div>
                  {renderPrintComment(attr)}
                  {matchedImgRef && (
                    <div className="print-inline-img-wrap">
                      <PrivateImage
                        projectId={project.id}
                        token={token}
                        value={matchedImgRef.value}
                        alt={matchedImgRef.label}
                        className="print-inline-img"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {draft.polls?.length > 0 && (
          <div className="print-block">
            <h2>Design Preference Polls</h2>
            <div className="print-brief-grid">
              {draft.polls.map((p) => {
                const attr = itemAttr[`poll:${p.id}`];
                return (
                  <div key={p.id} className="print-brief-card">
                    <div className="print-card-top">
                      <strong>{p.question}</strong>
                      {attr?.by && (
                        <span className="print-attr">
                          Updated by {attr.by === "developer" ? "Developer" : "Client"}
                        </span>
                      )}
                    </div>
                    <p>{p.selected_option || "Pending client selection"}</p>
                    {renderPrintComment(attr)}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="print-block">
          <h2>Deliverables ({stats.delDone}/{stats.delTotal})</h2>
          <ul className="print-checklist">
            {draft.report.checklist.map((item) => (
              <li key={item.id}>
                <span>{item.checked ? "☑" : "☐"}</span> {item.text}
                {renderPrintComment(itemAttr[`del:${item.id}`])}
              </li>
            ))}
          </ul>
        </div>

        {draft.references?.length > 0 && (
          <div className="print-block">
            <h2>Visual Inspiration &amp; Brand References ({draft.references.length})</h2>
            <div className="print-ref-gallery">
              {draft.references.map((ref) => (
                <div key={ref.id} className="print-ref-card">
                  {ref.kind === "image" && (
                    <div className="print-ref-img-box">
                      <PrivateImage
                        projectId={project.id}
                        token={token}
                        value={ref.value}
                        alt={ref.label}
                        className="print-ref-img"
                      />
                    </div>
                  )}
                  {ref.kind === "color" && (
                    <div
                      className="print-ref-color-box"
                      style={{ backgroundColor: ref.value }}
                    />
                  )}
                  {ref.kind === "font" && (
                    <div
                      className="print-ref-font-box"
                      style={{ fontFamily: `'${ref.value}', system-ui, sans-serif` }}
                    >
                      Aa Bb Cc 123
                    </div>
                  )}
                  <div className="print-ref-meta">
                    <strong>{ref.label}</strong>
                    <span>
                      {ref.kind === "website"
                        ? ref.value
                        : ref.kind === "color"
                          ? ref.value
                          : ref.kind === "font"
                            ? `Font: ${ref.value}`
                            : "Provided image"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activityEvents.length > 0 && (
          <div className="print-block">
            <h2>Collaboration &amp; Activity Log ({activityEvents.length})</h2>
            <div className="print-decisions-list">
              {activityEvents.map((ev, idx) => (
                <div key={ev.id || idx} className="print-decision-row">
                  <div className="print-card-top">
                    <strong>
                      {ev.actor === "client" ? "Client" : "Developer"} · {ev.action || "Updated project"}
                    </strong>
                    {ev.created_at && (
                      <span className="print-attr">{formatDisplayDate(ev.created_at)}</span>
                    )}
                  </div>
                  {Array.isArray(ev.changes) && ev.changes.length > 0 && (
                    <div className="print-ev">{ev.changes.join(" · ")}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <footer className="print-signoff-footer">
          <div>
            <span>DEVELOPER SIGN-OFF</span>
            <strong>{project.developer_approved ? "Approved — Lead Developer" : "Pending Developer Approval"}</strong>
          </div>
          <div>
            <span>CLIENT SIGN-OFF</span>
            <strong>{project.client_approved ? "Approved — Client Representative" : "Pending Client Approval"}</strong>
          </div>
        </footer>
      </section>
    </main>
  );
}
