import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  GitCompare,
  History,
  Lock,
  RotateCcw,
  X,
} from "lucide-react";
import {
  compareVersions,
  fetchVersion,
  fetchVersions,
  formatDisplayDate,
  restoreVersion,
} from "../../services/portalApi";

function formatDiffValue(val) {
  if (val === undefined) return "—";
  if (val === null) return "null";
  if (typeof val === "string") return val;
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

export default function RevisionHistoryPanel({
  projectId,
  token,
  currentRevision,
  role,
  canEdit,
  locked,
  hasUnsavedChanges,
  onRestoredProject,
}) {
  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [previewRev, setPreviewRev] = useState(null);
  const [previewData, setPreviewData] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [compareFrom, setCompareFrom] = useState("");
  const [compareTo, setCompareTo] = useState("");
  const [diffRows, setDiffRows] = useState(null);
  const [compareLoading, setCompareLoading] = useState(false);

  const [restoringRev, setRestoringRev] = useState(null);

  const loadVersions = useCallback(async () => {
    if (!projectId || !token) return;
    setLoading(true);
    setError("");
    try {
      const list = await fetchVersions(projectId, token);
      const rows = Array.isArray(list) ? list : [];
      setVersions(rows);
      if (rows.length >= 2) {
        setCompareTo((prev) => prev || String(rows[0].revision));
        setCompareFrom((prev) => prev || String(rows[1].revision));
      } else if (rows.length === 1) {
        setCompareTo(String(rows[0].revision));
        setCompareFrom(String(rows[0].revision));
      }
    } catch (err) {
      setError(err.message || "Could not load revision history.");
    } finally {
      setLoading(false);
    }
  }, [projectId, token]);

  useEffect(() => {
    const start=setTimeout(loadVersions,0);
    return ()=>clearTimeout(start);
  }, [loadVersions, currentRevision,locked]);

  const handlePreview = async (rev) => {
    setPreviewRev(rev);
    setPreviewLoading(true);
    setError("");
    try {
      const data = await fetchVersion(projectId, token, rev);
      setPreviewData(data);
    } catch (err) {
      setError(err.message || `Could not load revision ${rev}.`);
      setPreviewRev(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCompare = async () => {
    if (!compareFrom || !compareTo) return;
    setCompareLoading(true);
    setError("");
    try {
      const diffs = await compareVersions(projectId, token, Number(compareFrom), Number(compareTo));
      setDiffRows(Array.isArray(diffs) ? diffs : []);
    } catch (err) {
      setError(err.message || "Could not compare selected revisions.");
    } finally {
      setCompareLoading(false);
    }
  };

  const handleRestore = async (rev) => {
    if (role !== "developer" || !canEdit || locked) return;
    if (
      hasUnsavedChanges &&
      !window.confirm(
        `You have unsaved local edits. Restoring Revision ${rev} will replace them and create a new revision. Continue?`
      )
    ) {
      return;
    }
    if (
      !hasUnsavedChanges &&
      !window.confirm(
        `Restore Revision ${rev}? This will save a new revision using Revision ${rev}'s snapshot.`
      )
    ) {
      return;
    }

    setRestoringRev(rev);
    setError("");
    try {
      const updated = await restoreVersion(projectId, token, rev, currentRevision);
      onRestoredProject?.(updated, rev);
      setPreviewData(null);
      setPreviewRev(null);
    } catch (err) {
      setError(err.message || `Could not restore revision ${rev}.`);
    } finally {
      setRestoringRev(null);
    }
  };

  return (
    <div className="iq-history-panel">
      <div className="portal-card-head">
        <h2>
          <History size={18} /> Revision History
        </h2>
        <button type="button" className="portal-btn ghost small" onClick={loadVersions}>
          Refresh
        </button>
      </div>

      {error && (
        <div className="portal-alert error" role="alert">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      {/* Compare Bar */}
      {versions.length >= 2 && (
        <div className="iq-compare-bar">
          <div className="iq-compare-selects">
            <label>
              <span>From</span>
              <select value={compareFrom} onChange={(e) => setCompareFrom(e.target.value)}>
                {versions.map((v) => (
                  <option key={v.revision} value={String(v.revision)}>
                    Rev {v.revision}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>To</span>
              <select value={compareTo} onChange={(e) => setCompareTo(e.target.value)}>
                {versions.map((v) => (
                  <option key={v.revision} value={String(v.revision)}>
                    Rev {v.revision}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="portal-btn secondary small"
              disabled={compareLoading || !compareFrom || !compareTo}
              onClick={handleCompare}
            >
              <GitCompare size={14} /> {compareLoading ? "Comparing..." : "Compare Revisions"}
            </button>
          </div>
        </div>
      )}

      {/* Diff Results */}
      {diffRows !== null && (
        <div className="iq-diff-box">
          <div className="iq-diff-head">
            <strong>
              Diff: Rev {compareFrom} → Rev {compareTo} ({diffRows.length} change{diffRows.length === 1 ? "" : "s"})
            </strong>
            <button
              type="button"
              className="portal-icon-close"
              onClick={() => setDiffRows(null)}
              aria-label="Close diff"
            >
              <X size={15} />
            </button>
          </div>
          {diffRows.length === 0 ? (
            <p className="portal-empty">No content differences between these revisions.</p>
          ) : (
            <div className="iq-diff-list">
              {diffRows.slice(0, 80).map((d, idx) => {
                const op = d.operation || (d.old === undefined ? "added" : d.new === undefined ? "removed" : "modified");
                const pathStr = Array.isArray(d.path) ? d.path.join(" › ") : String(d.path || "content");
                return (
                  <div className={`iq-diff-row ${op}`} key={`${pathStr}-${idx}`}>
                    <div className="iq-diff-meta">
                      <span className={`iq-diff-badge ${op}`}>{op}</span>
                      <code>{pathStr}</code>
                    </div>
                    <div className="iq-diff-values">
                      {op !== "added" && (
                        <div className="iq-diff-old">
                          <small>Previous:</small>
                          <span>{formatDiffValue(d.old)}</span>
                        </div>
                      )}
                      {op !== "removed" && (
                        <div className="iq-diff-new">
                          <small>Current:</small>
                          <span>{formatDiffValue(d.new)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Timeline */}
      {loading ? (
        <p className="portal-empty">Loading revision timeline...</p>
      ) : versions.length === 0 ? (
        <p className="portal-empty">No saved revisions found yet.</p>
      ) : (
        <div className="iq-timeline">
          {versions.map((v) => {
            const isCurrent = v.revision === currentRevision;
            return (
              <div className={`iq-timeline-item ${isCurrent ? "current" : ""}`} key={v.revision}>
                <div className="iq-timeline-main">
                  <div className="iq-timeline-badges">
                    <strong>Revision {v.revision}</strong>
                    {isCurrent && <span className="portal-state-pill active">Current</span>}
                    {v.locked && (
                      <span className="portal-state-pill locked">
                        <Lock size={11} /> Approved &amp; Locked
                      </span>
                    )}
                  </div>
                  <small>{formatDisplayDate(v.saved_at)}</small>
                </div>

                <div className="iq-timeline-actions">
                  <button
                    type="button"
                    className="portal-btn ghost small"
                    onClick={() => handlePreview(v.revision)}
                  >
                    <Eye size={13} /> Preview
                  </button>
                  {role === "developer" && canEdit && !locked && !isCurrent && (
                    <button
                      type="button"
                      className="portal-btn secondary small"
                      disabled={restoringRev !== null}
                      onClick={() => handleRestore(v.revision)}
                    >
                      <RotateCcw size={13} />
                      {restoringRev === v.revision ? "Restoring..." : "Restore"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Read-only Historical Snapshot Preview */}
      {previewRev !== null && (
        <div className="iq-snapshot-preview">
          <div className="iq-diff-head">
            <strong>
              Historical Snapshot — Revision {previewRev} (Read-only)
            </strong>
            <button
              type="button"
              className="portal-icon-close"
              onClick={() => {
                setPreviewRev(null);
                setPreviewData(null);
              }}
              aria-label="Close snapshot preview"
            >
              <X size={15} />
            </button>
          </div>
          {previewLoading ? (
            <p className="portal-empty">Loading snapshot...</p>
          ) : previewData?.content ? (
            <div className="iq-snapshot-body">
              <div className="iq-snapshot-meta">
                <span><strong>Title:</strong> {previewData.content.title}</span>
                <span><strong>Saved:</strong> {formatDisplayDate(previewData.saved_at)}</span>
                <span>
                  <strong>Requirements:</strong> {previewData.content.report?.requirements?.length || 0}
                </span>
                <span>
                  <strong>Answers:</strong> {Object.keys(previewData.content.answers || {}).length}
                </span>
              </div>
              <div className="iq-snapshot-brief">
                {(previewData.content.report?.draft_brief || []).map((b, i) => (
                  <div key={i} className="iq-snapshot-brief-row">
                    <small>{b.label}</small>
                    <p>{b.value || "To be confirmed"}</p>
                  </div>
                ))}
              </div>
              {role === "developer" && canEdit && !locked && previewRev !== currentRevision && (
                <div className="iq-snapshot-actions">
                  <button
                    type="button"
                    className="portal-btn primary small"
                    disabled={restoringRev !== null}
                    onClick={() => handleRestore(previewRev)}
                  >
                    <CheckCircle2 size={13} /> Restore Revision {previewRev}
                  </button>
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
