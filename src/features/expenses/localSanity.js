const localSanity = function localSanity(fields, currency = "USD") {
  const out = {};
  const reject = (name, reason) => { out[name] = { verdict: "reject", reason, suggestion: "" }; };
  fields.forEach((f) => {
    const v = String(f.value ?? "").trim();
    if (f.kind === "money" || f.kind === "monthly-money") {
      const n = Number(v);
      if (!v || !Number.isFinite(n) || n < 0) reject(f.name, "that number isn't a usable amount");
      else if (n >= 10000000) reject(f.name, `that's ten million ${currency === "INR" ? "rupees" : "dollars"} or more — no personal entry is that big, it's almost certainly a typo`);
    } else if (f.kind === "date") {
      const d = new Date(v + "T00:00:00");
      const maxY = new Date().getFullYear() + 2;
      if (!v || isNaN(d.getTime()) || d.getFullYear() < 2000 || d.getFullYear() > maxY) reject(f.name, "that date is outside anything a ledger can use");
    } else if (f.kind === "text" || f.kind === "category") {
      if (!v) reject(f.name, "this can't be empty");
      else if (v.length > 120) reject(f.name, "that's too long to be a useful label — keep it under 120 characters");
    }
  });
  return out;
};

export { localSanity };
