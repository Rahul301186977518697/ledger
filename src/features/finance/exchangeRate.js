import { localDateString } from "./calculations.js";

const EXCHANGE_RATE_URL = "https://api.frankfurter.dev/v1/latest?from=USD&to=INR";
const EXCHANGE_RATE_STORAGE_KEY = "finance:exchange-rate";

function isValidExchangeRate(value) {
  return value?.base === "USD"
    && value?.target === "INR"
    && Number.isFinite(value.rate)
    && value.rate > 0
    && typeof value.date === "string"
    && typeof value.fetchedOn === "string";
}

async function fetchUsdToInr(fetcher = fetch, now = new Date()) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetcher(EXCHANGE_RATE_URL, { signal: controller.signal });
    if (!response.ok) throw new Error(`Exchange-rate service returned ${response.status}.`);
    const data = await response.json();
    const rate = Number(data?.rates?.INR);
    if (data?.base !== "USD" || !Number.isFinite(rate) || rate <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(data.date || "")) {
      throw new Error("Exchange-rate service returned invalid USD/INR data.");
    }
    return { base: "USD", target: "INR", rate, date: data.date, fetchedOn: localDateString(now) };
  } finally {
    clearTimeout(timeout);
  }
}

export { EXCHANGE_RATE_STORAGE_KEY, EXCHANGE_RATE_URL, fetchUsdToInr, isValidExchangeRate };
