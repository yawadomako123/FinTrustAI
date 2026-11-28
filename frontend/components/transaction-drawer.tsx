"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Check, Flag, PauseOctagon, ShieldAlert, X } from "lucide-react";
import type { ReviewDecision, ScoredTransaction } from "@/lib/types";
import { money, pct, time, typeLabel } from "@/lib/format";
import { Button, RiskBadge } from "./ui";
import { useStream } from "./stream-provider";

const ACTION = {
  allow: {
    label: "Allow",
    note: "No action recommended.",
    cls: "text-ok",
    box: "border-ok/25 bg-ok-soft/40",
  },
  review: {
    label: "Send to review",
    note: "A reviewer should verify this transaction before subsequent transfers from the account.",
    cls: "text-warn",
    box: "border-warn/30 bg-warn-soft/45",
  },
  hold: {
    label: "Recommend hold",
    note: "Recommend holding the funds until the sender is contacted. Simulated: no real transaction is blocked.",
    cls: "text-bad",
    box: "border-bad/35 bg-bad-soft/45",
  },
};

const DECISIONS: { d: ReviewDecision; label: string; icon: typeof Check; variant: "outline" | "danger" }[] = [
  { d: "cleared", label: "Clear as genuine", icon: Check, variant: "outline" },
  { d: "held", label: "Hold (simulated)", icon: PauseOctagon, variant: "danger" },
  { d: "escalated", label: "Escalate", icon: Flag, variant: "outline" },
];

function formatDelta(before: number, after: number) {
  const diff = after - before;
  const sign = diff > 0 ? "+" : diff < 0 ? "-" : "";
  return `${sign}${money(Math.abs(diff))}`;
}

export function TransactionDrawer({
  tx,
  onClose,
  onDecide,
}: {
  tx: ScoredTransaction | null;
  onClose: () => void;
  onDecide: (id: string, d: ReviewDecision) => void;
}) {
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

  const origDelta = tx.new_balance_origin - tx.old_balance_origin;
  const destDelta = tx.new_balance_destination - tx.old_balance_destination;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="tx-title">
      <button
        aria-label="Close details"
        className="absolute inset-0 bg-black/65 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="relative flex h-full w-full max-w-[540px] flex-col overflow-y-auto border-l border-line bg-panel shadow-2xl">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-panel/95 px-5 py-4 backdrop-blur-md">
          <div>
            <div className="flex items-center gap-2 font-mono text-[11.5px] text-muted">
              <span>{tx.id}</span>
              <span>·</span>
              <span>{time(tx.timestamp)}</span>
              <span>·</span>
              <span>step {tx.step}</span>
            </div>
            <h2 id="tx-title" className="mt-1 text-[20px] font-semibold tracking-tight text-ink">
              {typeLabel(tx.transaction_type)} of <span className="tabular">{money(tx.amount)}</span>
            </h2>
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-line bg-panel-2 text-muted transition hover:text-ink"
            aria-label="Close"
          >
            <X size={17} />
          </button>
        </div>

        <div className="space-y-6 px-5 py-5">
          {/* Risk Hero */}
          <section className="rounded-2xl border border-line bg-panel-2/60 p-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="text-[12px] font-medium uppercase tracking-wider text-muted">
                  Fraud probability
                </div>
                <div className="tabular mt-1 text-[40px] font-semibold leading-none tracking-tight text-ink">
                  {pct(s.probability, 1)}
                </div>
              </div>
              <RiskBadge band={s.risk_band} />
            </div>
<<<<<<< HEAD

            <div className="relative mt-4 h-2.5 rounded-full bg-bg ring-1 ring-inset ring-white/[0.06]">
              <div
                className={`h-full rounded-full transition-all ${gaugeCls}`}
                style={{ width: `${s.probability * 100}%` }}
              />
              <span
                className="absolute -top-1 h-4.5 w-0.5 bg-warn"
                style={{ left: "30%" }}
                title="Review threshold (30%)"
              />
              <span
                className="absolute -top-1 h-4.5 w-0.5 bg-bad"
                style={{ left: "70%" }}
                title="High-risk threshold (70%)"
              />
=======
            <div className="relative mt-3 h-2.5 rounded-full bg-panel-2">
              <div className={`h-full rounded-full ${gaugeCls}`} style={{ width: `${s.probability * 100}%` }} />
              <span className="absolute top-[-3px] h-4 w-px bg-warn" style={{ left: `${thresholds.review * 100}%` }} title="Review threshold" />
              <span className="absolute top-[-3px] h-4 w-px bg-bad" style={{ left: `${thresholds.high * 100}%` }} title="High-risk threshold" />
>>>>>>> 424dd416c6d5d00bc08831671fb1344826f3eace
            </div>
            <div className="mt-1.5 flex justify-between font-mono text-[10.5px] text-muted">
              <span>0%</span>
              <span>30% review</span>
              <span>70% hold</span>
              <span>100%</span>
            </div>

            <div className={`mt-4 rounded-xl border px-3.5 py-3 ${act.box}`}>
              <div className={`flex items-center gap-1.5 text-[13.5px] font-semibold ${act.cls}`}>
                <ShieldAlert size={15} aria-hidden />
                Recommended: {act.label}
              </div>
              <div className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{act.note}</div>
            </div>
          </section>

          {/* Explainability Factors */}
          <section>
<<<<<<< HEAD
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h3 className="text-[13.5px] font-semibold text-ink">Why it was scored this way</h3>
              <span className="rounded bg-panel-2 px-2 py-0.5 font-mono text-[11px] text-muted">
                {s.model_version}
              </span>
            </div>
            <ul className="space-y-2.5 rounded-xl border border-line bg-panel-2/40 p-3.5">
=======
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
>>>>>>> 424dd416c6d5d00bc08831671fb1344826f3eace
              {s.reasons.map((r) => (
                <li key={r.feature + r.label} className="flex gap-2.5">
                  {r.direction === "raises" ? (
                    <ArrowUpRight size={16} className="mt-0.5 shrink-0 text-bad" aria-label="raises risk" />
                  ) : (
                    <ArrowDownRight size={16} className="mt-0.5 shrink-0 text-ok" aria-label="lowers risk" />
                  )}
                  <div className="flex-1">
<<<<<<< HEAD
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[13.5px] text-ink">{r.label}</span>
                      <span className="tabular font-mono text-[11px] text-muted">{pct(r.weight, 0)}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-bg">
                      <div
                        className={`h-full rounded-full ${r.direction === "raises" ? "bg-bad/80" : "bg-ok/80"}`}
                        style={{ width: `${Math.max(6, r.weight * 100)}%` }}
                      />
                    </div>
=======
                    <div className="text-[14px]">
                      {r.source === "behaviour" && <span className="mr-1.5 rounded bg-info-soft px-1.5 py-0.5 text-[10.5px] font-semibold uppercase text-info">behaviour</span>}
                      {r.label}
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-panel-2"><div className={`h-full rounded-full ${r.direction === "raises" ? "bg-bad/70" : "bg-ok/70"}`} style={{ width: `${Math.max(6, r.weight * 100)}%` }} /></div>
>>>>>>> 424dd416c6d5d00bc08831671fb1344826f3eace
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* Account Balance Ledger */}
          <section>
            <h3 className="mb-2.5 text-[13.5px] font-semibold text-ink">Account balance delta</h3>
            <div className="overflow-hidden rounded-xl border border-line bg-panel-2/40">
              <table className="tabular w-full text-[13px]">
                <thead>
                  <tr className="border-b border-line bg-panel-2 text-left text-[11.5px] text-muted">
                    <th className="px-3.5 py-2 font-medium">Account</th>
                    <th className="px-2 py-2 text-right font-medium">Before</th>
                    <th className="px-2 py-2 text-right font-medium">After</th>
                    <th className="px-3.5 py-2 text-right font-medium">Delta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  <tr>
                    <td className="px-3.5 py-2.5">
                      <span className="font-medium text-ink">Sender</span>
                      {tx.name_origin && (
                        <span className="ml-1.5 font-mono text-[11.5px] text-muted">{tx.name_origin}</span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right text-muted">{money(tx.old_balance_origin)}</td>
                    <td className="px-2 py-2.5 text-right text-ink">{money(tx.new_balance_origin)}</td>
                    <td
                      className={`px-3.5 py-2.5 text-right font-mono text-[12px] ${
                        origDelta < 0 ? "text-warn" : origDelta > 0 ? "text-ok" : "text-muted"
                      }`}
                    >
                      {formatDelta(tx.old_balance_origin, tx.new_balance_origin)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3.5 py-2.5">
                      <span className="font-medium text-ink">Receiver</span>
                      {tx.name_destination && (
                        <span className="ml-1.5 font-mono text-[11.5px] text-muted">{tx.name_destination}</span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right text-muted">{money(tx.old_balance_destination)}</td>
                    <td className="px-2 py-2.5 text-right text-ink">{money(tx.new_balance_destination)}</td>
                    <td
                      className={`px-3.5 py-2.5 text-right font-mono text-[12px] ${
                        destDelta === 0 && tx.transaction_type === "TRANSFER" ? "text-bad" : "text-muted"
                      }`}
                    >
                      {formatDelta(tx.old_balance_destination, tx.new_balance_destination)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Reviewer Checklist */}
          <section>
            <h3 className="mb-2.5 text-[13.5px] font-semibold text-ink">Reviewer checklist</h3>
            <ul className="space-y-1.5 rounded-xl border border-line bg-panel-2/40 p-2.5">
              {s.reviewer_checklist.map((c) => (
                <li key={c}>
                  <label className="flex cursor-pointer gap-2.5 rounded-lg px-2 py-1.5 text-[13.5px] transition hover:bg-panel-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
                      checked={!!checked[tx.id + c]}
                      onChange={(e) => setChecked((m) => ({ ...m, [tx.id + c]: e.target.checked }))}
                    />
                    <span className={checked[tx.id + c] ? "text-muted line-through" : "text-ink/90"}>{c}</span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="sticky bottom-0 mt-auto border-t border-line bg-panel/95 px-5 py-4 backdrop-blur-md">
          {tx.review ? (
            <div className="flex items-center justify-between gap-3 text-[13.5px]">
              <span className="text-muted">
                Decision recorded: <b className="capitalize text-ink">{tx.review.decision}</b> at{" "}
                {time(tx.review.at)}
              </span>
              <Button variant="ghost" onClick={onClose}>
                Done
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {DECISIONS.map(({ d, label, icon: Icon, variant }) => (
                <Button
                  key={d}
                  variant={variant}
                  onClick={() => onDecide(tx.id, d)}
                  className="px-2 text-[12.5px]"
                >
                  <Icon size={14} aria-hidden />
                  {label}
                </Button>
              ))}
            </div>
          )}
          <p className="mt-2.5 text-[11px] text-muted">
            Decisions are logged for this demo session only. FinTrust AI never blocks real payments.
          </p>
        </div>
      </div>
    </div>
  );
}
