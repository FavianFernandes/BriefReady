import { useEffect, useState } from "react";
import { API_URL } from "../services/portalApi";
import "./Round3.css";
import { Overview } from "./Visuals";
import { memberHeaders } from "../services/member";

async function call(path, token, body, method = body ? "POST" : "GET") {
  const res = await fetch(API_URL + path, {
    method,
    cache: "no-store",
    headers: {
      ...memberHeaders(),
      Authorization: "Bearer " + token,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.ok && path.endsWith("xlsx")) {
    const url = URL.createObjectURL(await res.blob());
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "BriefReady-handoff.xlsx";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    return;
  }
  const value = await res.json().catch(() => null);
  if (!res.ok) {
    const d = value?.detail;
    throw new Error(
      typeof d === "string"
        ? d
        : d?.message ||
            d?.[0]?.msg ||
            "Access unavailable. Check the link and refresh.",
    );
  }
  return value;
}

function Sheet({ data, download }) {
  return (
    <article>
      <small>APPROVED HANDOFF / REVISION {data.revision}</small>
      <h2>{data.title}</h2>
      <button className="go" onClick={download}>
        Download Excel
      </button>
      <h3>Agreed requirements</h3>
      {data.requirements.map((r) => (
        <p key={r.id}>
          <b>
            {r.id} · {r.title}
          </b>
          <br />
          {r.detail}
          {r.dependencies.length > 0 && (
            <small>Requires {r.dependencies.join(", ")}</small>
          )}
        </p>
      ))}
      <h3>Deliverables</h3>
      {data.deliverables.map((t) => (
        <p key={t.id}>
          <b>
            {t.requirement_id} · {t.text}
          </b>
          <br />
          {t.criteria}
        </p>
      ))}
      <h3>Decisions</h3>
      {data.decisions.map((q) => (
        <p key={q.source}>
          {q.question} <b>{q.display}</b>
        </p>
      ))}
      <h3>Open items outside approved scope</h3>
      {data.open_items.length === 0
        ? "None"
        : data.open_items.map((q) => (
            <p key={q.id}>
              {q.title || q.id} · {q.reason}
            </p>
          ))}
      <h3>Approvals</h3>
      {data.representatives?.map((s, i) => (
        <p key={i}>
          {s.label} · {s.name} · {new Date(s.at).toLocaleString()}
        </p>
      ))}
      {data.approvals.map((a) => (
        <p key={a.actor}>
          {a.actor} · {new Date(a.at).toLocaleString()}
        </p>
      ))}
    </article>
  );
}

export function Handoff() {
  const path =
    "/api/handoffs/" + encodeURIComponent(location.pathname.split("/")[2]);
  const token = new URLSearchParams(location.hash.slice(1)).get("token");
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!token) return;
    call(path, token)
      .then(setData)
      .catch((e) => setErr(e.message));
  }, [path, token]);
  return (
    <main className="br3 handoff">
      <small>BRIEFREADY / READ ONLY</small>
      {!token ? (
        <p>Open the full handoff link.</p>
      ) : err ? (
        <p role="alert">{err}</p>
      ) : data ? (
        <Sheet
          data={data}
          download={() =>
            call(path + "?format=xlsx", token).catch((e) => setErr(e.message))
          }
        />
      ) : (
        "Loading…"
      )}
    </main>
  );
}

function Decision({ item, requirements, submit, editable }) {
  const [target, setTarget] = useState(item.requirement_id || "");
  const [detail, setDetail] = useState(item.proposed.detail);
  const [reason, setReason] = useState("");
  const [category, setCategory] = useState(item.proposed.category);
  const r = requirements.find((v) => v.id === target);
  const handle = (outcome) =>
    submit({
      source: item.source,
      fingerprint: item.fingerprint,
      outcome,
      requirement_id: target,
      detail,
      reason,
      category,
    });
  return (
    <article>
      <small>
        {item.type} · {item.match}
      </small>
      <h3>{item.question}</h3>
      <p>
        Response · <b>{item.display}</b>
      </p>
      <div className="br-before">
        <div>
          <small>CURRENT · {r?.status || "NEW"}</small>
          {r?.detail || "No linked scope"}
        </div>
        <div>
          <small>PROPOSED · {item.proposed.status.toUpperCase()}</small>
          {detail}
        </div>
      </div>
      {item.warnings.map((w) => (
        <p className="warn" key={w}>
          {w}
        </p>
      ))}
      {editable && (
        <>
          <label>
            Apply to
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">New requirement</option>
              {requirements.map((x) => (
                <option value={x.id} key={x.id}>
                  {x.id} · {x.title}
                </option>
              ))}
            </select>
          </label>
          {r && <p>Current · {r.detail}</p>}
          <label>
            Confirmed wording
            <textarea
              value={detail}
              rows={3}
              maxLength={6000}
              onChange={(e) => setDetail(e.target.value)}
            />
          </label>
          <label>
            Category
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {[
                "feature",
                "deliverable",
                "budget",
                "timeline",
                "design",
                "scope",
                "content",
                "responsibility",
                "constraint",
                "exclusion",
                "acceptance_criteria",
                "other",
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <p>
            {category === "exclusion"
              ? "Accepting removes linked deliverables."
              : "Review custom deliverables separately."}{" "}
            {item.deliverable_ids.join(", ")}
          </p>
          <label>
            Reason for rejection, reassignment or resolving warnings
            <input
              value={reason}
              maxLength={1000}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <div className="row">
            <button className="go" onClick={() => handle("accept")}>
              Accept revision
            </button>
            <button onClick={() => handle("reject")}>Reject answer</button>
          </div>
        </>
      )}
    </article>
  );
}

function Plan({ content, save, editable, planFields }) {
  const { report } = content;
  const [plan, setPlan] = useState(() =>
    structuredClone(
      content.execution || { criteria: {}, deferred: {}, dependencies: {} },
    ),
  );
  const [tasks, setTasks] = useState(report.checklist);
  function edit(field, id, value) {
    const next = { ...plan[field] };
    if (value) next[id] = value;
    else delete next[id];
    setPlan({ ...plan, [field]: next });
  }
  return (
    <details
      {...planFields}
      data-plan-dirty={
        JSON.stringify(tasks) !== JSON.stringify(report.checklist) ||
        JSON.stringify(plan) !==
          JSON.stringify(
            content.execution || {
              criteria: {},
              deferred: {},
              dependencies: {},
            },
          )
          ? "true"
          : undefined
      }
    >
      <summary>Acceptance criteria and scope links</summary>
      {tasks.map((t) => (
        <article key={t.id}>
          <b>
            {t.id} · {t.text}
          </b>
          <label>
            Linked requirement
            <select
              disabled={!editable}
              value={t.requirement_id}
              onChange={(e) =>
                setTasks(
                  tasks.map((x) =>
                    x.id === t.id
                      ? { ...x, requirement_id: e.target.value }
                      : x,
                  ),
                )
              }
            >
              <option value="">Select a requirement</option>
              {report.requirements.map((r) => (
                <option value={r.id} key={r.id}>
                  {r.id} · {r.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            How will the client verify this?
            <textarea
              disabled={!editable}
              rows={2}
              value={plan.criteria[t.id] || ""}
              onChange={(e) => edit("criteria", t.id, e.target.value)}
              maxLength={1200}
            />
          </label>
        </article>
      ))}
      {report.requirements.map((r) => (
        <article key={r.id}>
          <strong>
            {r.id} · {r.title}
          </strong>
          {r.status !== "confirmed" && (
            <label>
              Reason for moving outside scope, if deferred
              <input
                disabled={!editable}
                maxLength={1200}
                value={plan.deferred[r.id] || ""}
                onChange={(e) => edit("deferred", r.id, e.target.value)}
              />
            </label>
          )}
          <label>
            Requires
            <select
              disabled={!editable}
              value=""
              onChange={(e) =>
                edit("dependencies", r.id, [
                  ...(plan.dependencies[r.id] || []),
                  e.target.value,
                ])
              }
            >
              <option disabled value="">
                Add a prerequisite
              </option>
              {report.requirements
                .filter(
                  (x) =>
                    x.id !== r.id && !plan.dependencies[r.id]?.includes(x.id),
                )
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.id} · {x.title}
                  </option>
                ))}
            </select>
          </label>
          {plan.dependencies[r.id]?.map((x) => (
            <button
              key={x}
              disabled={!editable}
              onClick={() =>
                edit(
                  "dependencies",
                  r.id,
                  plan.dependencies[r.id].filter((id) => id !== x),
                )
              }
            >
              {x} ×
            </button>
          ))}
        </article>
      ))}
      {editable && (
        <button
          className="go"
          onClick={() =>
            save({
              ...content,
              report: { ...report, checklist: tasks },
              execution: plan,
            })
          }
        >
          Save execution details
        </button>
      )}
    </details>
  );
}

export default function ExecutionPanel({
  project,
  token,
  saved,
  onSync,
  sessionId,
  planFields,
}) {
  const base = "/api/projects/" + project.id;
  const revision = project.revision;
  const owner = project.role === "developer";
  const editable = owner && project.can_edit;
  const [checks, setChecks] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [links, setLinks] = useState([]);
  const [archive, setArchive] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState(null);
  const [label, setLabel] = useState("Client");
  const [hours, setHours] = useState("168");
  const [version, setVersion] = useState(0);
  const [sheet, setSheet] = useState(null);
  useEffect(() => {
    const refresh = () => setVersion((v) => v + 1);
    window.addEventListener("br:update", refresh);
    const timer = setInterval(refresh, 20000);
    return () => {
      window.removeEventListener("br:update", refresh);
      clearInterval(timer);
    };
  }, []);
  const expected = { expected_revision: revision };
  const handoff = base + "/handoff?revision=" + revision;
  useEffect(() => {
    let active = true;

    Promise.all([
      call(base + "/readiness", token),
      call(base + "/reviews", token),
      owner ? call(base + "/links", token) : [],
    ])
      .then(([r, h, l]) => {
        if (active) {
          setErr("");
          setChecks(r);
          setReviews(h);
          setLinks(l);
        }
      })
      .catch((e) => {
        if (active) setErr(e.message);
      });
    return () => {
      active = false;
    };
  }, [
    base,
    token,
    owner,
    revision,
    project.locked,
    project.updated_at,
    version,
  ]);
  async function run(fn, savingPlan = false) {
    if (busy) return;
    if (!savingPlan && document.querySelector("[data-plan-dirty]")) {
      setErr("Save execution details before taking another action.");
      return;
    }
    setErr("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  function create(kind) {
    run(async () => {
      const item = await call(
        base + (kind === "client" ? "/links" : "/handoff"),
        token,
        { ...expected, label, expires_in_hours: Number(hours) },
      );
      const route =
        kind === "client" ? "/project/" + project.id : "/handoff/" + item.id;
      setFresh({
        ...item,
        url: location.origin + route + "#token=" + item.token,
      });
      setVersion((v) => v + 1);
    });
  }
  return (
    <section className="br3">
      <div className="row">
        <h2>Execution readiness</h2>
        <button onClick={() => setVersion((v) => v + 1)}>Check again</button>
      </div>
      {err && <p role="alert">{err}</p>}
      {!checks && !err && <p role="status">Checking this revision…</p>}
      {!saved && (
        <p className="warn">
          Save or refresh the current project before continuing.
        </p>
      )}
      {checks && checks.revision !== revision && (
        <p className="warn">Newer revision available. Refresh the project.</p>
      )}
      {checks && checks.revision === revision && (
        <fieldset disabled={busy || !saved}>
          <small>
            REVISION {revision} /{" "}
            {checks.ready
              ? "READY TO HAND OFF"
              : checks.blockers.length + " ITEMS TO RESOLVE"}
          </small>
          <Overview checks={checks} project={project} />
          {project.locked && !checks.ready && (
            <p className="warn">Reopen this revision before making changes.</p>
          )}
          {checks.blockers.map((b, i) => (
            <p key={i}>
              <b>{b.id || b.code}</b> · {b.action}
            </p>
          ))}
          {checks.open_items.length > 0 && (
            <details>
              <summary>
                Open items outside scope ({checks.open_items.length})
              </summary>
              {checks.open_items.map((q, i) => (
                <p key={i}>
                  {q.id} · {q.reason}
                </p>
              ))}
            </details>
          )}
          {checks.impact?.changes?.length > 0 && (
            <details open>
              <summary>Impact since revision {revision - 1}</summary>
              {checks.impact.changes.map((x) => (
                <article key={x.requirement_id}>
                  <b>
                    {x.requirement_id} · {x.operation}
                  </b>
                  <p>
                    {x.before?.detail || "New"} → {x.after?.detail || "Removed"}
                  </p>
                  {x.possible_relations.length > 0 && (
                    <p>
                      Also check similar wording in{" "}
                      {x.possible_relations.join(", ")}
                    </p>
                  )}
                  <p>
                    {x.action}{" "}
                    {[
                      ...x.deliverables,
                      ...x.related_requirements,
                      ...x.questions,
                    ].join(" · ")}
                  </p>
                </article>
              ))}
            </details>
          )}
          {checks.proposals.length > 0 && <h3>Decisions to review</h3>}
          {checks.proposals.map((d) => (
            <Decision
              item={d}
              requirements={project.content.report.requirements}
              key={revision + d.source}
              editable={editable}
              submit={(body) =>
                run(async () =>
                  onSync(
                    await call(base + "/reviews", token, {
                      ...expected,
                      ...body,
                    }),
                  ),
                )
              }
            />
          ))}
          <Plan
            planFields={planFields}
            key={revision}
            content={project.content}
            editable={editable}
            save={(content) =>
              run(
                async () =>
                  onSync(
                    await call(
                      base,
                      token,
                      { ...expected, session_id: sessionId, content },
                      "PUT",
                    ),
                  ),
                true,
              )
            }
          />
          <details>
            <summary>Decision history ({reviews.length})</summary>
            {reviews.map((r) => (
              <article key={r.revision}>
                <b>
                  Rev {r.revision} · {r.outcome}
                </b>
                <p>
                  {r.trace.question} {r.trace.display}
                </p>
                <p>
                  {r.trace.before?.detail || "New"} →{" "}
                  {r.trace.after?.detail || "No change"}
                </p>
                <p>{r.trace.reason}</p>
              </article>
            ))}
          </details>
          {checks.ready && (
            <>
              <button
                className="go"
                onClick={() =>
                  run(async () => setSheet(await call(handoff, token)))
                }
              >
                Preview approved handoff
              </button>
              {sheet?.revision === revision && (
                <Sheet
                  data={sheet}
                  download={() =>
                    run(() => call(handoff + "&format=xlsx", token))
                  }
                />
              )}
            </>
          )}
          {owner && (
            <details open={!!fresh}>
              <summary>Access links and project data</summary>
              <p>
                Clients can respond and approve. To collect separate approvals,
                issue a link per representative and choose Require signature for
                each. When any are required, only those links can sign, and each
                must approve this revision. Handoff links show only the approved
                snapshot. Copy new links before leaving this tab.
              </p>
              <label>
                Private link label
                <input
                  maxLength={80}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
              </label>
              <label>
                Expires after (hours)
                <input
                  type="number"
                  min="1"
                  max="2160"
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                />
              </label>
              <div className="row">
                <button onClick={() => create("client")}>
                  Create client link
                </button>
                {checks.ready && sheet?.revision === revision && (
                  <button onClick={() => create("handoff")}>
                    Share approved snapshot
                  </button>
                )}
                {project.access_requested && (
                  <button
                    onClick={() =>
                      run(async () => {
                        await call(base + "/deny-access", token, expected);
                        onSync(await call(base, token));
                      })
                    }
                  >
                    Deny edit request
                  </button>
                )}
              </div>
              {fresh && (
                <label>
                  New {fresh.kind} link
                  <input
                    readOnly
                    onFocus={(e) => e.target.select()}
                    value={fresh.url}
                  />
                </label>
              )}
              {links.map((l) => (
                <div key={l.id} className="row">
                  <span>
                    {l.label} · {l.kind} {l.revision ? "r" + l.revision : ""} ·{" "}
                    {l.active
                      ? "expires " + new Date(l.expires_at).toLocaleString()
                      : "inactive"}
                  </span>
                  {l.kind === "client" &&
                    editable &&
                    (l.required || l.active) && (
                      <button
                        onClick={() =>
                          run(async () => {
                            if (
                              !confirm(
                                "Changing required signers starts a new revision and clears approvals. Continue?",
                              )
                            )
                              return;
                            onSync(
                              await call(
                                base + "/links/" + l.id + "/signer",
                                token,
                                { ...expected, required: !l.required },
                              ),
                            );
                          })
                        }
                      >
                        {l.required ? "Make optional" : "Require signature"}
                      </button>
                    )}
                  {l.active && (
                    <button
                      onClick={() =>
                        run(async () => {
                          if (!window.confirm("Revoke this link immediately?"))
                            return;
                          await call(
                            base + "/links/" + l.id + "/revoke",
                            token,
                            expected,
                          );
                          if (fresh?.id === l.id) setFresh(null);
                          setVersion((v) => v + 1);
                        })
                      }
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
              <h3>Developer access</h3>
              <p>
                Replacing the developer link signs out all previous developer
                links. Save the new address from this tab privately.
              </p>
              <button
                onClick={() =>
                  run(async () => {
                    if (
                      window.prompt(
                        "Type ROTATE to invalidate your developer link and open a new one.",
                      ) !== "ROTATE"
                    )
                      return;
                    const key = await call(
                      base + "/rotate-owner",
                      token,
                      expected,
                    );
                    location.replace(
                      "/project/" + project.id + "#token=" + key.owner_token,
                    );
                  })
                }
              >
                Replace developer link
              </button>
              <h3>Archived images</h3>
              <button
                onClick={() =>
                  run(async () => {
                    const images = await call(base + "/images", token);
                    setArchive({
                      revision,
                      items: images.filter((image) => !image.attached),
                    });
                  })
                }
              >
                Check removed images
              </button>
              {archive?.revision === revision && (
                <>
                  {!archive.items.length && (
                    <p>No removed images in storage.</p>
                  )}
                  {archive.items.map((image) => (
                    <div key={image.id} className="row">
                      <span>
                        {image.label} · {image.id.slice(0, 8)} ·{" "}
                        {Math.ceil(image.bytes / 1024)} KB
                        {image.last_revision &&
                          " · last used in r" + image.last_revision}
                      </span>
                      <button
                        disabled={!editable}
                        onClick={() =>
                          run(async () => {
                            if (
                              window.prompt(
                                "Erase this image permanently? Earlier versions using it will become view-only. Type DELETE.",
                              ) !== "DELETE"
                            )
                              return;
                            await call(
                              base + "/images/" + image.id,
                              token,
                              { ...expected, confirm: "DELETE" },
                              "DELETE",
                            );
                            setArchive({
                              revision,
                              items: archive.items.filter(
                                (item) => item.id !== image.id,
                              ),
                            });
                          })
                        }
                      >
                        Erase image
                      </button>
                    </div>
                  ))}
                </>
              )}
              <h3>Permanent project deletion</h3>
              <button
                className="warn"
                onClick={() =>
                  run(async () => {
                    if (
                      window.prompt(
                        "Delete the project, history, images and all links permanently? Type DELETE.",
                      ) !== "DELETE"
                    )
                      return;
                    await call(
                      base,
                      token,
                      { ...expected, confirm: "DELETE" },
                      "DELETE",
                    );
                    location.replace("/");
                  })
                }
              >
                Delete project
              </button>
            </details>
          )}
        </fieldset>
      )}
      {err && checks && <p role="alert">{err}</p>}
    </section>
  );
}
