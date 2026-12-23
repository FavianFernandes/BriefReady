import { useState } from "react";
import { CheckCircle2, ExternalLink, Globe, Maximize2, X } from "lucide-react";
import { isSafeHttpUrl } from "../../services/portalApi";
import PrivateImage from "./PrivateImage";

function extractDomain(rawUrl) {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return rawUrl;
  }
}

export default function VisualChoiceGrid({
  kind = "image", // "image" | "website"
  options = [],
  references = [],
  projectId,
  token,
  value = "",
  disabled = false,
  onChange,
  onFocusField,
}) {
  const [previewRef, setPreviewRef] = useState(null);
  const refMap = new Map(references.map((r) => [r.id, r]));
  const items = options.map((id) => refMap.get(id)).filter(Boolean);

  if (items.length === 0) {
    return (
      <p className="iq-unanswered-note">
        No matching {kind} references are linked to this question yet.
      </p>
    );
  }

  return (
    <div className="iq-visual-grid-wrap" onFocus={onFocusField}>
      <div className={`iq-visual-grid ${kind}`}>
        {items.map((ref) => {
          const selected = value === ref.id;
          if (kind === "website") {
            const safe = isSafeHttpUrl(ref.value);
            return (
              <div
                key={ref.id}
                className={`iq-visual-card website ${selected ? "selected" : ""}`}
              >
                <button
                  type="button"
                  disabled={disabled}
                  className="iq-visual-select-area"
                  onClick={() => onChange(selected ? "" : ref.id)}
                  aria-pressed={selected}
                >
                  <div className="iq-visual-card-top">
                    <span className="iq-site-badge">
                      <Globe size={14} /> {extractDomain(ref.value)}
                    </span>
                    {selected && <CheckCircle2 size={16} className="iq-selected-check" />}
                  </div>
                  <strong>{ref.label}</strong>
                </button>
                {safe && (
                  <a
                    href={ref.value}
                    target="_blank"
                    rel="noopener noreferrer"
                    referrerPolicy="no-referrer"
                    className="iq-site-link"
                  >
                    Visit site <ExternalLink size={11} />
                  </a>
                )}
              </div>
            );
          }

          return (
            <div key={ref.id} className={`iq-visual-card image ${selected ? "selected" : ""}`}>
              <button
                type="button"
                disabled={disabled}
                className="iq-visual-select-area"
                onClick={() => onChange(selected ? "" : ref.id)}
                aria-pressed={selected}
              >
                <div className="iq-visual-thumb">
                  <PrivateImage
                    projectId={projectId}
                    token={token}
                    value={ref.value}
                    alt={ref.label}
                    className="iq-visual-img"
                  />
                  {selected && (
                    <span className="iq-thumb-selected-pill">
                      <CheckCircle2 size={13} /> Selected
                    </span>
                  )}
                </div>
                <div className="iq-visual-meta">
                  <strong>{ref.label}</strong>
                </div>
              </button>
              <button
                type="button"
                className="iq-fullscreen-btn"
                onClick={() => setPreviewRef(ref)}
                aria-label={`Preview ${ref.label} fullscreen`}
              >
                <Maximize2 size={12} />
              </button>
            </div>
          );
        })}
      </div>

      {previewRef && (
        <div
          className="portal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewRef(null)}
        >
          <div className="iq-lightbox" onClick={(e) => e.stopPropagation()}>
            <div className="iq-lightbox-head">
              <strong>{previewRef.label}</strong>
              <button
                type="button"
                className="portal-icon-close"
                onClick={() => setPreviewRef(null)}
                aria-label="Close fullscreen preview"
              >
                <X size={18} />
              </button>
            </div>
            <div className="iq-lightbox-body">
              <PrivateImage
                projectId={projectId}
                token={token}
                value={previewRef.value}
                alt={previewRef.label}
                className="iq-lightbox-img"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
