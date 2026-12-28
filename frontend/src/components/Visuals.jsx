import { useState } from "react";
import { API_URL } from "../services/portalApi";

export function Guide({
  guided,
  setGuided,
  currentStep,
  setStep,
  questions,
  draft,
}) {
  const done = (q) => String(draft.answers?.[q.id] || "").trim() !== "";
  const count = questions.filter(done).length,
    n = questions.length,
    index = Math.min(currentStep, n - 1);
  return (
    <div className="br3 br-guide">
      <div className="row">
        <b>
          {count} of {n} answered
        </b>
        <progress aria-label="Questions answered" value={count} max={n} />
        <button
          onClick={() => {
            setGuided(!guided);
            setStep(
              Math.max(
                0,
                questions.findIndex((q) => !done(q)),
              ),
            );
          }}
        >
          {guided ? "Show all" : "One at a time"}
        </button>
        {guided && (
          <>
            <button disabled={!index} onClick={() => setStep(index - 1)}>
              Previous
            </button>
            <strong>
              {index + 1} / {n}
            </strong>
            <button
              disabled={index === n - 1}
              onClick={() => setStep(index + 1)}
            >
              Next
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function Concept({ project, token, onPick }) {
  const [mood, m] = useState("minimal"),
    [industry, i] = useState("shop"),
    [ai, set] = useState(null),
    [busy, run] = useState(false),
    [err, fail] = useState("");
  const local = {
    minimal: "#8cddd5",
    bold: "#ff9944",
    playful: "#df93eb",
    editorial: "#ffceb2",
  };
  const design = ai || {
    accent: local[mood],
    action: "Explore",
    headline: {
      shop: "Shop the collection",
      restaurant: "Discover the menu",
      portfolio: "Selected work",
      services: "Meet your experts",
      software: "Start your next project",
    }[industry],
    font: mood === "editorial" ? "serif" : "sans",
  };
  const font = design.font === "serif" ? "Georgia" : "Arial";
  async function generate() {
    run(true);
    fail("");
    try {
      const r = await fetch(
        API_URL + "/api/projects/" + project.id + "/design",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify({ mood, industry }),
        },
      );
      if (!r.ok)
        throw Error("AI preview unavailable. Local preview still works.");
      set(await r.json());
    } catch (e) {
      fail(e.message);
    } finally {
      run(false);
    }
  }
  return (
    <details className="br3 br-guide">
      <summary>Explore a visual direction</summary>
      <fieldset disabled={busy}>
        <div className="row">
          <select
            aria-label="Visual style"
            value={mood}
            onChange={(e) => {
              m(e.target.value);
              set(null);
            }}
          >
            {Object.keys(local).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <select
            aria-label="Site type"
            value={industry}
            onChange={(e) => {
              i(e.target.value);
              set(null);
            }}
          >
            {["shop", "restaurant", "portfolio", "services", "software"].map(
              (v) => (
                <option key={v}>{v}</option>
              ),
            )}
          </select>
        </div>
        <div
          className="br-preview"
          style={{ fontFamily: font, "--accent": design.accent }}
        >
          <small>
            {ai ? "AI CONCEPT" : "LOCAL PREVIEW"} / {mood}
          </small>
          <strong>{design.headline}</strong>
          <span>{design.action} ↗</span>
        </div>
        <p>
          {design.accent} · {font}. AI receives only the two dropdown choices
          via Groq.
        </p>
        {err && <p role="alert">{err}</p>}
        <div className="row">
          <button onClick={generate}>
            {busy ? "Generating…" : "Generate AI concept"}
          </button>
          <button
            disabled={project.content.references.length > 48}
            onClick={() => onPick(design.accent, font)}
          >
            Add colour & font to board
          </button>
        </div>
      </fieldset>
    </details>
  );
}

function Estimate({ changes }) {
  const [hours, set] = useState({}),
    [rate, cost] = useState(""),
    [capacity, time] = useState("");
  const complete = changes.every((x) => hours[x.requirement_id]?.trim());
  const total = changes.reduce(
    (sum, c) => sum + Number(hours[c.requirement_id] || 0),
    0,
  );
  return (
    <details>
      <summary>Estimate effort for these changes</summary>
      <p>
        Local planning only. Enter additional work or savings in hours. Use
        negative hours for savings.
      </p>
      {changes.map((x) => (
        <label key={x.requirement_id}>
          {x.requirement_id} · {x.after?.title || x.before?.title}{" "}
          <input
            type="number"
            step=".5"
            value={hours[x.requirement_id] || ""}
            onChange={(e) =>
              set({ ...hours, [x.requirement_id]: e.target.value })
            }
          />
        </label>
      ))}
      <div className="row">
        <label>
          Hourly rate (₹)
          <input
            type="number"
            value={rate}
            min="0"
            onChange={(e) => cost(e.target.value)}
          />
        </label>
        <label>
          Team hours per day
          <input
            type="number"
            value={capacity}
            min="1"
            onChange={(e) => time(e.target.value)}
          />
        </label>
      </div>
      {complete && (
        <output>
          Net change · {total} h{" "}
          {rate && rate >= 0
            ? " · ₹" + (rate * total).toLocaleString("en-IN")
            : ""}{" "}
          {capacity > 0
            ? " · " + (total / capacity).toFixed(1) + " working days"
            : ""}
        </output>
      )}
    </details>
  );
}
export function Overview({ checks, project }) {
  const groups = ["Scope", "Decisions", "Delivery", "Signatures"];
  const [selected, choose] = useState("");
  const { report, execution } = project.content;
  const deps = execution?.dependencies || {};
  const r =
    report.requirements.find((r) => r.id === selected) ||
    report.requirements[0];
  const name = (id) =>
    report.requirements.find((x) => x.id === id)?.title || id;
  const codes = {
    critical: 1,
    mandatory: 1,
    review: 1,
    rejected: 1,
    request: 1,
    coverage: 2,
    delivery: 2,
    link: 2,
    criteria: 2,
    approval: 3,
    lock: 3,
  };
  return (
    <>
      <div className="br-gates">
        {groups.map((g, i) => {
          const count = checks.blockers.filter(
            (b) => (codes[b.code] || 0) === i,
          ).length;
          return (
            <div key={g} className={count ? "pending" : ""}>
              <small>
                0{i + 1} / {g}
              </small>
              <b>{count ? count + " pending" : "✓ Clear"}</b>
            </div>
          );
        })}
      </div>
      {checks.signers?.length > 0 && (
        <article>
          <b>Required client signatures</b>
          {checks.signers.map((s) => (
            <p key={s.id}>
              {s.label} ·{" "}
              {s.signed_at
                ? "Signed by " + s.person
                : s.active
                  ? "Awaiting signature"
                  : "Inactive. Replace this signer before approval."}
            </p>
          ))}
        </article>
      )}
      {r && (
        <details>
          <summary>Requirement map</summary>
          <select
            aria-label="Inspect requirement"
            value={r.id}
            onChange={(e) => choose(e.target.value)}
          >
            {report.requirements.map((x) => (
              <option key={x.id} value={x.id}>
                {x.id} · {x.title}
              </option>
            ))}
          </select>
          <div className="br-map">
            <div>
              <small>PREREQUISITES</small>
              {(deps[r.id] || []).map((k) => (
                <button key={k} onClick={() => choose(k)}>
                  {name(k)}
                </button>
              ))}
              {!deps[r.id]?.length && "None"}
            </div>
            <span>→</span>
            <div className="active">
              <small>
                {r.id} · {r.status}
              </small>
              <b>{r.title}</b>
            </div>
            <span>→</span>
            <div>
              <small>DEPENDS ON THIS</small>
              {report.requirements
                .filter((q) => deps[q.id]?.includes(r.id))
                .map((q) => (
                  <button key={q.id} onClick={() => choose(q.id)}>
                    {q.title}
                  </button>
                ))}
              {report.checklist
                .filter((t) => t.requirement_id === r.id)
                .map((t) => (
                  <p key={t.id}>
                    {t.id} · {t.text}
                  </p>
                ))}
              {!report.requirements.some((q) => deps[q.id]?.includes(r.id)) &&
                !report.checklist.some((t) => t.requirement_id === r.id) &&
                "None"}
            </div>
          </div>
        </details>
      )}
      {!!checks.impact?.changes?.length && (
        <Estimate key={project.revision} changes={checks.impact.changes} />
      )}
    </>
  );
}
