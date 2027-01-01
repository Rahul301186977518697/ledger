import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { loadKey, saveKey } from "./storage.js";
import { EXCHANGE_RATE_STORAGE_KEY, fetchUsdToInr, isValidExchangeRate } from "./exchangeRate.js";
import { fmt, fmt2, localDateString, toBaseCurrency, toDisplayCurrency } from "./calculations.js";

const CURRENCY_STORAGE_KEY = "finance:currency";
const CurrencyContext = createContext(null);

function CurrencyProvider({ children }) {
  const [currency, setCurrency] = useState("USD");
  const [rateRecord, setRateRecord] = useState(null);
  const [rateStatus, setRateStatus] = useState("idle");
  const [rateError, setRateError] = useState("");
  const [ready, setReady] = useState(false);
  const pendingRequest = useRef(null);
  const rateRecordRef = useRef(null);

  const refreshRate = useCallback(() => {
    if (pendingRequest.current) return pendingRequest.current;
    setRateStatus("loading");
    setRateError("");
    pendingRequest.current = fetchUsdToInr()
      .then((record) => {
        rateRecordRef.current = record;
        setRateRecord(record);
        setRateStatus("ready");
        saveKey(EXCHANGE_RATE_STORAGE_KEY, record);
        return record;
      })
      .catch((error) => {
        setRateStatus(rateRecordRef.current ? "stale" : "error");
        setRateError(error.message || "Could not get the latest exchange rate.");
        return null;
      })
      .finally(() => { pendingRequest.current = null; });
    return pendingRequest.current;
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const [savedCurrency, cachedRate] = await Promise.all([
        loadKey(CURRENCY_STORAGE_KEY, "USD"),
        loadKey(EXCHANGE_RATE_STORAGE_KEY, null)
      ]);
      if (!active) return;
      const validRate = isValidExchangeRate(cachedRate) ? cachedRate : null;
      rateRecordRef.current = validRate;
      setRateRecord(validRate);
      setCurrency(savedCurrency === "INR" && validRate ? "INR" : "USD");
      setRateStatus(validRate ? (cachedRate.fetchedOn === localDateString() ? "ready" : "stale") : "idle");
      if (savedCurrency === "INR" && !validRate) {
        setRateError("Saved INR display needs a valid exchange rate. Your saved amounts remain unchanged in USD.");
      }
      setReady(true);
      if (validRate && cachedRate.fetchedOn !== localDateString()) refreshRate();
      if (savedCurrency === "INR" && !validRate) {
        const refreshedRate = await refreshRate();
        if (active && refreshedRate) setCurrency("INR");
      }
    })();
    return () => { active = false; };
  }, [refreshRate]);

  const selectCurrency = useCallback(async (nextCurrency) => {
    if (nextCurrency === "USD") {
      setCurrency("USD");
      saveKey(CURRENCY_STORAGE_KEY, "USD");
      return true;
    }
    if (nextCurrency !== "INR") return false;
    const usableRate = rateRecord || await refreshRate();
    if (!usableRate) return false;
    setCurrency("INR");
    saveKey(CURRENCY_STORAGE_KEY, "INR");
    return true;
  }, [rateRecord, refreshRate]);

  const value = useMemo(() => {
    const rate = rateRecord?.rate || 1;
    return {
      currency,
      rate,
      rateDate: rateRecord?.date || "",
      rateError,
      rateStatus,
      ready,
      symbol: currency === "INR" ? "₹" : "$",
      selectCurrency,
      toBase: (amount) => toBaseCurrency(amount, currency, rate),
      fromBase: (amount) => toDisplayCurrency(amount, currency, rate),
      fmt: (amount) => fmt(amount, currency, rate),
      fmt2: (amount) => fmt2(amount, currency, rate),
      refreshRate
    };
  }, [currency, rateRecord, rateError, rateStatus, ready, selectCurrency, refreshRate]);

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

function useCurrency() {
  const context = useContext(CurrencyContext);
  if (!context) throw new Error("useCurrency must be used inside CurrencyProvider.");
  return context;
}

export { CurrencyProvider, useCurrency };
