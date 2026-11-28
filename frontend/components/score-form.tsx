"use client";

import { useState } from "react";
import type { TransactionInput, TransactionType } from "@/lib/types";
import { SCENARIOS } from "@/lib/mock/simulator";
import { Button, fieldCls, labelCls } from "./ui";

const FIELDS: { key: keyof TransactionInput; label: string }[] = [
  { key: "amount", label: "Amount" },
  { key: "step", label: "Hour (step)" },
  { key: "old_balance_origin", label: "Sender balance before" },
  { key: "new_balance_origin", label: "Sender balance after" },
  { key: "old_balance_destination", label: "Receiver balance before" },
  { key: "new_balance_destination", label: "Receiver balance after" },
];

type Draft = Record<string, string>;
const toDraft = (t: TransactionInput): Draft => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, String(v)]));

export function ScoreForm({ onSubmit }: { onSubmit: (t: TransactionInput) => Promise<void> }) {
  const [draft, setDraft] = useState<Draft>(toDraft(SCENARIOS[1].tx));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const nums: Record<string, number> = {};
    for (const f of FIELDS) {
      const raw = (draft[f.key] ?? "").trim();
      const n = Number(raw);
      if (raw === "" || Number.isNaN(n)) errs[f.key] = "Enter a number";
      else if (n < 0) errs[f.key] = "Can't be negative";
      else nums[f.key] = n;
    }
    if (!errs.amount && nums.amount === 0) errs.amount = "Amount must be above 0";
    if (!errs.step && !Number.isInteger(nums.step)) errs.step = "Whole hours only";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true); setFailure(null);
    try {
      await onSubmit({ transaction_type: draft.transaction_type as TransactionType, ...(nums as unknown as Omit<TransactionInput, "transaction_type">) });
    } catch (err) {
      setFailure(err instanceof Error ? err.message : "Scoring failed");
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} noValidate>
      <div className="mb-4 flex flex-wrap gap-2">
        {SCENARIOS.map((s) => (
          <button type="button" key={s.key} onClick={() => { setDraft(toDraft(s.tx)); setErrors({}); }}
            className="min-h-9 rounded-full border border-line px-3 text-[13px] hover:border-brand hover:text-brand">{s.label}</button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className={labelCls} htmlFor="f-type">Transaction type</label>
          <select id="f-type" className={fieldCls} value={draft.transaction_type} onChange={(e) => setDraft({ ...draft, transaction_type: e.target.value })}>
            {["PAYMENT", "TRANSFER", "CASH_OUT", "CASH_IN", "DEBIT"].map((t) => <option key={t} value={t}>{t.replace("_", "-")}</option>)}
          </select>
        </div>
        {FIELDS.map((f) => (
          <div key={f.key}>
            <label className={labelCls} htmlFor={`f-${f.key}`}>{f.label}</label>
            <input id={`f-${f.key}`} inputMode="decimal" className={`${fieldCls} tabular ${errors[f.key] ? "border-bad" : ""}`}
              value={draft[f.key] ?? ""} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
              aria-invalid={!!errors[f.key]} aria-describedby={errors[f.key] ? `e-${f.key}` : undefined} />
            {errors[f.key] && <p id={`e-${f.key}`} className="mt-1 text-[12.5px] text-bad">{errors[f.key]}</p>}
          </div>
        ))}
      </div>
      {failure && <p className="mt-3 text-[13px] text-bad" role="alert">Could not score: {failure}</p>}
      <Button type="submit" disabled={busy} className="mt-4 w-full">{busy ? "Scoring…" : "Score transaction"}</Button>
    </form>
  );
}
