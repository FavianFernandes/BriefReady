import { useEffect, useState, useRef } from "react";
import { color } from "../services/useLive";
import "./Team.css";
function Cursors({ people }) {
  const nodes = useRef(new Map());
  useEffect(() => {
    function render({ detail: d }) {
      const node = nodes.current.get(d.id);
      if (!node) return;
      const tab = [
        ...document.querySelectorAll(".portal-jump-nav button"),
      ].findIndex((b) => b.classList.contains("active"));
      if (tab !== d.tab) return;
      node.style.left =
        Math.min(
          innerWidth - 110,
          (d.x * document.documentElement.scrollWidth) / 1000 - scrollX,
        ) + "px";
      node.style.top =
        (d.y * document.documentElement.scrollHeight) / 1000 - scrollY + "px";
      node.animate(
        [
          { opacity: 1, offset: 0 },
          { opacity: 1, offset: 0.65 },
          { opacity: 0 },
        ],
        { duration: 1600 },
      );
    }
    window.addEventListener("br:cursor", render);
    return () => window.removeEventListener("br:cursor", render);
  }, []);
  return people.map((p) => (
    <span
      aria-hidden
      key={p.public_id}
      ref={(n) => {
        if (n) nodes.current.set(p.public_id, n);
        else nodes.current.delete(p.public_id);
      }}
      className="br-cursor"
      style={{ color: color(p) }}
    >
      ◥ {p.name}
    </span>
  ));
}
export function Room({ people, session, connected, name, onName, draft }) {
  const [value, set] = useState(name);
  const report = draft.report;
  function label(k) {
    if (!k) return "Viewing";
    const id = k.slice(k.indexOf(":") + 1);
    return (
      "Editing " +
      (report.questions.find((x) => x.id === id)?.question ||
        report.requirements.find((x) => x.id === id)?.title ||
        report.checklist.find((x) => x.id === id)?.text ||
        draft.polls.find((x) => x.id === id)?.question ||
        (k.startsWith("brief:") && report.draft_brief[Number(id)]?.label) ||
        k)
    );
  }
  return (
    <section className="br-room">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) {
            try {
              localStorage.setItem("br.name", value.trim());
            } catch {}
            onName(value.trim());
          }
        }}
      >
        <span className={connected ? "on" : ""}>
          {connected ? "● Live" : "Periodic sync"}
        </span>
        <input
          value={value}
          onChange={(e) => set(e.target.value)}
          aria-label="Display name"
          placeholder="Your display name"
          maxLength={48}
        />
        <button disabled={!value.trim() || value.trim() === name}>
          Set name
        </button>
      </form>
      {people.map((p) => (
        <div
          className="br-person"
          key={p.public_id || p.session_id}
          style={{ "--person": color(p) }}
        >
          <b>
            {p.name}
            {p.session_id === session ? " (you)" : ""}
          </b>{" "}
          · {p.role} <small>{label(p.field)}</small>
        </div>
      ))}
      <Cursors
        people={people.filter((p) => p.session_id !== session && p.public_id)}
      />
    </section>
  );
}
export function Details({ event }) {
  return event.delta?.length ? (
    <details className="br-diff">
      <summary>View changes</summary>
      {event.delta.map((d, i) => (
        <div key={i}>
          <small>{d.path.join(" › ")}</small>
          <del>{d.old || "Empty"}</del>
          <ins>{d.new || "Empty"}</ins>
        </div>
      ))}
    </details>
  ) : null;
}
