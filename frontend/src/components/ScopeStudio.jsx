import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  List,
  Lock,
  MessageSquare,
  Palette,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Send,
  Share2,
  Trash2,
  Type,
  Unlock,
  UploadCloud,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_REQ_CATEGORIES,
  DELIVERABLE_CATEGORIES,
  LIMITS,
  PRIORITY_META,
  STATUS_META,
  buildChecklistText,
  buildDraftBriefText,
  buildMarkdownBrief,
  buildQuestionsText,
  buildReportPayload,
  buildTranscriptSegments,
  createId,
  isSafeUrl,
  isValidHex,
  normalizeIncomingReport,
  nowTimeLabel,
} from '../utils/scopeStudioUtils';
import {
  fetchProject,
  serializeReportFromApp,
  updateProject,
} from '../services/portalApi';
import {
  broadcastProjectSync,
  loadAttributionMap,
  recordAttribution,
  recordChangeComment,
  subscribeCollabSync,
} from '../utils/collabAttribution';
import PrivateImage from './interactive/PrivateImage';
import './ScopeStudio.css';

function LayoutWireframe({ id }) {
  if (id === 'editorial') {
    return (
      <svg viewBox="0 0 120 68" className="ss-wireframe" aria-hidden="true">
        <rect x="8" y="8" width="104" height="10" rx="2" fill="rgba(255,203,154,0.28)" />
        <rect x="8" y="24" width="32" height="36" rx="2" fill="rgba(62,240,198,0.16)" stroke="rgba(62,240,198,0.4)" strokeWidth="0.8" />
        <rect x="44" y="24" width="32" height="36" rx="2" fill="rgba(209,232,226,0.08)" />
        <rect x="80" y="24" width="32" height="36" rx="2" fill="rgba(209,232,226,0.08)" />
      </svg>
    );
  }
  if (id === 'feed') {
    return (
      <svg viewBox="0 0 120 68" className="ss-wireframe" aria-hidden="true">
        <rect x="8" y="8" width="104" height="26" rx="2" fill="rgba(62,240,198,0.18)" stroke="rgba(62,240,198,0.38)" strokeWidth="0.8" />
        <rect x="8" y="39" width="66" height="8" rx="1.5" fill="rgba(255,203,154,0.35)" />
        <rect x="8" y="51" width="104" height="9" rx="2" fill="rgba(209,232,226,0.08)" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 68" className="ss-wireframe" aria-hidden="true">
      <rect x="8" y="8" width="46" height="52" rx="2" fill="rgba(255,203,154,0.2)" stroke="rgba(255,203,154,0.45)" strokeWidth="0.8" />
      <rect x="60" y="10" width="52" height="8" rx="1.5" fill="rgba(238,247,245,0.3)" />
      <rect x="60" y="24" width="44" height="6" rx="1.5" fill="rgba(209,232,226,0.14)" />
      <rect x="60" y="36" width="32" height="10" rx="2" fill="rgba(62,240,198,0.25)" />
    </svg>
  );
}

const FONT_OPTIONS = [
  'Space Grotesk',
  'DM Sans',
  'IBM Plex Mono',
  'Playfair Display',
  'Georgia',
];

function buildEvidenceQuotes(req) {
  if (!req) return [];
  const quotes = [];
  if (Array.isArray(req.evidenceList)) {
    req.evidenceList.forEach((item, idx) => {
      if (typeof item === 'string' && item.trim()) {
        quotes.push({ id: `ev-${idx}`, label: `Excerpt ${idx + 1}`, quote: item.trim() });
      } else if (item && (item.quote || item.text)) {
        quotes.push({
          id: item.id || `ev-${idx}`,
          label: item.label || item.source || `Excerpt ${idx + 1}`,
          quote: String(item.quote || item.text).trim(),
        });
      }
    });
  }
  if (quotes.length === 0 && req.evidence) {
    quotes.push({
      id: `${req.id}-primary`,
      label: req.isVerbatimEvidence ? 'Verbatim Match' : 'Client Quote',
      quote: String(req.evidence).trim(),
    });
  }
  return quotes;
}

function renderHighlightedSource(sourceText, quote) {
  if (!sourceText) return 'No original client request text provided.';
  const needle = String(quote || '').trim();
  if (!needle) return sourceText;

  const lowerSrc = sourceText.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  const idx = lowerSrc.indexOf(lowerNeedle);
  if (idx === -1) return sourceText;

  return (
    <>
      {sourceText.slice(0, idx)}
      <mark className="ss-evidence-mark">{sourceText.slice(idx, idx + needle.length)}</mark>
      {sourceText.slice(idx + needle.length)}
    </>
  );
}

export default function ScopeStudio({
  report,
  linkedProject = null,
  onReportChange,
  onOpenShareModal,
  onBackToIntake,
  onInspirationImagesChange = () => {},
  deliverableCategories = DELIVERABLE_CATEGORIES,
}) {
  const initialData = useMemo(() => normalizeIncomingReport(report), [report]);
  const lastEmittedRef = useRef(null);
  const baseReportRef = useRef(report);
  const dirtyRef = useRef(false);
  const printTimerRef = useRef(null);

  // Navigation
  const [lens, setLens] = useState('studio');
  const [studioTab, setStudioTab] = useState('map');
  const [mapMode, setMapMode] = useState('orbit');

  // Core editable workspace state
  const [title, setTitle] = useState(initialData.title);
  const [originalRequest, setOriginalRequest] = useState(initialData.originalRequest);
  const [projectType, setProjectType] = useState(initialData.projectType);
  const [briefFormat, setBriefFormat] = useState(initialData.briefFormat);
  const [requirements, setRequirements] = useState(initialData.requirements);
  const [briefBlocks, setBriefBlocks] = useState(initialData.briefBlocks);
  const [deliverables, setDeliverables] = useState(initialData.deliverables);
  const [questions, setQuestions] = useState(initialData.questions);
  const [controls, setControls] = useState(initialData.controls || {});
  const [polls, setPolls] = useState(initialData.polls);
  const [references, setReferences] = useState(initialData.references);
  const [linkedRevision, setLinkedRevision] = useState(null);
  const [linkedLocked, setLinkedLocked] = useState(false);
  const [linkedCanEdit, setLinkedCanEdit] = useState(true);
  const [itemAttr, setItemAttr] = useState(() =>
    loadAttributionMap(linkedProject?.projectId || 'studio')
  );
  const linkedRevRef = useRef(null);
  const linkedSyncTimerRef = useRef(null);
  // Inspiration Board image upload
  const [uploadedInspirationImages, setUploadedInspirationImages] = useState([]);
  useEffect(() => {
    onInspirationImagesChange(uploadedInspirationImages);
  }, [uploadedInspirationImages, onInspirationImagesChange]);
  const [inspirationUploadError, setInspirationUploadError] = useState("");

  const [activity, setActivity] = useState(() => [
    {
      id: createId('act'),
      actor: 'DEV',
      text: `Analysis loaded — ${initialData.requirements.length} requirements extracted`,
      time: nowTimeLabel(),
    },
  ]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Preview approval flags (client-side preview only; real locking lives in ProjectDashboard)
  const [devApproved, setDevApproved] = useState(false);
  const [clientApproved, setClientApproved] = useState(false);
  const [clientSuggestion, setClientSuggestion] = useState('');

  // Selection, filters, collapsible cards, evidence drawer & inline editors
  const [editingTitle, setEditingTitle] = useState(false);
  const titleBeforeEditRef = useRef(initialData.title);
  const answerBeforeEditRef = useRef({});
  const [selectedReqId, setSelectedReqId] = useState(() => {
    const conflict = initialData.requirements.find((r) => r.contradictionWith);
    return conflict?.id || initialData.requirements[0]?.id || null;
  });
  const [reqFilter, setReqFilter] = useState('all');
  const [matrixSearch, setMatrixSearch] = useState('');
  const [expandedMatrixIds, setExpandedMatrixIds] = useState(() => new Set());
  const [evidenceReqId, setEvidenceReqId] = useState(null);
  const [evidenceQuoteIdx, setEvidenceQuoteIdx] = useState(0);
  const [editingReqInline, setEditingReqInline] = useState(false);
  const [showAddReq, setShowAddReq] = useState(false);
  const [showHiddenDel, setShowHiddenDel] = useState(false);
  const [editingQId, setEditingQId] = useState(null);
  const [editingDelId, setEditingDelId] = useState(null);
  const [showActivity, setShowActivity] = useState(false);
  const [toasts, setToasts] = useState([]);

  // Forms
  const [newReqTitle, setNewReqTitle] = useState('');
  const [newReqCategory, setNewReqCategory] = useState('feature');
  const [newReqStatus, setNewReqStatus] = useState('confirmed');
  const [newReqDetail, setNewReqDetail] = useState('');
  const [newDelText, setNewDelText] = useState('');
  const [newQText, setNewQText] = useState('');
  const [newQPriority, setNewQPriority] = useState('medium');
  const [newPollQ, setNewPollQ] = useState('');
  const [newPollOpts, setNewPollOpts] = useState('Option A, Option B, Option C');
  const [newColorHex, setNewColorHex] = useState('#3EF0C6');
  const [newColorLabel, setNewColorLabel] = useState('');
  const [newFontName, setNewFontName] = useState('Space Grotesk');
  const [newUrlLabel, setNewUrlLabel] = useState('');
  const [newUrlVal, setNewUrlVal] = useState('');

  const toastTimersRef = useRef(new Map());
  const pushToast = useCallback((msg, tone = 'ok') => {
    const id = createId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, msg, tone }]);
    const timer = window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      toastTimersRef.current.delete(id);
    }, 3200);
    toastTimersRef.current.set(id, timer);
  }, []);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
      if (printTimerRef.current) window.clearTimeout(printTimerRef.current);
    };
  }, []);

  // Scope @media print rules strictly to Final Brief lens
  useEffect(() => {
    if (lens === 'final') {
      document.body.classList.add('ss-print-active');
    } else {
      document.body.classList.remove('ss-print-active');
    }
    return () => document.body.classList.remove('ss-print-active');
  }, [lens]);

  // Reset internal workspace state only when parent passes a genuinely new analysis report
  useEffect(() => {
    if (!report || report === lastEmittedRef.current || report === baseReportRef.current) return;
    baseReportRef.current = report;
    dirtyRef.current = false;

    const fresh = normalizeIncomingReport(report);
    setTitle(fresh.title);
    setOriginalRequest(fresh.originalRequest);
    setProjectType(fresh.projectType);
    setBriefFormat(fresh.briefFormat);
    setRequirements(fresh.requirements);
    setBriefBlocks(fresh.briefBlocks);
    setDeliverables(fresh.deliverables);
    setQuestions(fresh.questions);
    setControls(fresh.controls || {});
    setPolls(fresh.polls);
    setReferences(fresh.references);
    setDevApproved(false);
    setClientApproved(false);
    setLinkedRevision(null);
    setLinkedLocked(false);
    setLinkedCanEdit(true);
    linkedRevRef.current = null;
    const conflict = fresh.requirements.find((r) => r.contradictionWith);
    setSelectedReqId(conflict?.id || fresh.requirements[0]?.id || null);
    setExpandedMatrixIds(new Set());
    setEvidenceReqId(null);
    setShowAddReq(false);
    setEditingReqInline(false);
    setEditingQId(null);
    setEditingDelId(null);
  }, [report]);

  const applyLinkedProjectView = useCallback((serverProject) => {
    if (!serverProject?.content) return;
    const c = serverProject.content;
    const merged = normalizeIncomingReport({
      title: c.title,
      original_request: c.report?.original_request,
      requirements: c.report?.requirements,
      draft_brief: c.report?.draft_brief,
      deliverables: c.report?.checklist,
      questions: c.report?.questions,
      controls: c.controls || {},
      answers: c.answers || {},
      polls: c.polls || [],
      references: c.references || [],
    });

    dirtyRef.current = false;
    setTitle(merged.title);
    setOriginalRequest(merged.originalRequest);
    setRequirements(merged.requirements);
    setBriefBlocks(merged.briefBlocks);
    setDeliverables(merged.deliverables);
    setQuestions(merged.questions);
    setControls(merged.controls || {});
    setPolls(merged.polls);
    setReferences(merged.references);
    setDevApproved(Boolean(serverProject.developer_approved));
    setClientApproved(Boolean(serverProject.client_approved));
    setLinkedLocked(Boolean(serverProject.locked));
    setLinkedCanEdit(Boolean(serverProject.can_edit));
    setLinkedRevision(serverProject.revision);
    linkedRevRef.current = serverProject.revision;
  }, []);

  // Live two-way sync with linked Developer/Client portal when project exists
  useEffect(() => {
    const pid = linkedProject?.projectId;
    const tok = linkedProject?.ownerToken;
    if (!pid || !tok) return undefined;

    setItemAttr(loadAttributionMap(pid));
    let cancelled = false;

    const pullLatest = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        const latest = await fetchProject(pid, tok);
        if (!cancelled && latest && !dirtyRef.current) {
          applyLinkedProjectView(latest);
        }
      } catch {
        // retry on next poll
      }
    };

    pullLatest();
    const timer = window.setInterval(pullLatest, 10000);
    const unsub = subscribeCollabSync((msg) => {
      if (msg.type === 'attr_updated' && msg.scopeKey === pid && msg.map) {
        setItemAttr(msg.map);
      } else if (msg.type === 'project_updated' && msg.projectId === pid && msg.project) {
        if (!dirtyRef.current) {
          applyLinkedProjectView(msg.project);
        }
      }
    });

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      unsub();
      if (linkedSyncTimerRef.current) window.clearTimeout(linkedSyncTimerRef.current);
    };
  }, [linkedProject?.projectId, linkedProject?.ownerToken, applyLinkedProjectView]);

  // Sync changes upward to App.jsx cleanly outside render
  useEffect(() => {
    if (!dirtyRef.current || typeof onReportChange !== 'function') return;
    const payload = buildReportPayload(
      {
        title,
        originalRequest,
        projectType,
        briefFormat,
        requirements,
        briefBlocks,
        deliverables,
        questions,
        controls,
        polls,
        references,
      },
      baseReportRef.current
    );
    lastEmittedRef.current = payload;
    dirtyRef.current = false;
    onReportChange(payload);

    // If linked to an editable portal project, push workspace edits to backend cleanly
    const pid = linkedProject?.projectId;
    const tok = linkedProject?.ownerToken;
    if (pid && tok && linkedCanEdit && !linkedLocked && linkedRevRef.current) {
      if (linkedSyncTimerRef.current) window.clearTimeout(linkedSyncTimerRef.current);
      linkedSyncTimerRef.current = window.setTimeout(async () => {
        try {
          const serialized = serializeReportFromApp(payload, originalRequest);
          const updated = await updateProject(pid, tok, {
            expectedRevision: linkedRevRef.current,
            content: {
              title: payload.title || title,
              report: serialized,
              controls: serialized.controls || {},
              answers: serialized.answers || {},
              polls: serialized.polls || [],
              references: serialized.references || [],
            },
          });
          applyLinkedProjectView(updated);
          broadcastProjectSync(pid, updated, updated.role);
        } catch {
          // leave local state intact; next poll or manual refresh reconciles
        }
      }, 1500);
    }
  }, [
    title,
    originalRequest,
    projectType,
    briefFormat,
    requirements,
    briefBlocks,
    deliverables,
    questions,
    controls,
    polls,
    references,
    onReportChange,
    linkedProject?.projectId,
    linkedProject?.ownerToken,
    linkedCanEdit,
    linkedLocked,
    applyLinkedProjectView,
  ]);

  const markDirty = () => {
    dirtyRef.current = true;
  };

  const logActivity = useCallback((actor, text) => {
    setActivity((prev) => [{ id: createId('act'), actor, text, time: nowTimeLabel() }, ...prev]);
    setUnreadCount((c) => c + 1);
  }, []);

  // Derived metrics
  const stats = useMemo(() => {
    const count = requirements.length;
    const denom = count || 1;
    const confirmed = requirements.filter((r) => r.status === 'confirmed').length;
    const unclear = requirements.filter((r) => r.status === 'unclear').length;
    const missing = requirements.filter((r) => r.status === 'missing').length;
    const contradictions = requirements.filter((r) => Boolean(r.contradictionWith)).length;
    const readiness = count ? Math.round((confirmed / denom) * 100) : 0;
    return { count, denom, confirmed, unclear, missing, contradictions, readiness };
  }, [requirements]);

  const firstContradiction = useMemo(
    () => requirements.find((r) => Boolean(r.contradictionWith)) || null,
    [requirements]
  );

  const selectedReq = useMemo(
    () => requirements.find((r) => r.id === selectedReqId) || requirements[0] || null,
    [requirements, selectedReqId]
  );

  const evidenceReq = useMemo(
    () => requirements.find((r) => r.id === evidenceReqId) || null,
    [requirements, evidenceReqId]
  );

  const evidenceQuotes = useMemo(() => buildEvidenceQuotes(evidenceReq), [evidenceReq]);

  const filteredReqs = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    return requirements.filter((r) => {
      if (reqFilter === 'confirmed' && r.status !== 'confirmed') return false;
      if (reqFilter === 'unclear' && r.status !== 'unclear') return false;
      if (reqFilter === 'missing' && r.status !== 'missing') return false;
      if (reqFilter === 'contradictions' && !r.contradictionWith) return false;
      if (q) {
        return (
          (r.title || '').toLowerCase().includes(q) ||
          (r.category || '').toLowerCase().includes(q) ||
          (r.detail || '').toLowerCase().includes(q) ||
          (r.evidence || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [requirements, reqFilter, matrixSearch]);

  const transcriptLines = useMemo(
    () => buildTranscriptSegments(originalRequest, requirements),
    [originalRequest, requirements]
  );

  const deliverableCategorySet = useMemo(
    () => new Set(deliverableCategories.map((c) => String(c).toLowerCase())),
    [deliverableCategories]
  );

  const reqStatusById = useMemo(() => {
    const map = new Map();
    for (const r of requirements) map.set(r.id, r.status);
    return map;
  }, [requirements]);

  const { visibleDeliverables, hiddenDeliverables } = useMemo(() => {
    const visible = [];
    const hidden = [];
    for (const d of deliverables) {
      if (!d.reqId || reqStatusById.get(d.reqId) === 'confirmed') {
        visible.push(d);
      } else {
        hidden.push(d);
      }
    }
    return { visibleDeliverables: visible, hiddenDeliverables: hidden };
  }, [deliverables, reqStatusById]);

  const deliverablesDone = visibleDeliverables.filter((d) => d.done).length;
  const bothApproved = devApproved && clientApproved;

  const categoryOptions = useMemo(() => {
    const set = new Set(DEFAULT_REQ_CATEGORIES);
    for (const r of requirements) {
      if (r.category) set.add(r.category);
    }
    return Array.from(set);
  }, [requirements]);

  // Actions
  const copyText = async (text, label = 'Copied to clipboard') => {
    if (!navigator.clipboard?.writeText) {
      pushToast('Clipboard unavailable — copy manually', 'warn');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      pushToast(label, 'ok');
    } catch {
      pushToast('Copy blocked — select and copy manually', 'warn');
    }
  };

  const triggerFinalBriefPrint = () => {
    setLens('final');
    if (printTimerRef.current) window.clearTimeout(printTimerRef.current);
    printTimerRef.current = window.setTimeout(() => {
      window.print();
    }, 120);
  };

  const openEvidenceDrawer = (reqId) => {
    setSelectedReqId(reqId);
    setEvidenceReqId(reqId);
    setEvidenceQuoteIdx(0);
  };

  const toggleMatrixCard = (id) => {
    setSelectedReqId(id);
    setExpandedMatrixIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const setAllMatrixCardsExpanded = (expand) => {
    if (!expand) {
      setExpandedMatrixIds(new Set());
      return;
    }
    setExpandedMatrixIds(new Set(filteredReqs.map((r) => r.id)));
  };

  const handleShareClick = () => {
    const payload = buildReportPayload(
      {
        title,
        originalRequest,
        projectType,
        briefFormat,
        requirements,
        briefBlocks,
        deliverables,
        questions,
        controls,
        polls,
        references,
      },
      baseReportRef.current
    );
    lastEmittedRef.current = payload;
    if (typeof onReportChange === 'function') onReportChange(payload);

    if (typeof onOpenShareModal === 'function') {
      onOpenShareModal(payload);
    } else {
      pushToast('Connect onOpenShareModal to open GenerateDashboardModal', 'info');
    }
  };

  const recordStudioAttr = (itemKey, actor = 'DEV') => {
    const scopeKey = linkedProject?.projectId || 'studio';
    const roleActor = String(actor).toUpperCase() === 'CLIENT' ? 'client' : 'developer';
    const next = recordAttribution(scopeKey, itemKey, roleActor);
    setItemAttr(next);
  };

  const renderStudioAttrBadge = (itemKey) => {
    const info = itemAttr[itemKey];
    if (!info || !info.by) return null;
    const isDev = info.by === 'developer';
    return (
      <span className={`ss-attr-badge ${isDev ? 'dev' : 'client'}`}>
        {isDev ? 'Changed by Developer' : 'Changed by Client'}
      </span>
    );
  };

  const updateReqStatus = (id, nextStatus, actor = 'DEV') => {
    const req = requirements.find((r) => r.id === id);
    if (!req || req.status === nextStatus) return;
    markDirty();
    recordStudioAttr(`req:${id}`, actor);
    setRequirements((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              status: nextStatus,
              isEdited: r.isUserAdded ? r.isEdited : true,
              contradictionWith: nextStatus === 'confirmed' ? '' : r.contradictionWith,
            }
          : r
      )
    );
    logActivity(actor, `Marked "${req.title}" as ${nextStatus.toUpperCase()}`);
    pushToast(`Updated to ${STATUS_META[nextStatus].label}`, 'ok');
  };

  const updateReqField = (id, field, value) => {
    markDirty();
    recordStudioAttr(`req:${id}`, lens === 'client' ? 'CLIENT' : 'DEV');
    setRequirements((prev) =>
      prev.map((r) =>
        r.id === id
          ? { ...r, [field]: value, isEdited: r.isUserAdded ? r.isEdited : true }
          : r
      )
    );
  };

  const handleAddRequirement = (e) => {
    e.preventDefault();
    const trimmed = newReqTitle.trim();
    if (!trimmed) return;
    const req = {
      id: createId('r'),
      title: trimmed.slice(0, LIMITS.TITLE_MAX),
      category: newReqCategory,
      status: newReqStatus,
      detail: newReqDetail.trim() || 'Added manually during scope review.',
      evidence: null,
      isVerbatimEvidence: false,
      contradictionWith: '',
      isUserAdded: true,
      isEdited: false,
    };
    markDirty();
    setRequirements((prev) => [...prev, req]);
    setSelectedReqId(req.id);
    setExpandedMatrixIds((prev) => new Set(prev).add(req.id));
    setNewReqTitle('');
    setNewReqDetail('');
    setShowAddReq(false);
    logActivity('DEV', `Added manual requirement: "${req.title}"`);
    pushToast('Requirement added', 'ok');
  };

  const handleDeleteRequirement = (id) => {
    const target = requirements.find((r) => r.id === id);
    if (!target) return;
    markDirty();
    const next = requirements.filter((r) => r.id !== id);
    setRequirements(next);
    if (selectedReqId === id) {
      setSelectedReqId(next[0]?.id || null);
    }
    if (evidenceReqId === id) {
      setEvidenceReqId(null);
    }
    logActivity('DEV', `Removed requirement: "${target.title}"`);
    pushToast('Requirement removed', 'info');
  };

  const turnIntoQuestion = (req, actor = 'DEV') => {
    const qText = req.contradictionWith
      ? `Resolve conflict on "${req.title}": ${req.contradictionWith}`
      : `Can you clarify details for "${req.title}"?`;
    const newQ = {
      id: createId('q'),
      text: qText,
      priority: req.status === 'missing' || req.contradictionWith ? 'high' : 'medium',
      answer: '',
    };
    markDirty();
    setQuestions((prev) => [newQ, ...prev]);
    logActivity(actor, `Turned "${req.title}" into a client question`);
    pushToast('Added to Q&A tab', 'ok');
  };

  const handleAddDeliverable = (e) => {
    e.preventDefault();
    const text = newDelText.trim();
    if (!text) return;
    markDirty();
    setDeliverables((prev) => [
      ...prev,
      { id: createId('d'), text, done: false, reviewed: false, reqId: null },
    ]);
    setNewDelText('');
    logActivity('DEV', `Added deliverable: "${text}"`);
    pushToast('Deliverable added', 'ok');
  };

  const handleSyncDeliverables = () => {
    const existingReqIds = new Set(deliverables.map((d) => d.reqId).filter(Boolean));
    const eligible = requirements.filter(
      (r) =>
        r.status === 'confirmed' &&
        deliverableCategorySet.has(String(r.category || '').toLowerCase()) &&
        !existingReqIds.has(r.id)
    );

    if (eligible.length === 0) {
      const otherConfirmed = requirements.filter(
        (r) =>
          r.status === 'confirmed' &&
          !deliverableCategorySet.has(String(r.category || '').toLowerCase()) &&
          !existingReqIds.has(r.id)
      ).length;
      pushToast(
        otherConfirmed > 0
          ? `All deliverable/feature items synced (${otherConfirmed} confirmed in other categories)`
          : 'All confirmed deliverables are already synced',
        'info'
      );
      return;
    }

    markDirty();
    const added = eligible.map((r) => ({
      id: createId('d'),
      text: r.title,
      done: false,
      reviewed: false,
      reqId: r.id,
    }));
    setDeliverables((prev) => [...prev, ...added]);
    logActivity('DEV', `Synced ${added.length} confirmed deliverable(s)`);
    pushToast(`Synced ${added.length} deliverable(s)`, 'ok');
  };

  const submitNewQuestion = () => {
    const text = newQText.trim();
    if (!text) return;
    markDirty();
    setQuestions((prev) => [
      { id: createId('q'), text, priority: newQPriority, answer: '' },
      ...prev,
    ]);
    setNewQText('');
    logActivity('DEV', 'Added a new client question');
    pushToast('Question added', 'ok');
  };

  const sortQuestionsByPriority = () => {
    markDirty();
    setQuestions((prev) =>
      [...prev].sort(
        (a, b) => (PRIORITY_META[a.priority]?.rank ?? 1) - (PRIORITY_META[b.priority]?.rank ?? 1)
      )
    );
    pushToast('Sorted questions by priority', 'info');
  };

  const moveQuestion = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= questions.length) return;
    markDirty();
    setQuestions((prev) => {
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const convertQuestionToPoll = (q) => {
    if (polls.length >= LIMITS.POLLS_MAX) {
      pushToast(`Limit reached (${LIMITS.POLLS_MAX} polls max)`, 'warn');
      return;
    }
    markDirty();
    const newPoll = {
      id: createId('p'),
      question: q.text.slice(0, LIMITS.POLL_QUESTION_MAX),
      type: 'standard',
      selected: '',
      options: [
        { id: createId('opt'), label: 'Yes / Include', hint: 'Part of v1 launch' },
        { id: createId('opt'), label: 'Phase 2', hint: 'Defer after launch' },
        { id: createId('opt'), label: 'Discuss Live', hint: 'Review on quick call' },
      ],
    };
    setPolls((prev) => [newPoll, ...prev]);
    logActivity('DEV', `Converted question to poll: "${q.text.slice(0, 42)}"`);
    pushToast('Converted to poll card', 'ok');
  };

  const votePoll = (pollId, optionId, actor = 'CLIENT') => {
    const poll = polls.find((p) => p.id === pollId);
    const opt = poll?.options.find((o) => o.id === optionId);
    if (!poll || !opt) return;
    markDirty();
    setPolls((prev) =>
      prev.map((p) =>
        p.id === pollId ? { ...p, selected: p.selected === optionId ? '' : optionId } : p
      )
    );
    logActivity(actor, `Voted "${opt.label}" on "${poll.question}"`);
    pushToast(`Selected: ${opt.label}`, 'ok');
  };

  const handleAddPoll = (e) => {
    e.preventDefault();
    const question = newPollQ.trim().slice(0, LIMITS.POLL_QUESTION_MAX);
    if (!question) return;
    if (polls.length >= LIMITS.POLLS_MAX) {
      pushToast(`Limit reached (${LIMITS.POLLS_MAX} polls max)`, 'warn');
      return;
    }
    const seen = new Set();
    const opts = [];
    for (const part of newPollOpts.split(',')) {
      const label = part.trim().slice(0, LIMITS.POLL_OPTION_MAX);
      if (!label) continue;
      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      opts.push({ id: createId('opt'), label, hint: '' });
      if (opts.length >= LIMITS.POLL_OPTIONS_MAX) break;
    }
    if (opts.length < LIMITS.POLL_OPTIONS_MIN) {
      pushToast('Provide at least 2 unique comma-separated options', 'warn');
      return;
    }
    markDirty();
    setPolls((prev) => [
      { id: createId('p'), question, type: 'standard', selected: '', options: opts },
      ...prev,
    ]);
    setNewPollQ('');
    logActivity('DEV', `Created new poll: "${question}"`);
    pushToast('Poll created', 'ok');
  };

  const handleAddColor = (e) => {
    e.preventDefault();
    const hex = newColorHex.trim().toUpperCase();
    if (!isValidHex(hex)) {
      pushToast('Enter a valid #RRGGBB hex color', 'warn');
      return;
    }
    if (references.length >= LIMITS.REFS_MAX) {
      pushToast(`Limit reached (${LIMITS.REFS_MAX} references max)`, 'warn');
      return;
    }
    const label = (newColorLabel.trim() || `Accent ${hex}`).slice(0, LIMITS.REF_LABEL_MAX);
    markDirty();
    setReferences((prev) => [
      ...prev,
      { id: createId('ref'), kind: 'color', label, value: hex, by: lens === 'client' ? 'CLIENT' : 'DEV' },
    ]);
    setNewColorLabel('');
    logActivity(lens === 'client' ? 'CLIENT' : 'DEV', `Added color swatch ${hex}`);
    pushToast('Color swatch added', 'ok');
  };

  const handleAddFont = () => {
    const val = newFontName.trim().slice(0, LIMITS.REF_VALUE_MAX);
    if (!val) return;
    if (references.length >= LIMITS.REFS_MAX) {
      pushToast(`Limit reached (${LIMITS.REFS_MAX} references max)`, 'warn');
      return;
    }
    markDirty();
    setReferences((prev) => [
      ...prev,
      {
        id: createId('ref'),
        kind: 'font',
        label: 'Suggested Typography',
        value: val,
        by: lens === 'client' ? 'CLIENT' : 'DEV',
      },
    ]);
    logActivity(lens === 'client' ? 'CLIENT' : 'DEV', `Added font specimen "${val}"`);
    pushToast('Font specimen added', 'ok');
  };

  const handleAddUrl = (e) => {
    e.preventDefault();
    const val = newUrlVal.trim().slice(0, LIMITS.REF_VALUE_MAX);
    if (!isSafeUrl(val)) {
      pushToast('Enter a valid https:// or http:// URL', 'warn');
      return;
    }
    if (references.length >= LIMITS.REFS_MAX) {
      pushToast(`Limit reached (${LIMITS.REFS_MAX} references max)`, 'warn');
      return;
    }
    const label = (newUrlLabel.trim() || 'Website Reference').slice(0, LIMITS.REF_LABEL_MAX);
    markDirty();
    setReferences((prev) => [
      ...prev,
      { id: createId('ref'), kind: 'website', label, value: val, by: lens === 'client' ? 'CLIENT' : 'DEV' },
    ]);
    setNewUrlLabel('');
    setNewUrlVal('');
    logActivity(lens === 'client' ? 'CLIENT' : 'DEV', 'Added website reference link');
    pushToast('Reference link added', 'ok');
  };
  // Handle Inspiration Board image uploads
  const handleInspirationUpload = (event) => {
    const files = Array.from(event.target.files || []);
    setInspirationUploadError("");

    const validFiles = [];
    const allowedTypes = ["image/png", "image/jpeg"];

    files.forEach((file) => {
      if (!allowedTypes.includes(file.type)) {
        setInspirationUploadError("Only PNG, JPG and WEBP images are allowed.");
        return;
      }

      if (file.size > 4 * 1024 * 1024) {
        setInspirationUploadError(`${file.name} exceeds 5 MB.`);
        return;
      }

      validFiles.push({
        id: createId("img"),
        name: file.name,
        file: file,
        url: URL.createObjectURL(file),
      });
    });

    setUploadedInspirationImages((previous) => [
      ...previous,
      ...validFiles,
    ]);

    event.target.value = "";
  };

  // Remove an uploaded image
  const removeInspirationImage = (id) => {
    setUploadedInspirationImages((previous) => {
      const image = previous.find((item) => item.id === id);

      if (image) {
        URL.revokeObjectURL(image.url);
      }

      return previous.filter((item) => item.id !== id);
    });
  };

  const orbitNodes = useMemo(() => {
    const cx = 310;
    const cy = 225;
    const rx = 204;
    const ry = 158;
    const total = Math.max(requirements.length, 1);
    return requirements.map((req, idx) => {
      const angle = (idx / total) * Math.PI * 2 - Math.PI / 2;
      return {
        ...req,
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
      };
    });
  }, [requirements]);

  const ringR = 54;
  const ringCirc = 2 * Math.PI * ringR;
  const confLen = (stats.confirmed / stats.denom) * ringCirc;
  const unclLen = (stats.unclear / stats.denom) * ringCirc;
  const missLen = (stats.missing / stats.denom) * ringCirc;

  const qCounts = useMemo(
    () => ({
      high: questions.filter((q) => q.priority === 'high').length,
      medium: questions.filter((q) => q.priority === 'medium').length,
      low: questions.filter((q) => q.priority === 'low').length,
    }),
    [questions]
  );

  return (
    <div className={`ss-root ${lens === 'client' ? 'ss-lens-client' : ''}`}>
      {/* TOP COMMAND BAR */}
      <header className="ss-no-print ss-topbar">
        <div className="ss-topbar-inner">
          <div className="ss-brand-group">
            {onBackToIntake && (
              <button
                type="button"
                className="ss-icon-btn"
                onClick={onBackToIntake}
                title="Back to request intake"
                aria-label="Back to request intake"
              >
                <ArrowLeft size={16} />
              </button>
            )}
            <div className="ss-brand-mark">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="2" y="2" width="20" height="20" rx="5" stroke="#3ef0c6" strokeWidth="1.5" fill="rgba(62,240,198,0.08)" />
                <path d="M7 12L10.5 15.5L17 8.5" stroke="#ffcb9a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>
                BRIEF<strong>READY</strong>
              </span>
            </div>

            <span className="ss-rev-badge">{bothApproved ? 'LOCKED' : 'DRAFT'}</span>

            <div className="ss-title-wrap">
              {editingTitle ? (
                <input
                  autoFocus
                  value={title}
                  maxLength={LIMITS.TITLE_MAX}
                  onChange={(e) => {
                    markDirty();
                    setTitle(e.target.value);
                  }}
                  onBlur={() => {
                    setEditingTitle(false);
                    const next = title.trim() || 'Untitled Project Scope';
                    if (next !== title) {
                      markDirty();
                      setTitle(next);
                    }
                    if (next !== titleBeforeEditRef.current) {
                      logActivity('DEV', `Renamed project to "${next}"`);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      e.currentTarget.blur();
                    }
                  }}
                  className="ss-input"
                  style={{ width: 220, padding: '0.28rem 0.5rem', fontSize: '0.78rem' }}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    titleBeforeEditRef.current = title;
                    setEditingTitle(true);
                  }}
                  className="ss-title-btn"
                  title="Click to rename project"
                >
                  <span>{title}</span>
                  <Edit3 size={11} color="#ffcb9a" />
                </button>
              )}
            </div>
          </div>

          <div className="ss-lens-switch" role="tablist" aria-label="Workspace view">
            {[
              { id: 'studio', label: 'Studio' },
              { id: 'client', label: 'Client View' },
              { id: 'final', label: 'Final Brief' },
            ].map((item) => {
              const active = lens === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setLens(item.id)}
                  className={`ss-lens-btn ${active ? `active-${item.id}` : ''}`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="ss-topbar-right">
            <div className="ss-ready-pill">
              <span className="ss-ready-dot" />
              <strong>{stats.readiness}%</strong>
              <span className="ss-ready-label" style={{ color: '#8ca8a4', fontSize: '0.62rem' }}>READY</span>
            </div>

            <button
              type="button"
              onClick={triggerFinalBriefPrint}
              className="ss-icon-btn"
              title="Export / Print Final Brief PDF"
              aria-label="Export or print Final Brief PDF"
            >
              <Printer size={15} />
            </button>

            <button
              type="button"
              onClick={() => {
                setShowActivity((v) => {
                  const next = !v;
                  if (next) setUnreadCount(0);
                  return next;
                });
              }}
              className="ss-bell-btn"
              aria-label="Activity timeline"
            >
              <Bell size={15} />
              {unreadCount > 0 && <span className="ss-bell-badge">{unreadCount}</span>}
            </button>

            <button type="button" onClick={handleShareClick} className="ss-btn ss-btn-peach">
              <Share2 size={13} />
              <span>Generate &amp; Share</span>
            </button>
          </div>
        </div>
      </header>

      {/* LENS 1: STUDIO */}
      {lens === 'studio' && (
        <main className="ss-main ss-anim-fade">
          <div className="ss-subtabs-bar ss-scroll">
            <div className="ss-subtabs">
              {[
                { id: 'map', label: 'Signal Map', icon: Compass },
                { id: 'brief', label: 'Brief & Deliverables', icon: FileText },
                { id: 'qa', label: 'Q&A & Polls', icon: MessageSquare, count: questions.length },
                { id: 'inspiration', label: 'Inspiration Board', icon: Palette, count: references.length },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = studioTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStudioTab(tab.id)}
                    className={`ss-subtab ${active ? 'active' : ''}`}
                  >
                    <Icon size={13} />
                    <span>{tab.label}</span>
                    {typeof tab.count === 'number' && <span className="ss-subtab-count">{tab.count}</span>}
                  </button>
                );
              })}
            </div>

            <div className="ss-legend">
              <button
                type="button"
                className="ss-legend-btn"
                onClick={() => {
                  setStudioTab('map');
                  setReqFilter((prev) => (prev === 'confirmed' ? 'all' : 'confirmed'));
                }}
              >
                <span className="ss-dot" style={{ background: STATUS_META.confirmed.color }} /> {stats.confirmed} Confirmed
              </button>
              <button
                type="button"
                className="ss-legend-btn"
                onClick={() => {
                  setStudioTab('map');
                  setReqFilter((prev) => (prev === 'unclear' ? 'all' : 'unclear'));
                }}
              >
                <span className="ss-dot" style={{ background: STATUS_META.unclear.color }} /> {stats.unclear} Unclear
              </button>
              <button
                type="button"
                className="ss-legend-btn"
                onClick={() => {
                  setStudioTab('map');
                  setReqFilter((prev) => (prev === 'missing' ? 'all' : 'missing'));
                }}
              >
                <span className="ss-dot" style={{ background: STATUS_META.missing.color }} /> {stats.missing} Missing
              </button>
            </div>
          </div>

          {/* SUB-TAB: SIGNAL MAP */}
          {studioTab === 'map' && (
            <div className="ss-map-grid">
              <div className="ss-col-stack">
                <div className="ss-glass ss-filter-bar">
                  <div className="ss-filter-pills" role="group" aria-label="Filter requirements by status">
                    {[
                      { id: 'all', label: `All (${stats.count})` },
                      { id: 'confirmed', label: `Confirmed (${stats.confirmed})` },
                      { id: 'unclear', label: `Unclear (${stats.unclear})` },
                      { id: 'missing', label: `Missing (${stats.missing})` },
                      ...(stats.contradictions > 0
                        ? [{ id: 'contradictions', label: `Contradictions (${stats.contradictions})` }]
                        : []),
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        aria-pressed={reqFilter === f.id}
                        onClick={() => setReqFilter(f.id)}
                        className={`ss-pill ${reqFilter === f.id ? 'active' : ''}`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="ss-row">
                    <button
                      type="button"
                      className="ss-btn ss-btn-mint-soft"
                      onClick={() => setShowAddReq((v) => !v)}
                    >
                      <Plus size={12} /> Add Req
                    </button>
                    <div className="ss-mode-toggle">
                      <button
                        type="button"
                        onClick={() => setMapMode('orbit')}
                        className={`ss-mode-btn ${mapMode === 'orbit' ? 'active' : ''}`}
                      >
                        <Compass size={12} /> Orbit
                      </button>
                      <button
                        type="button"
                        onClick={() => setMapMode('matrix')}
                        className={`ss-mode-btn ${mapMode === 'matrix' ? 'active' : ''}`}
                      >
                        <List size={12} /> Matrix
                      </button>
                    </div>
                  </div>
                </div>

                {showAddReq && (
                  <form onSubmit={handleAddRequirement} className="ss-glass ss-add-req-box ss-anim-fade">
                    <div className="ss-panel-head">
                      <span className="ss-kicker">Add Manual Requirement</span>
                      <button type="button" className="ss-icon-btn" onClick={() => setShowAddReq(false)}>
                        <X size={14} />
                      </button>
                    </div>
                    <div className="ss-row-wrap">
                      <input
                        className="ss-input"
                        style={{ flex: '2 1 200px' }}
                        value={newReqTitle}
                        onChange={(e) => setNewReqTitle(e.target.value)}
                        placeholder="Requirement title..."
                        maxLength={LIMITS.TITLE_MAX}
                      />
                      <select
                        className="ss-select"
                        style={{ flex: '1 1 120px' }}
                        value={newReqCategory}
                        onChange={(e) => setNewReqCategory(e.target.value)}
                      >
                        {categoryOptions.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <select
                        className="ss-select"
                        style={{ flex: '1 1 110px' }}
                        value={newReqStatus}
                        onChange={(e) => setNewReqStatus(e.target.value)}
                      >
                        <option value="confirmed">confirmed</option>
                        <option value="unclear">unclear</option>
                        <option value="missing">missing</option>
                      </select>
                    </div>
                    <div className="ss-row">
                      <input
                        className="ss-input"
                        value={newReqDetail}
                        onChange={(e) => setNewReqDetail(e.target.value)}
                        placeholder="Notes or reason..."
                      />
                      <button type="submit" className="ss-btn ss-btn-peach">
                        Add
                      </button>
                    </div>
                  </form>
                )}

                {mapMode === 'orbit' ? (
                  <div className="ss-glass ss-orbit-card">
                    <div className="ss-orbit-stage">
                      <svg viewBox="0 0 620 450" className="ss-orbit-svg" aria-hidden="true">
                        <ellipse cx="310" cy="225" rx="204" ry="158" fill="none" stroke="rgba(209,232,226,0.08)" strokeDasharray="4 6" />
                        <ellipse cx="310" cy="225" rx="132" ry="96" fill="none" stroke="rgba(209,232,226,0.05)" />

                        {orbitNodes.map((n) => {
                          const isSelected = n.id === selectedReq?.id;
                          const matches =
                            reqFilter === 'all' ||
                            (reqFilter === 'contradictions' ? Boolean(n.contradictionWith) : n.status === reqFilter);
                          const color = STATUS_META[n.status].color;
                          return (
                            <g key={`link_${n.id}`}>
                              <line
                                x1="310"
                                y1="225"
                                x2={n.x}
                                y2={n.y}
                                stroke={color}
                                strokeWidth={isSelected ? 2 : 1}
                                strokeDasharray={isSelected ? '5 4' : '2 6'}
                                strokeOpacity={isSelected ? 0.92 : matches ? 0.28 : 0.06}
                                className={isSelected ? 'ss-dash-flow' : ''}
                              />
                              {n.contradictionWith && matches && (
                                <circle
                                  cx={n.x}
                                  cy={n.y}
                                  r="16"
                                  fill="none"
                                  stroke="#fbbf24"
                                  strokeWidth="1.2"
                                  strokeDasharray="3 3"
                                  opacity="0.7"
                                  className="ss-dash-flow"
                                />
                              )}
                            </g>
                          );
                        })}

                        <g className="ss-core-breath" transform="translate(310, 225)">
                          <circle r={ringR} fill="#041517" stroke="rgba(209,232,226,0.12)" strokeWidth="8" />
                          {stats.count > 0 && (
                            <>
                              <circle
                                r={ringR}
                                fill="none"
                                stroke="#3ef0c6"
                                strokeWidth="8"
                                strokeDasharray={`${confLen} ${ringCirc}`}
                                strokeDashoffset={0}
                                transform="rotate(-90)"
                              />
                              <circle
                                r={ringR}
                                fill="none"
                                stroke="#fbbf24"
                                strokeWidth="8"
                                strokeDasharray={`${unclLen} ${ringCirc}`}
                                strokeDashoffset={-confLen}
                                transform="rotate(-90)"
                              />
                              <circle
                                r={ringR}
                                fill="none"
                                stroke="#f87171"
                                strokeWidth="8"
                                strokeDasharray={`${missLen} ${ringCirc}`}
                                strokeDashoffset={-(confLen + unclLen)}
                                transform="rotate(-90)"
                              />
                            </>
                          )}
                          <text y="-3" textAnchor="middle" fill="#eef7f5" fontSize="24" fontWeight="700" fontFamily="Space Grotesk, sans-serif">
                            {stats.readiness}%
                          </text>
                          <text y="15" textAnchor="middle" fill="#8ca8a4" fontSize="8.5" fontFamily="IBM Plex Mono, monospace" letterSpacing="1.4">
                            READINESS
                          </text>
                        </g>
                      </svg>

                      {orbitNodes.map((n) => {
                        const isSelected = n.id === selectedReq?.id;
                        const meta = STATUS_META[n.status];
                        const matches =
                          reqFilter === 'all' ||
                          (reqFilter === 'contradictions' ? Boolean(n.contradictionWith) : n.status === reqFilter);
                        return (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => setSelectedReqId(n.id)}
                            onDoubleClick={() => openEvidenceDrawer(n.id)}
                            className="ss-orbit-node"
                            style={{
                              left: `${(n.x / 620) * 100}%`,
                              top: `${(n.y / 450) * 100}%`,
                              opacity: matches ? 1 : 0.22,
                              background: isSelected ? 'rgba(10, 38, 40, 0.96)' : 'rgba(5, 22, 24, 0.9)',
                              borderColor: isSelected ? meta.color : meta.border,
                              boxShadow: isSelected
                                ? `0 0 22px ${meta.bg}, inset 0 0 0 1px ${meta.color}`
                                : '0 8px 24px rgba(0,0,0,0.45)',
                              zIndex: isSelected ? 20 : 10,
                            }}
                          >
                            <span className="ss-dot-wrap">
                              {n.status === 'missing' && <span className="ss-dot-pulse" />}
                              <span className="ss-dot" style={{ backgroundColor: meta.color }} />
                            </span>
                            <span className="ss-orbit-node-label">{n.title}</span>
                            {n.contradictionWith && <AlertTriangle size={11} color="#fbbf24" />}
                          </button>
                        );
                      })}
                    </div>

                    {requirements.length > 14 && (
                      <div className="ss-orbit-note">
                        {requirements.length} requirements — switch to Matrix view for easier scanning.
                      </div>
                    )}
                    <div className="ss-orbit-hint">
                      Click any orbiting signal to inspect · Double-click for Evidence Drawer
                    </div>
                  </div>
                ) : (
                  <div className="ss-glass ss-matrix-card">
                    <div className="ss-matrix-toolbar">
                      <div className="ss-search-wrap" style={{ flex: 1 }}>
                        <Search size={14} className="ss-search-icon" />
                        <input
                          type="text"
                          value={matrixSearch}
                          onChange={(e) => setMatrixSearch(e.target.value)}
                          placeholder="Search requirements by title, category, quote, or detail..."
                          className="ss-input"
                          style={{ paddingLeft: '2.1rem' }}
                        />
                      </div>
                      <button
                        type="button"
                        className="ss-btn ss-btn-ghost"
                        onClick={() => setAllMatrixCardsExpanded(true)}
                      >
                        Expand All
                      </button>
                      <button
                        type="button"
                        className="ss-btn ss-btn-ghost"
                        onClick={() => setAllMatrixCardsExpanded(false)}
                      >
                        Collapse All
                      </button>
                    </div>

                    <div className="ss-matrix-list">
                      {filteredReqs.length === 0 ? (
                        <p className="ss-muted-mono" style={{ padding: '1rem 0' }}>
                          No requirements match the current filter.
                        </p>
                      ) : (
                        filteredReqs.map((r) => {
                          const meta = STATUS_META[r.status];
                          const isOpen = expandedMatrixIds.has(r.id);
                          return (
                            <div key={r.id} className="ss-matrix-row">
                              <button
                                type="button"
                                className="ss-matrix-trigger"
                                aria-expanded={isOpen}
                                onClick={() => toggleMatrixCard(r.id)}
                              >
                                <div className="ss-matrix-title-group">
                                  <span className="ss-dot" style={{ background: meta.color }} />
                                  <span className="truncate">{r.title}</span>
                                  <span className="ss-tag-cat">{r.category}</span>
                                  {r.contradictionWith && <AlertTriangle size={13} color="#fbbf24" />}
                                </div>
                                <div className="ss-row">
                                  <span
                                    className="ss-status-chip"
                                    style={{ color: meta.color, background: meta.bg, borderColor: meta.border }}
                                  >
                                    {meta.label}
                                  </span>
                                  {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                </div>
                              </button>

                              {isOpen && (
                                <div className="ss-matrix-body">
                                  <textarea
                                    rows={2}
                                    className="ss-textarea"
                                    value={r.detail}
                                    onChange={(e) => updateReqField(r.id, 'detail', e.target.value)}
                                  />
                                  <div className="ss-row-wrap">
                                    {['confirmed', 'unclear', 'missing'].map((st) => (
                                      <button
                                        key={st}
                                        type="button"
                                        onClick={() => updateReqStatus(r.id, st)}
                                        className="ss-status-btn"
                                        style={{
                                          color: r.status === st ? '#021011' : STATUS_META[st].color,
                                          borderColor: STATUS_META[st].border,
                                          background: r.status === st ? STATUS_META[st].color : 'transparent',
                                          fontWeight: r.status === st ? 700 : 500,
                                        }}
                                      >
                                        {st}
                                      </button>
                                    ))}
                                    <button
                                      type="button"
                                      onClick={() => openEvidenceDrawer(r.id)}
                                      className="ss-btn ss-btn-mint-soft"
                                    >
                                      <Eye size={11} /> Evidence
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => turnIntoQuestion(r)}
                                      className="ss-btn ss-btn-peach-soft"
                                      style={{ marginLeft: 'auto' }}
                                    >
                                      <MessageSquare size={11} /> Ask Client
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {firstContradiction && (
                  <div className="ss-alert-strip">
                    <div className="ss-alert-text">
                      <AlertTriangle size={16} color="#fbbf24" />
                      <span>
                        <strong>Contradiction Flagged ({stats.contradictions}):</strong>{' '}
                        {firstContradiction.title} — {firstContradiction.contradictionWith}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="ss-alert-cta"
                      onClick={() => {
                        setSelectedReqId(firstContradiction.id);
                        turnIntoQuestion(firstContradiction);
                        setStudioTab('qa');
                      }}
                    >
                      Resolve in Q&amp;A
                    </button>
                  </div>
                )}
              </div>

              {/* RIGHT: TRANSCRIPT X-RAY + NODE INSPECTOR */}
              <aside className="ss-sticky-aside">
                <div className="ss-glass ss-panel">
                  <div className="ss-panel-head">
                    <span className="ss-kicker">
                      <Zap size={12} /> Transcript X-Ray
                    </span>
                    <span className="ss-muted-mono">Click quote to focus</span>
                  </div>

                  {transcriptLines.length === 0 ? (
                    <p className="ss-muted-mono" style={{ margin: 0 }}>
                      No original client request text provided.
                    </p>
                  ) : (
                    <div className="ss-transcript ss-scroll">
                      {transcriptLines.map((line) => (
                        <div key={line.id} className="ss-tx-line">
                          <span className="ss-tx-num">{line.num}</span>
                          <p className="ss-tx-text">
                            {line.parts.map((part, idx) => {
                              if (!part.reqId) return <span key={idx}>{part.text}</span>;
                              const active = part.reqId === selectedReq?.id;
                              const reqObj = requirements.find((r) => r.id === part.reqId);
                              const meta = STATUS_META[reqObj?.status || part.status || 'unclear'];
                              return (
                                <mark
                                  key={idx}
                                  className="ss-tx-mark"
                                  onClick={() => setSelectedReqId(part.reqId)}
                                  style={{
                                    color: active ? '#021011' : '#eef7f5',
                                    backgroundColor: active ? meta.color : meta.bg,
                                    boxShadow: active ? `0 0 12px ${meta.color}` : 'none',
                                    borderBottom: `1px ${part.contradiction ? 'dashed' : 'solid'} ${meta.color}`,
                                  }}
                                >
                                  {part.text}
                                </mark>
                              );
                            })}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {selectedReq && (
                  <div
                    className="ss-glass ss-panel"
                    style={{ borderLeft: `3px solid ${STATUS_META[selectedReq.status].color}` }}
                  >
                    <div className="ss-panel-head" style={{ alignItems: 'flex-start' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="ss-row-wrap" style={{ marginBottom: '0.3rem' }}>
                          <select
                            className="ss-select"
                            style={{ width: 'auto', padding: '0.16rem 0.45rem', fontSize: '0.64rem', fontFamily: 'var(--ss-font-mono)' }}
                            value={selectedReq.category}
                            onChange={(e) => updateReqField(selectedReq.id, 'category', e.target.value)}
                            aria-label="Requirement category"
                          >
                            {categoryOptions.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                          {selectedReq.isUserAdded && <span className="ss-tag-cat">User-added</span>}
                          {!selectedReq.isUserAdded && selectedReq.isEdited && <span className="ss-tag-cat">Edited</span>}
                          {selectedReq.contradictionWith && (
                            <span
                              className="ss-status-chip"
                              style={{
                                color: '#fbbf24',
                                background: 'rgba(251,191,36,0.14)',
                                borderColor: 'rgba(251,191,36,0.4)',
                              }}
                            >
                              Conflict
                            </span>
                          )}
                        </div>

                        {editingReqInline ? (
                          <input
                            autoFocus
                            className="ss-input"
                            value={selectedReq.title}
                            maxLength={LIMITS.TITLE_MAX}
                            onChange={(e) => updateReqField(selectedReq.id, 'title', e.target.value)}
                            onBlur={() => setEditingReqInline(false)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === 'Escape') setEditingReqInline(false);
                            }}
                          />
                        ) : (
                          <h3
                            style={{
                              margin: 0,
                              fontFamily: 'var(--ss-font-display)',
                              fontSize: '1rem',
                              color: 'var(--ss-ink)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.4rem',
                            }}
                          >
                            <span>{selectedReq.title}</span>
                            <button
                              type="button"
                              className="ss-icon-btn peach"
                              onClick={() => setEditingReqInline(true)}
                              aria-label="Edit requirement title"
                            >
                              <Edit3 size={12} />
                            </button>
                          </h3>
                        )}
                      </div>
                      <button
                        type="button"
                        className="ss-icon-btn danger"
                        onClick={() => handleDeleteRequirement(selectedReq.id)}
                        title="Delete requirement"
                        aria-label="Delete requirement"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <textarea
                      rows={3}
                      className="ss-textarea"
                      value={selectedReq.detail}
                      onChange={(e) => updateReqField(selectedReq.id, 'detail', e.target.value)}
                      placeholder="Requirement details / rationale..."
                    />

                    {selectedReq.status !== 'missing' && selectedReq.evidence ? (
                      <div className="ss-evidence-box">
                        <div className="ss-panel-head" style={{ marginBottom: '0.25rem' }}>
                          <span className="ss-evidence-label">
                            {selectedReq.isVerbatimEvidence ? 'Matched Verbatim Quote' : 'Client Quote (unverified substring)'}
                          </span>
                          <button
                            type="button"
                            className="ss-link-btn"
                            onClick={() => openEvidenceDrawer(selectedReq.id)}
                          >
                            Inspect Drawer
                          </button>
                        </div>
                        &ldquo;{selectedReq.evidence}&rdquo;
                      </div>
                    ) : (
                      <div className="ss-evidence-box blindspot">
                        {selectedReq.evidence
                          ? 'Quote hidden while marked Missing (preserved if toggled back).'
                          : 'Blind spot — not mentioned in client request.'}
                      </div>
                    )}

                    <div className="ss-status-grid">
                      {['confirmed', 'unclear', 'missing'].map((st) => {
                        const active = selectedReq.status === st;
                        const m = STATUS_META[st];
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => updateReqStatus(selectedReq.id, st)}
                            className="ss-status-btn"
                            style={{
                              color: active ? '#021011' : m.color,
                              background: active ? m.color : 'transparent',
                              borderColor: m.border,
                              fontWeight: active ? 700 : 500,
                            }}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => turnIntoQuestion(selectedReq)}
                      className="ss-btn ss-btn-peach-soft"
                      style={{ width: '100%', padding: '0.55rem' }}
                    >
                      <MessageSquare size={13} /> Turn into Client Question
                    </button>
                  </div>
                )}
              </aside>
            </div>
          )}

          {/* SUB-TAB: BRIEF & DELIVERABLES */}
          {studioTab === 'brief' && (
            <div className="ss-grid-2 ss-anim-fade">
              <div className="ss-glass ss-section-card">
                <div className="ss-panel-head">
                  <h2 className="ss-section-title">Structured Project Brief</h2>
                  <button
                    type="button"
                    className="ss-btn ss-btn-ghost"
                    onClick={() => copyText(buildDraftBriefText(briefBlocks), 'Draft brief copied')}
                  >
                    <Copy size={12} /> Copy Brief
                  </button>
                </div>

                {briefBlocks.length === 0 ? (
                  <p className="ss-muted-mono">No brief sections generated for this analysis.</p>
                ) : (
                  briefBlocks.map((b) => (
                    <div key={b.id} style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      <label className="ss-field-label" htmlFor={`brief-${b.id}`}>
                        {b.label}
                      </label>
                      <textarea
                        id={`brief-${b.id}`}
                        rows={3}
                        className="ss-textarea"
                        value={b.value}
                        onChange={(e) => {
                          markDirty();
                          setBriefBlocks((prev) =>
                            prev.map((x) => (x.id === b.id ? { ...x, value: e.target.value } : x))
                          );
                        }}
                      />
                    </div>
                  ))
                )}
              </div>

              <div className="ss-glass ss-section-card">
                <div className="ss-panel-head" style={{ flexWrap: 'wrap' }}>
                  <div>
                    <h2 className="ss-section-title">Deliverables Checklist</h2>
                    <div className="ss-muted-mono" style={{ marginTop: '0.2rem' }}>
                      {deliverablesDone} of {visibleDeliverables.length} complete
                      {hiddenDeliverables.length > 0 && ` · ${hiddenDeliverables.length} unresolved hidden`}
                    </div>
                  </div>
                  <div className="ss-row">
                    <button type="button" className="ss-btn ss-btn-mint-soft" onClick={handleSyncDeliverables}>
                      <RefreshCw size={12} /> Sync
                    </button>
                    <button
                      type="button"
                      className="ss-btn ss-btn-ghost"
                      onClick={() => copyText(buildChecklistText(visibleDeliverables), 'Checklist copied')}
                    >
                      <Copy size={12} /> Copy
                    </button>
                  </div>
                </div>

                <div className="ss-progress-track">
                  <div
                    className="ss-progress-fill"
                    style={{
                      width: `${visibleDeliverables.length ? Math.round((deliverablesDone / visibleDeliverables.length) * 100) : 0}%`,
                    }}
                  />
                </div>

                <form onSubmit={handleAddDeliverable} className="ss-row">
                  <input
                    type="text"
                    className="ss-input"
                    value={newDelText}
                    onChange={(e) => setNewDelText(e.target.value)}
                    placeholder="Add a custom deliverable..."
                  />
                  <button type="submit" className="ss-btn ss-btn-peach">
                    <Plus size={13} /> Add
                  </button>
                </form>

                <div>
                  {visibleDeliverables.map((d) => (
                    <div key={d.id} className="ss-del-item">
                      {editingDelId === d.id ? (
                        <input
                          autoFocus
                          className="ss-input"
                          value={d.text}
                          onChange={(e) => {
                            markDirty();
                            setDeliverables((prev) =>
                              prev.map((x) => (x.id === d.id ? { ...x, text: e.target.value } : x))
                            );
                          }}
                          onBlur={() => setEditingDelId(null)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === 'Escape') setEditingDelId(null);
                          }}
                        />
                      ) : (
                        <label className={`ss-del-label ${d.done ? 'done' : ''}`}>
                          <input
                            type="checkbox"
                            checked={d.done}
                            onChange={() => {
                              markDirty();
                              setDeliverables((prev) =>
                                prev.map((x) => (x.id === d.id ? { ...x, done: !x.done } : x))
                              );
                            }}
                          />
                          <span>
                            {d.text}
                            {d.reqId && <span className="ss-tag-cat" style={{ marginLeft: '0.45rem' }}>{d.reqId}</span>}
                            {d.reviewed && (
                              <span
                                className="ss-tag-cat"
                                style={{ marginLeft: '0.35rem', color: '#3ef0c6', background: 'rgba(62,240,198,0.12)' }}
                              >
                                reviewed
                              </span>
                            )}
                          </span>
                        </label>
                      )}
                      <div className="ss-row">
                        <button
                          type="button"
                          className="ss-btn ss-btn-ghost"
                          style={{ padding: '0.2rem 0.45rem', fontSize: '0.62rem' }}
                          onClick={() => {
                            markDirty();
                            setDeliverables((prev) =>
                              prev.map((x) => (x.id === d.id ? { ...x, reviewed: !x.reviewed } : x))
                            );
                          }}
                        >
                          {d.reviewed ? 'Unreview' : 'Review'}
                        </button>
                        <button
                          type="button"
                          className="ss-icon-btn peach"
                          onClick={() => setEditingDelId(d.id)}
                          aria-label="Edit deliverable"
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          className="ss-icon-btn danger"
                          onClick={() => {
                            markDirty();
                            setDeliverables((prev) => prev.filter((x) => x.id !== d.id));
                          }}
                          aria-label="Delete deliverable"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {hiddenDeliverables.length > 0 && (
                  <div>
                    <button
                      type="button"
                      className="ss-btn ss-btn-ghost"
                      onClick={() => setShowHiddenDel((v) => !v)}
                    >
                      {showHiddenDel ? 'Hide' : 'Show'} {hiddenDeliverables.length} unresolved linked item(s)
                    </button>
                    {showHiddenDel && (
                      <div style={{ marginTop: '0.5rem' }}>
                        {hiddenDeliverables.map((d) => (
                          <div key={d.id} className="ss-del-item" style={{ opacity: 0.6 }}>
                            <span style={{ fontSize: '0.8rem' }}>{d.text} ({d.reqId})</span>
                            <button
                              type="button"
                              className="ss-icon-btn danger"
                              onClick={() => {
                                markDirty();
                                setDeliverables((prev) => prev.filter((x) => x.id !== d.id));
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUB-TAB: Q&A & POLLS */}
          {studioTab === 'qa' && (
            <div className="ss-qa-grid ss-anim-fade">
              <div className="ss-col-stack">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitNewQuestion();
                  }}
                  className="ss-glass ss-panel"
                >
                  <div className="ss-panel-head">
                    <span className="ss-kicker">Add Client Question (Ctrl/Cmd+Enter)</span>
                    <div className="ss-row">
                      <span className="ss-muted-mono">
                        H:{qCounts.high} M:{qCounts.medium} L:{qCounts.low}
                      </span>
                      <button type="button" className="ss-btn ss-btn-ghost" onClick={sortQuestionsByPriority}>
                        Sort
                      </button>
                      <button
                        type="button"
                        className="ss-btn ss-btn-ghost"
                        onClick={() => copyText(buildQuestionsText(questions), 'Questions copied')}
                      >
                        <Copy size={11} /> Copy
                      </button>
                    </div>
                  </div>
                  <div className="ss-row-wrap">
                    <input
                      type="text"
                      className="ss-input"
                      style={{ flex: '2 1 220px' }}
                      value={newQText}
                      onChange={(e) => setNewQText(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                          e.preventDefault();
                          submitNewQuestion();
                        }
                      }}
                      placeholder="Ask something clear and actionable..."
                    />
                    <select
                      className="ss-select"
                      style={{ width: 92 }}
                      value={newQPriority}
                      onChange={(e) => setNewQPriority(e.target.value)}
                    >
                      <option value="high">HIGH</option>
                      <option value="medium">MED</option>
                      <option value="low">LOW</option>
                    </select>
                    <button type="submit" className="ss-btn ss-btn-peach">
                      Add
                    </button>
                  </div>
                </form>

                {questions.map((q, idx) => {
                  const pMeta = PRIORITY_META[q.priority] || PRIORITY_META.medium;
                  return (
                    <div
                      key={q.id}
                      className="ss-glass ss-panel"
                      style={{ borderLeft: `4px solid ${pMeta.color}` }}
                    >
                      <div className="ss-panel-head" style={{ alignItems: 'flex-start' }}>
                        <div style={{ flex: 1 }}>
                          <div className="ss-row-wrap">
                            <span
                              style={{
                                fontFamily: 'var(--ss-font-mono)',
                                fontSize: '0.62rem',
                                letterSpacing: '0.08em',
                                color: pMeta.color,
                              }}
                            >
                              {pMeta.label} PRIORITY · Q{idx + 1}
                            </span>
                            <select
                              className="ss-select"
                              style={{ width: 'auto', padding: '0.1rem 0.35rem', fontSize: '0.62rem' }}
                              value={q.priority}
                              onChange={(e) => {
                                markDirty();
                                setQuestions((prev) =>
                                  prev.map((x) => (x.id === q.id ? { ...x, priority: e.target.value } : x))
                                );
                              }}
                              aria-label="Question priority"
                            >
                              <option value="high">HIGH</option>
                              <option value="medium">MED</option>
                              <option value="low">LOW</option>
                            </select>
                          </div>

                          {editingQId === q.id ? (
                            <input
                              autoFocus
                              className="ss-input"
                              style={{ marginTop: '0.4rem' }}
                              value={q.text}
                              onChange={(e) => {
                                markDirty();
                                setQuestions((prev) =>
                                  prev.map((x) => (x.id === q.id ? { ...x, text: e.target.value } : x))
                                );
                              }}
                              onBlur={() => setEditingQId(null)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === 'Escape') setEditingQId(null);
                              }}
                            />
                          ) : (
                            <p style={{ margin: '0.35rem 0 0', fontSize: '0.9rem', fontWeight: 500, color: 'var(--ss-ink)' }}>
                              {q.text}
                            </p>
                          )}
                        </div>

                        <div className="ss-row">
                          <button type="button" className="ss-icon-btn" onClick={() => moveQuestion(idx, -1)} title="Move up" aria-label="Move up">
                            <ArrowUp size={13} />
                          </button>
                          <button type="button" className="ss-icon-btn" onClick={() => moveQuestion(idx, 1)} title="Move down" aria-label="Move down">
                            <ArrowDown size={13} />
                          </button>
                          <button type="button" className="ss-icon-btn peach" onClick={() => setEditingQId(q.id)} title="Edit" aria-label="Edit question">
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            className="ss-icon-btn danger"
                            onClick={() => {
                              markDirty();
                              setQuestions((prev) => prev.filter((x) => x.id !== q.id));
                            }}
                            title="Delete"
                            aria-label="Delete question"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      <div className="ss-row-wrap">
                        <input
                          type="text"
                          className="ss-input"
                          style={{ flex: '1 1 200px', fontSize: '0.78rem' }}
                          value={q.answer}
                          onChange={(e) => {
                            markDirty();
                            const val = e.target.value;
                            setItemAttr(recordAttribution(attrScope, `ans:${q.id}`, 'developer'));
                            setQuestions((prev) => prev.map((x) => (x.id === q.id ? { ...x, answer: val } : x)));
                          }}
                          placeholder="Client answer appears here (or type draft)..."
                        />
                        <button
                          type="button"
                          onClick={() => convertQuestionToPoll(q)}
                          className="ss-btn ss-btn-mint-soft"
                        >
                          Convert to Poll
                        </button>
                      </div>
                      {(() => {
                        const info = itemAttr[`ans:${q.id}`];
                        if (!info) return null;
                        const noteOwner = info.noteBy || info.overrodeBy || info.by || 'developer';
                        const isDevOverride = info.overrodeBy === 'developer' || (info.overrodeClient && !info.overrodeBy);
                        if (isDevOverride || (info.note && noteOwner === 'developer')) {
                          return (
                            <div className="ss-dev-comment-box">
                              <label className="ss-dev-comment-label">
                                Developer change comment (shown in reports)
                              </label>
                              <input
                                type="text"
                                className="ss-input"
                                style={{ fontSize: '0.76rem' }}
                                value={info.note || ''}
                                placeholder="Explain why you changed the client's update..."
                                onChange={(e) => {
                                  setItemAttr(recordChangeComment(attrScope, `ans:${q.id}`, e.target.value, 'developer'));
                                }}
                              />
                            </div>
                          );
                        }
                        if (info.note) {
                          return (
                            <div className="ss-sheet-dev-comment" style={{ marginTop: '0.5rem' }}>
                              <strong>Client comment:</strong> {info.note}
                            </div>
                          );
                        }
                        return null;
                      })()}
                    </div>
                  );
                })}
              </div>

              <div className="ss-col-stack">
                {polls.map((poll) => (
                  <div key={poll.id} className="ss-glass ss-panel">
                    <div className="ss-panel-head">
                      <h3 style={{ margin: 0, fontFamily: 'var(--ss-font-display)', fontSize: '0.9rem', color: 'var(--ss-ink)' }}>
                        {poll.question}
                      </h3>
                      <button
                        type="button"
                        className="ss-icon-btn danger"
                        onClick={() => {
                          markDirty();
                          setPolls((prev) => prev.filter((x) => x.id !== poll.id));
                        }}
                        aria-label="Delete poll"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className={poll.type === 'layout' ? 'ss-poll-grid-3' : 'ss-poll-grid-1'}>
                      {poll.options.map((opt) => {
                        const selected = poll.selected === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => votePoll(poll.id, opt.id, 'DEV')}
                            className={`ss-poll-opt ${selected ? 'selected' : ''}`}
                          >
                            {poll.type === 'layout' && <LayoutWireframe id={opt.id} />}
                            <div className="ss-panel-head" style={{ width: '100%' }}>
                              <span style={{ fontSize: '0.8rem', fontWeight: 500 }}>{opt.label}</span>
                              {selected && <CheckCircle2 size={14} color="#3ef0c6" />}
                            </div>
                            {opt.hint && <span className="ss-muted-mono">{opt.hint}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <form onSubmit={handleAddPoll} className="ss-glass ss-panel">
                  <span className="ss-kicker" style={{ color: '#3ef0c6' }}>+ New Decision Poll</span>
                  <input
                    type="text"
                    className="ss-input"
                    value={newPollQ}
                    onChange={(e) => setNewPollQ(e.target.value)}
                    placeholder="Poll question..."
                    maxLength={LIMITS.POLL_QUESTION_MAX}
                  />
                  <input
                    type="text"
                    className="ss-input"
                    value={newPollOpts}
                    onChange={(e) => setNewPollOpts(e.target.value)}
                    placeholder="Options separated by commas (2–10 unique)..."
                  />
                  <button type="submit" className="ss-btn ss-btn-mint-soft">
                    Create Poll
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* SUB-TAB: INSPIRATION BOARD */}
          {studioTab === 'inspiration' && (
            <div className="ss-col-stack ss-anim-fade">
              <div className="ss-grid-3">
                {references.map((ref) => (
                  <div key={ref.id} className="ss-glass ss-panel" style={{ justifyContent: 'space-between' }}>
                    <div className="ss-panel-head">
                      <span className={`ss-badge-actor ${ref.by === 'CLIENT' ? 'client' : 'dev'}`}>{ref.by}</span>
                      <button
                        type="button"
                        className="ss-icon-btn danger"
                        onClick={() => {
                          markDirty();
                          setReferences((prev) => prev.filter((x) => x.id !== ref.id));
                        }}
                        aria-label="Delete reference"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>

                    {ref.kind === 'color' && (
                      <div className="ss-row">
                        <button
                          type="button"
                          onClick={() => copyText(ref.value, `Copied ${ref.value}`)}
                          className="ss-swatch-btn"
                          style={{ backgroundColor: ref.value }}
                          title="Click to copy hex"
                        />
                        <div>
                          <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--ss-ink)' }}>{ref.label}</div>
                          <button
                            type="button"
                            onClick={() => copyText(ref.value, `Copied ${ref.value}`)}
                            className="ss-icon-btn"
                            style={{ padding: 0, gap: '0.25rem', fontFamily: 'var(--ss-font-mono)', fontSize: '0.72rem' }}
                          >
                            {ref.value} <Copy size={11} />
                          </button>
                        </div>
                      </div>
                    )}

                    {ref.kind === 'font' && (
                      <div>
                        <span className="ss-muted-mono">{ref.label}</span>
                        <div style={{ fontSize: '1.35rem', color: 'var(--ss-ink)', marginTop: '0.2rem', fontFamily: ref.value }}>
                          {title.slice(0, 26)}
                        </div>
                        <span style={{ fontFamily: 'var(--ss-font-mono)', fontSize: '0.7rem', color: '#ffcb9a' }}>{ref.value}</span>
                      </div>
                    )}

                    {ref.kind === 'website' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                        <span style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--ss-ink)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                          <Globe size={14} color="#3ef0c6" /> {ref.label}
                        </span>
                        {isSafeUrl(ref.value) && (
                          <a
                            href={ref.value}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontFamily: 'var(--ss-font-mono)', fontSize: '0.72rem', color: '#3ef0c6', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                          >
                            {ref.value} <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                    )}

                    {ref.kind === 'image' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                        <div className="ss-ref-img-frame">
                          <PrivateImage
                            projectId={linkedProject?.projectId}
                            token={linkedProject?.ownerToken}
                            value={ref.value}
                            alt={ref.label}
                            className="ss-ref-img"
                          />
                        </div>
                        <span style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--ss-ink)' }}>
                          {ref.label}
                        </span>
                      </div>
                    )}
                  </div>
                ))}

                <div className="ss-upload-hook">
                  <input
                    type="file"
                    id="inspiration-upload"
                    accept="image/png,image/jpeg"
                    multiple
                    hidden
                    onChange={handleInspirationUpload}
                  />

                  <label
                    htmlFor="inspiration-upload"
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: "10px",
                      cursor: "pointer",
                      padding: "15px"
                    }}
                  >
                    <UploadCloud size={26} />

                    <strong>Image &amp; Logo Upload</strong>

                    <span className="ss-muted-mono">
                      Click to upload images · PNG · JPG
                    </span>

                    <span className="ss-muted-mono">
                      Maximum 5 MB per image
                    </span>
                  </label>

                  {inspirationUploadError && (
                    <p style={{ color: "#ff9585" }}>
                      {inspirationUploadError}
                    </p>
                  )}

                  <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill,minmax(120px,1fr))",
                    gap: "12px",
                    marginTop: "15px"
                  }}>
                    {uploadedInspirationImages.map((image) => (
                      <div key={image.id} className="ss-glass ss-panel">
                        <img
                          src={image.url}
                          alt={image.name}
                          style={{
                            width: "100%",
                            height: "110px",
                            objectFit: "cover",
                            borderRadius: "5px"
                          }}
                        />

                        <p>{image.name}</p>

                        <button
                          type="button"
                          className="ss-btn ss-btn-ghost"
                          onClick={() => removeInspirationImage(image.id)}
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="ss-grid-3">
                <form onSubmit={handleAddColor} className="ss-glass ss-panel">
                  <span className="ss-field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Palette size={12} /> Add Color Swatch
                  </span>
                  <div className="ss-row">
                    <input
                      type="color"
                      value={newColorHex}
                      onChange={(e) => setNewColorHex(e.target.value)}
                      style={{ width: 42, height: 36, background: 'transparent', border: 'none', cursor: 'pointer' }}
                    />
                    <input
                      type="text"
                      className="ss-input"
                      value={newColorLabel}
                      onChange={(e) => setNewColorLabel(e.target.value)}
                      placeholder="Swatch name..."
                    />
                  </div>
                  <button type="submit" className="ss-btn ss-btn-ghost">Add Swatch</button>
                </form>

                <div className="ss-glass ss-panel">
                  <span className="ss-field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Type size={12} /> Add Font Specimen
                  </span>
                  <select className="ss-select" value={newFontName} onChange={(e) => setNewFontName(e.target.value)}>
                    {FONT_OPTIONS.map((font) => (
                      <option key={font} value={font}>
                        {font}
                      </option>
                    ))}
                  </select>
                  <button type="button" onClick={handleAddFont} className="ss-btn ss-btn-ghost">Add Font Card</button>
                </div>

                <form onSubmit={handleAddUrl} className="ss-glass ss-panel">
                  <span className="ss-field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Globe size={12} /> Add Website Link
                  </span>
                  <input
                    type="text"
                    className="ss-input"
                    value={newUrlLabel}
                    onChange={(e) => setNewUrlLabel(e.target.value)}
                    placeholder="Label..."
                  />
                  <div className="ss-row">
                    <input
                      type="url"
                      className="ss-input"
                      value={newUrlVal}
                      onChange={(e) => setNewUrlVal(e.target.value)}
                      placeholder="https://..."
                    />
                    <button type="submit" className="ss-btn ss-btn-ghost">Add</button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </main>
      )}

      {/* LENS 2: CLIENT VIEW (PREVIEW) */}
      {lens === 'client' && (
        <main className="ss-main-client ss-anim-fade">
          <div className="ss-client-hero">
            <span className="ss-badge-actor client" style={{ borderRadius: 999, padding: '0.28rem 0.85rem' }}>
              Previewing as Client
            </span>
            <h1>Welcome! Let&rsquo;s finalize your project.</h1>
            <p>
              Review the quick choices below for <strong>{title}</strong>. Share the live portal link via{' '}
              <strong>Generate &amp; Share</strong> when you&rsquo;re ready for your client to fill this out.
            </p>
          </div>

          <div className="ss-glass ss-stepper ss-scroll">
            {['Overview', 'Features', 'Choices', 'Moodboard', 'Approve'].map((step, i, arr) => (
              <div key={step} className="ss-step">
                <div className={`ss-step-num ${i < 2 || (i === 4 && clientApproved) ? 'done' : ''}`}>
                  {i < 2 || (i === 4 && clientApproved) ? <Check size={12} /> : i + 1}
                </div>
                <span style={{ fontSize: '0.78rem', fontWeight: 500, color: 'var(--ss-ink)' }}>{step}</span>
                {i < arr.length - 1 && <span className="ss-step-line" />}
              </div>
            ))}
          </div>

          <div className="ss-glass ss-client-card">
            <h2 className="ss-section-title">Quick Questions to Lock Scope</h2>
            {questions.length === 0 ? (
              <p className="ss-muted-mono">No open questions right now.</p>
            ) : (
              questions.map((q) => (
                <div key={q.id} className="ss-client-q">
                  <p style={{ margin: 0, fontSize: '0.9rem', fontWeight: 500, color: 'var(--ss-ink)' }}>{q.text}</p>
                  <input
                    type="text"
                    className="ss-input"
                    value={q.answer}
                    onFocus={() => {
                      answerBeforeEditRef.current[q.id] = q.answer;
                    }}
                    onChange={(e) => {
                      markDirty();
                      const val = e.target.value;
                      setQuestions((prev) => prev.map((x) => (x.id === q.id ? { ...x, answer: val } : x)));
                    }}
                    onBlur={() => {
                      const prev = answerBeforeEditRef.current[q.id] ?? '';
                      if (q.answer.trim() && q.answer.trim() !== prev.trim()) {
                        logActivity('CLIENT', `Answered: "${q.text.slice(0, 42)}"`);
                      }
                    }}
                    placeholder="Type your answer here..."
                  />
                </div>
              ))
            )}
          </div>

          {polls.map((poll) => (
            <div key={poll.id} className="ss-glass ss-client-card">
              <h2 className="ss-section-title">{poll.question}</h2>
              <div className="ss-poll-grid-3">
                {poll.options.map((opt) => {
                  const active = poll.selected === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => votePoll(poll.id, opt.id, 'CLIENT')}
                      className={`ss-poll-opt ${active ? 'selected' : ''}`}
                    >
                      {poll.type === 'layout' && <LayoutWireframe id={opt.id} />}
                      <div className="ss-panel-head" style={{ width: '100%' }}>
                        <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{opt.label}</span>
                        {active && <CheckCircle2 size={15} color="#3ef0c6" />}
                      </div>
                      {opt.hint && <span className="ss-muted-mono">{opt.hint}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="ss-glass ss-client-card">
            <h2 className="ss-section-title">Have a suggestion or extra idea?</h2>
            <div className="ss-row">
              <input
                type="text"
                className="ss-input"
                value={clientSuggestion}
                onChange={(e) => setClientSuggestion(e.target.value)}
                placeholder="e.g., Add a weekly subscription option..."
              />
              <button
                type="button"
                className="ss-btn ss-btn-mint"
                onClick={() => {
                  const msg = clientSuggestion.trim();
                  if (!msg) return;
                  logActivity('CLIENT', `Suggested: "${msg}"`);
                  setClientSuggestion('');
                  pushToast('Suggestion added to activity log', 'ok');
                }}
              >
                <Send size={13} /> Send
              </button>
            </div>
          </div>

          <div className="ss-glass ss-client-card" style={{ borderColor: 'rgba(62,240,198,0.4)' }}>
            <div className="ss-row-wrap" style={{ justifyContent: 'space-between' }}>
              <div>
                <h3 className="ss-section-title">Preview Sign-Off</h3>
                <p className="ss-muted-mono" style={{ marginTop: '0.25rem' }}>
                  {clientApproved
                    ? 'Preview marked approved — inspect the Final Brief dossier.'
                    : 'Toggle preview approval to see how the Final Brief updates.'}
                </p>
              </div>
              <div className="ss-row">
                <button
                  type="button"
                  className="ss-btn ss-btn-mint"
                  onClick={() => {
                    setClientApproved(true);
                    logActivity('CLIENT', 'Approved the preview brief');
                    pushToast('Client preview approved', 'ok');
                  }}
                >
                  {clientApproved ? 'Approved' : 'Approve Preview'}
                </button>
                {clientApproved && (
                  <button type="button" className="ss-btn ss-btn-ghost" onClick={() => setLens('final')}>
                    Final Brief <ArrowRight size={13} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </main>
      )}

      {/* LENS 3: FINAL BRIEF */}
      {lens === 'final' && (
        <main className="ss-main-final ss-anim-fade">
          <div className="ss-no-print ss-glass ss-print-toolbar">
            <div className="ss-row-wrap">
              <button
                type="button"
                onClick={() => {
                  const next = !devApproved;
                  setDevApproved(next);
                  logActivity('DEV', next ? 'Approved Final Brief preview' : 'Removed developer approval');
                }}
                className={`ss-btn ${devApproved ? 'ss-btn-peach' : 'ss-btn-peach-soft'}`}
              >
                {devApproved ? 'Dev Approved' : 'Approve as Dev'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !clientApproved;
                  setClientApproved(next);
                  logActivity('CLIENT', next ? 'Approved Final Brief preview' : 'Removed client approval');
                }}
                className={`ss-btn ${clientApproved ? 'ss-btn-mint' : 'ss-btn-mint-soft'}`}
              >
                {clientApproved ? 'Client Approved' : 'Approve as Client'}
              </button>
            </div>
            <div className="ss-row">
              <button
                type="button"
                className="ss-btn ss-btn-ghost"
                onClick={() =>
                  copyText(
                    buildMarkdownBrief({
                      title,
                      readiness: stats.readiness,
                      bothApproved,
                      briefBlocks,
                      deliverables: visibleDeliverables,
                      requirements,
                      questions,
                      polls,
                      references,
                    }),
                    'Markdown brief copied'
                  )
                }
              >
                <Copy size={13} /> Copy Markdown
              </button>
              <button type="button" className="ss-btn ss-btn-white" onClick={() => window.print()}>
                <Printer size={13} /> Print / Save PDF
              </button>
            </div>
          </div>

          <article className="ss-print-sheet">
            <header className="ss-sheet-header">
              <div>
                <div className="ss-sheet-kicker">
                  BriefReady · Agreed Scope Dossier
                  {linkedRevision ? ` · Revision ${linkedRevision}` : ''}
                  {` · ${stats.readiness}% Ready`}
                </div>
                <h1 className="ss-sheet-title">{title}</h1>
              </div>
              <div className={`ss-sheet-status ${bothApproved || linkedLocked ? 'locked' : 'open'}`}>
                {bothApproved || linkedLocked ? <Lock size={14} /> : <Unlock size={14} />}
                {bothApproved || linkedLocked ? 'Mutually Agreed & Locked' : 'Pending Dual Approval'}
              </div>
            </header>

            {originalRequest && (
              <section className="ss-sheet-quote-section">
                <h2 className="ss-sheet-h2">Original Client Request</h2>
                <p className="ss-sheet-quote-box">{originalRequest}</p>
              </section>
            )}

            {briefBlocks.length > 0 && (
              <section>
                <h2 className="ss-sheet-h2">Project Brief</h2>
                <div className="ss-grid-2">
                  {briefBlocks.map((b, bIdx) => (
                    <div key={b.id} className="ss-sheet-brief-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center' }}>
                        <h3 className="ss-sheet-h3">{b.label}</h3>
                        {renderStudioAttrBadge(`brief:${bIdx}`)}
                      </div>
                      <p style={{ margin: '0.25rem 0 0', fontSize: '0.88rem', lineHeight: 1.55, color: '#1a3335' }}>
                        {b.value || 'Pending'}
                      </p>
                      {itemAttr[`brief:${bIdx}`]?.note && (
                        <div className="ss-sheet-dev-comment">
                          <strong>
                            {(itemAttr[`brief:${bIdx}`].noteBy || itemAttr[`brief:${bIdx}`].overrodeBy || itemAttr[`brief:${bIdx}`].by) === 'client'
                              ? 'Client comment:'
                              : 'Developer comment:'}
                          </strong>{' '}
                          {itemAttr[`brief:${bIdx}`].note}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section>
              <h2 className="ss-sheet-h2">Agreed Deliverables ({deliverablesDone}/{visibleDeliverables.length})</h2>
              <div className="ss-grid-2" style={{ gap: '0.6rem' }}>
                {visibleDeliverables.length === 0 ? (
                  <span style={{ fontSize: '0.85rem', color: '#456361' }}>No deliverables confirmed yet.</span>
                ) : (
                  visibleDeliverables.map((d) => (
                    <div key={d.id} style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', fontSize: '0.86rem', color: '#1a3335' }}>
                      <span style={{ fontFamily: 'var(--ss-font-mono)', fontWeight: 700 }}>{d.done ? '☑' : '☐'}</span>
                      <span>{d.text}</span>
                      {renderStudioAttrBadge(`del:${d.id}`)}
                    </div>
                  ))
                )}
              </div>
            </section>

            <section>
              <h2 className="ss-sheet-h2">Requirements Summary ({requirements.length})</h2>
              <div style={{ overflowX: 'auto' }}>
                <table className="ss-sheet-table">
                  <thead>
                    <tr>
                      <th>Requirement</th>
                      <th>Category</th>
                      <th>Status</th>
                      <th>Details &amp; Evidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {requirements.map((r) => (
                      <tr key={r.id}>
                        <td style={{ fontWeight: 500 }}>
                          {r.title}
                          {renderStudioAttrBadge(`req:${r.id}`)}
                        </td>
                        <td style={{ fontFamily: 'var(--ss-font-mono)', fontSize: '0.72rem', color: '#456361' }}>
                          {r.category}
                        </td>
                        <td
                          style={{
                            fontFamily: 'var(--ss-font-mono)',
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            color: r.status === 'confirmed' ? '#0f766e' : r.status === 'unclear' ? '#b45309' : '#b91c1c',
                          }}
                        >
                          {r.status}
                        </td>
                        <td style={{ fontSize: '0.8rem', color: '#334d4b' }}>
                          {r.detail || '—'}
                          {r.evidence && (
                            <div style={{ fontSize: '0.72rem', color: '#587472', marginTop: '0.2rem', fontStyle: 'italic' }}>
                              &ldquo;{r.evidence}&rdquo;
                            </div>
                          )}
                          {itemAttr[`req:${r.id}`]?.note && (
                            <div className="ss-sheet-dev-comment">
                              <strong>
                                {(itemAttr[`req:${r.id}`].noteBy || itemAttr[`req:${r.id}`].overrodeBy || itemAttr[`req:${r.id}`].by) === 'client'
                                  ? 'Client comment:'
                                  : 'Developer comment:'}
                              </strong>{' '}
                              {itemAttr[`req:${r.id}`].note}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {questions.length > 0 && (
              <section>
                <h2 className="ss-sheet-h2">Client Decisions &amp; Answers</h2>
                <div className="ss-sheet-decisions">
                  {questions.map((q, qIdx) => {
                    const ctrl = controls?.[q.id];
                    const rawAns = String(q.answer || '').trim();
                    let formattedAns = rawAns || 'Pending client response';
                    if (rawAns && ctrl?.type === 'budget') {
                      try {
                        const b = JSON.parse(rawAns);
                        formattedAns = `${b.currency} ${b.min} – ${b.max}`;
                      } catch {
                        // keep raw
                      }
                    } else if (rawAns && (ctrl?.type === 'multiple' || ctrl?.type === 'locations')) {
                      try {
                        const arr = JSON.parse(rawAns);
                        if (Array.isArray(arr)) formattedAns = arr.join(', ');
                      } catch {
                        // keep raw
                      }
                    }
                    const matchedImgRef =
                      (ctrl?.type === 'image' || ctrl?.type === 'image_reference') && rawAns
                        ? references.find((r) => r.id === rawAns && r.kind === 'image')
                        : null;
                    if (matchedImgRef) {
                      formattedAns = matchedImgRef.label;
                    }
                    const matchedColorRef =
                      ctrl?.type === 'palette' && rawAns
                        ? references.find((r) => r.id === rawAns && r.kind === 'color')
                        : null;
                    const swatchHex =
                      matchedColorRef?.value ||
                      (ctrl?.type === 'color' && /^#[0-9A-Fa-f]{6}$/.test(rawAns) ? rawAns : '');

                    return (
                      <div key={q.id} className="ss-sheet-decision-row">
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center' }}>
                          <strong style={{ fontSize: '0.84rem', color: '#0f292b' }}>
                            {qIdx + 1}. {q.question || q.text}
                          </strong>
                          {renderStudioAttrBadge(`ans:${q.id}`)}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.25rem', fontSize: '0.84rem', color: '#1a3335' }}>
                          {swatchHex && (
                            <span
                              style={{
                                width: 14,
                                height: 14,
                                borderRadius: 3,
                                border: '1px solid rgba(0,0,0,0.2)',
                                backgroundColor: swatchHex,
                                display: 'inline-block',
                              }}
                            />
                          )}
                          <span>{formattedAns}</span>
                        </div>
                        {itemAttr[`ans:${q.id}`]?.note && (
                          <div className="ss-sheet-dev-comment">
                            <strong>
                              {(itemAttr[`ans:${q.id}`].noteBy || itemAttr[`ans:${q.id}`].overrodeBy || itemAttr[`ans:${q.id}`].by) === 'client'
                                ? 'Client comment:'
                                : 'Developer comment:'}
                            </strong>{' '}
                            {itemAttr[`ans:${q.id}`].note}
                          </div>
                        )}
                        {matchedImgRef && (
                          <div style={{ marginTop: '0.45rem' }}>
                            <PrivateImage
                              projectId={linkedProject?.projectId}
                              token={linkedProject?.ownerToken}
                              value={matchedImgRef.value}
                              alt={matchedImgRef.label}
                              className="ss-sheet-inline-img"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="ss-grid-2">
              <div>
                <h2 className="ss-sheet-h2">Poll Decisions</h2>
                {polls.length === 0 ? (
                  <span style={{ fontSize: '0.8rem', color: '#456361' }}>No polls attached yet.</span>
                ) : (
                  polls.map((p) => {
                    const chosen = p.options.find((o) => o.id === p.selected || o.label === p.selected);
                    return (
                      <div
                        key={p.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: '0.5rem',
                          fontSize: '0.8rem',
                          padding: '0.35rem 0',
                          borderBottom: '1px solid #e7eeec',
                        }}
                      >
                        <span style={{ color: '#456361' }}>{p.question}</span>
                        <strong>{chosen ? chosen.label : 'Pending'}</strong>
                      </div>
                    );
                  })
                )}
              </div>
              <div>
                <h2 className="ss-sheet-h2">Agreed Brand Palette</h2>
                <div className="ss-row-wrap">
                  {references
                    .filter((r) => r.kind === 'color')
                    .map((c) => (
                      <div
                        key={c.id}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          padding: '0.25rem 0.5rem',
                          borderRadius: 5,
                          border: '1px solid #d4e0de',
                          background: '#ffffff',
                          fontFamily: 'var(--ss-font-mono)',
                          fontSize: '0.72rem',
                        }}
                      >
                        <span
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: 3,
                            border: '1px solid rgba(0,0,0,0.18)',
                            backgroundColor: c.value,
                          }}
                        />
                        {c.label}: {c.value}
                      </div>
                    ))}
                </div>
              </div>
            </section>

            {(references.some((r) => r.kind === 'image' || r.kind === 'website' || r.kind === 'font') ||
              uploadedInspirationImages.length > 0) && (
              <section>
                <h2 className="ss-sheet-h2">Visual Inspiration &amp; Provided Images</h2>
                <div className="ss-sheet-gallery">
                  {references
                    .filter((r) => r.kind === 'image')
                    .map((ref) => (
                      <div key={ref.id} className="ss-sheet-img-card">
                        <PrivateImage
                          projectId={linkedProject?.projectId}
                          token={linkedProject?.ownerToken}
                          value={ref.value}
                          alt={ref.label}
                          className="ss-sheet-gallery-img"
                        />
                        <div className="ss-sheet-img-caption">{ref.label}</div>
                      </div>
                    ))}
                  {uploadedInspirationImages.map((imgItem) => (
                    <div key={imgItem.id} className="ss-sheet-img-card">
                      <img
                        src={imgItem.previewUrl}
                        alt={imgItem.label}
                        className="ss-sheet-gallery-img"
                      />
                      <div className="ss-sheet-img-caption">{imgItem.label} (pending upload)</div>
                    </div>
                  ))}
                  {references
                    .filter((r) => r.kind === 'website' || r.kind === 'font')
                    .map((ref) => (
                      <div key={ref.id} className="ss-sheet-brief-card">
                        <h3 className="ss-sheet-h3">{ref.label} ({ref.kind})</h3>
                        <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: '#1a3335', wordBreak: 'break-all' }}>
                          {ref.value}
                        </p>
                      </div>
                    ))}
                </div>
              </section>
            )}

            <footer className="ss-sheet-footer">
              <div>
                <div className="ss-sheet-h3">Developer Sign-Off</div>
                <div className="ss-sig-line">
                  {devApproved ? 'Approved — Lead Developer' : 'Pending signature'}
                </div>
              </div>
              <div>
                <div className="ss-sheet-h3">Client Sign-Off</div>
                <div className="ss-sig-line">
                  {clientApproved ? 'Approved — Client Representative' : 'Pending signature'}
                </div>
              </div>
            </footer>
          </article>
        </main>
      )}

      {/* SOURCE EVIDENCE SLIDE-OVER DRAWER */}
      {evidenceReq && (
        <div
          className="ss-no-print ss-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Source evidence for ${evidenceReq.title}`}
          onClick={() => setEvidenceReqId(null)}
        >
          <aside className="ss-glass ss-evidence-drawer ss-anim-fade" onClick={(e) => e.stopPropagation()}>
            <div className="ss-panel-head" style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '0.65rem' }}>
              <div>
                <span className="ss-kicker">Source Evidence</span>
                <h3 style={{ margin: '0.2rem 0 0', fontFamily: 'var(--ss-font-display)', fontSize: '1rem', color: 'var(--ss-ink)' }}>
                  {evidenceReq.title}
                </h3>
              </div>
              <button type="button" className="ss-icon-btn" onClick={() => setEvidenceReqId(null)} aria-label="Close evidence drawer">
                <X size={16} />
              </button>
            </div>

            {evidenceQuotes.length > 0 ? (
              <div className="ss-row-wrap">
                {evidenceQuotes.map((item, idx) => (
                  <button
                    key={item.id || idx}
                    type="button"
                    onClick={() => setEvidenceQuoteIdx(idx)}
                    className={`ss-pill ${evidenceQuoteIdx === idx ? 'active' : ''}`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            ) : (
              <p className="ss-muted-mono" style={{ margin: 0 }}>
                No explicit quote returned for this item; showing full request context below.
              </p>
            )}

            <div className="ss-evidence-box">
              <span className="ss-evidence-label">Selected Excerpt</span>
              {evidenceQuotes[evidenceQuoteIdx]?.quote || 'No quote attached.'}
            </div>

            <div className="ss-evidence-source-box ss-scroll">
              <span className="ss-evidence-label">Original Request Context</span>
              <p style={{ margin: '0.35rem 0 0', whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
                {renderHighlightedSource(originalRequest, evidenceQuotes[evidenceQuoteIdx]?.quote)}
              </p>
            </div>

            <div className="ss-row-wrap" style={{ marginTop: 'auto' }}>
              <button
                type="button"
                className="ss-btn ss-btn-mint-soft"
                onClick={() => {
                  setLens('studio');
                  setStudioTab('map');
                  setSelectedReqId(evidenceReq.id);
                  setEvidenceReqId(null);
                }}
              >
                Focus in X-Ray
              </button>
              <button
                type="button"
                className="ss-btn ss-btn-peach-soft"
                onClick={() => {
                  turnIntoQuestion(evidenceReq);
                  setEvidenceReqId(null);
                  setStudioTab('qa');
                }}
              >
                <MessageSquare size={12} /> Ask Client
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* ACTIVITY DRAWER */}
      {showActivity && (
        <aside className="ss-no-print ss-glass ss-drawer ss-anim-fade">
          <div className="ss-panel-head" style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '0.5rem' }}>
            <h3 style={{ margin: 0, fontFamily: 'var(--ss-font-display)', fontSize: '0.88rem', color: 'var(--ss-ink)', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <Bell size={14} color="#ffcb9a" /> Activity Timeline
            </h3>
            <button type="button" className="ss-icon-btn" onClick={() => setShowActivity(false)} aria-label="Close activity timeline">
              <X size={16} />
            </button>
          </div>
          {activity.map((item) => (
            <div key={item.id} className="ss-act-item">
              <div className="ss-panel-head">
                <span className={`ss-badge-actor ${item.actor === 'CLIENT' ? 'client' : 'dev'}`}>{item.actor}</span>
                <span className="ss-muted-mono">{item.time}</span>
              </div>
              <p style={{ margin: 0, color: 'var(--ss-ink-soft)', lineHeight: 1.4 }}>{item.text}</p>
            </div>
          ))}
        </aside>
      )}

      {/* TOAST STACK */}
      <div className="ss-no-print ss-toasts" aria-live="polite">
        {toasts.map((t) => {
          const border = t.tone === 'warn' ? '#fbbf24' : t.tone === 'info' ? '#ffcb9a' : '#3ef0c6';
          return (
            <div key={t.id} className="ss-glass ss-toast ss-anim-fade" style={{ borderColor: border }}>
              <span className="ss-dot" style={{ backgroundColor: border }} />
              <span>{t.msg}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}