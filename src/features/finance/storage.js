const STORAGE_WARNING_EVENT = "ledger:storage-warning";

const STORAGE_LABELS = {
  "finance:expenses": "expenses",
  "finance:goals": "goals",
  "finance:settings": "settings",
  "finance:income": "income entries",
  "finance:customCats": "custom categories",
  "finance:onboarded": "setup status",
  "finance:currency": "display currency",
  "finance:exchange-rate": "exchange rate",
  "finance:ai:config:v2": "AI settings",
  "finance:ai:usage": "AI request history",
  "finance:ai:cache": "AI response cache"
};

function notifyStorageWarning(message) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(STORAGE_WARNING_EVENT, { detail: message }));
  }
}

function storageLabel(key) {
  return STORAGE_LABELS[key] || "ledger data";
}

async function loadKey(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw !== null ? JSON.parse(raw) : fallback;
  } catch (error) {
    const label = storageLabel(key);
    const message = error instanceof SyntaxError
      ? `Saved ${label} could not be read because its data is invalid. The saved data has not been changed.`
      : `Could not read saved ${label}. The saved data has not been changed.`;
    notifyStorageWarning(message);
    return fallback;
  }
}

async function saveKey(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    notifyStorageWarning(`Could not save ${storageLabel(key)}. This change may be lost when you close or refresh the app.`);
  }
}

export { loadKey, notifyStorageWarning, saveKey, STORAGE_WARNING_EVENT };
