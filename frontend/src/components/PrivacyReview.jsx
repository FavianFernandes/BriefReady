import { useEffect, useState, useRef } from "react";
import { API_URL } from "../services/portalApi";
import "./Round3.css";

export default function PrivacyReview({ text, onCancel, onSend, onManual }) {
  const modal = useRef(null);
  const [info, setInfo] = useState(null);
  const [keep, setKeep] = useState([]);
  const [err, setErr] = useState("");
  const [custom, setCustom] = useState(null);
  useEffect(() => {
    modal.current.showModal();
    const controller = new AbortController();
    fetch(API_URL + "/api/privacy/preview", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request: text }),
    })
      .then(async (r) => {
        if (!r.ok)
          throw new Error("Preview unavailable. Nothing was sent to Groq.");
        setInfo(await r.json());
      })
      .catch((e) => {
        if (!controller.signal.aborted) setErr(e.message);
      });
    return () => controller.abort();
  }, [text]);
  const chars = Array.from(text);
  let clean = "",
    cursor = 0;
  for (const hit of info?.findings || []) {
    clean += chars.slice(cursor, hit.start).join("");
    clean += keep.includes(hit.start)
      ? chars.slice(hit.start, hit.end).join("")
      : "[" + hit.kind.toUpperCase() + "]";
    cursor = hit.end;
  }
  const output = (custom ?? clean + chars.slice(cursor).join("")).trim();
  const send = async () => {
    try {
      const hash = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(output),
      );
      const hex = Array.from(new Uint8Array(hash), (x) =>
        x.toString(16).padStart(2, "0"),
      ).join("");
      onSend(output, hex);
    } catch {
      setErr("A secure connection is required for review.");
    }
  };
  return (
    <dialog
      className="br3 review"
      ref={modal}
      onCancel={onCancel}
      aria-label="Privacy review"
    >
      <small>BRIEFREADY / PRIVACY REVIEW</small>
      <h2>What should Groq see?</h2>
      <p>
        BriefReady checked this text on its server. The reviewed text becomes the project source. Choose Send for Groq analysis or start with an empty brief and add requirements yourself. Review names
        and business details yourself.
      </p>
      {err && <p role="alert">{err}</p>}
      {!info && !err && <p>Checking your message…</p>}
      {info && (
        <>
          <strong>{info.findings.length} possible sensitive items</strong>
          {info.findings.map((h) => (
            <label className="row" key={h.start}>
              <input
                type="checkbox"
                checked={!keep.includes(h.start)}
                disabled={h.mandatory || custom !== null}
                onChange={(e) =>
                  setKeep(
                    e.target.checked
                      ? keep.filter((x) => x !== h.start)
                      : [...keep, h.start],
                  )
                }
              />
              Hide {h.kind.replaceAll("_", " ")}{" "}
              {h.mandatory
                ? "(required)"
                : chars.slice(h.start, h.end).join("")}
            </label>
          ))}
          <label>
            Text to send
            <textarea
              value={custom ?? output}
              maxLength={12000}
              rows={7}
              onChange={(e) => setCustom(e.target.value)}
            />
          </label>
          {custom !== null && (
            <button onClick={() => setCustom(null)}>Reset manual edits</button>
          )}
        </>
      )}
      <div className="row">
        <button onClick={onCancel}>Cancel</button>
        <button disabled={!info||!output||output.length>12000} onClick={()=>onManual(output)}>Start manually without AI</button>
        <button
          disabled={!info || !output || output.length > 12000}
          className="go"
          onClick={send}
        >
          Send reviewed text
        </button>
      </div>
    </dialog>
  );
}
