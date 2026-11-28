"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Check, Flag, PauseOctagon, X } from "lucide-react";
import type { ReviewDecision, ScoredTransaction } from "@/lib/types";
import { money, pct, time, typeLabel } from "@/lib/format";
import { Button, RiskBadge } from "./ui";
import { useStream } from "./stream-provider";

const ACTION = {
  allow: { label: "Allow", note: "No action recommended.", cls: "text-ok" },
  review: { label: "Send to review", note: "A reviewer should check this before the next transfer from this account.", cls: "text-warn" },
  hold: { label: "Recommend hold", note: "Recommend holding the funds until the sender is contacted. Simulated: no real transaction is blocked.", cls: "text-bad" },
};

const DECISIONS: { d: ReviewDecision; label: string; icon: typeof Check; variant: "outline" | "danger" }[] = [
  { d: "cleared", label: "Clear as genuine", icon: Check, variant: "outline" },
  { d: "held", label: "Hold (simulated)", icon: PauseOctagon, variant: "danger" },
  { d: "escalated", label: "Escalate", icon: Flag, variant: "outline" },
];

export function TransactionDrawer({ tx, onClose, onDecide }: { tx: ScoredTransaction | null; onClose: () => void; onDecide: (id: string, d: ReviewDecision) => void }) {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const { thresholds } = useStream();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!tx) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tx?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!tx) return null;
  const s = tx.score;
  const act = ACTION[s.recommended_action];
  const gaugeCls = s.risk_band === "high" ? "bg-bad" : s.risk_band === "review" ? "bg-warn" : "bg-ok";

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="tx-title">
      <button aria-label="Close details" className="absolute inset-0 bg-black/35" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-[520px] flex-col overflow-y-auto border-l border-line bg-panel shadow-2xl">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-panel px-5 py-4">
          <div>
            <div className="text-[12.5px] text-muted">{tx.id} · {time(tx.timestamp)} · hour {tx.step}</div>
            <h2 id="tx-title" className="mt-0.5 text-[20px] font-semibold">{typeLabel(tx.transaction_type)} of <span className="tabular">{money(tx.amount)}</span></h2>
          </div>
          <button ref={closeRef} onClick={onClose} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-panel-2" aria-label="Close"><X size={18} /></button>
        </div>

        <div className="space-y-6 px-5 py-5">
          <section>
            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="text-[13px] text-muted">Fraud probability</div>
                <div className="tabular text-[40px] font-semibold leading-none">{pct(s.probability, 1)}</div>
              </div>
              <RiskBadge band={s.risk_band} />
            </div>
            <div className="relative mt-3 h-2.5 rounded-full bg-panel-2">
              <div className={`h-full rounded-full ${gaugeCls}`} style={{ width: `${s.probability * 100}%` }} />
              <span className="absolute top-[-3px] h-4 w-px bg-warn" style={{ left: `${thresholds.review * 100}%` }} title="Review threshold" />
              <span className="absolute top-[-3px] h-4 w-px bg-bad" style={{ left: `${thresholds.high * 100}%` }} title="High-risk threshold" />
            </div>
            <div className="mt-3 rounded-lg border border-line bg-panel-2 px-3.5 py-3">
              <div className={`text-[14px] font-semibold ${act.cls}`}>Recommended: {act.label}</div>
              <div className="text-[13px] text-muted">{act.note}</div>
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-[14px] font-semibold">Transaction details</h3>
            <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13.5px]">
              <dt className="text-muted">Reference</dt><dd className="font-mono text-[12.5px]">{s.reference ?? tx.reference ?? "—"}</dd>
              <dt className="text-muted">From</dt><dd><span className="font-mono text-[12.5px]">{tx.name_origin ?? "unknown"}</span></dd>
              <dt className="text-muted">To</dt><dd><span className="font-mono text-[12.5px]">{tx.name_destination ?? "unknown"}</span></dd>
              <dt className="text-muted">Channel</dt><dd className="capitalize">{tx.channel ?? "—"}</dd>
              <dt className="text-muted">Device</dt><dd className="font-mono text-[12.5px]">{tx.device_id ?? "—"}</dd>
              <dt className="text-muted">Location</dt><dd>{tx.location ?? "—"}</dd>
            </dl>
          </section>

          {s.model_probability !== undefined && (
            <section>
              <h3 className="mb-2 text-[14px] font-semibold">Where the risk comes from</h3>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-panel-2 px-3 py-2.5">
                  <div className="text-[12px] text-muted">ML model (this transaction)</div>
                  <div className="tabular text-[20px] font-semibold">{pct(s.model_probability, 1)}</div>
                </div>
                <div className="rounded-lg bg-panel-2 px-3 py-2.5">
                  <div className="text-[12px] text-muted">Behaviour (account history)</div>
                  <div className="tabular text-[20px] font-semibold">{pct(s.behaviour_probability ?? 0, 1)}</div>
                </div>
              </div>
              <p className="mt-1.5 text-[12px] text-muted">Combined so a scammer must fool both: each layer can only add risk.</p>
            </section>
          )}

          <section>
            <h3 className="mb-2 text-[14px] font-semibold">Why it was scored this way</h3>
            <ul className="space-y-2.5">
              {s.reasons.map((r) => (
                <li key={r.feature + r.label} className="flex gap-2.5">
                  {r.direction === "raises"
                    ? <ArrowUpRight size={16} className="mt-0.5 shrink-0 text-bad" aria-label="raises risk" />
                    : <ArrowDownRight size={16} className="mt-0.5 shrink-0 text-ok" aria-label="lowers risk" />}
                  <div className="flex-1">
                    <div className="text-[14px]">
                      {r.source === "behaviour" && <span className="mr-1.5 rounded bg-info-soft px-1.5 py-0.5 text-[10.5px] font-semibold uppercase text-info">behaviour</span>}
                      {r.label}
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-panel-2"><div className={`h-full rounded-full ${r.direction === "raises" ? "bg-bad/70" : "bg-ok/70"}`} style={{ width: `${Math.max(6, r.weight * 100)}%` }} /></div>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[12px] text-muted">Bar length shows each factor&apos;s share of the score. Model: {s.model_version}</p>
          </section>

          <section>
            <h3 className="mb-2 text-[14px] font-semibold">Balances</h3>
            <table className="tabular w-full text-[13.5px]">
              <thead><tr className="text-left text-[12px] text-muted"><th className="pb-1 font-medium">Account</th><th className="pb-1 text-right font-medium">Before</th><th className="pb-1 text-right font-medium">After</th></tr></thead>
              <tbody>
                <tr className="border-t border-line"><td className="py-1.5">Sender <span className="text-muted">{tx.name_origin}</span></td><td className="text-right">{money(tx.old_balance_origin)}</td><td className="text-right">{money(tx.new_balance_origin)}</td></tr>
                <tr className="border-t border-line"><td className="py-1.5">Receiver <span className="text-muted">{tx.name_destination}</span></td><td className="text-right">{money(tx.old_balance_destination)}</td><td className="text-right">{money(tx.new_balance_destination)}</td></tr>
              </tbody>
            </table>
          </section>

          <section>
            <h3 className="mb-2 text-[14px] font-semibold">Reviewer checklist</h3>
            <ul className="space-y-1.5">
              {s.reviewer_checklist.map((c) => (
                <li key={c}>
                  <label className="flex cursor-pointer gap-2.5 rounded-md px-1 py-1 text-[14px] hover:bg-panel-2">
                    <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--brand)]" checked={!!checked[tx.id + c]} onChange={(e) => setChecked((m) => ({ ...m, [tx.id + c]: e.target.checked }))} />
                    <span className={checked[tx.id + c] ? "text-muted line-through" : ""}>{c}</span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="sticky bottom-0 mt-auto border-t border-line bg-panel px-5 py-4">
          {tx.review ? (
            <div className="flex items-center justify-between gap-3 text-[14px]">
              <span>Decision recorded: <b className="capitalize">{tx.review.decision}</b> at {time(tx.review.at)}</span>
              <Button variant="ghost" onClick={onClose}>Done</Button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {DECISIONS.map(({ d, label, icon: Icon, variant }) => (
                <Button key={d} variant={variant} onClick={() => onDecide(tx.id, d)} className="px-2 text-[13px]"><Icon size={15} aria-hidden />{label}</Button>
              ))}
            </div>
          )}
          <p className="mt-2 text-[11.5px] text-muted">Decisions are logged for this demo session only. FinTrust AI never blocks real payments.</p>
        </div>
      </div>
    </div>
  );
}
