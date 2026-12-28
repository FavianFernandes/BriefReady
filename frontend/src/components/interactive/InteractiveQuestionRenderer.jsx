import { useRef, useState } from "react";
import { CheckCircle2, ImagePlus } from "lucide-react";
import { uploadProjectImage } from "../../services/portalApi";
import BudgetRangeSelector from "./BudgetRangeSelector";
import ColourPalettePicker from "./ColourPalettePicker";
import DeadlineCalendar from "./DeadlineCalendar";
import FeatureMultiSelect from "./FeatureMultiSelect";
import LocationTagInput from "./LocationTagInput";
import PrivateImage from "./PrivateImage";
import QuestionTypeSelector from "./QuestionTypeSelector";
import TypographyPreview from "./TypographyPreview";
import VisualChoiceGrid from "./VisualChoiceGrid";

export default function InteractiveQuestionRenderer({
  control,
  suggestedType,
  answer = "",
  references = [],
  projectId,
  token,
  revision,
  role = "client",
  canEdit = false,
  onAnswerChange,
  onControlChange,
  onUploadedImageForQuestion,
  onFocusField,
}) {
  const effectiveType = control?.type || "text";
  const options = Array.isArray(control?.options) ? control.options : [];
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState("");

  const imageRefs = references.filter((r) => r.kind === "image");

  const handleImageRefUpload = async (file) => {
    if (!file || !canEdit || uploading) return;
    if (!["image/png", "image/jpeg"].includes(file.type)) {
      setUploadErr("Only PNG or JPEG images are allowed.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setUploadErr("Image must be 4 MiB or smaller.");
      return;
    }
    setUploading(true);
    setUploadErr("");
    try {
      const label = file.name.replace(/\.[^.]+$/, "").slice(0, 120) || "Client upload";
      const updated = await uploadProjectImage(projectId, token, file, label, revision);
      const updatedRefs = updated?.content?.references || [];
      const newest = updatedRefs[updatedRefs.length - 1];
      if (newest && onUploadedImageForQuestion) {
        onUploadedImageForQuestion(updated, newest.id);
      }
    } catch (err) {
      setUploadErr(err.message || "Could not upload image.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="iq-renderer">
      {role === "developer" && canEdit && onControlChange && (
        <QuestionTypeSelector
          control={control}
          suggestedType={suggestedType}
          references={references}
          disabled={!canEdit}
          onChange={onControlChange}
        />
      )}

      {effectiveType === "yes_no" && (
        <div className="iq-yesno-row" onFocus={onFocusField}>
          {[
            { val: "yes", label: "Yes" },
            { val: "no", label: "No" },
          ].map((opt) => {
            const selected = answer === opt.val;
            return (
              <button
                key={opt.val}
                type="button"
                disabled={!canEdit}
                aria-pressed={selected}
                className={`iq-yesno-btn ${selected ? "selected" : ""}`}
                onClick={() => onAnswerChange(selected ? "" : opt.val)}
              >
                {selected && <CheckCircle2 size={14} />}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {effectiveType === "budget" && (
        <BudgetRangeSelector
          value={answer}
          disabled={!canEdit}
          onChange={onAnswerChange}
          onFocusField={onFocusField}
        />
      )}

      {effectiveType === "date" && (
        <DeadlineCalendar
          value={answer}
          disabled={!canEdit}
          onChange={onAnswerChange}
          onFocusField={onFocusField}
        />
      )}

      {(effectiveType === "single" || effectiveType === "multiple") && (
        <FeatureMultiSelect
          options={options}
          multiple={effectiveType === "multiple"}
          value={answer}
          disabled={!canEdit}
          onChange={onAnswerChange}
          onFocusField={onFocusField}
        />
      )}

      {effectiveType === "locations" && (
        <LocationTagInput
          value={answer}
          disabled={!canEdit}
          onChange={onAnswerChange}
          onFocusField={onFocusField}
        />
      )}

      {(effectiveType === "image" || effectiveType === "website") && (
        <VisualChoiceGrid
          kind={effectiveType}
          options={options}
          references={references}
          projectId={projectId}
          token={token}
          value={answer}
          disabled={!canEdit}
          onChange={onAnswerChange}
          onFocusField={onFocusField}
        />
      )}

      {(effectiveType === "color" || effectiveType === "palette") && (
        <ColourPalettePicker
          mode={effectiveType}
          options={options}
          references={references}
          value={answer}
          disabled={!canEdit}
          onChange={onAnswerChange}
          onFocusField={onFocusField}
        />
      )}

      {effectiveType === "font" && (
        <TypographyPreview
          options={options}
          references={references}
          value={answer}
          disabled={!canEdit}
          onChange={onAnswerChange}
          onFocusField={onFocusField}
        />
      )}

      {effectiveType === "image_reference" && !projectId&&<p>Private image upload is available in the generated portal.</p>}
      {effectiveType === "image_reference" && projectId&& (
        <div className="iq-image-ref-answer" onFocus={onFocusField}>
          {canEdit && (
            <div className="iq-image-ref-upload-bar">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg"
                hidden
                onChange={(e) => handleImageRefUpload(e.target.files?.[0])}
              />
              <button
                type="button"
                className="portal-btn secondary small"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
              >
                <ImagePlus size={14} /> {uploading ? "Uploading..." : "Upload Logo / Screenshot"}
              </button>
              {uploadErr && <small className="iq-warn-hint">{uploadErr}</small>}
            </div>
          )}

          {imageRefs.length > 0 ? (
            <div className="iq-visual-grid image">
              {imageRefs.map((ref) => {
                const selected = answer === ref.id;
                return (
                  <button
                    key={ref.id}
                    type="button"
                    disabled={!canEdit}
                    className={`iq-visual-card image ${selected ? "selected" : ""}`}
                    onClick={() => onAnswerChange(selected ? "" : ref.id)}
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
                );
              })}
            </div>
          ) : (
            <p className="iq-unanswered-note">No uploaded images yet. Upload a PNG or JPEG above.</p>
          )}
        </div>
      )}

      {effectiveType === "text" && (
        <textarea
          rows={2}
          disabled={!canEdit}
          value={answer}
          onFocus={onFocusField}
          onChange={(e) => onAnswerChange(e.target.value)}
          placeholder={canEdit ? "Write client response..." : "No answer provided yet."}
        />
      )}
    </div>
  );
}
