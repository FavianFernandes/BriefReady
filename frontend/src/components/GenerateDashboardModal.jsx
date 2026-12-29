import { useState } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Layers3,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  buildPortalLinks,
  copyToClipboard,
  createProject,
  suggestQuestionTypes,
  createStarterPolls,
  isFutureIso,
  serializeReportFromApp,
  toIsoWithOffset,
  uploadProjectImage,
} from "../services/portalApi";
import "./ProjectDashboard.css";

function suggestTitle(result, projectTypeLabel) {
  const explicitTitle = String(result?.title || "").trim();
  if (explicitTitle) return explicitTitle.slice(0, 120);
  const fromBrief = Array.isArray(result?.draft_brief)
    ? result.draft_brief.find((b) =>
        /project|title|website|product/i.test(String(b?.label || ""))
      )?.value
    : "";
  const candidate =
    String(fromBrief || "").trim() ||
    (projectTypeLabel && projectTypeLabel !== "Not identified"
      ? `${projectTypeLabel.charAt(0).toUpperCase()}${projectTypeLabel.slice(1)} Project`
      : "");
  return candidate.slice(0, 120) || "New BriefReady Project";
}

export default function GenerateDashboardModal({
  result,
  polls = [],
  references = [],
  answers = {},
  pendingImages = [],
  originalRequestText,
  visibleChecklist,
  projectTypeLabel,
  onClose,
  onOpenLink,
  onProjectCreated,
}) {
  const [title, setTitle] = useState(() => suggestTitle(result, projectTypeLabel));
  const [deadlineLocal, setDeadlineLocal] = useState("");
  const [includeStarterPolls, setIncludeStarterPolls] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [uploadWarning, setUploadWarning] = useState("");
  const [created, setCreated] = useState(null);
  const [copiedKey, setCopiedKey] = useState("");

  const reportPreview = serializeReportFromApp(result, originalRequestText, visibleChecklist);

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("Please enter a project title.");
      return;
    }

    let editDeadline = null;
    if (deadlineLocal.trim()) {
      editDeadline = toIsoWithOffset(deadlineLocal);
      if (!editDeadline || !isFutureIso(editDeadline)) {
        setError("Editing deadline must be a valid future date and time.");
        return;
      }
    }

    setSubmitting(true);
    setError("");
    setUploadWarning("");

    try {
      const mergedAnswers = {
        ...(answers && typeof answers === "object" ? answers : {}),
        ...(reportPreview.answers && typeof reportPreview.answers === "object"
          ? reportPreview.answers
          : {}),
      };
      const basePolls = reportPreview.polls?.length
        ? reportPreview.polls
        : Array.isArray(polls)
          ? polls
          : [];
      const baseRefs = reportPreview.references?.length
        ? reportPreview.references
        : Array.isArray(references)
          ? references
          : [];

      const controls={...reportPreview.controls};
      const suggestions=await suggestQuestionTypes(reportPreview.questions).catch(()=>[]);
      for(const item of suggestions){
        if(!controls[item.id] && !item.needs_options && !mergedAnswers[item.id]){
          controls[item.id]={type:item.type,options:[],required:false};
        }
      }
      const data = await createProject({
        content: {
          title: cleanTitle,
          report: reportPreview,
          controls,
          answers: mergedAnswers,
          polls: [
            ...basePolls,
            ...(includeStarterPolls ? createStarterPolls() : []),
          ],
          references: baseRefs,
        },
        editDeadline,
      });

      let latestProject = data.project;
      const failedUploads = [];
      const validPending = (Array.isArray(pendingImages) ? pendingImages : []).filter(
        (item) => item && item.file instanceof File
      );

      for (const item of validPending) {
        try {
          const uploaded = await uploadProjectImage(
            latestProject.id,
            data.owner_token,
            item.file,
            String(item.label || item.file.name || "Inspiration Image").slice(0, 160),
            latestProject.revision
          );
          latestProject = uploaded;
        } catch (uploadErr) {
          failedUploads.push(`${item.label || item.file.name}: ${uploadErr.message}`);
        }
      }

      if (failedUploads.length > 0) {
        setUploadWarning(
          `Dashboard created, but ${failedUploads.length} pending image upload(s) failed: ${failedUploads.join("; ")}`
        );
      }

      const links = buildPortalLinks(
        latestProject.id,
        data.owner_token,
        data.client_token
      );
      if (typeof onProjectCreated === "function") {
        onProjectCreated({
          projectId: latestProject.id,
          ownerToken: data.owner_token,
          clientToken: data.client_token,
        });
      }
      setCreated({ data: { ...data, project: latestProject }, links });
    } catch (err) {
      setError(err.message || "Could not create the project dashboard. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async (key, text) => {
    const ok = await copyToClipboard(text);
    setCopiedKey(ok ? key : `${key}-fail`);
    setTimeout(() => setCopiedKey((prev) => (prev.startsWith(key) ? "" : prev)), 2000);
  };

  return (
    <div
      className="portal-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="generate-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting && !created) onClose();
      }}
    >
      <div className="portal-modal">
        <div className="portal-modal-head">
          <div>
            <span className="portal-eyebrow">
              <Layers3 size={13} /> CLIENT PORTAL GENERATOR
            </span>
            <h2 id="generate-modal-title">
              {created ? "Your dashboard is ready" : "Generate collaborative dashboard"}
            </h2>
          </div>
          <button
            type="button"
            className="portal-icon-close"
            onClick={onClose}
            aria-label="Close modal"
            disabled={submitting}
          >
            <X size={18} />
          </button>
        </div>

        {!created ? (
          <form className="portal-modal-body" onSubmit={handleGenerate}>
            <p className="portal-modal-sub">
              Saves your <strong>latest edited report</strong> (requirements, brief, deliverables,
              and questions) as a live shared workspace with separate developer and client links.
            </p>

            <div className="portal-snapshot-strip">
              <span>{reportPreview.requirements.length} requirements</span>
              <span>{reportPreview.draft_brief.length} brief fields</span>
              <span>{reportPreview.checklist.length} deliverables</span>
              <span>{reportPreview.questions.length} questions</span>
            </div>

            <label className="portal-field">
              <span>PROJECT TITLE</span>
              <input
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (error) setError("");
                }}
                placeholder="e.g. Salon booking website"
                disabled={submitting}
                autoFocus
              />
            </label>

            <label className="portal-field">
              <span>
                <Calendar size={12} /> OPTIONAL EDITING DEADLINE (FOR CLIENT)
              </span>
              <input
                type="datetime-local"
                value={deadlineLocal}
                onChange={(e) => {
                  setDeadlineLocal(e.target.value);
                  if (error) setError("");
                }}
                disabled={submitting}
              />
              <small>Leave empty for no deadline. Saved with your local timezone offset.</small>
            </label>

            <label className="portal-checkbox-row">
              <input
                type="checkbox"
                checked={includeStarterPolls}
                onChange={(e) => setIncludeStarterPolls(e.target.checked)}
                disabled={submitting}
              />
              <span>Include 2 starter design preference polls (you can edit or add more later)</span>
            </label>

            {error && (
              <div className="portal-alert error" role="alert">
                <AlertCircle size={15} />
                <span>{error}</span>
              </div>
            )}

            <div className="portal-modal-actions">
              <button
                type="button"
                className="portal-btn ghost"
                onClick={onClose}
                disabled={submitting}
              >
                Cancel
              </button>
              <button type="submit" className="portal-btn primary" disabled={submitting}>
                {submitting ? "Creating dashboard..." : "Generate Dashboard"}
              </button>
            </div>
          </form>
        ) : (
          <div className="portal-modal-body">
            <div className="portal-alert ok">
              <ShieldCheck size={16} />
              <span>
                Dashboard created (Revision {created.data.project.revision}). Copy both links now
                — the backend stores only hashed tokens and cannot recover lost links.
              </span>
            </div>

            {uploadWarning && (
              <div className="portal-alert warn" role="alert">
                <AlertCircle size={16} />
                <span>{uploadWarning}</span>
              </div>
            )}

            <div className="portal-link-card dev">
              <div className="portal-link-card-head">
                <strong>
                  <KeyRound size={14} /> Developer Link
                </strong>
                <span className="portal-role-pill developer">PRIVATE · DO NOT SHARE</span>
              </div>
              <input
                type="text"
                readOnly
                value={created.links.ownerLink}
                aria-label="Developer dashboard link"
                onFocus={(e) => e.target.select()}
              />
              <div className="portal-link-actions">
                <button
                  type="button"
                  className="portal-btn secondary"
                  onClick={() => handleCopy("owner", created.links.ownerLink)}
                >
                  {copiedKey === "owner" ? <Check size={14} /> : <Copy size={14} />}
                  {copiedKey === "owner"
                    ? "Copied"
                    : copiedKey === "owner-fail"
                      ? "Copy failed"
                      : "Copy Developer Link"}
                </button>
                <button
                  type="button"
                  className="portal-btn primary"
                  onClick={() => onOpenLink(created.data.project.id, created.data.owner_token, false)}
                >
                  <ExternalLink size={14} /> Open Developer Dashboard
                </button>
              </div>
            </div>

            <div className="portal-link-card client">
              <div className="portal-link-card-head">
                <strong>
                  <ExternalLink size={14} /> Client link (30 days)
                </strong>
                <span className="portal-role-pill client">CLIENT TOKEN ONLY</span>
              </div>
              <input
                type="text"
                readOnly
                value={created.links.clientLink}
                aria-label="Shareable client dashboard link"
                onFocus={(e) => e.target.select()}
              />
              <div className="portal-link-actions">
                <button
                  type="button"
                  className="portal-btn secondary"
                  onClick={() => handleCopy("client", created.links.clientLink)}
                >
                  {copiedKey === "client" ? <Check size={14} /> : <Copy size={14} />}
                  {copiedKey === "client"
                    ? "Copied"
                    : copiedKey === "client-fail"
                      ? "Copy failed"
                      : "Copy Client Link"}
                </button>
                <button
                  type="button"
                  className="portal-btn ghost"
                  onClick={() => onOpenLink(created.data.project.id, created.data.client_token, true)}
                >
                  <ExternalLink size={14} /> Preview Client View
                </button>
              </div>
            </div>

            <div className="portal-modal-actions">
              <button type="button" className="portal-btn ghost" onClick={onClose}>
                Stay on Report
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
