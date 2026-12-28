import { useRef, useState } from "react";
import {
  AlertCircle,
  ExternalLink,
  Globe,
  ImagePlus,
  Maximize2,
  Plus,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import {
  isSafeHttpUrl,
  isValidHexColor,
  uploadProjectImage,
} from "../../services/portalApi";
import PrivateImage from "./PrivateImage";
import {isPrivateAssetValue} from "../../services/portalApi";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_MEGAPIXELS = 8_000_000;
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg"]);

function readImageDimensions(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      const dims = { width: img.naturalWidth, height: img.naturalHeight };
      URL.revokeObjectURL(url);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read image dimensions."));
    };
    img.src = url;
  });
}

function extractDomain(rawUrl) {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return rawUrl;
  }
}

export default function ReferenceUploader({
  projectId,
  token,
  revision,
  references = [],
  canEdit = false,
  onUploadedProject,
  onAddReference,
  onRemoveReference,
}) {
  const fileInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [imageLabel, setImageLabel] = useState("");
  const [error, setError] = useState("");

  const [addKind, setAddKind] = useState("website");
  const [refLabel, setRefLabel] = useState("");
  const [refValue, setRefValue] = useState("");
  const [previewRef, setPreviewRef] = useState(null);

  const imageCount = references.filter((r) => r.kind === "image").length;
  const atRefLimit = references.length >= 50;

  const handleFiles = async (fileList) => {
    if (!canEdit || uploading) return;
    const files = Array.from(fileList || []).filter(Boolean);
    if (files.length === 0) return;

    if (atRefLimit) {
      setError("Maximum of 50 references reached for this project.");
      return;
    }

    setError("");
    setUploading(true);
    let currentRevision = revision;

    try {
      for (const file of files) {
        if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
          throw new Error(`${file.name}: Only PNG and JPEG images are supported.`);
        }
        if (file.size > MAX_IMAGE_BYTES) {
          throw new Error(`${file.name}: Exceeds 4 MiB upload limit.`);
        }
        const dims = await readImageDimensions(file);
        if (dims.width * dims.height > MAX_MEGAPIXELS) {
          throw new Error(`${file.name}: Exceeds 8 megapixels limit.`);
        }
        if (imageCount >= 30) {
          throw new Error("Project limit of 30 archived images reached.");
        }

        const label =
          (files.length === 1 && imageLabel.trim()) ||
          file.name.replace(/\.[^.]+$/, "").slice(0, 120) ||
          "Reference Image";

        const updatedProject = await uploadProjectImage(
          projectId,
          token,
          file,
          label,
          currentRevision
        );
        currentRevision = updatedProject.revision;
        onUploadedProject?.(updatedProject);
      }
      setImageLabel("");
    } catch (err) {
      setError(err.message || "Image upload failed.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleAddNonImageRef = (e) => {
    e.preventDefault();
    if (!canEdit || atRefLimit) return;
    const label = refLabel.trim().slice(0, 160);
    const val = refValue.trim().slice(0, 2000);

    if (!label) {
      setError("Please enter a label for this reference.");
      return;
    }
    if (addKind === "website" && !isSafeHttpUrl(val)) {
      setError("Website links must start with https:// or http://.");
      return;
    }
    if (addKind === "color" && !isValidHexColor(val)) {
      setError("Colour must be a valid #RRGGBB hex code.");
      return;
    }
    if (addKind === "font" && !val) {
      setError("Please enter a font family name.");
      return;
    }

    setError("");
    onAddReference({
      kind: addKind,
      label,
      value: addKind === "color" ? val.toUpperCase() : val,
    });
    setRefLabel("");
    setRefValue(addKind === "color" ? "#116466" : "");
  };

  return (
    <div className="iq-ref-board">
      {canEdit && (
        <div className="iq-ref-creators">
          {/* Image Dropzone (raw File bytes to POST /api/projects/{id}/images) */}
          <div
            className={`iq-dropzone ${isDragging ? "dragging" : ""} ${uploading ? "uploading" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFiles(e.dataTransfer.files);
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg"
              multiple
              hidden
              onChange={(e) => handleFiles(e.target.files)}
            />
            <div className="iq-drop-head">
              <UploadCloud size={20} />
              <div>
                <strong>Upload Inspiration Images</strong>
                <small>PNG or JPEG · max 4 MiB · max 8 MP · stored privately</small>
              </div>
            </div>
            <div className="iq-drop-controls">
              <input
                type="text"
                maxLength={120}
                value={imageLabel}
                onChange={(e) => setImageLabel(e.target.value)}
                placeholder="Optional label (e.g. Logo, Hero layout)"
                disabled={uploading || atRefLimit}
              />
              <button
                type="button"
                className="portal-btn secondary small"
                disabled={uploading || atRefLimit}
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus size={14} /> {uploading ? "Uploading..." : "Choose Image"}
              </button>
            </div>
          </div>

          {/* Website / Colour / Font quick-add form */}
          <form className="iq-ref-form" onSubmit={handleAddNonImageRef}>
            <div className="iq-ref-form-row">
              <select
                value={addKind}
                onChange={(e) => {
                  const k = e.target.value;
                  setAddKind(k);
                  setRefValue(k === "color" ? "#116466" : "");
                  setError("");
                }}
                aria-label="Reference kind"
              >
                <option value="website">Website Link</option>
                <option value="color">Colour Swatch</option>
                <option value="font">Typography Font</option>
              </select>

              <input
                type="text"
                maxLength={160}
                value={refLabel}
                onChange={(e) => setRefLabel(e.target.value)}
                placeholder="Label (e.g. Primary brand colour)"
              />
            </div>

            <div className="iq-ref-form-row">
              {addKind === "color" ? (
                <div className="portal-color-row" style={{ flex: 1 }}>
                  <input
                    type="color"
                    value={isValidHexColor(refValue) ? refValue : "#116466"}
                    onChange={(e) => setRefValue(e.target.value.toUpperCase())}
                    aria-label="Pick colour"
                  />
                  <input
                    type="text"
                    maxLength={7}
                    value={refValue}
                    onChange={(e) => setRefValue(e.target.value)}
                    placeholder="#116466"
                  />
                </div>
              ) : (
                <input
                  type="text"
                  maxLength={2000}
                  value={refValue}
                  onChange={(e) => setRefValue(e.target.value)}
                  placeholder={
                    addKind === "font"
                      ? "Font family (e.g. Space Grotesk)"
                      : "https://example.com"
                  }
                />
              )}
              <button
                type="submit"
                className="portal-btn primary small"
                disabled={atRefLimit}
              >
                <Plus size={13} /> Add
              </button>
            </div>
          </form>
        </div>
      )}

      {error && (
        <div className="portal-alert error" role="alert">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      {/* Gallery of References */}
      {references.length === 0 ? (
        <p className="portal-empty">
          No inspiration images, websites, colours, or fonts added yet.
        </p>
      ) : (
        <div className="iq-board-grid">
          {references.map((ref) => {
            const isImage = ref.kind === "image";
            const isWebsite = ref.kind === "website";
            const isColor = ref.kind === "color";
            const isFont = ref.kind === "font";

            return (
              <article className={`iq-board-card ${ref.kind}`} key={ref.id}>
                {isImage && (
                  <div className="iq-board-thumb-wrap">
                    <PrivateImage
                      projectId={projectId}
                      token={token}
                      value={ref.value}
                      alt={ref.label}
                      className="iq-board-thumb"
                    />
                    <button
                      type="button"
                      className="iq-fullscreen-btn"
                      onClick={() => setPreviewRef(ref)}
                      aria-label={`Preview ${ref.label}`}
                    >
                      <Maximize2 size={12} />
                    </button>
                  </div>
                )}

                {isColor && (
                  <div
                    className="iq-board-color-banner"
                    style={{ background: isValidHexColor(ref.value) ? ref.value : "#116466" }}
                  />
                )}

                {isFont && (
                  <div
                    className="iq-board-font-banner"
                    style={{ fontFamily: `'${ref.value}', system-ui, sans-serif` }}
                  >
                    Aa Bb Cc · 123
                  </div>
                )}

                {isWebsite && (
                  <div className="iq-board-site-banner">
                    <Globe size={18} />
                    <span>{extractDomain(ref.value)}</span>
                  </div>
                )}

                <div className="iq-board-card-body">
                  <div className="iq-board-card-top">
                    <strong>{ref.label}</strong>
                    <span className="portal-tag">{ref.kind}</span>
                  </div>

                  {isWebsite && isSafeHttpUrl(ref.value) ? (
                    <a
                      href={ref.value}
                      target="_blank"
                      rel="noopener noreferrer"
                      referrerPolicy="no-referrer"
                      className="iq-site-link"
                    >
                      {ref.value} <ExternalLink size={11} />
                    </a>
                  ) : (
                    <small className="iq-board-subval">
                      {isPrivateAssetValue(ref.value)
                        ? "Private stored asset"
                        : ref.value}
                    </small>
                  )}

                  {canEdit && onRemoveReference && (
                    <div className="iq-board-actions">
                      <button
                        type="button"
                        className="portal-icon-close danger"
                        title="Remove from current view (historical versions retain archived assets)"
                        onClick={() => onRemoveReference(ref.id)}
                        aria-label={`Remove reference ${ref.label}`}
                      >
                        <Trash2 size={12} /> Remove
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <p className="iq-retention-note">
        Removing an image keeps it in history. The developer can permanently erase removed images under Readiness & access.
      </p>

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
                aria-label="Close fullscreen"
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
