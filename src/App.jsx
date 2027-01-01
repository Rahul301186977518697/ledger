import React, { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, HelpCircle, Home, Loader2, PlusCircle, Settings as SettingsIcon, Target, TrendingUp, Wallet } from "lucide-react";
import { Dashboard } from "./features/dashboard/Dashboard.jsx";
import { Analysis } from "./features/analysis/Analysis.jsx";
import { BuyAnalysis } from "./features/advisor/BuyAnalysis.jsx";
import { Goals } from "./features/goals/Goals.jsx";
import { InsightsView } from "./features/insights/InsightsView.jsx";
import { SettingsView } from "./features/settings/SettingsView.jsx";
import { AddExpense } from "./features/expenses/EntryForms.jsx";
import { Onboarding } from "./features/onboarding/Onboarding.jsx";
import { useMedia } from "./hooks/useMedia.js";
import { GLOBAL_CSS, StorageWarning } from "./components/ui.jsx";
import { CATEGORIES } from "./features/finance/calculations.js";
import { loadKey, saveKey, STORAGE_WARNING_EVENT } from "./features/finance/storage.js";
import { useCurrency } from "./features/finance/CurrencyContext.jsx";

const TABS = [
  { id: "dashboard", label: "Home", short: "Home", icon: Home },
  { id: "add", label: "Money in & out", short: "Add", icon: PlusCircle },
  { id: "analysis", label: "Analysis", short: "Charts", icon: BarChart3 },
  { id: "goals", label: "Goals", short: "Goals", icon: Target },
  { id: "buy", label: "Should I buy this?", short: "Buy?", icon: HelpCircle },
  { id: "insights", label: "Insights", short: "Notes", icon: TrendingUp },
  { id: "settings", label: "Settings", short: "Setup", icon: SettingsIcon },
];

function App() {
  const [tab, setTab] = useState("dashboard");
  const [loading, setLoading] = useState(true);
  const [expenses, setExpenses] = useState([]);
  const [goals, setGoals] = useState([]);
  const [income, setIncome] = useState([]);
  const [customCats, setCustomCats] = useState([]);
  const [settings, setSettings] = useState({ monthlyBudget: "", monthlyIncome: "", hourlyWage: "", categoryBudgets: {} });
  const [needsSetup, setNeedsSetup] = useState(false);
  const [returningUser, setReturningUser] = useState(false);
  const [addMode, setAddMode] = useState("expense");
  const [storageWarning, setStorageWarning] = useState("");
  const { ready: currencyReady } = useCurrency();
  const phone = useMedia("(max-width: 700px)");
  const goTab = useCallback((id) => { setTab(id); window.scrollTo(0, 0); }, []);
  const goAdd = useCallback((mode) => { setAddMode(mode || "expense"); setTab("add"); window.scrollTo(0, 0); }, []);
  const cats = useMemo(() => [...CATEGORIES, ...customCats], [customCats]);

  useEffect(() => {
    const onStorageWarning = (event) => setStorageWarning(event.detail);
    window.addEventListener(STORAGE_WARNING_EVENT, onStorageWarning);
    return () => window.removeEventListener(STORAGE_WARNING_EVENT, onStorageWarning);
  }, []);

  useEffect(() => {
    (async () => {
      const [e, g, s, inc, cc] = await Promise.all([
        loadKey("finance:expenses", null),
        loadKey("finance:goals", []),
        loadKey("finance:settings", { monthlyBudget: 2000, monthlyIncome: "", hourlyWage: "", categoryBudgets: {} }),
        loadKey("finance:income", []),
        loadKey("finance:customCats", []),
      ]);
      const hasData = e !== null;
      setExpenses(hasData ? e : []);
      setGoals(g);
      setSettings(s);
      setIncome(Array.isArray(inc) ? inc : []);
      setCustomCats(Array.isArray(cc) ? cc : []);
      const done = await loadKey("finance:onboarded", false);
      setReturningUser(hasData || done);
      setNeedsSetup(!hasData && !done);
      setLoading(false);
    })();
  }, []);

  const addExpense = useCallback((exp) => {
    setExpenses((prev) => { const next = [...prev, exp]; saveKey("finance:expenses", next); return next; });
  }, []);
  const addGoal = useCallback((goal) => {
    setGoals((prev) => { const next = [...prev, goal]; saveKey("finance:goals", next); return next; });
  }, []);
  const updateGoal = useCallback((id, patch) => {
    setGoals((prev) => { const next = prev.map((g) => (g.id === id ? { ...g, ...patch } : g)); saveKey("finance:goals", next); return next; });
  }, []);
  const removeGoal = useCallback((id) => {
    setGoals((prev) => { const next = prev.filter((g) => g.id !== id); saveKey("finance:goals", next); return next; });
  }, []);
  const updateSettings = useCallback((s) => { setSettings(s); saveKey("finance:settings", s); }, []);
  const addIncome = useCallback((entry) => {
    setIncome((prev) => { const next = [...prev, entry]; saveKey("finance:income", next); return next; });
  }, []);
  const removeIncome = useCallback((id) => {
    setIncome((prev) => { const next = prev.filter((e) => e.id !== id); saveKey("finance:income", next); return next; });
  }, []);
  const addCategory = useCallback((name) => {
    setCustomCats((prev) => { const next = prev.includes(name) ? prev : [...prev, name]; saveKey("finance:customCats", next); return next; });
  }, []);
  const removeCategory = useCallback((name) => {
    setCustomCats((prev) => { const next = prev.filter((c) => c !== name); saveKey("finance:customCats", next); return next; });
  }, []);
  const resetAll = useCallback(() => {
    const ok = typeof window !== "undefined" && window.confirm ? window.confirm("Clear all expenses, money-in entries, goals, and settings? This can't be undone.") : true;
    if (!ok) return;
    setExpenses([]); setGoals([]); setIncome([]);
    const blank = { monthlyBudget: "", monthlyIncome: "", hourlyWage: "", categoryBudgets: {} };
    setSettings(blank);
    saveKey("finance:expenses", []); saveKey("finance:goals", []); saveKey("finance:income", []); saveKey("finance:settings", blank);
    saveKey("finance:onboarded", false);
    setReturningUser(false); // Restore the first-run onboarding state.
    setNeedsSetup(true);
    setTab("dashboard"); // Return to Home after setup.
    window.scrollTo(0, 0);
  }, []);
  const finishOnboarding = useCallback(({ budget, expenses: entries }) => {
    setSettings((prev) => {
      const next = { ...prev, monthlyBudget: budget > 0 ? budget : "" };
      saveKey("finance:settings", next);
      return next;
    });
    const stamped = entries.map((en) => ({ ...en }));
    setExpenses(stamped);
    saveKey("finance:expenses", stamped);
    saveKey("finance:onboarded", true);
    setNeedsSetup(false);
    window.scrollTo(0, 0);
  }, []);
  const redoSetup = useCallback(() => setNeedsSetup(true), []);

  if (loading || !currencyReady) {
    return (
      <div className="paper-bg" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100vh", color: "#4B535C", padding: 16 }}>
        <style>{GLOBAL_CSS}</style>
        <div style={{ display: "flex", alignItems: "center" }}>
          <Loader2 className="spin" size={20} style={{ marginRight: 10 }} />
          <span style={{ fontFamily: "'Source Sans 3', sans-serif", fontSize: 16 }}>Opening your ledger…</span>
        </div>
        <div style={{ width: "100%", maxWidth: 520, marginTop: 16 }}>
          <StorageWarning message={storageWarning} onDismiss={() => setStorageWarning("")} />
        </div>
      </div>
    );
  }

  if (needsSetup) {
    return (
      <Onboarding
        firstRun={!returningUser}
        initialBudget={returningUser ? settings.monthlyBudget : ""}
        initialExpenses={returningUser ? expenses : []}
        onDone={finishOnboarding}
        cats={cats}
        storageWarning={storageWarning}
        dismissStorageWarning={() => setStorageWarning("")}
      />
    );
  }

  return (
    <div className="paper-bg" style={{ fontFamily: "'Source Sans 3', sans-serif", minHeight: "100vh" }}>
      <style>{GLOBAL_CSS}</style>
      {storageWarning && (
        <div style={{ maxWidth: 1000, margin: "16px auto 0", padding: phone ? "0 14px" : "0 36px" }}>
          <StorageWarning message={storageWarning} onDismiss={() => setStorageWarning("")} />
        </div>
      )}
      {phone && (
        <div className="sidebar-ink" style={{ position: "sticky", top: 0, zIndex: 40, display: "flex", alignItems: "center", gap: 9, padding: "13px 16px 11px", borderBottom: "1px solid rgba(255,255,255,.16)" }}>
          <Wallet size={19} color="#FFFFFF" />
          <span style={{ fontFamily: "'Source Sans 3', sans-serif", color: "#FFFFFF", fontSize: 20, fontWeight: 600, lineHeight: 1 }}>Ledger</span>
          <div className="squiggle" style={{ width: 58, marginTop: 5, opacity: .85 }} />
        </div>
      )}
      <div style={{ display: "flex", minHeight: "100vh", alignItems: "flex-start" }}>
        {!phone && (
          <div className="sidebar-ink" style={{ width: 212, padding: "24px 14px", flexShrink: 0, position: "sticky", top: 0, height: "100vh", overflowY: "auto" }}>
            <div style={{ padding: "0 8px 18px", borderBottom: "1px solid rgba(255,255,255,.25)", marginBottom: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                <Wallet size={20} color="#FFFFFF" />
                <span style={{ fontFamily: "'Source Sans 3', sans-serif", color: "#FFFFFF", fontSize: 20, fontWeight: 600, lineHeight: 1 }}>Ledger</span>
              </div>
              <div className="squiggle" style={{ width: 74, marginTop: 8, marginLeft: 31, opacity: .85 }} />
            </div>
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button key={t.id} onClick={() => goTab(t.id)} className="nav-btn" style={{
                  display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left",
                  padding: "10px 12px", border: "none", cursor: "pointer", marginBottom: 3,
                  borderRadius: active ? 6 : 8,
                  background: active ? "#2A6150" : "transparent", color: active ? "#FFFFFF" : "#CFE3DA",
                  fontSize: 15, fontWeight: active ? 600 : 500,
                  transition: "background .2s ease, color .2s ease, transform .15s ease"
                }}>
                  <Icon size={16} />
                  {t.label}
                </button>
              );
            })}
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0, padding: phone ? "18px 14px calc(94px + env(safe-area-inset-bottom))" : "30px 36px 56px", overflowX: "hidden" }}>
          <div style={{ maxWidth: 1000, margin: "0 auto" }}>
          <div key={tab} className="page-enter">
          {tab === "dashboard" && <Dashboard expenses={expenses} goals={goals} settings={settings} income={income} removeIncome={removeIncome} goAdd={goAdd} setTab={goTab} />}
          {tab === "add" && <AddExpense addExpense={addExpense} addIncome={addIncome} cats={cats} mode={addMode} setMode={setAddMode} />}
          {tab === "analysis" && <Analysis expenses={expenses} goals={goals} settings={settings} income={income} />}
          {tab === "goals" && <Goals goals={goals} addGoal={addGoal} updateGoal={updateGoal} removeGoal={removeGoal} />}
          {tab === "buy" && <BuyAnalysis expenses={expenses} goals={goals} settings={settings} income={income} cats={cats} />}
          {tab === "insights" && <InsightsView expenses={expenses} goals={goals} settings={settings} income={income} />}
          {tab === "settings" && <SettingsView settings={settings} updateSettings={updateSettings} resetAll={resetAll} onRedoSetup={redoSetup} cats={cats} addCategory={addCategory} removeCategory={removeCategory} />}
          </div>
          </div>
        </div>
      </div>
      {phone && (
        <nav className="sidebar-ink" style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 50, display: "flex", alignItems: "stretch", padding: "6px 6px calc(6px + env(safe-area-inset-bottom))", borderTop: "1px solid rgba(255,255,255,.16)", boxShadow: "0 -6px 18px rgba(18,26,22,.22)" }}>
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button key={t.id} onClick={() => goTab(t.id)} style={{
                flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 3,
                background: active ? "rgba(255,255,255,.09)" : "transparent", border: "none", cursor: "pointer",
                padding: "6px 0 4px", borderRadius: 9, color: active ? "#FFFFFF" : "#A9C7BB",
                fontSize: 10.5, fontWeight: 600, letterSpacing: .2,
                transition: "background .2s ease, color .2s ease"
              }}>
                <Icon size={19} strokeWidth={active ? 2.3 : 1.9} />
                <span style={{ whiteSpace: "nowrap" }}>{t.short}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}

export default App;
