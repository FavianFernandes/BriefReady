import { useMemo, useState } from "react";

const CURRENCIES = [
  { code: "INR", symbol: "₹", locale: "en-IN", sliderMax: 500000, step: 5000 },
  { code: "USD", symbol: "$", locale: "en-US", sliderMax: 50000, step: 500 },
  { code: "EUR", symbol: "€", locale: "en-IE", sliderMax: 50000, step: 500 },
  { code: "GBP", symbol: "£", locale: "en-GB", sliderMax: 50000, step: 500 },
];

const PRESETS_BY_CURRENCY = {
  INR: [
    { label: "₹15K – ₹30K", min: "15000", max: "30000" },
    { label: "₹30K – ₹75K", min: "30000", max: "75000" },
    { label: "₹75K – ₹1.5L", min: "75000", max: "150000" },
    { label: "₹1.5L – ₹5L", min: "150000", max: "500000" },
  ],
  USD: [
    { label: "$500 – $1.5K", min: "500", max: "1500" },
    { label: "$1.5K – $5K", min: "1500", max: "5000" },
    { label: "$5K – $15K", min: "5000", max: "15000" },
    { label: "$15K – $50K", min: "15000", max: "50000" },
  ],
  EUR: [
    { label: "€500 – €1.5K", min: "500", max: "1500" },
    { label: "€1.5K – €5K", min: "1500", max: "5000" },
    { label: "€5K – €15K", min: "5000", max: "15000" },
    { label: "€15K – €50K", min: "15000", max: "50000" },
  ],
  GBP: [
    { label: "£500 – £1.5K", min: "500", max: "1500" },
    { label: "£1.5K – £5K", min: "1500", max: "5000" },
    { label: "£5K – £15K", min: "5000", max: "15000" },
    { label: "£15K – £50K", min: "15000", max: "50000" },
  ],
};

function parseBudget(raw) {
  if (!raw || typeof raw !== "string") return null;
  try {
    const obj = JSON.parse(raw);
    if (obj && typeof obj === "object" && obj.currency && obj.min != null && obj.max != null) {
      return {
        currency: String(obj.currency).toUpperCase(),
        min: String(obj.min),
        max: String(obj.max),
      };
    }
  } catch {
    // ignore invalid JSON
  }
  return null;
}

function sanitizeAmountStr(val) {
  const clean = String(val ?? "").replace(/[^0-9.]/g, "");
  if (!clean) return "0";
  const parts = clean.split(".");
  const intPart = (parts[0] || "0").replace(/^0+(?=\d)/, "") || "0";
  const decPart = parts[1] != null ? `.${parts[1].slice(0, 2)}` : "";
  return `${intPart.slice(0, 12)}${decPart}`;
}

function formatMoney(amountStr, currencyCode) {
  const num = Number(amountStr);
  if (!Number.isFinite(num)) return amountStr;
  const meta = CURRENCIES.find((c) => c.code === currencyCode) || CURRENCIES[0];
  try {
    return new Intl.NumberFormat(meta.locale, {
      style: "currency",
      currency: meta.code,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${meta.symbol}${num}`;
  }
}

export default function BudgetRangeSelector({ value = "", disabled = false, onChange, onFocusField }) {
  const parsed = useMemo(() => parseBudget(value), [value]);
  const [draftCurrency, setDraftCurrency] = useState("INR");
  const [exactMode, setExactMode] = useState(false);

  const currency = parsed?.currency || draftCurrency;
  const meta = CURRENCIES.find((c) => c.code === currency) || CURRENCIES[0];
  const minVal = parsed ? parsed.min : "";
  const maxVal = parsed ? parsed.max : "";

  const sliderMin = parsed ? Math.min(Number(parsed.min) || 0, meta.sliderMax) : 0;
  const sliderMax = parsed ? Math.min(Number(parsed.max) || 0, meta.sliderMax) : meta.sliderMax * 0.3;

  const commit = (nextCurrency, nextMin, nextMax) => {
    const cleanMin = sanitizeAmountStr(nextMin);
    const cleanMax = sanitizeAmountStr(nextMax);
    const nMin = Number(cleanMin);
    const nMax = Number(cleanMax);
    const finalMin = nMin <= nMax ? cleanMin : cleanMax;
    const finalMax = nMin <= nMax ? cleanMax : cleanMin;
    onChange(
      JSON.stringify({
        currency: nextCurrency,
        min: finalMin,
        max: finalMax,
      })
    );
  };

  const presets = PRESETS_BY_CURRENCY[currency] || PRESETS_BY_CURRENCY.INR;

  return (
    <div className="iq-budget-box" onFocus={onFocusField}>
      <div className="iq-budget-top">
        <div className="iq-budget-display">
          {parsed ? (
            <strong>
              {parsed.min === parsed.max
                ? `Exact: ${formatMoney(parsed.min, currency)}`
                : `${formatMoney(parsed.min, currency)} – ${formatMoney(parsed.max, currency)}`}
            </strong>
          ) : (
            <span className="iq-unanswered-note">Not yet specified (slider untouched)</span>
          )}
        </div>

        <div className="iq-budget-controls-right">
          <select
            className="iq-select compact"
            value={currency}
            disabled={disabled}
            aria-label="Budget currency"
            onChange={(e) => {
              const nextCur = e.target.value;
              setDraftCurrency(nextCur);
              if (parsed) {
                commit(nextCur, parsed.min, parsed.max);
              }
            }}
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} ({c.symbol})
              </option>
            ))}
          </select>

          {!disabled && (
            <button
              type="button"
              className={`iq-chip-btn ${exactMode ? "active" : ""}`}
              onClick={() => setExactMode((v) => !v)}
            >
              {exactMode ? "Range mode" : "Exact amount"}
            </button>
          )}

          {parsed && !disabled && (
            <button
              type="button"
              className="iq-chip-btn ghost"
              onClick={() => onChange("")}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Quick Presets */}
      <div className="iq-preset-row">
        {presets.map((p) => {
          const isSelected = parsed && parsed.min === p.min && parsed.max === p.max;
          return (
            <button
              key={p.label}
              type="button"
              disabled={disabled}
              className={`iq-chip-btn ${isSelected ? "active" : ""}`}
              onClick={() => commit(currency, p.min, p.max)}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Dual-Handle Slider */}
      {!exactMode && (
        <div className="iq-dual-slider">
          <div className="iq-slider-track">
            <div
              className="iq-slider-fill"
              style={{
                left: `${Math.min(100, (sliderMin / meta.sliderMax) * 100)}%`,
                width: `${Math.max(0, Math.min(100, ((sliderMax - sliderMin) / meta.sliderMax) * 100))}%`,
              }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={meta.sliderMax}
            step={meta.step}
            value={sliderMin}
            disabled={disabled}
            aria-label="Minimum budget slider"
            onChange={(e) => {
              const nextMin = Number(e.target.value);
              const curMax = parsed ? Number(parsed.max) : Math.max(nextMin, meta.step * 4);
              commit(currency, String(Math.min(nextMin, curMax)), String(curMax));
            }}
          />
          <input
            type="range"
            min={0}
            max={meta.sliderMax}
            step={meta.step}
            value={sliderMax}
            disabled={disabled}
            aria-label="Maximum budget slider"
            onChange={(e) => {
              const nextMax = Number(e.target.value);
              const curMin = parsed ? Number(parsed.min) : 0;
              commit(currency, String(Math.min(curMin, nextMax)), String(Math.max(curMin, nextMax)));
            }}
          />
        </div>
      )}

      {/* Editable Numeric Inputs (supports custom values beyond slider bounds) */}
      <div className="iq-budget-inputs">
        {exactMode ? (
          <label>
            <span>EXACT BUDGET ({currency})</span>
            <input
              type="number"
              min="0"
              step="any"
              disabled={disabled}
              value={minVal}
              placeholder="Enter exact amount (no upper cap)"
              onChange={(e) => commit(currency, e.target.value || "0", e.target.value || "0")}
            />
          </label>
        ) : (
          <>
            <label>
              <span>MINIMUM ({currency})</span>
              <input
                type="number"
                min="0"
                step="any"
                disabled={disabled}
                value={minVal}
                placeholder="e.g. 30000"
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val && !maxVal) {
                    onChange("");
                    return;
                  }
                  const nextMin = val || "0";
                  const nextMax = maxVal && Number(maxVal) >= Number(nextMin) ? maxVal : nextMin;
                  commit(currency, nextMin, nextMax);
                }}
              />
            </label>
            <label>
              <span>MAXIMUM ({currency})</span>
              <input
                type="number"
                min="0"
                step="any"
                disabled={disabled}
                value={maxVal}
                placeholder="Any custom amount"
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val && !minVal) {
                    onChange("");
                    return;
                  }
                  const nextMax = val || "0";
                  const nextMin = minVal && Number(minVal) <= Number(nextMax) ? minVal : "0";
                  commit(currency, nextMin, nextMax);
                }}
              />
            </label>
          </>
        )}
      </div>
    </div>
  );
}
