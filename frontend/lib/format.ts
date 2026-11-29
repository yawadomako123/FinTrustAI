export const money = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const compactMoney = (n: number) =>
  n.toLocaleString("en-US", { notation: n >= 100_000 ? "compact" : "standard", maximumFractionDigits: n >= 100_000 ? 1 : 0 });

export const pct = (n: number, digits = 0) => `${(n * 100).toFixed(digits)}%`;

export const typeLabel = (t: string) =>
  ({ PAYMENT: "Payment", TRANSFER: "Transfer", CASH_OUT: "Cash-out", CASH_IN: "Cash-in", DEBIT: "Debit" })[t] ?? t;

export const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

// Set by "Test on your data" after a run, read by the Set up checklist (this browser only).
export const EVALUATED_KEY = "fintrust-evaluated";
