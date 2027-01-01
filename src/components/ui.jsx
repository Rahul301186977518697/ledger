import { useEffect, useState } from "react";
import { AlertTriangle, Info, Loader2 } from "lucide-react";
import { AI_LIMIT } from "../ai.js";
import { useMedia } from "../hooks/useMedia.js";
import { useCurrency } from "../features/finance/CurrencyContext.jsx";

function ToneBadge({ tone, children }) {
  const map = {
    low: { bg: "#EAF1E9", fg: "#2E5A3F", bd: "#BFD8C3" },
    moderate: { bg: "#FBF0DD", fg: "#8A5B15", bd: "#EAD2A0" },
    high: { bg: "#FBE7E2", fg: "#8C3323", bd: "#EFC1B4" },
    over: { bg: "#F7DEDA", fg: "#7A2A1D", bd: "#E7AA9A" },
    unset: { bg: "#EFEDE6", fg: "#4B535C", bd: "#DAD5C8" }
  };
  const s = map[tone] || map.unset;
  return (
    <span style={{
      background: s.bg, color: s.fg, border: `1px solid ${s.bd}`,
      borderRadius: 6, padding: "4px 12px", fontSize: 13, fontWeight: 600,
      display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap"
    }}>{children}</span>
  );
}

function Card({ children, style, className }) {
  return (
    <div className={className} style={{
      background: "#FFFFFF", border: "1px solid #DDE1E5", borderRadius: 6,
      padding: "20px 22px",
      ...style
    }}>{children}</div>
  );
}

function SectionTitle({ eyebrow, title, sub }) {
  const narrow = useMedia("(max-width: 880px)");
  return (
    <div style={{ marginBottom: 20 }}>
      {eyebrow && <div style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14, color: "#1F2328", marginBottom: 2, width: "fit-content" }}>{eyebrow}</div>}
      <h2 style={{ fontFamily: "'Source Sans 3', sans-serif", fontWeight: 600, fontSize: narrow ? 22 : 26, color: "#1F2328", margin: 0 }}>{title}</h2>
      <div className="squiggle" style={{ width: 128, marginTop: 7 }} />
      {sub && <div style={{ color: "#4B535C", fontSize: 14.5, marginTop: 8, maxWidth: 560 }}>{sub}</div>}
    </div>
  );
}

function NumField({ label, value, onChange, prefix, placeholder, onKeyDown, onFocus, onBlur, style }) {
  const { symbol } = useCurrency();
  const shownPrefix = prefix === undefined ? symbol : prefix;
  return (
    <label style={{ display: "block", fontSize: 13.5, color: "#4B535C", fontWeight: 600 }}>
      {label}
      <div className="ledger-line" style={{ display: "flex", alignItems: "center", marginTop: 6, border: "1px solid #C3C9D0", borderRadius: 6, background: "#fff", padding: "0 10px" }}>
        {shownPrefix && <span style={{ color: "#6B737C", fontVariantNumeric: "tabular-nums" }}>{shownPrefix}</span>}
        <input
          type="number" value={value} placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onFocus={onFocus}
          onBlur={onBlur}
          style={{ border: "none", outline: "none", padding: "9px 8px", width: "100%", fontVariantNumeric: "tabular-nums", fontSize: 15, background: "transparent", ...style }}
        />
      </div>
    </label>
  );
}

function BaseNumField({ value, onChange, ...props }) {
  const { fromBase, toBase } = useCurrency();
  const onBlur = props.onBlur;
  const displayValue = value === "" || value == null ? "" : String(Number(fromBase(value).toFixed(2)));
  const [draft, setDraft] = useState(displayValue);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setDraft(displayValue);
  }, [displayValue, focused]);
  return (
    <NumField
      {...props}
      value={draft}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        setFocused(false);
        if (onBlur) onBlur(event);
      }}
      onChange={(next) => {
        setDraft(next);
        if (next === "") onChange("");
        else if (Number.isFinite(Number(next))) onChange(String(toBase(next)));
      }}
    />
  );
}

function AiFieldError({ err }) {
  if (!err) return null;
  return (
    <div className="fade-in" style={{ marginTop: 7, fontSize: 13, color: "#8C3323", display: "flex", gap: 7, alignItems: "flex-start" }}>
      <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
      <span>
        {err.reason}
        {err.suggestion ? <span style={{ color: "#4B535C" }}> — try: {err.suggestion}</span> : null}
      </span>
    </div>
  );
}

function AiQuotaNote({ state, message }) {
  const text = state === "quota"
    ? "The AI has used all " + AI_LIMIT + " of its requests for today — it resets at midnight UTC. Built-in estimates are filling in until then."
    : message
      ? "AI unavailable: " + message + " Built-in estimates are filling in meanwhile."
      : "Couldn't reach the AI just now, so the built-in estimates are filling in. It comes back on its own.";
  return (
    <div className="sticky fade-in" style={{ padding: "10px 14px", fontSize: 13, color: "#7A4E00", display: "flex", gap: 9, alignItems: "flex-start" }}>
      <Info size={15} style={{ flexShrink: 0, marginTop: 1 }} />
      <span>{text}</span>
    </div>
  );
}

function AiBusyLine({ text }) {
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "center", color: "#4B535C" }}>
      <Loader2 className="spin" size={16} />
      <span className="blink" style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 14 }}>{text}</span>
    </div>
  );
}

function StorageWarning({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div role="alert" style={{ background: "#FFF1EF", border: "1px solid #EFC1B4", borderRadius: 6, color: "#7A2A1D", padding: "10px 14px", marginBottom: 16, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start", fontSize: 13.5 }}>
      <span>{message}</span>
      <button onClick={onDismiss} aria-label="Dismiss storage warning" style={{ background: "transparent", border: 0, color: "inherit", cursor: "pointer", fontSize: 18, lineHeight: 1, padding: 0 }}>×</button>
    </div>
  );
}

function inputStyle() {
  return { display: "block", width: "100%", marginTop: 6, border: "1px solid #C3C9D0", borderRadius: 6, padding: "8px 10px", fontSize: 15, background: "#fff", boxSizing: "border-box", transition: "border-color .15s ease" };
}
function labelStyle() { return { fontSize: 13.5, color: "#4B535C", fontWeight: 600 }; }
function btnStyle(kind) {
  const base = { display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600, cursor: "pointer", padding: "10px 16px", border: "1px solid transparent", transition: "transform .12s ease, background .12s ease, box-shadow .12s ease" };
  if (kind === "primary") return { ...base, background: "#1F5C46", color: "#fff", borderRadius: 6 };
  if (kind === "outline") return { ...base, background: "transparent", color: "#1F2328", border: "1px solid #9AA2AB", borderRadius: 6, marginTop: 6 };
  return { ...base, background: "transparent", color: "#4B535C", padding: "6px 4px", borderRadius: 6 };
}
const iconBtnStyle = { background: "transparent", border: "1px solid #C3C9D0", borderRadius: 6, padding: 6, cursor: "pointer", color: "#6B737C", transition: "color .12s ease" };

const GLOBAL_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;500;600;700&family=Outfit:wght@400;500;600;700&display=swap');
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body { margin: 0; font-family: 'Source Sans 3', 'Segoe UI', sans-serif; color: #1F2328; }
  button, input, select, textarea { font-family: inherit; }
  button { -webkit-tap-highlight-color: transparent; }
  button:hover { filter: brightness(0.96); }
  button:focus-visible, input:focus-visible { outline: 2px solid #1F5C46; outline-offset: 1px; }
  .paper-bg { background: #F4F5F7; }
  .sidebar-ink { background: #143D33; }
  .sidebar-ink, .sidebar-ink * { font-family: 'Outfit', 'Segoe UI', sans-serif !important; }
  .squiggle { display: none; }
  .sticky { background: #FFF8E6; border-left: 3px solid #B7791F; border-radius: 4px; }
  .ledger-line:focus-within { border-color: #1F5C46 !important; }
  .spin { animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .blink { animation: blink 1.3s ease-in-out infinite; }
  @keyframes blink { 50% { opacity: .5; } }
  @media (prefers-reduced-motion: reduce) { .blink { animation: none; } }
  @media (max-width: 700px) { input, select, textarea { font-size: 16px !important; } }
`;

export { AiBusyLine, AiFieldError, AiQuotaNote, BaseNumField, Card, GLOBAL_CSS, NumField, SectionTitle, StorageWarning, ToneBadge, btnStyle, iconBtnStyle, inputStyle, labelStyle };
