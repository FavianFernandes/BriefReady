import { suggestQuestionTypes } from "../../services/portalApi";

const suggestionCache = new Map();
const inFlightBatches = new Map();

function normalizeKey(question) {
  return String(question || "").trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Fetches suggested control types for a batch of questions once,
 * using an in-memory cache so keystrokes or re-renders never spam the API.
 */
export async function getCachedSuggestionsForBatch(questions = []) {
  const list = Array.isArray(questions) ? questions : [];
  const results = {};
  const uncached = [];

  for (const q of list) {
    const id = String(q?.id || "").trim();
    const text = String(q?.question || q?.text || "").trim();
    if (!id || !text) continue;

    const cacheKey = normalizeKey(text);
    if (suggestionCache.has(cacheKey)) {
      results[id] = { id, ...suggestionCache.get(cacheKey) };
    } else {
      uncached.push({ id, question: text, cacheKey });
    }
  }

  if (uncached.length === 0) {
    return results;
  }

  const batchSignature = uncached
    .map((item) => `${item.id}:${item.cacheKey}`)
    .sort()
    .join("|");

  let promise = inFlightBatches.get(batchSignature);
  if (!promise) {
    promise = suggestQuestionTypes(
      uncached.map(({ id, question }) => ({ id, question }))
    ).finally(() => {
      inFlightBatches.delete(batchSignature);
    });
    inFlightBatches.set(batchSignature, promise);
  }

  const apiSuggestions = await promise;
  const byId = new Map((Array.isArray(apiSuggestions) ? apiSuggestions : []).map((s) => [s.id, s]));

  for (const item of uncached) {
    const sug = byId.get(item.id) || { id: item.id, type: "text", needs_options: false };
    suggestionCache.set(item.cacheKey, {
      type: sug.type || "text",
      needs_options: Boolean(sug.needs_options),
    });
    results[item.id] = {
      id: item.id,
      type: sug.type || "text",
      needs_options: Boolean(sug.needs_options),
    };
  }

  return results;
}
