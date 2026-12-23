import { Check, CheckCircle2 } from "lucide-react";

function parseMulti(raw) {
  if (!raw || typeof raw !== "string") return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.map((x) => String(x)) : [];
  } catch {
    return [];
  }
}

export default function FeatureMultiSelect({
  options = [],
  multiple = false,
  value = "",
  disabled = false,
  onChange,
  onFocusField,
}) {
  const selectedList = multiple ? parseMulti(value) : value ? [value] : [];

  const handleToggle = (opt) => {
    if (disabled) return;
    if (!multiple) {
      onChange(value === opt ? "" : opt);
      return;
    }
    const exists = selectedList.includes(opt);
    const next = exists
      ? selectedList.filter((item) => item !== opt)
      : [...selectedList, opt].slice(0, 50);
    onChange(next.length > 0 ? JSON.stringify(next) : "");
  };

  return (
    <div className="iq-choices-grid" onFocus={onFocusField}>
      {options.map((opt) => {
        const selected = selectedList.includes(opt);
        return (
          <button
            key={opt}
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            className={`iq-choice-card ${selected ? "selected" : ""}`}
            onClick={() => handleToggle(opt)}
          >
            <span className="iq-choice-icon">
              {selected ? <CheckCircle2 size={15} /> : <Check size={13} opacity={0.35} />}
            </span>
            <span>{opt}</span>
          </button>
        );
      })}
    </div>
  );
}
