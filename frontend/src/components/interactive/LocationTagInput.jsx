import { useState } from "react";
import { MapPin, Plus, X } from "lucide-react";

function parseLocations(raw) {
  if (!raw || typeof raw !== "string") return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.map((x) => String(x).trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export default function LocationTagInput({ value = "", disabled = false, onChange, onFocusField }) {
  const [inputVal, setInputVal] = useState("");
  const [dupError, setDupError] = useState("");
  const tags = parseLocations(value);

  const addTag = (rawText) => {
    if (disabled) return;
    const clean = String(rawText || inputVal).trim().slice(0, 200);
    if (!clean) return;
    if (tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setDupError(`"${clean}" is already added.`);
      return;
    }
    if (tags.length >= 50) {
      setDupError("Maximum of 50 locations reached.");
      return;
    }
    setDupError("");
    const next = [...tags, clean];
    onChange(JSON.stringify(next));
    setInputVal("");
  };

  const removeTag = (tag) => {
    if (disabled) return;
    const next = tags.filter((t) => t !== tag);
    onChange(next.length > 0 ? JSON.stringify(next) : "");
  };

  return (
    <div className="iq-locations-box" onFocus={onFocusField}>
      {tags.length > 0 ? (
        <div className="iq-tag-list">
          {tags.map((tag) => (
            <span key={tag} className="iq-location-tag">
              <MapPin size={12} />
              <span>{tag}</span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => removeTag(tag)}
                  aria-label={`Remove location ${tag}`}
                >
                  <X size={12} />
                </button>
              )}
            </span>
          ))}
        </div>
      ) : (
        <p className="iq-unanswered-note">No locations added yet.</p>
      )}

      {!disabled && (
        <div className="iq-opt-add-row">
          <input
            type="text"
            maxLength={200}
            value={inputVal}
            onChange={(e) => {
              setInputVal(e.target.value);
              if (dupError) setDupError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addTag();
              }
            }}
            placeholder="Type city, area, or pin code and press Enter..."
          />
          <button type="button" className="portal-btn secondary small" onClick={() => addTag()}>
            <Plus size={13} /> Add
          </button>
        </div>
      )}
      {dupError && <small className="iq-warn-hint">{dupError}</small>}
    </div>
  );
}
