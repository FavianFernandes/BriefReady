const ATTR_PREFIX = "briefready_attr_";
const LINK_KEY = "briefready_linked_project";
const CHANNEL_NAME = "briefready_sync_v1";

let sharedChannel = null;
function getChannel() {
  if (typeof BroadcastChannel === "undefined") return null;
  if (!sharedChannel) {
    sharedChannel = new BroadcastChannel(CHANNEL_NAME);
  }
  return sharedChannel;
}

export function loadLinkedProject() {
  try {
    const raw = localStorage.getItem(LINK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.projectId && parsed.ownerToken) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveLinkedProject(info) {
  try {
    if (!info || !info.projectId || !info.ownerToken) {
      localStorage.removeItem(LINK_KEY);
      return;
    }
    localStorage.setItem(
      LINK_KEY,
      JSON.stringify({
        projectId: info.projectId,
        ownerToken: info.ownerToken,
        clientToken: info.clientToken || "",
      })
    );
  } catch {
    // ignore storage errors
  }
}

export function loadAttributionMap(scopeKey = "studio") {
  try {
    const raw = localStorage.getItem(`${ATTR_PREFIX}${scopeKey}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function recordAttribution(scopeKey = "studio", itemKey, actor) {
  if (!itemKey || !actor) return {};
  const cleanActor = String(actor).toLowerCase() === "client" ? "client" : "developer";
  const current = loadAttributionMap(scopeKey);
  const prev = current[itemKey] || {};
  const isNewOverride = Boolean(prev.by && prev.by !== cleanActor);
  const keepSameOverride = Boolean(!isNewOverride && prev.overrodeBy === cleanActor);
  const overrodeBy = isNewOverride || keepSameOverride ? cleanActor : null;
  const overrodeFrom = isNewOverride ? prev.by : keepSameOverride ? prev.overrodeFrom : null;
  const next = {
    ...current,
    [itemKey]: {
      ...prev,
      by: cleanActor,
      at: new Date().toISOString(),
      overrodeBy,
      overrodeFrom,
      overrodeClient: overrodeBy === "developer",
    },
  };
  try {
    localStorage.setItem(`${ATTR_PREFIX}${scopeKey}`, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  const ch = getChannel();
  if (ch) {
    try {
      ch.postMessage({ type: "attr_updated", scopeKey, map: next });
    } catch {
      // ignore
    }
  }
  return next;
}

export function recordChangeComment(scopeKey = "studio", itemKey, comment, actor = null) {
  if (!itemKey) return {};
  const current = loadAttributionMap(scopeKey);
  const prev = current[itemKey] || { by: actor || "developer" };
  const cleanNoteBy = actor
    ? String(actor).toLowerCase() === "client"
      ? "client"
      : "developer"
    : prev.overrodeBy || prev.by || "developer";
  const next = {
    ...current,
    [itemKey]: {
      ...prev,
      note: String(comment ?? ""),
      noteBy: cleanNoteBy,
      noteAt: new Date().toISOString(),
    },
  };
  try {
    localStorage.setItem(`${ATTR_PREFIX}${scopeKey}`, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  const ch = getChannel();
  if (ch) {
    try {
      ch.postMessage({ type: "attr_updated", scopeKey, map: next });
    } catch {
      // ignore
    }
  }
  return next;
}

export function broadcastProjectSync(projectId, projectView, sourceRole) {
  const ch = getChannel();
  if (!ch || !projectId || !projectView) return;
  try {
    ch.postMessage({
      type: "project_updated",
      projectId,
      project: projectView,
      sourceRole,
      at: new Date().toISOString(),
    });
  } catch {
    // ignore
  }
}

export function subscribeCollabSync(handler) {
  const ch = getChannel();
  const onChannel = (event) => {
    if (event?.data) handler(event.data);
  };
  const onStorage = (event) => {
    if (event.key && event.key.startsWith(ATTR_PREFIX)) {
      const scopeKey = event.key.slice(ATTR_PREFIX.length);
      try {
        const map = JSON.parse(event.newValue || "{}");
        handler({ type: "attr_updated", scopeKey, map });
      } catch {
        // ignore
      }
    }
  };
  if (ch) ch.addEventListener("message", onChannel);
  window.addEventListener("storage", onStorage);
  return () => {
    if (ch) ch.removeEventListener("message", onChannel);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Derives section-level fallback attribution from backend ActivityEvent[]
 * so cross-browser sessions also see "Updated by Developer/Client".
 */
export function deriveSectionAttribution(activityEvents = []) {
  const sectionMap = {};
  const list = Array.isArray(activityEvents) ? activityEvents : [];
  for (const ev of list) {
    const actor = ev?.actor === "client" ? "client" : "developer";
    const at = ev?.created_at || "";
    const text = `${ev?.action || ""} ${(ev?.changes || []).join(" ")}`.toLowerCase();
    if (/requirement/.test(text)) sectionMap.requirements = { by: actor, at };
    if (/brief/.test(text)) sectionMap.brief = { by: actor, at };
    if (/deliverable|checklist/.test(text)) sectionMap.deliverables = { by: actor, at };
    if (/question|control/.test(text)) sectionMap.questions = { by: actor, at };
    if (/answer|decision/.test(text)) sectionMap.answers = { by: actor, at };
    if (/poll/.test(text)) sectionMap.polls = { by: actor, at };
    if (/reference|image/.test(text)) sectionMap.references = { by: actor, at };
    if (/title/.test(text)) sectionMap.title = { by: actor, at };
  }
  return sectionMap;
}
