import { useMemo, useState } from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function toYmd(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addOffset(days, months = 0) {
  const dt = new Date();
  if (months) dt.setMonth(dt.getMonth() + months);
  if (days) dt.setDate(dt.getDate() + days);
  return toYmd(dt);
}

function formatReadableDate(ymd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ""))) return "";
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return ymd;
  return dt.toLocaleDateString(undefined, {
    weekday: "short",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export default function DeadlineCalendar({ value = "", disabled = false, onChange, onFocusField }) {
  const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
  const initialDate = useMemo(() => {
    if (isValidDate) {
      const [y, m, d] = value.split("-").map(Number);
      return new Date(y, m - 1, d);
    }
    return new Date();
  }, [isValidDate, value]);

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayOffset = new Date(viewYear, viewMonth, 1).getDay();

  const shiftMonth = (delta) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const quickSelect = (ymd) => {
    const [y, m] = ymd.split("-").map(Number);
    setViewYear(y);
    setViewMonth(m - 1);
    onChange(ymd);
  };

  const presets = [
    { label: "2 weeks", ymd: addOffset(14, 0) },
    { label: "1 month", ymd: addOffset(0, 1) },
    { label: "3 months", ymd: addOffset(0, 3) },
  ];

  return (
    <div className="iq-calendar-box" onFocus={onFocusField}>
      <div className="iq-calendar-top">
        <span className="iq-calendar-selected">
          <CalendarIcon size={14} />
          {isValidDate ? (
            <strong>{formatReadableDate(value)}</strong>
          ) : (
            <span className="iq-unanswered-note">No delivery date selected</span>
          )}
        </span>
        {isValidDate && !disabled && (
          <button type="button" className="iq-chip-btn ghost" onClick={() => onChange("")}>
            Clear
          </button>
        )}
      </div>

      <div className="iq-preset-row">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            disabled={disabled}
            className={`iq-chip-btn ${value === p.ymd ? "active" : ""}`}
            onClick={() => quickSelect(p.ymd)}
          >
            {p.label}
          </button>
        ))}

        <input
          type="date"
          className="iq-custom-date-input"
          value={isValidDate ? value : ""}
          disabled={disabled}
          aria-label="Custom delivery date"
          onChange={(e) => {
            if (e.target.value) quickSelect(e.target.value);
            else onChange("");
          }}
        />
      </div>

      <div className="iq-calendar-grid-wrap">
        <div className="iq-calendar-nav">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
          >
            <ChevronLeft size={15} />
          </button>
          <strong>{monthLabel}</strong>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
          >
            <ChevronRight size={15} />
          </button>
        </div>

        <div className="iq-calendar-weekdays" aria-hidden="true">
          {WEEKDAYS.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>

        <div className="iq-calendar-days" role="grid" aria-label={monthLabel}>
          {Array.from({ length: firstDayOffset }).map((_, idx) => (
            <span key={`empty-${idx}`} className="iq-day empty" />
          ))}
          {Array.from({ length: daysInMonth }).map((_, idx) => {
            const day = idx + 1;
            const ymd = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
            const isSelected = value === ymd;
            const isToday = ymd === toYmd(new Date());
            return (
              <button
                key={ymd}
                type="button"
                disabled={disabled}
                className={`iq-day ${isSelected ? "selected" : ""} ${isToday ? "today" : ""}`}
                onClick={() => onChange(ymd)}
                aria-pressed={isSelected}
              >
                {day}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
