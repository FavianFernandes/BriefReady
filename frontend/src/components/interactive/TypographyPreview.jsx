import { CheckCircle2 } from "lucide-react";

function fontStack(fontName) {
  const clean = String(fontName || "").trim();
  if (!clean) return "system-ui, sans-serif";
  if (/mono|code|plex/i.test(clean)) return `'${clean}', ui-monospace, monospace`;
  if (/serif|playfair|georgia|merriweather|lora/i.test(clean)) return `'${clean}', Georgia, serif`;
  return `'${clean}', 'DM Sans', system-ui, sans-serif`;
}

export default function TypographyPreview({
  options = [],
  references = [],
  value = "",
  disabled = false,
  onChange,
  onFocusField,
}) {
  const refMap = new Map(references.filter((r) => r.kind === "font").map((r) => [r.id, r]));
  const items = options.map((id) => refMap.get(id)).filter(Boolean);

  if (items.length === 0) {
    return (
      <p className="iq-unanswered-note">
        No font references are linked to this typography question yet.
      </p>
    );
  }

  return (
    <div className="iq-font-grid" onFocus={onFocusField}>
      {items.map((ref) => {
        const selected = value === ref.id;
        const stack = fontStack(ref.value);
        return (
          <button
            key={ref.id}
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            className={`iq-font-card ${selected ? "selected" : ""}`}
            onClick={() => onChange(selected ? "" : ref.id)}
          >
            <div className="iq-font-head">
              <div>
                <strong>{ref.label}</strong>
                <code>{ref.value}</code>
              </div>
              {selected && <CheckCircle2 size={16} className="iq-selected-check" />}
            </div>
            <div className="iq-font-sample-heading" style={{ fontFamily: stack }}>
              Crafted Clarity &amp; Structure
            </div>
            <p className="iq-font-sample-body" style={{ fontFamily: stack }}>
              Clear requirements keep every milestone predictable from kickoff to launch.
            </p>
          </button>
        );
      })}
    </div>
  );
}
