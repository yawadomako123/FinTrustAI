import type { EvalRow, TransactionType } from "./types";

// Small CSV reader/writer for "Test on your data". Handles quotes, commas inside quotes and CRLF.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v.trim() !== "")) rows.push(row);
  return rows;
}

export function toCsv(header: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const cell = (v: string | number | boolean | null | undefined) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\n");
}

// Accepted column names: ours, and PaySim's (so a PaySim-style export works as is).
const ALIASES: Record<string, string[]> = {
  transaction_type: ["transaction_type", "type", "txn_type"],
  amount: ["amount", "amt"],
  step: ["step", "hour"],
  old_balance_origin: ["old_balance_origin", "oldbalanceorg", "oldbalanceorig"],
  new_balance_origin: ["new_balance_origin", "newbalanceorig", "newbalanceorg"],
  old_balance_destination: ["old_balance_destination", "oldbalancedest"],
  new_balance_destination: ["new_balance_destination", "newbalancedest"],
  name_origin: ["name_origin", "nameorig", "sender", "from_account"],
  name_destination: ["name_destination", "namedest", "recipient", "receiver", "to_account"],
  reference: ["reference", "ref", "transaction_id", "txn_id"],
  channel: ["channel"],
  device_id: ["device_id", "device"],
  location: ["location", "city"],
  event_time: ["event_time", "timestamp", "time", "datetime"],
  is_fraud: ["is_fraud", "isfraud", "fraud", "label", "is_fraudulent"],
};
export const REQUIRED = ["transaction_type", "amount", "old_balance_origin", "new_balance_origin", "old_balance_destination", "new_balance_destination"] as const;

const TYPES: Record<string, TransactionType> = {
  PAYMENT: "PAYMENT", TRANSFER: "TRANSFER", CASH_OUT: "CASH_OUT", CASHOUT: "CASH_OUT", "CASH-OUT": "CASH_OUT",
  CASH_IN: "CASH_IN", CASHIN: "CASH_IN", "CASH-IN": "CASH_IN", DEBIT: "DEBIT",
};
const CHANNELS = new Set(["app", "ussd", "agent", "web", "api"]);

export interface ParsedFile {
  header: string[];
  rows: string[][];          // original cells, for the download
  inputs: EvalRow[];         // what is sent for scoring (same order as `kept`)
  kept: number[];            // index into rows for each input
  skipped: { line: number; reason: string }[];
  hasLabels: boolean;
  missing: string[];         // required columns not found
}

function num(v: string | undefined): number | null {
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v.replace(/[\s,]/g, ""));
  return Number.isFinite(n) ? n : null;
}

export function readTransactions(text: string, maxRows: number): ParsedFile {
  const all = parseCsv(text);
  const header = (all[0] ?? []).map((h) => h.trim());
  const lower = header.map((h) => h.toLowerCase().replace(/\s+/g, "_"));
  const col: Record<string, number> = {};
  for (const [key, names] of Object.entries(ALIASES)) {
    const i = lower.findIndex((h) => names.includes(h));
    if (i >= 0) col[key] = i;
  }
  const missing = REQUIRED.filter((k) => col[k] === undefined);
  const rows = all.slice(1, maxRows + 1);
  const out: ParsedFile = { header, rows, inputs: [], kept: [], skipped: [], hasLabels: col.is_fraud !== undefined, missing: [...missing] };
  if (missing.length) return out;

  rows.forEach((r, idx) => {
    const line = idx + 2;
    const get = (k: string) => (col[k] === undefined ? undefined : r[col[k]]?.trim());
    const type = TYPES[(get("transaction_type") ?? "").toUpperCase().replace(/\s+/g, "_")];
    if (!type) return out.skipped.push({ line, reason: `unknown transaction type "${get("transaction_type")}"` });
    const amount = num(get("amount"));
    if (amount === null || amount <= 0) return out.skipped.push({ line, reason: "amount must be a positive number" });
    const bal = ["old_balance_origin", "new_balance_origin", "old_balance_destination", "new_balance_destination"].map((k) => num(get(k)));
    if (bal.some((b) => b === null || b < 0)) return out.skipped.push({ line, reason: "balances must be numbers ≥ 0" });
    const step = num(get("step"));
    const row: EvalRow = {
      transaction_type: type, amount, step: step !== null && step >= 0 ? Math.floor(step) : 1,
      old_balance_origin: bal[0]!, new_balance_origin: bal[1]!, old_balance_destination: bal[2]!, new_balance_destination: bal[3]!,
    };
    const opt = (k: "name_origin" | "name_destination" | "reference" | "device_id" | "location", max: number) => {
      const v = get(k);
      if (v) row[k] = v.slice(0, max);
    };
    opt("name_origin", 40); opt("name_destination", 40); opt("reference", 64); opt("device_id", 64); opt("location", 60);
    const ch = get("channel")?.toLowerCase();
    if (ch && CHANNELS.has(ch)) row.channel = ch as EvalRow["channel"];
    const when = get("event_time");
    if (when && !Number.isNaN(Date.parse(when))) row.event_time = new Date(when).toISOString();
    const label = get("is_fraud")?.toLowerCase();
    if (label !== undefined && label !== "") row.is_fraud = ["1", "true", "yes", "y", "fraud"].includes(label);
    out.inputs.push(row);
    out.kept.push(idx);
  });
  return out;
}

export const TEMPLATE = toCsv(
  ["reference", "transaction_type", "amount", "step", "old_balance_origin", "new_balance_origin", "old_balance_destination",
    "new_balance_destination", "name_origin", "name_destination", "channel", "device_id", "location", "event_time", "is_fraud"],
  [
    ["PAY-0001", "PAYMENT", 120.5, 9, 5300, 5179.5, 0, 0, "C1001", "M2001", "app", "dev-a1", "Accra", "2026-11-01T09:12:00Z", 0],
    ["PAY-0002", "TRANSFER", 2500, 10, 2600, 100, 0, 2500, "C1002", "C3002", "ussd", "dev-b2", "Kumasi", "2026-11-01T10:03:00Z", 0],
    ["PAY-0003", "TRANSFER", 845000, 3, 845000, 0, 0, 0, "C1003", "C9999", "app", "dev-new", "Lagos", "2026-11-01T03:41:00Z", 1],
  ],
);
