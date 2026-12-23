import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { isValidHexColor } from "../../services/portalApi";

const DEFAULT_SWATCHES = [
  "#116466",
  "#3EF0C6",
  "#FFCB9A",
  "#D9B08C",
  "#2C3531",
  "#1E293B",
  "#2563EB",
  "#E11D48",
];

export default function ColourPalettePicker({
  mode = "color", // "color" (#RRGGBB) | "palette" (reference ID from options)
  options = [],
  references = [],
  value = "",
  disabled = false,
  onChange,
  onFocusField,
}) {
  const [hexDraft, setHexDraft] = useState(isValidHexColor(value) ? value.toUpperCase() : "#116466");
  const colorRefs = references.filter((r) => r.kind === "color" && isValidHexColor(r.value));

  if (mode === "palette") {
    const refMap = new Map(colorRefs.map((r) => [r.id, r]));
    const items = options.map((id) => refMap.get(id)).filter(Boolean);
    if (items.length === 0) {
      return (
        <p className="iq-unanswered-note">
          No colour references are linked to this palette question yet.
        </p>
      );
    }

    return (
      <div className="iq-palette-grid" onFocus={onFocusField}>
        {items.map((ref) => {
          const selected = value === ref.id;
          return (
            <button
              key={ref.id}
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              className={`iq-palette-card ${selected ? "selected" : ""}`}
              onClick={() => onChange(selected ? "" : ref.id)}
            >
              <span className="iq-palette-swatch" style={{ background: ref.value }} />
              <div className="iq-palette-info">
                <strong>{ref.label}</strong>
                <code>{ref.value.toUpperCase()}</code>
              </div>
              {selected && <CheckCircle2 size={15} className="iq-selected-check" />}
            </button>
          );
        })}
      </div>
    );
  }

  const activeHex = isValidHexColor(value) ? value.toUpperCase() : "";

  const applyHex = (raw) => {
    const clean = String(raw || "").trim().toUpperCase();
    setHexDraft(clean);
    if (isValidHexColor(clean)) {
      onChange(clean);
    }
  };

  return (
    <div className="iq-color-picker-box" onFocus={onFocusField}>
      <div className="iq-color-preview-row">
        <span
          className="iq-color-large-swatch"
          style={{ background: activeHex || "transparent" }}
        />
        <div className="iq-color-inputs">
          <input
            type="color"
            disabled={disabled}
            value={activeHex || (isValidHexColor(hexDraft) ? hexDraft : "#116466")}
            onChange={(e) => applyHex(e.target.value)}
            aria-label="Custom colour picker"
          />
          <input
            type="text"
            maxLength={7}
            disabled={disabled}
            value={activeHex || hexDraft}
            onChange={(e) => applyHex(e.target.value)}
            placeholder="#116466"
            aria-label="HEX colour code"
          />
          {activeHex && !disabled && (
            <button type="button" className="iq-chip-btn ghost" onClick={() => onChange("")}>
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="iq-swatch-strip">
        {colorRefs.map((ref) => {
          const hex = ref.value.toUpperCase();
          return (
            <button
              key={ref.id}
              type="button"
              disabled={disabled}
              title={`${ref.label} (${hex})`}
              className={`iq-swatch-dot ${activeHex === hex ? "selected" : ""}`}
              style={{ background: hex }}
              onClick={() => applyHex(hex)}
            />
          );
        })}
        {DEFAULT_SWATCHES.map((hex) => (
          <button
            key={hex}
            type="button"
            disabled={disabled}
            title={hex}
            className={`iq-swatch-dot ${activeHex === hex ? "selected" : ""}`}
            style={{ background: hex }}
            onClick={() => applyHex(hex)}
          />
        ))}
      </div>
    </div>
  );
}
