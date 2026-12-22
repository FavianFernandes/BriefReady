import { useRef, useState } from "react";
import {
  ArrowRight, ArrowUpRight, Check, CheckCircle2, CircleHelp,
  ClipboardList, FileText, Layers3, Menu, ShieldCheck,
  Sparkles, Target, X, AlertCircle, Maximize2, ChevronDown,
  Zap, Pencil, Trash2, Plus
} from "lucide-react";
import SolarinSphere from "./components/SolarinSphere";
import "./App.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

const exampleRequest =
  "Build a modern restaurant website with online ordering. We will provide the menu. Need it ASAP.";

function Brand() {
  return (
    <a className="brand" href="#home" aria-label="BriefReady home">
      <span className="brand-mark"><Layers3 size={18} strokeWidth={2.2}/></span>
      <span className="brand-word"><strong>BRIEF</strong><span>READY</span></span>
    </a>
  );
}

function App() {
  const inputRef = useRef(null);
  const [request, setRequest] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isAddingQuestion, setIsAddingQuestion] = useState(false);
  const [newQuestionDraft, setNewQuestionDraft] = useState({
    question: "",
    priority: "high",
  });
  const [editingQuestionKey, setEditingQuestionKey] = useState(null);
  const [editQuestionDraft, setEditQuestionDraft] = useState({
    question: "",
    priority: "medium",
  });
  const [copiedKey, setCopiedKey] = useState("");
  const [submittedRequest, setSubmittedRequest] = useState("");
  const [isAddingDeliverable, setIsAddingDeliverable] = useState(false);
  const [newDeliverableText, setNewDeliverableText] = useState("");
  const [editingDeliverableKey, setEditingDeliverableKey] = useState(null);
  const [editDeliverableText, setEditDeliverableText] = useState("");
  const [editingReqId, setEditingReqId] = useState(null);
  const [editDraft, setEditDraft] = useState({
    title: "",
    status: "confirmed",
    category: "feature",
    reason: "",
  });
  const [isAddingReq, setIsAddingReq] = useState(false);
  const [newReqDraft, setNewReqDraft] = useState({
    title: "",
    status: "unclear",
    category: "feature",
    reason: "",
  });

  const openWorkspace = () => {
    setMenuOpen(false);
    document.getElementById("workspace")?.scrollIntoView({ behavior: "smooth" });
    setTimeout(() => inputRef.current?.focus(), 550);
  };

  const scrollTo = (id) => {
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const analyse = async () => {
    if (loading) return;
    if (!request.trim()) {
      setError("Please enter a client request before starting the analysis.");
      inputRef.current?.focus();
      return;
    }
    setLoading(true);
    setError("");
    setResult(null);
    setIsAddingDeliverable(false);
    setNewDeliverableText("");
    setEditingDeliverableKey(null);
    setEditDeliverableText("");
    try {
      let response;
      try {
        response = await fetch(`${API_URL}/api/analyze`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            request: request.trim()
          })
        });
      } catch {
        throw new Error(
          `Unable to connect to the BriefReady backend at ${API_URL}. Please make sure the API server is running and try again.`
        );
      }

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const detail =
          typeof data.detail === "string"
            ? data.detail
            : Array.isArray(data.detail)
              ? data.detail.map(item => item.msg).filter(Boolean).join(" ")
              : "";
        throw new Error(
          detail || `Analysis failed (HTTP ${response.status}). Please try again.`
        );
      }

      setSubmittedRequest(request.trim());
      setEditingReqId(null);
      setIsAddingReq(false);
      setNewReqDraft({ title: "", status: "unclear", category: "feature", reason: "" });
      setResult({
        ...data,
        requirements: (data.requirements || []).map((req, idx) => {
          const userAdded = Boolean(req.isUserAdded || req.source === "user");
          return {
            ...req,
            id: req.id ?? `req-${idx + 1}`,
            evidence: userAdded ? "" : req.evidence,
            isUserAdded: userAdded,
            isEdited: Boolean(req.isEdited),
          };
        }),
      });
      setIsAddingQuestion(false);
      setNewQuestionDraft({ question: "", priority: "high" });
      setEditingQuestionKey(null);
      setEditQuestionDraft({ question: "", priority: "medium" });
      setTimeout(() => document.getElementById("analysis-result")?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
    } catch (err) {
      setError(err.message || "Something went wrong while analysing the request. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const normalizeStatus = (status = "") => {
    const value = String(status).toLowerCase().replace(/\s+/g, "_");
    if (value === "confirmed") return "confirmed";
    if (value === "missing") return "missing";
    return "unclear";
  };

  const DELIVERABLE_CATEGORIES = new Set(["deliverable", "feature"]);

  const normalizeCategory = (category = "") =>
    String(category).toLowerCase().trim();

  const isDeliverableRequirement = (req) =>
    DELIVERABLE_CATEGORIES.has(normalizeCategory(req?.category));

  const formatCategoryLabel = (category = "") => {
    const clean = normalizeCategory(category);
    return clean ? clean.replaceAll("_", " ") : "";
  };

  const renderStatusIcon = (status) => {
    if (status === "confirmed") return <CheckCircle2 size={12}/>;
    if (status === "missing") return <AlertCircle size={12}/>;
    return <CircleHelp size={12}/>;
  };

  const copySection = async (key, content) => {
    if (!content) return;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok) {
      try {
        const helper = document.createElement("textarea");
        helper.value = content;
        helper.setAttribute("readonly", "");
        helper.style.position = "fixed";
        helper.style.opacity = "0";
        document.body.appendChild(helper);
        helper.select();
        ok = document.execCommand("copy");
        document.body.removeChild(helper);
      } catch {
        ok = false;
      }
    }

    setCopiedKey(ok ? key : `${key}-error`);
    setTimeout(
      () => setCopiedKey(prev => (prev === key || prev === `${key}-error` ? "" : prev)),
      1800
    );
  };

  const copyBrief = (key = "brief") => {
    const items = Array.isArray(result?.draft_brief) ? result.draft_brief : [];
    if (items.length === 0) return;
    const content = items
      .map(item => `${item.label ?? "Field"}: ${String(item.value ?? "")}`)
      .join("\n");
    copySection(key, content);
  };

  const getDeliverableKey = (item, origIndex) =>
    item?.id != null && item.id !== "" ? String(item.id) : `check-${origIndex}`;

  const getChecklistView = (data) => {
    const rawList = Array.isArray(data?.checklist) ? data.checklist : [];
    const reqs = Array.isArray(data?.requirements) ? data.requirements : [];
    const reqMap = new Map();
    reqs.forEach(r => {
      if (r) reqMap.set(String(r.id), normalizeStatus(r.status));
    });

    const visible = [];
    let excludedCount = 0;

    rawList.forEach((item, origIndex) => {
      if (!item) return;
      // Hide any backend item explicitly marked unclear/missing/non-confirmed
      if (item.status !== undefined && item.status !== null && String(item.status).trim() !== "") {
        if (normalizeStatus(item.status) !== "confirmed") {
          excludedCount += 1;
          return;
        }
      }
      // Hide items linked to a requirement that was deleted or reclassified away from confirmed
      if (
        item.requirement_id !== undefined &&
        item.requirement_id !== null &&
        String(item.requirement_id).trim() !== ""
      ) {
        if (reqMap.get(String(item.requirement_id)) !== "confirmed") {
          excludedCount += 1;
          return;
        }
      }
      visible.push({
        item,
        origIndex,
        key: getDeliverableKey(item, origIndex),
      });
    });

    return { visible, excludedCount };
  };

  const copyDeliverables = () => {
    const { visible } = getChecklistView(result);
    if (visible.length === 0) return;
    const done = visible.filter(x => Boolean(x.item.checked)).length;
    const header = `Confirmed Deliverables (${done}/${visible.length} completed):`;
    const lines = visible.map(({ item }) => {
      const mark = item.checked ? "[x]" : "[ ]";
      const tags = [
        item.reviewed ? "Reviewed" : "",
        item.isUserAdded || item.source === "user" ? "User-added" : "",
      ].filter(Boolean);
      return `${mark} ${item.text}${tags.length ? ` (${tags.join(", ")})` : ""}`;
    });
    copySection("deliverables", [header, ...lines].join("\n"));
  };

  const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

  const normalizePriority = (priority = "") => {
    const value = String(priority).toLowerCase().trim();
    if (value === "high") return "high";
    if (value === "low") return "low";
    return "medium";
  };

  const getQuestionKey = (q, origIndex) =>
    q?.id != null && q.id !== "" ? String(q.id) : `q-${origIndex}`;

  const getSortedQuestions = (data) => {
    const raw = Array.isArray(data?.questions) ? data.questions : [];
    return raw
      .map((q, origIndex) => ({
        q,
        origIndex,
        key: getQuestionKey(q, origIndex),
        priority: normalizePriority(q?.priority),
      }))
      .filter(entry => entry.q)
      .sort((a, b) => {
        const rankDiff = (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1);
        return rankDiff !== 0 ? rankDiff : a.origIndex - b.origIndex;
      });
  };

  const openAddQuestion = () => {
    setEditingQuestionKey(null);
    setNewQuestionDraft({ question: "", priority: "high" });
    setIsAddingQuestion(true);
  };

  const cancelAddQuestion = () => {
    setIsAddingQuestion(false);
    setNewQuestionDraft({ question: "", priority: "high" });
  };

  const saveNewQuestion = () => {
    const cleanText = newQuestionDraft.question.trim();
    if (!cleanText) return;
    const cleanPriority = normalizePriority(newQuestionDraft.priority);
    setResult(prev => {
      if (!prev) return prev;
      const current = Array.isArray(prev.questions) ? prev.questions : [];
      return {
        ...prev,
        questions: [
          ...current,
          {
            id: `q-user-${Date.now()}`,
            question: cleanText,
            priority: cleanPriority,
            source: "user",
            isUserAdded: true,
            isEdited: false,
          },
        ],
      };
    });
    setIsAddingQuestion(false);
    setNewQuestionDraft({ question: "", priority: "high" });
  };

  const startEditQuestion = (targetKey, q) => {
    setIsAddingQuestion(false);
    setEditingQuestionKey(targetKey);
    setEditQuestionDraft({
      question: q?.question || "",
      priority: normalizePriority(q?.priority),
    });
  };

  const cancelEditQuestion = () => {
    setEditingQuestionKey(null);
    setEditQuestionDraft({ question: "", priority: "medium" });
  };

  const saveEditQuestion = (targetKey) => {
    const cleanText = editQuestionDraft.question.trim();
    if (!cleanText) return;
    const cleanPriority = normalizePriority(editQuestionDraft.priority);
    setResult(prev => {
      if (!prev || !Array.isArray(prev.questions)) return prev;
      return {
        ...prev,
        questions: prev.questions.map((item, idx) => {
          if (getQuestionKey(item, idx) !== targetKey) return item;
          const isManual = Boolean(item?.isUserAdded || item?.source === "user");
          return {
            ...item,
            question: cleanText,
            priority: cleanPriority,
            isEdited: isManual ? false : true,
          };
        }),
      };
    });
    setEditingQuestionKey(null);
    setEditQuestionDraft({ question: "", priority: "medium" });
  };

  const deleteQuestion = (targetKey) => {
    setResult(prev => {
      if (!prev || !Array.isArray(prev.questions)) return prev;
      return {
        ...prev,
        questions: prev.questions.filter(
          (item, idx) => getQuestionKey(item, idx) !== targetKey
        ),
      };
    });
    if (editingQuestionKey === targetKey) {
      setEditingQuestionKey(null);
      setEditQuestionDraft({ question: "", priority: "medium" });
    }
  };

  const copyQuestions = () => {
    const sorted = getSortedQuestions(result);
    if (sorted.length === 0) return;
    const content = sorted
      .map(({ q, priority }, i) => {
        const tags = [
          priority.toUpperCase(),
          q.isUserAdded || q.source === "user" ? "User-added" : "",
        ].filter(Boolean);
        return `${i + 1}. [${tags.join(" · ")}] ${String(q.question ?? "").trim()}`;
      })
      .join("\n");
    copySection("questions", content);
  };

  const copyCompleteReport = () => {
    if (!result) return;
    const reqs = Array.isArray(result.requirements) ? result.requirements : [];
    const briefItems = Array.isArray(result.draft_brief) ? result.draft_brief : [];
    const { visible: confirmedChecklist } = getChecklistView(result);
    const sortedQs = getSortedQuestions(result);

    const reqLines = reqs.length
      ? reqs.map((r, i) => {
          const st = normalizeStatus(r.status);
          const isManual = Boolean(r.isUserAdded || r.source === "user");
          const tags = [
            st.toUpperCase(),
            isManual ? "User-added" : r.isEdited ? "Edited" : "",
          ].filter(Boolean);
          const reason = String(r.reason ?? r.detail ?? "").trim() || "No classification reason provided.";
          const sourceLine = isManual
            ? "Source: Manually added by developer (not quoted from client request)"
            : st === "missing"
              ? "Source quote: Not specified (To be confirmed)"
              : String(r.evidence || "").trim()
                ? `Source quote: "${String(r.evidence).trim()}"`
                : "Source quote: Not specified";
          return `${i + 1}. [${tags.join(" · ")}] ${r.title}\n   Reason: ${reason}\n   ${sourceLine}`;
        })
      : ["None"];

    const briefLines = briefItems.length
      ? briefItems.map(item => {
          const st = normalizeStatus(item.status);
          const label = st === "confirmed" ? "Confirmed" : st === "missing" ? "Missing" : "To be confirmed";
          return `- ${item.label ?? "Field"}: ${String(item.value ?? "")} (${label})`;
        })
      : ["None"];

    const doneCount = confirmedChecklist.filter(({ item }) => Boolean(item.checked)).length;
    const checklistLines = confirmedChecklist.length
      ? confirmedChecklist.map(({ item }) => {
          const mark = item.checked ? "[x]" : "[ ]";
          const tags = [
            item.reviewed ? "Reviewed" : "",
            item.isUserAdded || item.source === "user" ? "User-added" : "",
          ].filter(Boolean);
          return `${mark} ${item.text}${tags.length ? ` (${tags.join(", ")})` : ""}`;
        })
      : ["None"];

    const questionLines = sortedQs.length
      ? sortedQs.map(({ q, priority }, i) => {
          const tags = [
            priority.toUpperCase(),
            q.isUserAdded || q.source === "user" ? "User-added" : "",
          ].filter(Boolean);
          return `${i + 1}. [${tags.join(" · ")}] ${String(q.question ?? "").trim()}`;
        })
      : ["None"];

    const report = [
      "BRIEFREADY — COMPLETE PROJECT REQUIREMENT REPORT",
      ...(result?.project_type ? [`Project Type: ${projectTypeLabel}`] : []),
      `Summary: ${confirmedCount} Confirmed | ${unclearCount} Unclear | ${missingCount} Missing`,
      "",
      "1. ORIGINAL CLIENT REQUEST",
      originalRequestText,
      "",
      "2. REQUIREMENT ANALYSIS",
      ...reqLines,
      "",
      "3. PROJECT BRIEF",
      ...briefLines,
      "",
      `4. CONFIRMED DELIVERABLES (${doneCount}/${confirmedChecklist.length} completed)`,
      ...checklistLines,
      "",
      "5. QUESTIONS FOR THE CLIENT",
      ...questionLines,
    ].join("\n");

    copySection("report", report);
  };

  const startEditReq = (req) => {
    const status = normalizeStatus(req.status);
    setIsAddingReq(false);
    setEditingReqId(req.id);
    setEditDraft({
      title: req.title || "",
      status,
      category: normalizeCategory(req.category) || "other",
      reason: req.reason ?? req.detail ?? "",
    });
  };

  const cancelEditReq = () => {
    setEditingReqId(null);
  };

  const saveEditReq = (id) => {
    if (!editDraft.title.trim()) return;
    const cleanStatus = normalizeStatus(editDraft.status);
    const cleanCategory = normalizeCategory(editDraft.category) || "other";
    const cleanReason = editDraft.reason.trim();

    setResult(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        requirements: (prev.requirements || []).map(item => {
          if (item.id !== id) return item;
          return {
            ...item,
            title: editDraft.title.trim(),
            status: cleanStatus,
            category: cleanCategory,
            // Preserve original backend quote untouched; never allow fabricated edits
            evidence: item.isUserAdded ? "" : item.evidence,
            detail: cleanReason,
            reason: cleanReason,
            isEdited: item.isUserAdded ? false : true,
          };
        }),
      };
    });
    setEditingReqId(null);
  };

  const deleteReq = (id) => {
    setResult(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        requirements: (prev.requirements || []).filter(item => item.id !== id),
      };
    });
    if (editingReqId === id) setEditingReqId(null);
  };

  const openAddReq = () => {
    setEditingReqId(null);
    setNewReqDraft({ title: "", status: "unclear", category: "feature", reason: "" });
    setIsAddingReq(true);
  };

  const cancelAddReq = () => {
    setIsAddingReq(false);
    setNewReqDraft({ title: "", status: "unclear", category: "feature", reason: "" });
  };

  const saveNewReq = () => {
    if (!newReqDraft.title.trim()) return;
    const cleanStatus = normalizeStatus(newReqDraft.status);
    const cleanCategory = normalizeCategory(newReqDraft.category) || "other";
    const cleanReason = newReqDraft.reason.trim();
    const newItem = {
      id: `user-${Date.now()}`,
      title: newReqDraft.title.trim(),
      status: cleanStatus,
      category: cleanCategory,
      evidence: "",
      detail: cleanReason,
      reason: cleanReason,
      source: "user",
      isUserAdded: true,
      isEdited: false,
    };

    setResult(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        requirements: [...(prev.requirements || []), newItem],
      };
    });
    setIsAddingReq(false);
    setNewReqDraft({ title: "", status: "unclear", category: "feature", reason: "" });
  };

  const updateBriefField = (index, value) => {
    setResult(prev => {
      if (!prev || !Array.isArray(prev.draft_brief)) return prev;
      return {
        ...prev,
        draft_brief: prev.draft_brief.map((item, i) =>
          i === index ? { ...item, value } : item
        ),
      };
    });
  };

  const toggleDeliverable = (targetKey) => {
    setResult(prev => {
      if (!prev || !Array.isArray(prev.checklist)) return prev;
      return {
        ...prev,
        checklist: prev.checklist.map((item, idx) =>
          getDeliverableKey(item, idx) === targetKey
            ? { ...item, checked: !item.checked }
            : item
        ),
      };
    });
  };

  const toggleDeliverableReviewed = (targetKey) => {
    setResult(prev => {
      if (!prev || !Array.isArray(prev.checklist)) return prev;
      return {
        ...prev,
        checklist: prev.checklist.map((item, idx) =>
          getDeliverableKey(item, idx) === targetKey
            ? { ...item, reviewed: !item.reviewed }
            : item
        ),
      };
    });
  };

  const openAddDeliverable = () => {
    setEditingDeliverableKey(null);
    setNewDeliverableText("");
    setIsAddingDeliverable(true);
  };

  const cancelAddDeliverable = () => {
    setIsAddingDeliverable(false);
    setNewDeliverableText("");
  };

  const saveNewDeliverable = () => {
    const cleanText = newDeliverableText.trim();
    if (!cleanText) return;
    setResult(prev => {
      if (!prev) return prev;
      const current = Array.isArray(prev.checklist) ? prev.checklist : [];
      return {
        ...prev,
        checklist: [
          ...current,
          {
            id: `del-user-${Date.now()}`,
            text: cleanText,
            checked: false,
            reviewed: false,
            status: "confirmed",
            source: "user",
            isUserAdded: true,
            isEdited: false,
          },
        ],
      };
    });
    setIsAddingDeliverable(false);
    setNewDeliverableText("");
  };

  const startEditDeliverable = (targetKey, text) => {
    setIsAddingDeliverable(false);
    setEditingDeliverableKey(targetKey);
    setEditDeliverableText(text || "");
  };

  const cancelEditDeliverable = () => {
    setEditingDeliverableKey(null);
    setEditDeliverableText("");
  };

  const saveEditDeliverable = (targetKey) => {
    const cleanText = editDeliverableText.trim();
    if (!cleanText) return;
    setResult(prev => {
      if (!prev || !Array.isArray(prev.checklist)) return prev;
      return {
        ...prev,
        checklist: prev.checklist.map((item, idx) => {
          if (getDeliverableKey(item, idx) !== targetKey) return item;
          const isManual = Boolean(item.isUserAdded || item.source === "user");
          return {
            ...item,
            text: cleanText,
            isEdited: isManual ? false : true,
          };
        }),
      };
    });
    setEditingDeliverableKey(null);
    setEditDeliverableText("");
  };

  const deleteDeliverable = (targetKey) => {
    setResult(prev => {
      if (!prev || !Array.isArray(prev.checklist)) return prev;
      return {
        ...prev,
        checklist: prev.checklist.filter(
          (item, idx) => getDeliverableKey(item, idx) !== targetKey
        ),
      };
    });
    if (editingDeliverableKey === targetKey) {
      setEditingDeliverableKey(null);
      setEditDeliverableText("");
    }
  };

  const syncDeliverablesFromRequirements = () => {
    setResult(prev => {
      if (!prev) return prev;
      const reqs = Array.isArray(prev.requirements) ? prev.requirements : [];
      const current = Array.isArray(prev.checklist) ? prev.checklist : [];
      const reqMap = new Map();
      reqs.forEach(r => {
        if (r) reqMap.set(String(r.id), r);
      });

      // Only include confirmed requirements categorised as deliverable or feature
      const confirmedDeliverableReqs = reqs.filter(
        r =>
          r &&
          normalizeStatus(r.status) === "confirmed" &&
          isDeliverableRequirement(r) &&
          String(r.title || "").trim()
      );

      const customItems = current.filter(
        item => item && (item.isUserAdded || item.source === "user")
      );
      const matchedKeys = new Set();

      const synced = confirmedDeliverableReqs.map(req => {
        const titleKey = String(req.title).trim().toLowerCase();
        const existingIdx = current.findIndex((item, idx) => {
          if (!item || item.isUserAdded || item.source === "user") return false;
          const itemKey = getDeliverableKey(item, idx);
          if (matchedKeys.has(itemKey)) return false;
          return (
            (item.requirement_id != null && String(item.requirement_id) === String(req.id)) ||
            String(item.text || "").trim().toLowerCase() === titleKey
          );
        });

        const existing = existingIdx >= 0 ? current[existingIdx] : null;
        if (existing) {
          matchedKeys.add(getDeliverableKey(existing, existingIdx));
        }

        const nextText = existing?.isEdited
          ? existing.text
          : req.isEdited
            ? req.title.trim()
            : existing?.text || req.title.trim();

        return {
          id: existing?.id ?? `sync-${req.id}`,
          requirement_id: req.id,
          text: nextText,
          checked: Boolean(existing?.checked),
          reviewed: Boolean(existing?.reviewed),
          status: "confirmed",
          isUserAdded: false,
          isEdited: Boolean(existing?.isEdited),
        };
      });

      // Preserve edited non-manual items not already matched, unless linked to a deleted/unconfirmed requirement
      const preservedEditedItems = current.filter((item, idx) => {
        if (!item || item.isUserAdded || item.source === "user" || !item.isEdited) {
          return false;
        }
        const itemKey = getDeliverableKey(item, idx);
        if (matchedKeys.has(itemKey)) return false;
        if (
          item.requirement_id !== undefined &&
          item.requirement_id !== null &&
          String(item.requirement_id).trim() !== ""
        ) {
          const linkedReq = reqMap.get(String(item.requirement_id));
          if (!linkedReq || normalizeStatus(linkedReq.status) !== "confirmed") {
            return false;
          }
        }
        return true;
      });

      return {
        ...prev,
        checklist: [...synced, ...preservedEditedItems, ...customItems],
      };
    });
    setEditingDeliverableKey(null);
    setEditDeliverableText("");
  };

  const requirements = result?.requirements || [];
  const confirmedCount = requirements.filter(x => normalizeStatus(x.status) === "confirmed").length;
  const unclearCount = requirements.filter(x => normalizeStatus(x.status) === "unclear").length;
  const missingCount = requirements.filter(x => normalizeStatus(x.status) === "missing").length;

  // Keeps hero preview card populated before the first analysis runs
  const confirmed = result ? confirmedCount : 3;
  const unclear = result ? unclearCount : 2;
  const missing = result ? missingCount : 1;

  const draftBrief = Array.isArray(result?.draft_brief) ? result.draft_brief : [];
  const projectTypeLabel = result?.project_type
    ? String(result.project_type).replaceAll("_", " ")
    : "Not identified";
  const originalRequestText =
    result?.original_request || submittedRequest || "Original request unavailable.";

  return (
    <main>
      {/* Floating minimal top bar matching reference */}
      <header className="site-header" id="home">
        <div className="nav-inner">
          <Brand/>
          <div className="nav-actions">
            <button className="nav-cta" onClick={openWorkspace}>
              ANALYSE NOW
            </button>
            <button
              className="menu-toggle"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label="Toggle navigation menu"
            >
              {menuOpen ? <X size={19}/> : <Menu size={19}/>}
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav className="drawer-menu">
            <button onClick={() => scrollTo("workspace")}>01 · Request Workspace</button>
            <button onClick={() => scrollTo("review")}>02 · Problem &amp; Review</button>
            <button onClick={() => scrollTo("workflow")}>03 · Workflow</button>
            <button onClick={() => scrollTo("roadmap")}>04 · Roadmap</button>
            <a href="mailto:facegalaxy.team@gmail.com">Contact Team</a>
          </nav>
        )}
      </header>

      {/* ============ FULL-VIEWPORT SOLARIN SPHERE HERO ============ */}
      <section className="hero-section">
        <div className="hero-void-bg" aria-hidden="true"/>
        <div className="hero-vignette" aria-hidden="true"/>

        {/* Subtle technical corner-bracket HUD frame */}
        <div className="hud-frame" aria-hidden="true">
          <span className="hud-corner tl"/>
          <span className="hud-corner tr"/>
          <span className="hud-corner bl"/>
          <span className="hud-corner br"/>
        </div>

        {/* Centerpiece real-time 3D Geodesic Sphere + Caustic Ring + Laser Flares */}
        <div className="hero-sphere-stage">
          <SolarinSphere/>
        </div>

        {/* Foreground minimal typography matching SOLARIN composition */}
        <div className="hero-overlay">
          <div className="hero-left">
            <div className="hero-kicker">
              <span className="hero-kicker-dot"/>
              PROJECT CLARITY, BUILT IN
              <span className="hero-kicker-rule"/>
            </div>

            <h1 className="hero-title">
              Turn vague requests into{" "}
              <span className="title-accent">approved briefs.</span>
            </h1>

            <p className="hero-subline">
              Good projects start with clear expectations. Transform incomplete
              client messages into structured requirements, evidence-linked
              reviews and actionable project briefs.
            </p>

            <div className="hero-ctas">
              <button className="hero-btn-primary" onClick={openWorkspace}>
                Analyse a request <ArrowRight size={16}/>
              </button>
              <button className="hero-btn-secondary" onClick={() => scrollTo("workflow")}>
                <FileText size={15}/> Explore the workflow
              </button>
            </div>

            <div className="hero-meta-line">
              <span className="hero-meta-dot"/>
              Team Face_Galaxy <span>/</span> CodeUnited India 2026 <span>/</span> Round 2 MVP
            </div>
          </div>

          <div className="hero-right">
            <div className="hero-preview-wrap" aria-label="BriefReady workspace preview">
              <div className="preview-window">
                <div className="preview-topbar">
                  <div className="preview-dots" aria-hidden="true">
                    <span/>
                    <span/>
                    <span/>
                  </div>
                  <span className="preview-label">BRIEFREADY / WORKSPACE</span>
                  <span className="preview-live">
                    <i/> {result ? "ANALYSIS READY" : "LIVE PREVIEW"}
                  </span>
                </div>

                <div className="preview-crumb">
                  <span>Projects</span>
                  <em>/</em>
                  <span>Restaurant Website</span>
                  <em>/</em>
                  <span>Analysis</span>
                </div>

                <div className="preview-cols">
                  <div className="preview-box">
                    <div className="preview-box-head">
                      <span className="preview-head-icon">
                        <FileText size={14}/>
                      </span>
                      <strong>Client request intake</strong>
                    </div>
                    <div className="preview-text">
                      {result ? originalRequestText : exampleRequest}
                    </div>
                    <div className="preview-box-foot">
                      <span className="preview-ready">
                        <i/> {result ? "Analysis complete" : "Ready for review"}
                      </span>
                      <span>REQUEST #BR-024</span>
                    </div>
                  </div>

                  <div className="preview-box">
                    <div className="preview-box-head">
                      <span className="preview-head-icon">
                        <ShieldCheck size={14}/>
                      </span>
                      <strong>Requirement review</strong>
                    </div>
                    <div className="preview-stat ok">
                      <span><CheckCircle2 size={14}/> Confirmed</span>
                      <strong>{String(confirmed).padStart(2, "0")}</strong>
                    </div>
                    <div className="preview-stat mid">
                      <span><CircleHelp size={14}/> Unclear</span>
                      <strong>{String(unclear).padStart(2, "0")}</strong>
                    </div>
                    <div className="preview-stat miss">
                      <span><AlertCircle size={14}/> Missing</span>
                      <strong>{String(missing).padStart(2, "0")}</strong>
                    </div>
                    <div className="preview-evidence-line">
                      <Check size={13} strokeWidth={2.5}/> Evidence-linked review
                    </div>
                  </div>
                </div>

                <div className="preview-footer-strip"><span>Team Face_Galaxy &middot; Round 2 MVP</span></div>
              </div>

              <div className="floating-clarity-card">
                <span className="clarity-icon">
                  <Zap size={16} strokeWidth={2.2}/>
                </span>
                <div className="clarity-copy">
                  <strong>Scope clarity</strong>
                  <small>Before development begins</small>
                </div>
                <span className="clarity-check">
                  <Check size={13} strokeWidth={2.6}/>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Minimal bottom-right hairline dock bar matching reference */}
        <div className="hero-dock">
          <button className="dock-item" onClick={() => scrollTo("workspace")}>
            <span className="dock-dot"/> MORE
          </button>
          <a className="dock-item" href="mailto:facegalaxy.team@gmail.com">CONTACT</a>
          <button className="dock-icon" onClick={() => scrollTo("workspace")} aria-label="Scroll to workspace">
            <ChevronDown size={14}/>
          </button>
          <button className="dock-icon" onClick={toggleFullscreen} aria-label="Toggle fullscreen">
            <Maximize2 size={12}/>
          </button>
        </div>

        <div className="hero-meta-corner">
          01 &nbsp;FROM REQUEST TO REQUIREMENT
          <span className="hero-marker-rule"/>
        </div>
      </section>

      {/* ============ WORKSPACE / INTAKE ============ */}
      <section className="workspace-section" id="workspace">
        <div className="workspace-inner">
          <div className="workspace-intro">
            <div className="section-kicker">01 · YOUR PROJECT STARTS HERE</div>
            <h2>Make the first conversation count.</h2>
            <p>Paste the client&apos;s original message. BriefReady will organise the information into requirements, a draft brief, a deliverables checklist and questions that need answers.</p>
            <div className="workspace-points">
              <span><CheckCircle2 size={16}/> Keep the original request</span>
              <span><CheckCircle2 size={16}/> Identify unclear information</span>
              <span><CheckCircle2 size={16}/> Prepare an editable brief</span>
            </div>
          </div>
          <div className="intake-card">
            <span className="hud-card-tick tl"/><span className="hud-card-tick tr"/>
            <span className="hud-card-tick bl"/><span className="hud-card-tick br"/>
            <div className="intake-header">
              <div>
                <span className="intake-symbol"><ClipboardList size={18}/></span>
                <div><strong>Client request intake</strong><small>NEW PROJECT / REQUEST ANALYSIS</small></div>
              </div>
              <span className="secure-label"><ShieldCheck size={13}/> PRIVATE</span>
            </div>
            <label htmlFor="request-input">ORIGINAL CLIENT MESSAGE</label>
            <textarea
              ref={inputRef}
              id="request-input"
              value={request}
              disabled={loading}
              onChange={e => {
                setRequest(e.target.value);
                if (error) setError("");
              }}
              placeholder="Paste the client's message here. Include all the details you have received, even if the request is incomplete..."
              maxLength={12000}
            />
            <div className="input-footer">
              <span>{request.length.toLocaleString()} / 12,000 characters</span>
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setRequest(exampleRequest);
                  setError("");
                }}
              >
                Load example <ArrowUpRight size={13}/>
              </button>
            </div>
            {error && (
              <div className="error-message" role="alert">
                <AlertCircle size={15}/>
                <span className="error-message-text">{error}</span>
                {request.trim() && !loading && (
                  <button type="button" className="error-retry-btn" onClick={analyse}>
                    Retry
                  </button>
                )}
              </div>
            )}
            <button
              type="button"
              className="analyse-button"
              onClick={analyse}
              disabled={loading}
              aria-busy={loading}
            >
              {loading ? (
                <>
                  <span className="loading-spinner"/>
                  Analysing request...
                </>
              ) : (
                <>
                  Analyse Request
                  <ArrowRight size={16}/>
                </>
              )}
            </button>
            <div className="intake-footnote"><ShieldCheck size={13}/> Analysis is generated using the connected BriefReady API.</div>
          </div>
        </div>
      </section>

      {/* ============ ANALYSIS RESULTS ============ */}
      {result && (
        <section className="results-section" id="analysis-result">
          <div className="results-heading">
            <div>
              <div className="section-kicker">ANALYSIS COMPLETE · REQUIREMENT REVIEW DASHBOARD</div>
              <h2>Your project, made clearer.</h2>
              {result?.project_type && (<div className="project-type-badge"><span>PROJECT TYPE:</span> <strong>{projectTypeLabel}</strong></div>)}
            </div>
            <div className="results-head-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={draftBrief.length === 0}
                onClick={() => copyBrief("brief-top")}
              >
                <FileText size={15}/>{" "}
                {copiedKey === "brief-top"
                  ? "Copied ✓"
                  : copiedKey === "brief-top-error"
                    ? "Copy failed"
                    : "Copy draft brief"}
              </button>
              <button
                type="button"
                className="primary-report-btn"
                onClick={copyCompleteReport}
              >
                <ClipboardList size={15}/>{" "}
                {copiedKey === "report"
                  ? "Report Copied ✓"
                  : copiedKey === "report-error"
                    ? "Copy failed"
                    : "Copy Complete Report"}
              </button>
            </div>
          </div>

          <div className="result-stats" role="status" aria-live="polite">
            <div className="result-stat stat-card-confirmed">
              <span className="stat-green"/>
              <strong>{confirmedCount}</strong>
              <small>Confirmed</small>
            </div>
            <div className="result-stat stat-card-unclear">
              <span className="stat-amber"/>
              <strong>{unclearCount}</strong>
              <small>Unclear</small>
            </div>
            <div className="result-stat stat-card-missing">
              <span className="stat-red"/>
              <strong>{missingCount}</strong>
              <small>Missing</small>
            </div>
          </div>

          <div className="result-grid">
            {/* 1. Original Client Request (always read-only & unchanged) */}
            <article className="result-card span-full">
              <div className="result-card-head">
                <h3><ClipboardList size={18}/> 1. Original Client Request</h3>
                <span className="readonly-badge">READ-ONLY SOURCE</span>
              </div>
              <div className="original-request-box">{originalRequestText}</div>
            </article>

            {/* 2. Requirement Analysis (with evidence, reason, Add / Edit / Delete) */}
            <article className="result-card span-full">
              <div className="result-card-head">
                <h3><Target size={18}/> 2. Requirement Analysis</h3>
                <button
                  type="button"
                  className="mini-action-btn"
                  onClick={openAddReq}
                  disabled={isAddingReq}
                >
                  <Plus size={14}/> Add requirement
                </button>
              </div>

              {isAddingReq && (
                <div className="req-edit-form req-add-form">
                  <div className="req-add-label">NEW MANUAL REQUIREMENT · USER-ADDED</div>
                  <div className="req-edit-top">
                    <input
                      type="text"
                      value={newReqDraft.title}
                      onChange={e => setNewReqDraft(prev => ({ ...prev, title: e.target.value }))}
                      placeholder="Requirement title"
                      aria-label="New requirement title"
                    />
                    <select
                      value={newReqDraft.status}
                      onChange={e => setNewReqDraft(prev => ({ ...prev, status: e.target.value }))}
                      aria-label="New requirement status"
                    >
                      <option value="confirmed">Confirmed</option>
                      <option value="unclear">Unclear</option>
                      <option value="missing">Missing</option>
                    </select>
                    <select
                      value={newReqDraft.category}
                      onChange={e => setNewReqDraft(prev => ({ ...prev, category: e.target.value }))}
                      aria-label="New requirement category"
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
                    value={newReqDraft.reason}
                    onChange={e => setNewReqDraft(prev => ({ ...prev, reason: e.target.value }))}
                    placeholder="Explanation / classification reason"
                    aria-label="New requirement reason"
                  />

                  <small className="req-manual-note">
                    Labelled as <strong>User-added</strong> — never shown as a quote from the client&apos;s original message.
                  </small>

                  <div className="req-edit-actions">
                    <button
                      type="button"
                      className="mini-save-btn"
                      disabled={!newReqDraft.title.trim()}
                      onClick={saveNewReq}
                    >
                      <Check size={14}/> Save requirement
                    </button>
                    <button
                      type="button"
                      className="mini-action-btn"
                      onClick={cancelAddReq}
                    >
                      <X size={14}/> Cancel
                    </button>
                  </div>
                </div>
              )}

              {requirements.length === 0 && !isAddingReq ? (
                <p className="empty-state">No requirements listed yet. Click &ldquo;Add requirement&rdquo; to add one.</p>
              ) : (
                requirements.map(r => {
                  const status = normalizeStatus(r.status);
                  const reasonText = r.reason ?? r.detail ?? "";
                  const isUserAdded = Boolean(r.isUserAdded || r.source === "user");
                  const hasQuote = !isUserAdded && status !== "missing" && Boolean(String(r.evidence || "").trim());
                  const isEditing = editingReqId === r.id;

                  return (
                    <div className={`requirement-row ${isEditing ? "is-editing" : ""}`} key={r.id}>
                      {isEditing ? (
                        <div className="req-edit-form">
                          <div className="req-edit-top">
                            <input
                              type="text"
                              value={editDraft.title}
                              onChange={e => setEditDraft(prev => ({ ...prev, title: e.target.value }))}
                              placeholder="Requirement title"
                              aria-label="Requirement title"
                            />
                            <select
                              value={editDraft.status}
                              onChange={e => setEditDraft(prev => ({ ...prev, status: e.target.value }))}
                              aria-label="Requirement status"
                            >
                              <option value="confirmed">Confirmed</option>
                              <option value="unclear">Unclear</option>
                              <option value="missing">Missing</option>
                            </select>
                            <select
                              value={editDraft.category}
                              onChange={e => setEditDraft(prev => ({ ...prev, category: e.target.value }))}
                              aria-label="Requirement category"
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

                          {isUserAdded ? (
                            <small className="req-manual-note">
                              User-added item — client quotation is disabled so it is never shown as original client wording.
                            </small>
                          ) : (
                            <div className="req-readonly-quote" aria-label="Original source quotation (read-only)">
                              <span className="req-readonly-quote-label">ORIGINAL SOURCE QUOTE · READ-ONLY</span>
                              <p>
                                {editDraft.status === "missing"
                                  ? "Not specified (To be confirmed)"
                                  : String(r.evidence || "").trim()
                                    ? `“${r.evidence}”`
                                    : "Not specified"}
                              </p>
                            </div>
                          )}

                          <textarea
                            rows={2}
                            value={editDraft.reason}
                            onChange={e => setEditDraft(prev => ({ ...prev, reason: e.target.value }))}
                            placeholder="Explanation / classification reason"
                            aria-label="Classification reason"
                          />

                          <div className="req-edit-actions">
                            <button
                              type="button"
                              className="mini-save-btn"
                              disabled={!editDraft.title.trim()}
                              onClick={() => saveEditReq(r.id)}
                            >
                              <Check size={14}/> Save
                            </button>
                            <button
                              type="button"
                              className="mini-action-btn"
                              onClick={cancelEditReq}
                            >
                              <X size={14}/> Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="req-main">
                            <div className="req-title-line">
                              <strong>{r.title}</strong>
                              <span className={`status-pill ${status}`}>
                                {renderStatusIcon(status)}
                                {status.replace("_", " ")}
                              </span>
                              {r.category && (
                                <span className="category-badge">{formatCategoryLabel(r.category)}</span>
                              )}
                              {isUserAdded && (
                                <span className="source-badge user-added">User-added</span>
                              )}
                              {!isUserAdded && r.isEdited && (
                                <span className="source-badge edited">Edited</span>
                              )}
                            </div>

                            <p className="req-reason">
                              <span>Reason:</span>{" "}
                              {reasonText || "No classification reason provided."}
                            </p>

                            {isUserAdded ? (
                              <small className="req-quote user-added-source">
                                <span>Source:</span> Manually added by developer (not quoted from client request)
                              </small>
                            ) : (
                              <small className={hasQuote ? "req-quote" : "req-quote missing-quote"}>
                                <span>Source quote:</span>{" "}
                                {status === "missing"
                                  ? "Not specified (To be confirmed)"
                                  : hasQuote
                                    ? `“${r.evidence}”`
                                    : "Not specified"}
                              </small>
                            )}
                          </div>

                          <div className="req-actions">
                            <button
                              type="button"
                              className="row-icon-btn"
                              onClick={() => startEditReq(r)}
                              aria-label={`Edit ${r.title}`}
                            >
                              <Pencil size={13}/> Edit
                            </button>
                            <button
                              type="button"
                              className="row-icon-btn delete"
                              onClick={() => deleteReq(r.id)}
                              aria-label={`Delete ${r.title}`}
                            >
                              <Trash2 size={13}/> Delete
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </article>

            {/* 3. Editable Project Brief */}
            <article className="result-card">
              <div className="result-card-head">
                <h3><FileText size={18}/> 3. Editable Project Brief</h3>
                <button
                  type="button"
                  className="mini-action-btn"
                  disabled={draftBrief.length === 0}
                  onClick={() => copyBrief("brief")}
                >
                  <FileText size={13}/>{" "}
                  {copiedKey === "brief"
                    ? "Copied ✓"
                    : copiedKey === "brief-error"
                      ? "Copy failed"
                      : "Copy brief"}
                </button>
              </div>
              {draftBrief.length === 0 ? (
                <p className="empty-state">No brief fields returned.</p>
              ) : (
                draftBrief.map((b, i) => {
                  const status = normalizeStatus(b.status);
                  const fieldId = `brief-field-${i}`;
                  return (
                    <div className="brief-row" key={`${b.label}-${i}`}>
                      <label htmlFor={fieldId}>{b.label}</label>
                      <textarea
                        id={fieldId}
                        rows={2}
                        value={b.value ?? ""}
                        placeholder="To be confirmed"
                        onChange={e => updateBriefField(i, e.target.value)}
                      />
                      <small
                        className={
                          status === "confirmed"
                            ? "brief-ok"
                            : status === "missing"
                              ? "brief-missing"
                              : "brief-tbc"
                        }
                      >
                        {status === "confirmed"
                          ? "Confirmed"
                          : status === "missing"
                            ? "Missing"
                            : "To be confirmed"}
                      </small>
                    </div>
                  );
                })
              )}
            </article>

            {/* 4. Confirmed Deliverables */}
            <article className="result-card">
              {(() => {
                const { visible: confirmedChecklist, excludedCount: excludedDeliverables } =
                  getChecklistView(result);
                const completedCount = confirmedChecklist.filter(x => Boolean(x.item.checked)).length;
                const reviewedCount = confirmedChecklist.filter(x => Boolean(x.item.reviewed)).length;

                return (
                  <>
                    <div className="result-card-head">
                      <h3><ClipboardList size={18}/> 4. Confirmed Deliverables</h3>
                      <div className="deliverable-head-actions">
                        <button
                          type="button"
                          className="mini-action-btn"
                          onClick={syncDeliverablesFromRequirements}
                          title="Rebuild from currently confirmed requirements while keeping manual items"
                        >
                          <Layers3 size={13}/> Sync
                        </button>
                        <button
                          type="button"
                          className="mini-action-btn"
                          onClick={openAddDeliverable}
                          disabled={isAddingDeliverable}
                        >
                          <Plus size={13}/> Add
                        </button>
                        <button
                          type="button"
                          className="mini-action-btn"
                          disabled={confirmedChecklist.length === 0}
                          onClick={copyDeliverables}
                        >
                          <ClipboardList size={13}/>{" "}
                          {copiedKey === "deliverables"
                            ? "Copied ✓"
                            : copiedKey === "deliverables-error"
                              ? "Copy failed"
                              : "Copy Checklist"}
                        </button>
                      </div>
                    </div>

                    <div className="deliverable-meta-bar">
                      <span>{completedCount}/{confirmedChecklist.length} completed</span>
                      <span>{reviewedCount} reviewed</span>
                      {excludedDeliverables > 0 && (
                        <span className="deliverable-excluded">
                          {excludedDeliverables} unresolved hidden
                        </span>
                      )}
                    </div>

                    {isAddingDeliverable && (
                      <div className="deliverable-form">
                        <input
                          type="text"
                          autoFocus
                          value={newDeliverableText}
                          onChange={e => setNewDeliverableText(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === "Enter") saveNewDeliverable();
                            if (e.key === "Escape") cancelAddDeliverable();
                          }}
                          placeholder="Enter a confirmed deliverable..."
                          aria-label="New deliverable item"
                        />
                        <div className="deliverable-form-actions">
                          <button
                            type="button"
                            className="mini-save-btn"
                            disabled={!newDeliverableText.trim()}
                            onClick={saveNewDeliverable}
                          >
                            <Check size={13}/> Save
                          </button>
                          <button
                            type="button"
                            className="mini-action-btn"
                            onClick={cancelAddDeliverable}
                          >
                            <X size={13}/> Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {confirmedChecklist.length === 0 && !isAddingDeliverable ? (
                      <p className="empty-state">
                        No confirmed deliverables yet. Click &ldquo;Sync&rdquo; to pull from confirmed requirements or &ldquo;Add&rdquo; to create one.
                      </p>
                    ) : (
                      confirmedChecklist.map(({ item, key }) => {
                        const isEditing = editingDeliverableKey === key;
                        const isManual = Boolean(item.isUserAdded || item.source === "user");

                        return (
                          <div className="deliverable-row" key={key}>
                            {isEditing ? (
                              <div className="deliverable-form is-inline">
                                <input
                                  type="text"
                                  autoFocus
                                  value={editDeliverableText}
                                  onChange={e => setEditDeliverableText(e.target.value)}
                                  onKeyDown={e => {
                                    if (e.key === "Enter") saveEditDeliverable(key);
                                    if (e.key === "Escape") cancelEditDeliverable();
                                  }}
                                  placeholder="Deliverable text"
                                  aria-label="Edit deliverable item"
                                />
                                <div className="deliverable-form-actions">
                                  <button
                                    type="button"
                                    className="mini-save-btn"
                                    disabled={!editDeliverableText.trim()}
                                    onClick={() => saveEditDeliverable(key)}
                                  >
                                    <Check size={13}/> Save
                                  </button>
                                  <button
                                    type="button"
                                    className="mini-action-btn"
                                    onClick={cancelEditDeliverable}
                                  >
                                    <X size={13}/> Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <label className="deliverable-main">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(item.checked)}
                                    onChange={() => toggleDeliverable(key)}
                                  />
                                  <span className={`deliverable-text ${item.checked ? "is-done" : ""}`}>
                                    {item.text}
                                  </span>
                                </label>

                                <div className="deliverable-controls">
                                  {isManual && (
                                    <span className="deliverable-tag manual">User-added</span>
                                  )}
                                  {!isManual && item.isEdited && (
                                    <span className="deliverable-tag edited">Edited</span>
                                  )}
                                  {item.checked && (
                                    <span className="deliverable-tag done">Completed</span>
                                  )}
                                  <button
                                    type="button"
                                    className={`row-icon-btn ${item.reviewed ? "reviewed-active" : ""}`}
                                    onClick={() => toggleDeliverableReviewed(key)}
                                    aria-pressed={Boolean(item.reviewed)}
                                  >
                                    <ShieldCheck size={12}/>{" "}
                                    {item.reviewed ? "Reviewed" : "Mark reviewed"}
                                  </button>
                                  <button
                                    type="button"
                                    className="row-icon-btn"
                                    onClick={() => startEditDeliverable(key, item.text)}
                                    aria-label={`Edit ${item.text}`}
                                  >
                                    <Pencil size={12}/> Edit
                                  </button>
                                  <button
                                    type="button"
                                    className="row-icon-btn delete"
                                    onClick={() => deleteDeliverable(key)}
                                    aria-label={`Delete ${item.text}`}
                                  >
                                    <Trash2 size={12}/> Delete
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })
                    )}
                  </>
                );
              })()}
            </article>

            {/* 5. Questions for the Client */}
            <article className="result-card span-full">
              {(() => {
                const sortedQuestions = getSortedQuestions(result);
                const highCount = sortedQuestions.filter(x => x.priority === "high").length;
                const mediumCount = sortedQuestions.filter(x => x.priority === "medium").length;
                const lowCount = sortedQuestions.filter(x => x.priority === "low").length;

                return (
                  <>
                    <div className="result-card-head">
                      <h3><CircleHelp size={18}/> 5. Questions for the Client</h3>
                      <div className="question-head-actions">
                        <button
                          type="button"
                          className="mini-action-btn"
                          onClick={openAddQuestion}
                          disabled={isAddingQuestion}
                        >
                          <Plus size={13}/> Add question
                        </button>
                        <button
                          type="button"
                          className="mini-action-btn"
                          disabled={sortedQuestions.length === 0}
                          onClick={copyQuestions}
                        >
                          <CircleHelp size={13}/>{" "}
                          {copiedKey === "questions"
                            ? "Copied ✓"
                            : copiedKey === "questions-error"
                              ? "Copy failed"
                              : "Copy Questions"}
                        </button>
                      </div>
                    </div>

                    <div className="question-meta-bar">
                      <span>{sortedQuestions.length} total</span>
                      <span className="q-meta-high">{highCount} high</span>
                      <span className="q-meta-medium">{mediumCount} medium</span>
                      <span className="q-meta-low">{lowCount} low</span>
                    </div>

                    {isAddingQuestion && (
                      <div className="question-form">
                        <div className="question-form-top">
                          <span className="question-form-label">NEW QUESTION · USER-ADDED</span>
                          <select
                            value={newQuestionDraft.priority}
                            onChange={e => setNewQuestionDraft(prev => ({ ...prev, priority: e.target.value }))}
                            aria-label="New question priority"
                          >
                            <option value="high">High priority</option>
                            <option value="medium">Medium priority</option>
                            <option value="low">Low priority</option>
                          </select>
                        </div>
                        <textarea
                          rows={2}
                          autoFocus
                          value={newQuestionDraft.question}
                          onChange={e => setNewQuestionDraft(prev => ({ ...prev, question: e.target.value }))}
                          onKeyDown={e => {
                            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") saveNewQuestion();
                            if (e.key === "Escape") cancelAddQuestion();
                          }}
                          placeholder="Write a clarification question for the client..."
                          aria-label="New clarification question"
                        />
                        <div className="question-form-actions">
                          <button
                            type="button"
                            className="mini-save-btn"
                            disabled={!newQuestionDraft.question.trim()}
                            onClick={saveNewQuestion}
                          >
                            <Check size={13}/> Save question
                          </button>
                          <button
                            type="button"
                            className="mini-action-btn"
                            onClick={cancelAddQuestion}
                          >
                            <X size={13}/> Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {sortedQuestions.length === 0 && !isAddingQuestion ? (
                      <p className="empty-state">No clarification questions generated. Click &ldquo;Add question&rdquo; to add one.</p>
                    ) : (
                      sortedQuestions.map(({ q, key, priority }, idx) => {
                        const isEditing = editingQuestionKey === key;
                        const isManual = Boolean(q.isUserAdded || q.source === "user");

                        return (
                          <div className="question-row" key={key}>
                            {isEditing ? (
                              <div className="question-form is-inline">
                                <div className="question-form-top">
                                  <span className="question-form-label">EDIT QUESTION #{idx + 1}</span>
                                  <select
                                    value={editQuestionDraft.priority}
                                    onChange={e => setEditQuestionDraft(prev => ({ ...prev, priority: e.target.value }))}
                                    aria-label="Edit question priority"
                                  >
                                    <option value="high">High priority</option>
                                    <option value="medium">Medium priority</option>
                                    <option value="low">Low priority</option>
                                  </select>
                                </div>
                                <textarea
                                  rows={2}
                                  autoFocus
                                  value={editQuestionDraft.question}
                                  onChange={e => setEditQuestionDraft(prev => ({ ...prev, question: e.target.value }))}
                                  onKeyDown={e => {
                                    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") saveEditQuestion(key);
                                    if (e.key === "Escape") cancelEditQuestion();
                                  }}
                                  placeholder="Clarification question text"
                                  aria-label="Edit clarification question"
                                />
                                <div className="question-form-actions">
                                  <button
                                    type="button"
                                    className="mini-save-btn"
                                    disabled={!editQuestionDraft.question.trim()}
                                    onClick={() => saveEditQuestion(key)}
                                  >
                                    <Check size={13}/> Save
                                  </button>
                                  <button
                                    type="button"
                                    className="mini-action-btn"
                                    onClick={cancelEditQuestion}
                                  >
                                    <X size={13}/> Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="question-main">
                                  <span className="question-index">{idx + 1}.</span>
                                  <span className={`priority ${priority}`}>{priority}</span>
                                  <div className="question-body">
                                    <p>{q.question}</p>
                                    <div className="question-tags">
                                      {isManual && (
                                        <span className="question-tag manual">User-added</span>
                                      )}
                                      {!isManual && q.isEdited && (
                                        <span className="question-tag edited">Edited</span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="question-actions">
                                  <button
                                    type="button"
                                    className="row-icon-btn"
                                    onClick={() => startEditQuestion(key, q)}
                                    aria-label={`Edit question ${idx + 1}`}
                                  >
                                    <Pencil size={12}/> Edit
                                  </button>
                                  <button
                                    type="button"
                                    className="row-icon-btn delete"
                                    onClick={() => deleteQuestion(key)}
                                    aria-label={`Delete question ${idx + 1}`}
                                  >
                                    <Trash2 size={12}/> Delete
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })
                    )}
                  </>
                );
              })()}
            </article>
          </div>
        </section>
      )}

      {/* ============ PROBLEM COMPARISON ============ */}
      <section className="problem-section" id="review">
        <div className="section-heading">
          <div className="section-kicker">02 · THE PROBLEM WE ADDRESS</div>
          <h2>One request. Two different interpretations.</h2>
          <p>When expectations are not documented, clients and developers can walk away with completely different ideas of the same project.</p>
        </div>
        <div className="comparison-grid">
          <article className="comparison-card client-card">
            <span className="hud-card-tick tl"/><span className="hud-card-tick br"/>
            <div className="comparison-top"><span className="comparison-icon"><Target size={18}/></span><span>01 / CLIENT EXPECTATION</span></div>
            <h3>What the client expects</h3>
            <ul>
              <li><Check size={15}/> An eight-page website</li>
              <li><Check size={15}/> Online payments</li>
              <li><Check size={15}/> Doorstep delivery</li>
              <li><Check size={15}/> Launch this week</li>
            </ul>
          </article>
          <div className="versus">VS</div>
          <article className="comparison-card developer-card">
            <span className="hud-card-tick tl"/><span className="hud-card-tick br"/>
            <div className="comparison-top"><span className="comparison-icon"><Layers3 size={18}/></span><span>02 / DEVELOPER ASSUMPTION</span></div>
            <h3>What the developer assumes</h3>
            <ul>
              <li><span className="assumption-dot"/> A three-page website</li>
              <li><span className="assumption-dot"/> Basic order form</li>
              <li><span className="assumption-dot"/> Customer pickup</li>
              <li><span className="assumption-dot"/> Launch in two weeks</li>
            </ul>
          </article>
        </div>
        <div className="problem-conclusion"><ShieldCheck size={18}/> BriefReady identifies these gaps before development begins.</div>
      </section>

      {/* ============ WORKFLOW ============ */}
      <section className="workflow-section" id="workflow">
        <div className="section-heading">
          <div className="section-kicker">03 · A CLEARER WAY TO BEGIN</div>
          <h2>From an unclear message to a clear plan.</h2>
          <p>Four practical stages help turn an informal conversation into something a project team can work with.</p>
        </div>
        <div className="workflow-grid">
          <article className="workflow-card"><span className="step-number">01</span><div className="workflow-icon"><FileText/></div><h3>Capture</h3><p>Bring the original client request into one place without losing its context.</p><span className="step-caption">INPUT / ORIGINAL MESSAGE</span></article>
          <article className="workflow-card"><span className="step-number">02</span><div className="workflow-icon"><Sparkles/></div><h3>Analyse</h3><p>Classify requirements and identify confirmed, unclear and missing details.</p><span className="step-caption">PROCESS / REQUIREMENT REVIEW</span></article>
          <article className="workflow-card"><span className="step-number">03</span><div className="workflow-icon"><ShieldCheck/></div><h3>Validate</h3><p>Keep supporting evidence visible and prepare focused client questions.</p><span className="step-caption">REVIEW / EVIDENCE &amp; GAPS</span></article>
          <article className="workflow-card"><span className="step-number">04</span><div className="workflow-icon"><ClipboardList/></div><h3>Prepare</h3><p>Create an editable brief and a checklist of the expected deliverables.</p><span className="step-caption">OUTPUT / PROJECT BRIEF</span></article>
        </div>
      </section>

      {/* ============ ROADMAP ============ */}
      <section className="roadmap-section" id="roadmap">
        <div className="roadmap-inner">
          <div>
            <div className="section-kicker">04 · BUILT WITH PURPOSE</div>
            <h2>Clarity before commitment.</h2>
            <p>BriefReady focuses on the most important step before development: making sure everyone understands what needs to be built.</p>
            <button className="primary-button" onClick={openWorkspace}>Try the workspace <ArrowRight size={16}/></button>
          </div>
          <div className="roadmap-list">
            <div className="roadmap-item active"><span>01</span><div><strong>Request intake</strong><small>Capture the original client message</small></div><span className="roadmap-state">MVP</span></div>
            <div className="roadmap-item active"><span>02</span><div><strong>Requirement analysis</strong><small>Classify and identify information gaps</small></div><span className="roadmap-state">MVP</span></div>
            <div className="roadmap-item active"><span>03</span><div><strong>Editable project brief</strong><small>Prepare scope and deliverables</small></div><span className="roadmap-state">MVP</span></div>
            <div className="roadmap-item future"><span>04</span><div><strong>Team collaboration</strong><small>Further workflow improvements</small></div><span className="roadmap-state">FUTURE</span></div>
          </div>
        </div>
      </section>

      <footer className="site-footer">
        <div className="footer-top">
          <Brand/>
          <span>Better project beginnings start with better briefs.</span>
          <button onClick={openWorkspace}>Open workspace <ArrowUpRight size={14}/></button>
        </div>
        <div className="footer-bottom">
          <span>© 2026 BriefReady · Team Face_Galaxy</span>
          <span>CodeUnited India · Round 2 MVP</span>
          <a href="#home">BACK TO TOP ↑</a>
        </div>
      </footer>
    </main>
  );
}

export default App;
