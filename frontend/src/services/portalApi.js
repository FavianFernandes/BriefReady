import {memberHeaders} from "./member";
export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/+$/, "");

const VALID_REQ_STATUS = new Set(["confirmed", "unclear", "missing"]);
const VALID_PRIORITY = new Set(["high", "medium", "low"]);
const VALID_REF_KINDS = new Set(["website", "image", "color", "font"]);
export const VALID_CONTROL_TYPES = new Set([
  "text",
  "yes_no",
  "single",
  "multiple",
  "image",
  "website",
  "color",
  "palette",
  "font",
  "date",
  "budget",
  "locations",
  "image_reference",
]);
export const CONTROL_NEEDS_OPTIONS = new Set([
  "single",
  "multiple",
  "image",
  "website",
  "palette",
  "font",
]);
export const CONTROL_REF_KIND = {
  image: "image",
  website: "website",
  palette: "color",
  font: "font",
};
export const DELIVERABLE_CATEGORIES = new Set(["deliverable", "feature"]);

export class PortalApiError extends Error {
  constructor(message, status = 0, detail = null) {
    super(message);
    this.name = "PortalApiError";
    this.status = status;
    this.detail = detail;
  }
}

function extractDetail(data) {
  if (!data) return "";
  if(data.detail?.message)return data.detail.message;
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data.detail)) {
    return data.detail
      .map((item) => {
        const loc = Array.isArray(item.loc) ? item.loc.slice(1).join(".") : "";
        return loc ? `${loc}: ${item.msg}` : item.msg;
      })
      .filter(Boolean)
      .join(" ");
  }
  return "";
}

function friendlyStatusMessage(status, detail) {
  if (status === 401) {
    return detail || "Access token is missing or invalid. Open the exact link provided to you.";
  }
  if (status === 403) {
    return detail || "Your role does not have permission to perform this action.";
  }
  if (status === 404) {
    return detail || "Project not found, or this access link does not belong to it.";
  }
  if (status === 409) {
    return detail || "Someone else updated this project first. Refresh to review and reconcile changes.";
  }
  if (status === 422) {
    return detail || "Some fields did not pass validation. Check URLs, hex colours, dates, and required fields.";
  }
  if (status === 423) {
    return detail || "This project is locked or its editing deadline has passed for your role.";
  }
  if (status === 429) {
    return detail || "Too many requests right now. Please wait a moment before trying again.";
  }
  if (status === 502) {
    return detail || "The AI service returned an invalid response. Please try again.";
  }
  if (status === 503) {
    return detail || "The project database is temporarily unavailable. Please retry in a moment.";
  }
  return detail || `Request failed (HTTP ${status}). Please try again.`;
}

async function requestJson(path, { method = "GET", token = "", body = undefined } = {}) {
  const headers = memberHeaders();
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new PortalApiError(
      `Unable to reach the BriefReady backend at ${API_URL}. Check your connection or try again.`,
      0
    );
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = extractDetail(data);
    throw new PortalApiError(friendlyStatusMessage(response.status, detail), response.status, data?.detail);
  }
  return data;
}

export function createProject({ content, editDeadline = null }) {
  return requestJson("/api/projects", {
    method: "POST",
    body: {
      content: sanitizeContentForSave(content),
      edit_deadline: editDeadline || null,
    },
  });
}

export function fetchProject(projectId, token) {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: "GET",
    token,
  });
}

export function updateProject(projectId, token, { expectedRevision, content, sessionId }) {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: "PUT",
    token,
    body: {
      expected_revision: expectedRevision,
      session_id: sessionId,
      content: sanitizeContentForSave(content),
    },
  });
}

// Upload an inspiration image using the raw File object
export async function uploadProjectImage(
  projectId,
  token,
  file,
  label,
  revision
) {
  const params = new URLSearchParams({
    expected_revision: String(revision),
  });

  const response = await fetch(
    `${API_URL}/api/projects/${encodeURIComponent(projectId)}/images?${params}`,
    {
      method: "POST",
      headers: { ...memberHeaders(),
        Authorization: `Bearer ${token}`,
        "Content-Type": file.type,
        "X-Image-Label": encodeURIComponent(label),
      },
      body: file,
    }
  );

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const detail = extractDetail(data);
    throw new PortalApiError(
      friendlyStatusMessage(response.status, detail),
      response.status,
      data?.detail
    );
  }

  return data;
}

// Retrieve a private project image
export async function fetchProjectImage(
  projectId,
  token,
  imageId,
  signal
) {
  const response = await fetch(
    `${API_URL}/api/projects/${encodeURIComponent(projectId)}/images/${encodeURIComponent(imageId)}`,
    {
      headers: { ...memberHeaders(),
        Authorization: `Bearer ${token}`,
      },
      signal,
      cache: "no-store",
    }
  );

  if (!response.ok) {
    throw new PortalApiError(
      friendlyStatusMessage(response.status, ""),
      response.status
    );
  }

  return response.blob();
}

export function suggestQuestionTypes(questions) {
  const payload = (Array.isArray(questions) ? questions : [])
    .filter((q) => q && String(q.id || "").trim() && String(q.question || q.text || "").trim())
    .slice(0, 200)
    .map((q) => ({
      id: String(q.id).trim().slice(0, 200),
      question: String(q.question || q.text).trim().slice(0, 4000),
    }));
  if (payload.length === 0) return Promise.resolve([]);
  return requestJson("/api/questions/suggest", {
    method: "POST",
    body: payload,
  });
}

export function fetchVersions(projectId, token, before = null) {
  const qs = before ? `?before=${encodeURIComponent(String(before))}` : "";
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/versions${qs}`, {
    method: "GET",
    token,
  });
}

export function fetchVersion(projectId, token, revision) {
  return requestJson(
    `/api/projects/${encodeURIComponent(projectId)}/versions/${encodeURIComponent(String(revision))}`,
    { method: "GET", token }
  );
}

export function compareVersions(projectId, token, revision, other) {
  return requestJson(
    `/api/projects/${encodeURIComponent(projectId)}/versions/${encodeURIComponent(String(revision))}/compare/${encodeURIComponent(String(other))}`,
    { method: "GET", token }
  );
}

export function restoreVersion(projectId, token, revision, expectedRevision) {
  return requestJson(
    `/api/projects/${encodeURIComponent(projectId)}/versions/${encodeURIComponent(String(revision))}/restore`,
    {
      method: "POST",
      token,
      body: { expected_revision: expectedRevision },
    }
  );
}

export function fetchActivity(projectId, token, after = 0) {
  const safeAfter = Math.max(0, Math.floor(Number(after) || 0));
  return requestJson(
    `/api/projects/${encodeURIComponent(projectId)}/activity?after=${safeAfter}`,
    { method: "GET", token }
  );
}

export function sendPresence(projectId, token, payload) {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/presence`, {
    method: "POST",
    token,
    body: payload,
  });
}

export function fetchNotifications(projectId, token) {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/notifications`, {
    method: "GET",
    token,
  });
}

export function markNotificationsRead(projectId, token, through) {
  return requestJson(
    `/api/projects/${encodeURIComponent(projectId)}/notifications/read`,
    {
      method: "POST",
      token,
      body: { through },
    }
  );
}

export function approveProject(projectId, token, expectedRevision) {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/approve`, {
    method: "POST",
    token,
    body: { expected_revision: expectedRevision },
  });
}

export function requestAccess(projectId, token,reason="") {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/request-access`, {
    body: { reason },
    method: "POST",
    token,
  });
}

export function reopenProject(projectId, token, { expectedRevision, editDeadline = null }) {
  return requestJson(`/api/projects/${encodeURIComponent(projectId)}/reopen`, {
    method: "POST",
    token,
    body: {
      expected_revision: expectedRevision,
      edit_deadline: editDeadline || null,
    },
  });
}

export function buildPortalLinks(projectId, ownerToken, clientToken) {
  const origin = window.location.origin;
  const safeId = encodeURIComponent(String(projectId));
  return {
    ownerLink: `${origin}/project/${safeId}#token=${encodeURIComponent(String(ownerToken))}`,
    clientLink: `${origin}/project/${safeId}#token=${encodeURIComponent(String(clientToken))}`,
  };
}

export function parseProjectRoute(
  pathname = window.location.pathname,
  hash = window.location.hash
) {
  const match = String(pathname || "").match(/^\/project\/([^/]+)\/?$/);
  if (!match) return null;
  let projectId = match[1];
  try {
    projectId = decodeURIComponent(projectId);
  } catch {
    projectId = match[1];
  }
  const cleanHash = String(hash || "").replace(/^#/, "");
  const params = new URLSearchParams(cleanHash);
  const token = params.get("token") || "";
  return { projectId, token };
}

export function toIsoWithOffset(localDatetimeValue) {
  const clean = String(localDatetimeValue || "").trim();
  if (!clean) return null;
  const dt = new Date(clean);
  if (Number.isNaN(dt.getTime())) return null;

  const pad = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const offsetMin = -dt.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const offH = pad(offsetMin / 60);
  const offM = pad(offsetMin % 60);

  return (
    `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}` +
    `T${pad(dt.getHours())}:${pad(dt.getMinutes())}:00${sign}${offH}:${offM}`
  );
}

export function isFutureIso(iso) {
  if (!iso) return false;
  const ts = new Date(iso).getTime();
  return !Number.isNaN(ts) && ts > Date.now() + 5000;
}

export function formatDisplayDate(iso) {
  if (!iso) return "No deadline";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  return dt.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function isSafeHttpUrl(raw) {
  try {
    const parsed = new URL(String(raw || "").trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function isValidHexColor(raw) {
  return /^#[0-9a-fA-F]{6}$/.test(String(raw || "").trim());
}

export async function copyToClipboard(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.appendChild(helper);
    helper.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(helper);
    return ok;
  } catch {
    return false;
  }
}

function makeUniqueId(candidate, fallbackPrefix, used) {
  let base = String(candidate ?? "").trim().slice(0, 88);
  if (!base) base = fallbackPrefix;
  let id = base;
  let suffix = 2;
  while (used.has(id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  used.add(id);
  return id;
}

function normalizeReqStatus(status) {
  const clean = String(status || "").toLowerCase().replace(/\s+/g, "_");
  return VALID_REQ_STATUS.has(clean) ? clean : "unclear";
}

function normalizeBriefStatus(status) {
  const clean = String(status || "").toLowerCase().replace(/\s+/g, "_");
  return clean === "confirmed" ? "confirmed" : "to_be_confirmed";
}

function normalizePriority(priority) {
  const clean = String(priority || "").toLowerCase().trim();
  return VALID_PRIORITY.has(clean) ? clean : "medium";
}

function sanitizeEvidence(rawEvidence, originalRequest, status, isManual) {
  if (isManual || status === "missing") return null;
  const raw = String(rawEvidence ?? "").trim();
  if (!raw) return null;
  if (originalRequest.includes(raw)) return raw;
  const stripped = raw.replace(/^["'\u201C\u201D]+|["'\u201C\u201D]+$/g, "").trim();
  if (stripped && originalRequest.includes(stripped)) return stripped;
  return null;
}

export function serializeReportFromApp(result, originalRequestFallback = "", visibleChecklist = null) {
  const originalRequest = String(result?.original_request || originalRequestFallback || "").trim();

  const usedReqIds = new Set();
  const reqIdMap = new Map();
  const requirements = (Array.isArray(result?.requirements) ? result.requirements : [])
    .filter((r) => r && String(r.title || "").trim())
    .map((r, idx) => {
      const oldId = String(r.id ?? `R${idx + 1}`);
      const id = makeUniqueId(oldId, `R${idx + 1}`, usedReqIds);
      reqIdMap.set(oldId, id);
      const status = normalizeReqStatus(r.status);
      const isManual = Boolean(r.isUserAdded || r.source === "user");
      return {
        id,
        category: String(r.category || "other").toLowerCase().trim() || "other",
        title: String(r.title).trim(),
        detail: String(r.reason ?? r.detail ?? "").trim(),
        status,
        evidence: sanitizeEvidence(r.evidence, originalRequest, status, isManual),
      };
    });

  const draft_brief = (Array.isArray(result?.draft_brief) ? result.draft_brief : [])
    .filter(Boolean)
    .map((b, idx) => {
      const rawReqId = String(b.requirement_id ?? "");
      return {
        label: String(b.label ?? `Field ${idx + 1}`).trim() || `Field ${idx + 1}`,
        value: String(b.value ?? ""),
        status: normalizeBriefStatus(b.status),
        requirement_id: rawReqId ? (reqIdMap.get(rawReqId) ?? "") : "",
      };
    });

  const rawChecklist = Array.isArray(result?.deliverables)
    ? result.deliverables
    : Array.isArray(visibleChecklist)
      ? visibleChecklist.map((entry) => entry?.item ?? entry)
      : Array.isArray(result?.checklist)
        ? result.checklist
        : [];

  const usedCheckIds = new Set();
  const checklist = rawChecklist
    .filter((item) => item && String(item.text || "").trim())
    .map((item, idx) => {
      const rawReqId = String(item.requirement_id ?? "");
      return {
        id: makeUniqueId(item.id, `D${idx + 1}`, usedCheckIds),
        text: String(item.text).trim(),
        requirement_id: rawReqId ? (reqIdMap.get(rawReqId) ?? "") : "",
        checked: Boolean(item.checked ?? item.done),
      };
    });

  const usedQIds = new Set();
  const qIdMap = new Map();
  const questions = (Array.isArray(result?.questions) ? result.questions : [])
    .filter((q) => q && String(q.question || q.text || "").trim())
    .map((q, idx) => {
      const oldId = String(q.id ?? `Q${idx + 1}`);
      const id = makeUniqueId(oldId, `Q${idx + 1}`, usedQIds);
      qIdMap.set(oldId, id);
      const rawReqId = String(q.requirement_id ?? q.reqId ?? "");
      return {
        id,
        question: String(q.question || q.text).trim(),
        priority: normalizePriority(q.priority),
        requirement_id: rawReqId ? (reqIdMap.get(rawReqId) ?? rawReqId) : "",
      };
    });

  const controls = {};
  if (result?.controls && typeof result.controls === "object") {
    Object.entries(result.controls).forEach(([rawQId, ctrl]) => {
      const mappedQId = qIdMap.get(rawQId) || rawQId;
      if (!usedQIds.has(mappedQId) || !ctrl || typeof ctrl !== "object") return;
      const type = VALID_CONTROL_TYPES.has(ctrl.type) ? ctrl.type : "text";
      const options = CONTROL_NEEDS_OPTIONS.has(type) && Array.isArray(ctrl.options)
        ? ctrl.options.map((o) => String(o || "").trim()).filter(Boolean).slice(0, 20)
        : [];
      controls[mappedQId] = {
        type,
        options,
        required: Boolean(ctrl.required),
      };
    });
  }

  const rawAnswers = result?.answers && typeof result.answers === "object" ? result.answers : {};
  const answers = {};
  Object.entries(rawAnswers).forEach(([rawQId, val]) => {
    const mappedQId = qIdMap.get(rawQId) || rawQId;
    if (usedQIds.has(mappedQId) && String(val ?? "").trim() !== "") {
      answers[mappedQId] = String(val);
    }
  });

  return {
    original_request: originalRequest,
    requirements,
    draft_brief,
    checklist,
    questions,
    controls,
    answers,

    polls: Array.isArray(result?.polls)
      ? result.polls.map((p) => {
          const rawOpts = Array.isArray(p.options) ? p.options : [];
          const stringOpts = rawOpts.map((o) => (typeof o === "string" ? o : o.label)).filter(Boolean);
          const rawSel = p.selected_option ?? p.selected ?? null;
          let resolvedSel = null;
          if (rawSel) {
            const found = rawOpts.find((o) =>
              typeof o === "string" ? o === rawSel : o.id === rawSel || o.label === rawSel
            );
            resolvedSel = found ? (typeof found === "string" ? found : found.label) : null;
          }
          return {
            ...p,
            selected_option: resolvedSel,
            options: stringOpts,
          };
        })
      : [],

    references: Array.isArray(result?.references)
      ? result.references
      : [],
  };
}

export function sanitizeContentForSave(content) {
  const report = content?.report || {};
  const originalRequest = String(report.original_request || "");

  const usedReqIds = new Set();
  const requirements = (Array.isArray(report.requirements) ? report.requirements : [])
    .filter((r) => r && String(r.title || "").trim())
    .map((r, idx) => {
      const status = normalizeReqStatus(r.status);
      return {
        id: makeUniqueId(r.id, `R${idx + 1}`, usedReqIds),
        category: String(r.category || "other").toLowerCase().trim() || "other",
        title: String(r.title).trim(),
        detail: String(r.detail ?? "").trim(),
        status,
        evidence: sanitizeEvidence(r.evidence, originalRequest, status, false),
      };
    });

  const draft_brief = (Array.isArray(report.draft_brief) ? report.draft_brief : [])
    .filter(Boolean)
    .map((b, idx) => ({
      label: String(b.label ?? `Field ${idx + 1}`).trim() || `Field ${idx + 1}`,
      value: String(b.value ?? ""),
      status: normalizeBriefStatus(b.status),
      requirement_id: String(b.requirement_id ?? ""),
    }));

  const usedCheckIds = new Set();
  const checklist = (Array.isArray(report.checklist) ? report.checklist : [])
    .filter((item) => item && String(item.text || "").trim())
    .map((item, idx) => ({
      id: makeUniqueId(item.id, `D${idx + 1}`, usedCheckIds),
      text: String(item.text).trim(),
      requirement_id: String(item.requirement_id ?? ""),
      checked: Boolean(item.checked),
    }));

  const usedQIds = new Set();
  const validQIds = new Set();
  const questions = (Array.isArray(report.questions) ? report.questions : [])
    .filter((q) => q && String(q.question || q.text || "").trim())
    .map((q, idx) => {
      const id = makeUniqueId(q.id, `Q${idx + 1}`, usedQIds);
      validQIds.add(id);
      return {
        id,
        question: String(q.question || q.text).trim(),
        priority: normalizePriority(q.priority),
        requirement_id: String(q.requirement_id ?? q.reqId ?? ""),
      };
    });

  const usedRefIds = new Set();
  const refKindById = new Map();
  const references = (Array.isArray(content?.references) ? content.references : [])
    .filter((ref) => ref && String(ref.label || "").trim() && String(ref.value || "").trim())
    .slice(0, 50)
    .map((ref, idx) => {
      const kind = VALID_REF_KINDS.has(ref.kind) ? ref.kind : "website";
      const id = makeUniqueId(ref.id, `REF${idx + 1}`, usedRefIds);
      refKindById.set(id, kind);
      return {
        id,
        kind,
        label: String(ref.label).trim().slice(0, 160),
        value: String(ref.value).trim().slice(0, 2000),
      };
    });

  const controls = {};
  if (content?.controls && typeof content.controls === "object") {
    Object.entries(content.controls).forEach(([qid, ctrl]) => {
      if (!validQIds.has(qid) || !ctrl || typeof ctrl !== "object") return;
      const type = VALID_CONTROL_TYPES.has(ctrl.type) ? ctrl.type : "text";
      const required = Boolean(ctrl.required);
      let options = [];
      if (CONTROL_NEEDS_OPTIONS.has(type)) {
        const seen = new Set();
        const rawOpts = Array.isArray(ctrl.options) ? ctrl.options : [];
        for (const opt of rawOpts) {
          const clean = String(opt || "").trim().slice(0, 200);
          if (!clean) continue;
          const lower = clean.toLowerCase();
          if (seen.has(lower)) continue;
          if (CONTROL_REF_KIND[type] && refKindById.get(clean) !== CONTROL_REF_KIND[type]) {
            continue;
          }
          seen.add(lower);
          options.push(clean);
          if (options.length >= 20) break;
        }
        if (options.length < 2) {
          throw new PortalApiError("Add at least two valid options or matching references for "+qid+" before saving.",422);
        }
      }
      controls[qid] = { type, options, required };
    });
  }

  const answers = {};
  if (content?.answers && typeof content.answers === "object") {
    Object.entries(content.answers).forEach(([k, v]) => {
      if (!validQIds.has(k)) return;
      const text = String(v ?? "");
      if (text.trim().length > 0 && Object.keys(answers).length < 200) {
        answers[k] = text;
      }
    });
  }

  const usedPollIds = new Set();
  const polls = (Array.isArray(content?.polls) ? content.polls : [])
    .filter((p) => p && String(p.question || "").trim())
    .slice(0, 30)
    .map((p, idx) => {
      const cleanOptions = (Array.isArray(p.options) ? p.options : [])
        .map((o) => String(o || "").trim().slice(0, 200))
        .filter(Boolean)
        .filter((o, i, arr) => arr.indexOf(o) === i)
        .slice(0, 10);
      const selected =
        p.selected_option && cleanOptions.includes(p.selected_option)
          ? p.selected_option
          : null;
      return {
        id: makeUniqueId(p.id, `P${idx + 1}`, usedPollIds),
        question: String(p.question).trim().slice(0, 500),
        options: cleanOptions,
        selected_option: selected,
      };
    })
    .filter((p) => p.options.length >= 2);

  return {
    ...(content?.execution ? {execution: content.execution} : {}),
    title: String(content?.title || "Untitled Project").trim().slice(0, 120) || "Untitled Project",
    report: {
      original_request: originalRequest,
      requirements,
      draft_brief,
      checklist,
      questions,
    },
    controls,
    answers,
    polls,
    references,
  };
}

export function createStarterPolls() {
  const stamp = Date.now();
  return [
    {
      id: `P-${stamp}-1`,
      question: "Which visual direction fits your brand best?",
      options: ["Minimal & clean", "Classic & editorial", "Bold & modern", "Warm & friendly"],
      selected_option: null,
    },
    {
      id: `P-${stamp}-2`,
      question: "Which colour mood do you prefer?",
      options: ["Light neutral", "Dark sleek", "Vibrant accents", "Earthy tones"],
      selected_option: null,
    },
  ];
}

export function isPrivateAssetValue(value) {
  return /^asset:[a-zA-Z0-9_-]+$/.test(String(value || "").trim());
}
