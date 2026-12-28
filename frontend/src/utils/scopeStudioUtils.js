export const STATUS_META = {
  confirmed: {
    label: 'Confirmed',
    color: '#3ef0c6',
    bg: 'rgba(62, 240, 198, 0.12)',
    border: 'rgba(62, 240, 198, 0.36)',
  },
  unclear: {
    label: 'Unclear',
    color: '#fbbf24',
    bg: 'rgba(251, 191, 36, 0.12)',
    border: 'rgba(251, 191, 36, 0.38)',
  },
  missing: {
    label: 'Missing',
    color: '#f87171',
    bg: 'rgba(248, 113, 113, 0.12)',
    border: 'rgba(248, 113, 113, 0.4)',
  },
};

export const PRIORITY_META = {
  high: { label: 'HIGH', color: '#f87171', rank: 0 },
  medium: { label: 'MED', color: '#fbbf24', rank: 1 },
  low: { label: 'LOW', color: '#3ef0c6', rank: 2 },
};

export const DEFAULT_REQ_CATEGORIES = [
  'feature',
  'deliverable',
  'design',
  'audience',
  'integration',
  'constraint',
  'timeline',
  'budget',
  'other',
];

export const DELIVERABLE_CATEGORIES = ['deliverable', 'feature'];

export const LIMITS = {
  TITLE_MAX: 120,
  ANSWERS_MAX: 200,
  POLLS_MAX: 30,
  POLL_QUESTION_MAX: 500,
  POLL_OPTIONS_MIN: 2,
  POLL_OPTIONS_MAX: 10,
  POLL_OPTION_MAX: 200,
  REFS_MAX: 50,
  REF_LABEL_MAX: 160,
  REF_VALUE_MAX: 2000,
};

let idCounter = 0;

export function createId(prefix = 'id') {
  idCounter += 1;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`.slice(0, 88);
  }
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`.slice(0, 88);
}

export function isSafeUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isValidHex(value) {
  return typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value.trim());
}

export function nowTimeLabel() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function normalizeStatus(status) {
  const s = String(status || '').trim().toLowerCase();
  if (s === 'confirmed' || s === 'unclear' || s === 'missing') return s;
  return 'unclear';
}

export function normalizePriority(priority) {
  const p = String(priority || '').trim().toLowerCase();
  if (p === 'high') return 'high';
  if (p === 'low') return 'low';
  return 'medium';
}

export function normalizeRefKind(kind) {
  const k = String(kind || '').trim().toLowerCase();
  if (k === 'url' || k === 'website') return 'website';
  if (k === 'image' || k === 'color' || k === 'font') return k;
  return 'website';
}

export function humanizeKey(key) {
  return String(key || '')
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

export function getVerbatimEvidence(rawEvidence, originalRequest) {
  if (typeof rawEvidence !== 'string' || typeof originalRequest !== 'string') return null;
  const trimmed = rawEvidence.trim();
  if (!trimmed) return null;
  const normalizedReq = originalRequest.replace(/\r\n?/g, '\n');
  const normalizedEv = trimmed.replace(/\r\n?/g, '\n');
  if (normalizedReq.includes(normalizedEv)) return normalizedEv;

  const unquoted = normalizedEv.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
  if (unquoted && normalizedReq.includes(unquoted)) return unquoted;
  return null;
}

export function detectContradiction(req) {
  const explicit = req?.contradictionWith || req?.contradiction_with || req?.conflict;
  if (typeof explicit === 'string' && explicit.trim()) return explicit.trim();

  if (req?.is_contradiction === true || req?.isContradiction === true) {
    return req?.detail || req?.reason || req?.explanation || 'Conflicting statement detected in request';
  }

  const text = String(req?.detail || req?.reason || req?.explanation || '');
  if (normalizeStatus(req?.status) === 'unclear' && /\b(contradict\w*|conflict\w*|incompatible|mutually exclusive)\b/i.test(text)) {
    return text.slice(0, 140);
  }
  return '';
}

export function suggestProjectTitle(rawReport) {
  const explicit = String(rawReport?.title || rawReport?.project_title || '').trim();
  if (explicit) return explicit.slice(0, LIMITS.TITLE_MAX);

  const brief = rawReport?.draft_brief;
  if (brief && typeof brief === 'object' && !Array.isArray(brief)) {
    for (const [key, val] of Object.entries(brief)) {
      if (/project|title|website|product/i.test(key)) {
        const str = typeof val === 'string' ? val : String(val?.value || '');
        if (str.trim()) return str.trim().slice(0, LIMITS.TITLE_MAX);
      }
    }
  }
  if (Array.isArray(brief)) {
    const match = brief.find((item) => /project|title|website|product/i.test(String(item?.label || '')));
    if (match?.value) return String(match.value).trim().slice(0, LIMITS.TITLE_MAX);
  }

  const pType = String(rawReport?.project_type || '').trim();
  if (pType) return pType.slice(0, LIMITS.TITLE_MAX);
  return 'Untitled Project Scope';
}

function normalizeBriefEntries(draftBrief) {
  if (Array.isArray(draftBrief)) {
    return {
      sourceFormat: 'array',
      entries: draftBrief.map((item, idx) => {
        if (typeof item === 'string') {
          return { id: createId(`b${idx}`), sourceKey: null, label: `Section ${idx + 1}`, value: item, status: 'confirmed' };
        }
        return {
          id: String(item?.id || createId(`b${idx}`)).slice(0, 88),
          sourceKey: item?.key || null,
          label: String(item?.label || item?.title || `Section ${idx + 1}`),
          value: Array.isArray(item?.value) ? item.value.join('\n') : String(item?.value ?? ''),
          status: item?.status || null,
          requirement_id: String(item?.requirement_id || ''),
        };
      }),
    };
  }

  if (draftBrief && typeof draftBrief === 'object') {
    return {
      sourceFormat: 'object',
      entries: Object.entries(draftBrief).map(([key, val], idx) => {
        if (val && typeof val === 'object' && !Array.isArray(val)) {
          return {
            id: createId(`b${idx}`),
            sourceKey: key,
            label: humanizeKey(val.label || key),
            value: Array.isArray(val.value) ? val.value.join('\n') : String(val.value ?? ''),
            status: val.status || null,
          };
        }
        return {
          id: createId(`b${idx}`),
          sourceKey: key,
          label: humanizeKey(key),
          value: Array.isArray(val) ? val.join('\n') : String(val ?? ''),
          status: null,
        };
      }),
    };
  }

  return { sourceFormat: 'array', entries: [] };
}

function normalizePollOptions(rawOptions) {
  if (!Array.isArray(rawOptions)) return [];
  const seen = new Set();
  const out = [];
  for (let i = 0; i < rawOptions.length; i += 1) {
    const opt = rawOptions[i];
    const label = String(typeof opt === 'string' ? opt : opt?.label || opt?.text || '')
      .trim()
      .slice(0, LIMITS.POLL_OPTION_MAX);
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: typeof opt === 'object' && opt?.id ? String(opt.id).slice(0, 88) : createId(`opt${i}`),
      label,
      hint: typeof opt === 'object' && opt?.hint ? String(opt.hint) : '',
    });
    if (out.length >= LIMITS.POLL_OPTIONS_MAX) break;
  }
  return out;
}

export function normalizeIncomingReport(rawReport) {
  const src = rawReport && typeof rawReport === 'object' ? rawReport : {};
  const originalRequest = String(src.original_request ?? src.request ?? '');
  const projectType = String(src.project_type || '');
  const title = suggestProjectTitle(src);

  const rawReqs = Array.isArray(src.requirements)
    ? src.requirements
    : Array.isArray(src.requirement_analysis)
    ? src.requirement_analysis
    : [];

  const reqIds = new Set();
  const requirements = rawReqs.map((r, idx) => {
    let id = String(r?.id || `r${idx + 1}`).slice(0, 88);
    if (reqIds.has(id)) id = createId('r');
    reqIds.add(id);

    const rawEv = r?.evidence ?? r?.source_quote ?? null;
    const verbatim = getVerbatimEvidence(rawEv, originalRequest);
    const status = normalizeStatus(r?.status);

    return {
      id,
      title: String(r?.title || r?.name || `Requirement ${idx + 1}`).slice(0, LIMITS.TITLE_MAX),
      category: String(r?.category || 'feature').trim().toLowerCase() || 'other',
      status,
      detail: String(r?.detail ?? r?.reason ?? r?.explanation ?? r?.description ?? ''),
      evidence: typeof rawEv === 'string' && rawEv.trim() ? rawEv.trim() : null,
      isVerbatimEvidence: Boolean(verbatim),
      contradictionWith: detectContradiction(r),
      isUserAdded: Boolean(r?.isUserAdded || r?.is_user_added),
      isEdited: Boolean(r?.isEdited || r?.is_edited),
    };
  });

  const { sourceFormat: briefFormat, entries: briefBlocks } = normalizeBriefEntries(src.draft_brief);

  const rawDeliverables = Array.isArray(src.deliverables)
    ? src.deliverables
    : Array.isArray(src.confirmed_deliverables)
    ? src.confirmed_deliverables
    : Array.isArray(src.checklist)
    ? src.checklist
    : [];

  const deliverables = rawDeliverables.map((d, idx) => {
    if (typeof d === 'string') {
      return { id: createId(`d${idx}`), text: d, done: false, reviewed: false, reqId: null };
    }
    return {
      id: String(d?.id || createId(`d${idx}`)).slice(0, 88),
      text: String(d?.text || d?.title || d?.label || d?.name || ''),
      done: Boolean(d?.done ?? d?.checked),
      reviewed: Boolean(d?.reviewed),
      reqId: d?.reqId ?? d?.requirement_id ?? null,
    };
  });

  const rawAnswers = src.answers && typeof src.answers === 'object' ? src.answers : {};
  const rawQuestions = Array.isArray(src.questions)
    ? src.questions
    : Array.isArray(src.client_questions)
    ? src.client_questions
    : [];

  const questions = rawQuestions.map((q, idx) => {
    if (typeof q === 'string') {
      const id = createId(`q${idx}`);
      return { id, text: q, priority: 'medium', reqId: '', answer: String(rawAnswers[id] ?? '') };
    }
    const id = String(q?.id || createId(`q${idx}`)).slice(0, 88);
    return {
      id,
      text: String(q?.text || q?.question || ''),
      priority: normalizePriority(q?.priority),
      reqId: String(q?.reqId ?? q?.requirement_id ?? ''),
      control: src.controls?.[id],
      answer: String(rawAnswers[id] ?? q?.answer ?? ''),
    };
  });

  const rawPolls = Array.isArray(src.polls) ? src.polls : [];
  const polls = rawPolls
    .slice(0, LIMITS.POLLS_MAX)
    .map((p, idx) => {
      const options = normalizePollOptions(p?.options);
      if (options.length < LIMITS.POLL_OPTIONS_MIN) return null;
      const selRaw = String(p?.selected_option ?? p?.selected ?? '');
      const matchedOpt = options.find((o) => o.id === selRaw || o.label === selRaw);
      return {
        id: String(p?.id || createId(`p${idx}`)).slice(0, 88),
        question: String(p?.question || '').slice(0, LIMITS.POLL_QUESTION_MAX),
        type: p?.type === 'layout' ? 'layout' : 'standard',
        selected: matchedOpt ? matchedOpt.id : '',
        options,
      };
    })
    .filter(Boolean);

  const rawRefs = Array.isArray(src.references) ? src.references : [];
  const references = rawRefs
    .slice(0, LIMITS.REFS_MAX)
    .map((ref, idx) => {
      const kind = normalizeRefKind(ref?.kind);
      const value = String(ref?.value || '').trim().slice(0, LIMITS.REF_VALUE_MAX);
      const isPrivateAsset = kind === 'image' && /^asset:[a-zA-Z0-9_-]+$/.test(value);
      if (kind === 'color' && !isValidHex(value)) return null;
      if (kind === 'website' && !isSafeUrl(value)) return null;
      if (kind === 'image' && !isPrivateAsset && !isSafeUrl(value)) return null;
      if (!value) return null;
      return {
        id: String(ref?.id || createId(`ref${idx}`)).slice(0, 88),
        kind,
        label: String(ref?.label || 'Reference').trim().slice(0, LIMITS.REF_LABEL_MAX),
        value: kind === 'color' ? value.toUpperCase() : value,
        by: ref?.by === 'CLIENT' ? 'CLIENT' : 'DEV',
      };
    })
    .filter(Boolean);

  const controls = src.controls && typeof src.controls === 'object' ? { ...src.controls } : {};

  return {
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
  };
}

export function buildReportPayload(state, baseReport) {
  const base = baseReport && typeof baseReport === 'object' ? baseReport : {};
  const originalRequest = state.originalRequest || '';

  const draftBrief =
    state.briefFormat === 'object'
      ? Object.fromEntries(
          state.briefBlocks.map((b, idx) => [
            b.sourceKey || b.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `section_${idx + 1}`,
            b.status ? { value: b.value, status: b.status } : b.value,
          ])
        )
      : state.briefBlocks.map((b) => ({
          id: b.id,
          label: b.label,
          value: b.value,
          ...(b.status ? { status: b.status } : {}),
          ...(b.requirement_id ? { requirement_id: b.requirement_id } : {}),
        }));

  const validQuestionIds = new Set(state.questions.map((q) => q.id));
  const answers = {};
  let answerCount = 0;
  for (const q of state.questions) {
    if (answerCount >= LIMITS.ANSWERS_MAX) break;
    if (!validQuestionIds.has(q.id)) continue;
    const trimmed = String(q.answer || '').trim();
    if (trimmed) {
      answers[q.id] = trimmed;
      answerCount += 1;
    }
  }

  return {
    ...base,
    title: String(state.title || 'Untitled Project Scope').trim().slice(0, LIMITS.TITLE_MAX),
    project_type: state.projectType || base.project_type || '',
    original_request: originalRequest,
    requirements: state.requirements.map((r) => ({
      id: r.id,
      title: String(r.title || '').slice(0, LIMITS.TITLE_MAX),
      name: String(r.title || '').slice(0, LIMITS.TITLE_MAX),
      category: r.category,
      status: normalizeStatus(r.status),
      detail: r.detail,
      reason: r.detail,
      evidence: getVerbatimEvidence(r.evidence, originalRequest),
      ...(r.contradictionWith ? { contradictionWith: r.contradictionWith } : {}),
      isUserAdded: Boolean(r.isUserAdded),
      isEdited: Boolean(r.isEdited),
    })),
    draft_brief: draftBrief,
    deliverables: state.deliverables.map((d) => ({
      id: d.id,
      text: d.text,
      checked: Boolean(d.done),
      done: Boolean(d.done),
      reviewed: Boolean(d.reviewed),
      requirement_id: d.reqId || null,
    })),
    questions: state.questions.map((q) => ({
      id: q.id,
      text: q.text,
      question: q.text,
      priority: normalizePriority(q.priority),
      requirement_id: q.reqId || q.requirement_id || '',
    })),
    controls: Object.fromEntries(state.questions.filter(q=>q.control).map(q=>[q.id,q.control])),
    answers,
    polls: state.polls.slice(0, LIMITS.POLLS_MAX).map((p) => {
      const opts = p.options.slice(0, LIMITS.POLL_OPTIONS_MAX);
      const chosen = opts.find((o) => o.id === p.selected || o.label === p.selected);
      return {
        id: p.id,
        question: String(p.question || '').slice(0, LIMITS.POLL_QUESTION_MAX),
        type: p.type === 'layout' ? 'layout' : 'standard',
        selected: p.selected || '',
        selected_option: chosen ? chosen.label : null,
        options: opts,
      };
    }),
    references: state.references.slice(0, LIMITS.REFS_MAX).map((ref) => ({
      id: ref.id,
      kind: normalizeRefKind(ref.kind),
      label: String(ref.label || '').slice(0, LIMITS.REF_LABEL_MAX),
      value: String(ref.value || '').slice(0, LIMITS.REF_VALUE_MAX),
      by: ref.by === 'CLIENT' ? 'CLIENT' : 'DEV',
    })),
  };
}

/**
 * Safely splits original_request into numbered lines and highlights exact verbatim
 * evidence substrings without overlapping spans or dangerouslySetInnerHTML.
 */
export function buildTranscriptSegments(originalRequest, requirements) {
  if (!originalRequest || typeof originalRequest !== 'string') return [];

  const text = originalRequest.replace(/\r\n?/g, '\n');
  const candidates = [];

  for (const req of requirements) {
    const ev = getVerbatimEvidence(req.evidence, text);
    if (!ev) continue;
    const start = text.indexOf(ev);
    if (start === -1) continue;
    candidates.push({
      start,
      end: start + ev.length,
      reqId: req.id,
      status: req.status,
      contradiction: Boolean(req.contradictionWith),
      length: ev.length,
    });
  }

  candidates.sort((a, b) => a.start - b.start || b.length - a.length);
  const nonOverlapping = [];
  let cursor = 0;
  for (const span of candidates) {
    if (span.start < cursor) continue;
    nonOverlapping.push(span);
    cursor = span.end;
  }

  const lines = text.split('\n');
  let lineOffset = 0;
  const output = [];

  lines.forEach((rawLine, idx) => {
    const lineStart = lineOffset;
    const lineEnd = lineStart + rawLine.length;
    lineOffset = lineEnd + 1;

    if (!rawLine.trim() && lines.length > 1) return;

    const parts = [];
    let pos = lineStart;

    for (const span of nonOverlapping) {
      if (span.end <= lineStart) continue;
      if (span.start >= lineEnd) break;

      const s = Math.max(span.start, lineStart);
      const e = Math.min(span.end, lineEnd);

      if (s > pos) {
        parts.push({ text: text.slice(pos, s) });
      }
      parts.push({
        text: text.slice(s, e),
        reqId: span.reqId,
        status: span.status,
        contradiction: span.contradiction,
      });
      pos = e;
    }

    if (pos < lineEnd) {
      parts.push({ text: text.slice(pos, lineEnd) });
    }

    output.push({
      id: `line_${idx + 1}`,
      num: String(idx + 1).padStart(2, '0'),
      parts: parts.length ? parts : [{ text: rawLine }],
    });
  });

  return output;
}

export function buildMarkdownBrief({
  title,
  readiness,
  bothApproved,
  briefBlocks,
  deliverables,
  requirements,
  questions,
  polls,
  references,
}) {
  const lines = [
    `# ${title}`,
    `**Status:** ${bothApproved ? 'MUTUALLY AGREED & LOCKED' : 'IN REVIEW'} | **Readiness:** ${readiness}%`,
    '',
  ];

  if (briefBlocks.length) {
    lines.push('## Project Brief');
    for (const b of briefBlocks) {
      lines.push(`### ${b.label}`, b.value || '_Pending_', '');
    }
  }

  lines.push('## Deliverables');
  if (deliverables.length) {
    for (const d of deliverables) {
      lines.push(`- [${d.done ? 'x' : ' '}] ${d.text}${d.reviewed ? ' *(reviewed)*' : ''}`);
    }
  } else {
    lines.push('- _No deliverables listed yet._');
  }
  lines.push('');

  lines.push('## Requirements Summary');
  for (const r of requirements) {
    lines.push(`- **${r.title}** (${r.status.toUpperCase()} · ${r.category}): ${r.detail}`);
  }
  lines.push('');

  if (questions.length) {
    lines.push('## Client Questions');
    for (const q of questions) {
      const pLabel = PRIORITY_META[q.priority]?.label || 'MED';
      lines.push(`- **[${pLabel}]** ${q.text}${q.answer ? ` — _Answer: ${q.answer}_` : ''}`);
    }
    lines.push('');
  }

  if (polls.length) {
    lines.push('## Key Decisions');
    for (const p of polls) {
      const chosen = p.options.find((o) => o.id === p.selected);
      lines.push(`- **${p.question}:** ${chosen ? chosen.label : 'Pending'}`);
    }
    lines.push('');
  }

  const colors = references.filter((r) => r.kind === 'color');
  if (colors.length) {
    lines.push('## Brand Palette');
    for (const c of colors) {
      lines.push(`- ${c.label}: \`${c.value}\``);
    }
  }

  return lines.join('\n');
}

export function buildDraftBriefText(briefBlocks) {
  return briefBlocks.map((b) => `${b.label}\n${b.value}`).join('\n\n');
}

export function buildChecklistText(deliverables) {
  return deliverables.map((d) => `- [${d.done ? 'x' : ' '}] ${d.text}`).join('\n');
}

export function buildQuestionsText(questions) {
  return questions
    .map((q, i) => `${i + 1}. [${PRIORITY_META[q.priority]?.label || 'MED'}] ${q.text}${q.answer ? `\n   Answer: ${q.answer}` : ''}`)
    .join('\n\n');
}