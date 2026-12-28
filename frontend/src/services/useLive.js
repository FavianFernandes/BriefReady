import { useEffect, useState } from "react";
import { API_URL } from "./portalApi";
export function color(p) {
  return (
    "hsl(" +
    (parseInt((p.public_id || p.session_id).slice(0, 7), 16) % 360) +
    " 80% 73%)"
  );
}
export function useLive(id, token, session, enabled) {
  const [connected, set] = useState(false);
  useEffect(() => {
    if (!enabled || !window.WebSocket) return;
    let closed = false,
      timer,
      ws,
      retry = 1500,
      last = 0;
    function open() {
      const link = new URL(
        API_URL + "/api/projects/" + id + "/live",
        location.origin,
      );
      link.protocol = link.protocol === "https:" ? "wss:" : "ws:";
      ws = new WebSocket(link);
      ws.onopen = () => ws.send(JSON.stringify({ token, session }));
      ws.onmessage = (ev) => {
        if (closed) return;
        const d = JSON.parse(ev.data);
        if (d.type === "ready") {
          set(true);
          retry = 1500;
        }
        if (d.type === "cursor") {
          window.dispatchEvent(new CustomEvent("br:cursor", { detail: d }));
          return;
        }
        if (d.type === "people" || d.type === "ready")
          window.dispatchEvent(new Event("br:people"));
        if (d.type === "refresh" || d.type === "ready")
          window.dispatchEvent(new Event("br:update"));
      };
      ws.onclose = () => {
        if (!closed) {
          set(false);
          timer = setTimeout(open, retry);
          retry = Math.min(30000, retry * 2);
        }
      };
    }
    function move(e) {
      if (
        ws.readyState !== 1 ||
        Date.now() - last < 135 ||
        !e.target.closest(".portal-card,.br3")
      )
        return;
      const tab = [
        ...document.querySelectorAll(".portal-jump-nav button"),
      ].findIndex((b) => b.classList.contains("active"));
      last = Date.now();
      ws.send(
        JSON.stringify({
          tab,
          x: Math.round(
            (e.pageX * 1000) / document.documentElement.scrollWidth,
          ),
          y: Math.round(
            (e.pageY * 1000) / document.documentElement.scrollHeight,
          ),
        }),
      );
    }
    open();
    document.addEventListener("pointermove", move);
    return () => {
      closed = true;
      clearTimeout(timer);
      document.removeEventListener("pointermove", move);
      ws?.close();
    };
  }, [id, session, token, enabled]);
  return connected;
}
