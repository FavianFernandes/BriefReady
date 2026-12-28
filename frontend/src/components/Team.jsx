import { useEffect, useState, useCallback } from "react";
import { API_URL } from "../services/portalApi";
import { memberHeaders } from "../services/member";
async function call(
  path,
  token,
  body,
  method = body ? "POST" : "GET",
  filename,
) {
  const raw = body instanceof File;
  const res = await fetch(API_URL + path, {
    method,
    cache: "no-store",
    headers: {
      ...memberHeaders(),
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body
        ? {
            "Content-Type": raw
              ? "application/octet-stream"
              : "application/json",
            ...(raw ? { "X-File-Name": encodeURIComponent(body.name) } : {}),
          }
        : {}),
    },
    body: raw ? body : JSON.stringify(body),
  });
  if (res.ok && filename) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await res.blob());
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw Error(
      typeof data.detail === "string"
        ? data.detail
        : data.detail?.[0]?.msg || "Check your input and refresh the project.",
    );
  return data;
}
function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const run = useCallback(async (fn) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, []);
  return [
    busy,
    run,
    error && (
      <p role="alert" className="warn">
        {error}
      </p>
    ),
  ];
}
const accountPath = "/api/accounts/";
function stored() {
  try {
    return JSON.parse(sessionStorage.getItem("br.account"));
  } catch {
    return null;
  }
}
export function Accounts({ project, token, open }) {
  const [account, set] = useState(stored),
    [list, items] = useState([]),
    [busy, run, error] = useAction();
  const key = account?.token;
  const reload = useCallback(
    async () => items(await call(accountPath + "projects", key)),
    [key],
  );
  function update(info) {
    try {
      if (info) sessionStorage.setItem("br.account", JSON.stringify(info));
      else sessionStorage.removeItem("br.account");
    } catch {}
    set(info);
    items([]);
  }
  useEffect(() => {
    if (key) {
      const t = setTimeout(() => run(reload), 0);
      return () => clearTimeout(t);
    }
  }, [key, run, reload]);
  return (
    <details className="br3 br-account">
      <summary>My projects {account && " · " + account.username}</summary>
      {error}
      {!account ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.currentTarget));
            const type = e.nativeEvent.submitter?.value || "login";
            run(async () => update(await call(accountPath + type, null, data)));
          }}
        >
          <p>
            Optional developer account. Use the original owner link to add a
            project. Keep a private copy for recovery.
          </p>
          <label>
            Username
            <input
              name="username"
              required
              autoComplete="username"
              minLength={3}
              maxLength={48}
            />
          </label>
          <label>
            Password · at least 12 characters
            <input
              required
              type="password"
              name="password"
              autoComplete="current-password"
              minLength={12}
              maxLength={128}
            />
          </label>
          <button value="login" disabled={busy}>
            Sign in
          </button>{" "}
          <button disabled={busy} value="register">
            Register
          </button>
        </form>
      ) : (
        <fieldset disabled={busy}>
          {project && !list.some((p) => p.id === project.id) && (
            <button
              onClick={() =>
                run(async () => {
                  await call(
                    accountPath + "projects/" + project.id,
                    key,
                    { owner_token: token },
                    "PUT",
                  );
                  await reload();
                })
              }
            >
              Add this project to my account
            </button>
          )}
          {!list.length && !busy && (
            <p>
              No saved projects. Open a developer link and use the Team tab.
            </p>
          )}
          {list.map((p) => (
            <article key={p.id}>
              <strong>{p.title}</strong> · r{p.revision} ·{" "}
              {p.locked ? "Approved" : "Review"}{" "}
              <div className="row">
                {open && (
                  <button onClick={() => open(p.id, key)}>Open project</button>
                )}
                <button
                  onClick={() =>
                    run(async () => {
                      await call(
                        accountPath + "projects/" + p.id,
                        key,
                        undefined,
                        "DELETE",
                      );
                      await reload();
                    })
                  }
                >
                  Unlink
                </button>
              </div>
            </article>
          ))}
          {project && <p>Find your projects in the request intake screen.</p>}
          <button
            onClick={() =>
              run(async () => {
                try {
                  await call(accountPath + "session", key, undefined, "DELETE");
                } finally {
                  update(null);
                  if (key === token) location.replace("/#workspace");
                }
              })
            }
          >
            Sign out
          </button>
        </fieldset>
      )}
    </details>
  );
}
function Alerts({ base, token }) {
  const [cfg, set] = useState(null),
    [busy, run, error] = useAction();
  useEffect(() => {
    const t = setTimeout(
      () => run(async () => set(await call(base + "/alerts", token))),
      0,
    );
    return () => clearTimeout(t);
  }, [base, token, run]);
  async function save(email, push) {
    let subscription = null;
    if (push) {
      if (!navigator.serviceWorker || !window.PushManager)
        throw Error("Push is unavailable in this browser.");
      if ((await Notification.requestPermission()) !== "granted")
        throw Error("Please allow notifications in your browser.");
      await navigator.serviceWorker.register("/briefready-sw.js");
      const sw = await navigator.serviceWorker.ready;
      const s =
        (await sw.pushManager.getSubscription()) ||
        (await sw.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: cfg.public_key,
        }));
      const { keys, endpoint } = s.toJSON();
      subscription = { keys, endpoint };
    }
    const next = await call(
      base + "/alerts",
      token,
      { email, push: subscription },
      "PUT",
    );
    set({ ...cfg, ...next });
  }
  return (
    <details>
      <summary>Notifications</summary>
      {error}
      <p>
        Project activity always appears in your inbox. External alerts contain
        no project content.
      </p>
      {cfg && (
        <div className="row">
          {cfg.public_key && (
            <button
              disabled={busy}
              onClick={() => run(() => save(cfg.email, !cfg.push))}
            >
              {cfg.push ? "Disable" : "Enable"} browser push
            </button>
          )}
          {cfg.email_available && (
            <button
              disabled={busy}
              onClick={() => run(() => save(!cfg.email, cfg.push))}
            >
              {cfg.email ? "Disable" : "Enable"} client activity email to team
              mailbox
            </button>
          )}
          {!cfg.email_available && !cfg.public_key && (
            <small>External delivery is unavailable for this workspace.</small>
          )}
        </div>
      )}
    </details>
  );
}
export default function Team({ project, token, saved }) {
  const [busy, run, error] = useAction(),
    [messages, setMessages] = useState([]),
    [docs, setDocs] = useState([]),
    [reply, setReply] = useState(null),
    [rid, select] = useState(""),
    [message, setMessage] = useState(""),
    [change, toggle] = useState(false),
    [failure, fail] = useState(""),
    [loading, load] = useState(true);
  const base = "/api/projects/" + project.id,
    expected = { expected_revision: project.revision },
    owner = project.role === "developer";
  const reload = useCallback(
    async (signal) => {
      const [rows, files] = await Promise.all(
        ["/discussion", "/documents"].map((k) => call(base + k, token)),
      );
      if (!signal?.aborted) {
        setMessages(rows);
        setDocs(files);
        load(false);
        fail("");
      }
    },
    [base, token],
  );
  useEffect(() => {
    let ctrl;
    function refresh() {
      ctrl?.abort();
      ctrl = new AbortController();
      const signal = ctrl.signal;
      reload(signal).catch((e) => {
        if (!signal.aborted) fail(e.message);
      });
    }
    refresh();
    window.addEventListener("br:update", refresh);
    const t = setInterval(refresh, 15000);
    return () => {
      ctrl?.abort();
      clearInterval(t);
      window.removeEventListener("br:update", refresh);
    };
  }, [reload]);
  function resolve(m, outcome) {
    const reason = prompt(
      "Explain the decision. This will be visible to the client.",
    );
    if (reason?.trim())
      run(async () => {
        await call(base + "/discussion/" + m.id + "/resolve", token, {
          ...expected,
          outcome,
          reason,
        });
        await reload();
      });
  }
  const reqs = project.content.report.requirements;
  const post = (m) => (
    <div key={m.id}>
      <small>
        {m.person} · {m.role} · r{m.revision} ·{" "}
        {new Date(m.created_at).toLocaleString()}
      </small>
      <p style={{ whiteSpace: "pre-wrap" }}>{m.message}</p>
    </div>
  );
  return (
    <section className="br3 br-team">
      <h2>Team workspace</h2>
      {owner && <Accounts project={project} token={token} />}
      <Alerts base={base} token={token} />
      <h3>Discussion & change requests</h3>
      {loading && !failure && <p>Loading workspace…</p>}
      {failure && <p role="alert">{failure}</p>}
      {error}
      <fieldset disabled={!saved || busy}>
        <form
          id="br-message"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await call(base + "/discussion", token, {
                ...expected,
                message,
                requirement: rid,
                parent: reply,
                change,
              });
              setMessage("");
              setReply(null);
              toggle(false);
              await reload();
            });
          }}
        >
          {reply ? (
            <button type="button" onClick={() => setReply(null)}>
              Replying to #{reply} ×
            </button>
          ) : (
            <div className="row">
              <select
                aria-label="Related requirement"
                value={rid}
                onChange={(e) => select(e.target.value)}
              >
                <option value="">Whole project</option>
                {reqs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} · {r.title}
                  </option>
                ))}
              </select>
              <select
                aria-label="Type of post"
                value={change ? "request" : "comment"}
                onChange={(e) => toggle(e.target.value === "request")}
              >
                <option value="comment">Comment</option>
                <option value="request">Change request</option>
              </select>
            </div>
          )}
          <textarea
            required
            maxLength={2000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="What needs attention?"
          />
          <button className="go" disabled={!message.trim()}>
            Post {reply ? "reply" : change ? "request" : "comment"}
          </button>
        </form>
        {!loading && !messages.length && (
          <p>
            No discussion yet. Start a thread about a requirement or the
            project.
          </p>
        )}
        {messages
          .filter((m) => !m.parent)
          .reverse()
          .map((m) => (
            <article key={m.id}>
              <b>
                #{m.id} ·{" "}
                {reqs.find((r) => r.id === m.requirement)?.title ||
                  m.requirement ||
                  "Project"}{" "}
                {m.status && " · " + m.status}
              </b>
              {post(m)}
              {messages
                .filter((r) => r.parent === m.id)
                .map((r) => (
                  <blockquote key={r.id}>{post(r)}</blockquote>
                ))}
              {m.resolution && <p>Developer decision · {m.resolution}</p>}
              <div className="row">
                <button
                  onClick={() => {
                    setReply(m.id);
                    toggle(false);
                    document.querySelector("#br-message textarea")?.focus();
                  }}
                >
                  Reply
                </button>
                {owner && m.status === "open" && (
                  <>
                    <button
                      disabled={
                        project.locked || project.revision <= m.revision
                      }
                      onClick={() => resolve(m, "addressed")}
                    >
                      Mark addressed
                    </button>
                    <button onClick={() => resolve(m, "declined")}>
                      Decline
                    </button>
                    <small>Save revised scope before marking addressed.</small>
                  </>
                )}
              </div>
            </article>
          ))}
        <h3>Shared attachments</h3>
        <p>
          Supporting material only. Everyone with project access can download
          these files. Upload trusted files only. These files stay outside the
          AI analysis and approved handoff.
        </p>
        {project.can_edit && (
          <label>
            Add a document or image · 5 MB each, up to 10
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.pdf,.txt,.csv,.xlsx,.docx"
              onChange={(e) => {
                const file = e.target.files[0];
                e.target.value = "";
                if (file)
                  run(async () => {
                    await call(
                      base + "/documents?expected_revision=" + project.revision,
                      token,
                      file,
                    );
                    await reload();
                  });
              }}
            />
          </label>
        )}
        {docs.map((d) => (
          <div className="row" key={d.id}>
            <b>{d.filename}</b>
            <small>
              {d.role} · {Math.ceil(d.size / 1024)} KB
            </small>
            <button
              onClick={() =>
                run(() =>
                  call(
                    base + "/documents/" + d.id,
                    token,
                    undefined,
                    "GET",
                    d.filename,
                  ),
                )
              }
            >
              Download
            </button>
            {owner && project.can_edit && (
              <button
                onClick={() => {
                  if (confirm("Permanently remove this file?"))
                    run(async () => {
                      await call(
                        base + "/documents/" + d.id,
                        token,
                        expected,
                        "DELETE",
                      );
                      await reload();
                    });
                }}
              >
                Remove
              </button>
            )}
          </div>
        ))}
      </fieldset>
    </section>
  );
}
