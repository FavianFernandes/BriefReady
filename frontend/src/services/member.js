const fallback = crypto.randomUUID();
export function memberHeaders() {
  const headers = { "X-Participant": fallback };
  try {
    const id = localStorage.getItem("br.viewer") || fallback;
    localStorage.setItem("br.viewer", id);
    headers["X-Participant"] = id;
    headers["X-Display-Name"] = encodeURIComponent(
      localStorage.getItem("br.name") || "",
    );
  } catch {}
  return headers;
}
export function nameForSession() {
  try {
    return localStorage.getItem("br.name") || "";
  } catch {
    return "";
  }
}
