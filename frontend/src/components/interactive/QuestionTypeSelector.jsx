import { useState } from "react";
import { Plus, SlidersHorizontal, X } from "lucide-react";
import { CONTROL_NEEDS_OPTIONS, CONTROL_REF_KIND } from "../../services/portalApi";

export const CONTROL_TYPE_OPTIONS = [
  { value: "text", label: "Free Text" },
  { value: "yes_no", label: "Yes / No" },
  { value: "single", label: "Single Choice" },
  { value: "multiple", label: "Multiple Choice" },
  { value: "budget", label: "Budget Range" },
  { value: "date", label: "Deadline Calendar" },
  { value: "locations", label: "Location Tags" },
  { value: "color", label: "Custom Colour" },
  { value: "palette", label: "Colour Palette (Refs)" },
  { value: "font", label: "Typography (Refs)" },
  { value: "image", label: "Visual Design (Refs)" },
  { value: "website", label: "Website Choice (Refs)" },
  { value: "image_reference", label: "Client Image Upload" },
];

export default function QuestionTypeSelector({
  control,
  suggestedType,
  references = [],
  disabled = false,
  onChange,
}) {
  const currentType = control?.type || suggestedType || "text";
  const currentRequired = Boolean(control?.required);
  const currentOptions = Array.isArray(control?.options) ? control.options : [];
  const [newOptionText, setNewOptionText] = useState("");

  const refKind = CONTROL_REF_KIND[currentType] || null;
  const needsOptions = CONTROL_NEEDS_OPTIONS.has(currentType);
  const matchingRefs = refKind ? references.filter((r) => r.kind === refKind) : [];

  const handleTypeChange = (nextType) => {
    const nextRefKind = CONTROL_REF_KIND[nextType] || null;
    let nextOptions = [];

    if (CONTROL_NEEDS_OPTIONS.has(nextType)) {
      if (nextRefKind) {
        nextOptions = references
          .filter((r) => r.kind === nextRefKind)
          .slice(0, 20)
          .map((r) => r.id);
      } else if (currentType === "single" || currentType === "multiple") {
        nextOptions = currentOptions;
      } else {
        nextOptions = ["Option 1", "Option 2"];
      }
    }

    onChange({
      type: nextType,
      options: nextOptions,
      required: currentRequired,
    });
  };

  const handleAddOption = () => {
    const clean = newOptionText.trim().slice(0, 200);
    if (!clean) return;
    if (currentOptions.some((o) => o.toLowerCase() === clean.toLowerCase())) return;
    if (currentOptions.length >= 20) return;
    onChange({
      type: currentType,
      options: [...currentOptions, clean],
      required: currentRequired,
    });
    setNewOptionText("");
  };

  const handleRemoveOption = (opt) => {
    onChange({
      type: currentType,
      options: currentOptions.filter((o) => o !== opt),
      required: currentRequired,
    });
  };

  const toggleRefOption = (refId) => {
    const exists = currentOptions.includes(refId);
    const nextOptions = exists
      ? currentOptions.filter((id) => id !== refId)
      : [...currentOptions, refId].slice(0, 20);
    onChange({
      type: currentType,
      options: nextOptions,
      required: currentRequired,
    });
  };

  return (
    <div className="iq-type-config">
      <div className="iq-type-bar">
        <span className="iq-type-label">
          <SlidersHorizontal size={12} /> Input Control
          {suggestedType && suggestedType !== currentType && (
            <small className="iq-suggested-tag">Suggested: {suggestedType}</small>
          )}
        </span>

        <select
          className="iq-select"
          value={currentType}
          disabled={disabled}
          onChange={(e) => handleTypeChange(e.target.value)}
          aria-label="Select question input type"
        >
          {CONTROL_TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <label className="iq-req-toggle">
          <input
            type="checkbox"
            checked={currentRequired}
            disabled={disabled}
            onChange={(e) =>
              onChange({
                type: currentType,
                options: CONTROL_NEEDS_OPTIONS.has(currentType) ? currentOptions : [],
                required: e.target.checked,
              })
            }
          />
          <span>Required</span>
        </label>
      </div>

      {needsOptions && !refKind && (
        <div className="iq-options-editor">
          <div className="iq-options-chips">
            {currentOptions.map((opt) => (
              <span key={opt} className="iq-opt-chip">
                {opt}
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => handleRemoveOption(opt)}
                    aria-label={`Remove option ${opt}`}
                  >
                    <X size={11} />
                  </button>
                )}
              </span>
            ))}
          </div>
          {!disabled && (
            <div className="iq-opt-add-row">
              <input
                type="text"
                maxLength={200}
                value={newOptionText}
                onChange={(e) => setNewOptionText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddOption();
                  }
                }}
                placeholder="Add choice option (min 2 required)..."
              />
              <button type="button" className="portal-btn ghost small" onClick={handleAddOption}>
                <Plus size={12} /> Add
              </button>
            </div>
          )}
          {currentOptions.length < 2 && (
            <small className="iq-warn-hint">
              Add at least 2 distinct options (falls back to free text until 2 options are present).
            </small>
          )}
        </div>
      )}

      {needsOptions && refKind && (
        <div className="iq-options-editor">
          {matchingRefs.length < 2 ? (
            <small className="iq-warn-hint">
              Add at least 2 <strong>{refKind}</strong> references in the Inspiration Board to activate this visual selector.
            </small>
          ) : (
            <div className="iq-ref-option-list">
              <small>Select {refKind} references to present as options (min 2):</small>
              <div className="iq-options-chips">
                {matchingRefs.map((ref) => {
                  const active = currentOptions.includes(ref.id);
                  return (
                    <button
                      key={ref.id}
                      type="button"
                      disabled={disabled}
                      className={`iq-ref-pick-btn ${active ? "active" : ""}`}
                      onClick={() => toggleRefOption(ref.id)}
                    >
                      {ref.label}
                    </button>
                  );
                })}
              </div>
              {currentOptions.length < 2 && (
                <small className="iq-warn-hint">Pick at least 2 references above.</small>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
