const RAW_API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
export const API_URL = RAW_API_URL.replace(/\/+$/, "");

function normalizeStatus(status = "") {
  const value = String(status).toLowerCase().replace(/\s+/g, "_");
  if (value === "confirmed") return "confirmed";
  if (value === "missing") return "missing";
  return "unclear";
}

function normalizeRequirements(raw = []) {
  if (!Array.isArray(raw)) return [];
  return raw.filter(Boolean).map((req, idx) => {
    const userAdded = Boolean(req.isUserAdded || req.source === "user");
    const status = normalizeStatus(req.status);
    const reason = req.reason ?? req.detail ?? req.explanation ?? "";
    const evidence =
      req.evidence ??
      req.source_quote ??
      req.source_quotation ??
      req.quotation ??
      "";

    return {
      ...req,
      id:
        req.id != null && String(req.id).trim() !== ""
          ? String(req.id)
          : `req-${idx + 1}`,
      title: req.title ?? req.name ?? "Untitled requirement",
      status,
      evidence: userAdded || status === "missing" ? "" : String(evidence),
      reason: String(reason),
      detail: String(reason),
      isUserAdded: userAdded,
      isEdited: Boolean(req.isEdited),
    };
  });
}

function normalizeBrief(rawBrief) {
  if (Array.isArray(rawBrief)) {
    return rawBrief
      .filter((item) => item != null)
      .map((item, idx) => {
        if (typeof item === "string") {
          return {
            label:
              rawBrief.length === 1 ? "Project Brief" : `Brief Section ${idx + 1}`,
            value: item,
            status: "unclear",
          };
        }
        return {
          ...item,
          label: item.label ?? item.title ?? `Field ${idx + 1}`,
          value: String(item.value ?? item.text ?? ""),
          status: normalizeStatus(item.status),
        };
      });
  }
  if (typeof rawBrief === "string" && rawBrief.trim()) {
    return [
      {
        label: "Project Brief",
        value: rawBrief.trim(),
        status: "unclear",
      },
    ];
  }
  return [];
}

function normalizeChecklist(data) {
  const raw = Array.isArray(data?.checklist)
    ? data.checklist
    : Array.isArray(data?.deliverables)
      ? data.deliverables
      : [];

  return raw
    .filter((item) => item != null)
    .map((item, idx) => {
      if (typeof item === "string") {
        return {
          id: `del-${idx + 1}`,
          text: item.trim(),
          checked: false,
          reviewed: false,
          status: "confirmed",
          isUserAdded: false,
          isEdited: false,
        };
      }
      const userAdded = Boolean(item.isUserAdded || item.source === "user");
      return {
        ...item,
        id:
          item.id != null && String(item.id).trim() !== ""
            ? String(item.id)
            : `del-${idx + 1}`,
        text: String(item.text ?? item.title ?? item.deliverable ?? "").trim(),
        checked: Boolean(item.checked ?? item.completed),
        reviewed: Boolean(item.reviewed),
        isUserAdded: userAdded,
        isEdited: Boolean(item.isEdited),
      };
    })
    .filter((item) => item.text);
}

function normalizeQuestions(raw = []) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item != null)
    .map((item, idx) => {
      if (typeof item === "string") {
        return {
          id: `q-${idx + 1}`,
          question: item.trim(),
          priority: "medium",
          isUserAdded: false,
          isEdited: false,
        };
      }
      const userAdded = Boolean(item.isUserAdded || item.source === "user");
      return {
        ...item,
        id:
          item.id != null && String(item.id).trim() !== ""
            ? String(item.id)
            : `q-${idx + 1}`,
        question: String(item.question ?? item.text ?? "").trim(),
        priority: item.priority ?? "medium",
        isUserAdded: userAdded,
        isEdited: Boolean(item.isEdited),
      };
    })
    .filter((item) => item.question);
}

export function normalizeAnalysisResponse(data, fallbackRequest = "") {
  return {
    ...data,
    project_type: data?.project_type ?? "",
    original_request: data?.original_request || fallbackRequest,
    requirements: normalizeRequirements(data?.requirements),
    draft_brief: normalizeBrief(data?.draft_brief),
    checklist: normalizeChecklist(data),
    questions: normalizeQuestions(data?.questions),
  };
}

export async function analyzeRequest(rawText) {
  const trimmed = String(rawText ?? "").trim();
  if (!trimmed) {
    throw new Error(
      "Please enter a client request before starting the analysis."
    );
  }

  let response;
  try {
    response = await fetch(`${API_URL}/api/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        request: trimmed,
      }),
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
          ? data.detail.map((item) => item.msg).filter(Boolean).join(" ")
          : "";
    throw new Error(
      detail || `Analysis failed (HTTP ${response.status}). Please try again.`
    );
  }

  return normalizeAnalysisResponse(data, trimmed);
}
