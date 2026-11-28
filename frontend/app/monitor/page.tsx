"use client";

import { useMemo, useState } from "react";
import { Check, Pause, Play, X } from "lucide-react";
import { useStream, type FeedMode, type Speed } from "@/components/stream-provider";
import { ReplayScorecard } from "@/components/replay-scorecard";
import { TransactionDrawer } from "@/components/transaction-drawer";
import { ScoreForm } from "@/components/score-form";
import { Button, Card, Notice, PageHeader, RiskBadge, Stat } from "@/components/ui";
import { compactMoney, money, pct, time, typeLabel } from "@/lib/format";
import type { ScoredTransaction } from "@/lib/types";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "high", label: "High risk" },
  { key: "review", label: "Review" },
  { key: "queue", label: "Needs decision" },
  { key: "decided", label: "Decided" },
  { key: "mistakes", label: "Model mistakes" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const DECISION_CLS = { cleared: "text-ok", held: "text-bad", escalated: "text-warn" };

export default function MonitorPage() {
  const { txs, totals, running, setRunning, speed, setSpeed, review, submit, error, mode, setMode, replay, restart } = useStream();
  const replaying = mode === "replay";
  const [filter, setFilter] = useState<FilterKey>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const open = txs.find((t) => t.id === openId) ?? null;

  const rows = useMemo(() => txs.filter((t) => {
    if (filter === "high") return t.score.risk_band === "high";
    if (filter === "review") return t.score.risk_band === "review";
    if (filter === "queue") return t.score.risk_band !== "normal" && !t.review;
    if (filter === "decided") return !!t.review;
    if (filter === "mistakes") return t.actual_fraud !== undefined && t.actual_fraud !== (t.score.risk_band === "high");
    return true;
  }).slice(0, 80), [txs, filter]);

  const queue = txs.filter((t) => t.score.risk_band !== "normal" && !t.review).length;

  return (
    <>
      <PageHeader
        title="Transaction Monitor"
        lead={replaying
          ? "Replaying real PaySim transactions from the held-out test period. The trained model scores each one live, and the true answer shows whether it got it right."
          : "A simulated mobile-money feed. Each transaction is scored as it arrives; open any row to see why it was flagged and what a reviewer should check."}
        actions={
          <>
            <div role="radiogroup" aria-label="Feed" className="flex rounded-lg border border-line bg-panel p-0.5">
              {([["simulated", "Simulated feed"], ["replay", "Replay real test data"]] as [FeedMode, string][]).map(([m, label]) => (
                <button key={m} role="radio" aria-checked={mode === m} onClick={() => mode !== m && setMode(m)}
                  className={`min-h-9 rounded-md px-3 text-[13.5px] font-medium ${mode === m ? "bg-ink text-bg" : "text-muted hover:text-ink"}`}>{label}</button>
              ))}
            </div>
            <label className="sr-only" htmlFor="speed">Stream speed</label>
            <select id="speed" value={speed} onChange={(e) => setSpeed(e.target.value as Speed)} className="min-h-10 rounded-lg border border-line bg-panel px-2.5 text-[14px]">
              <option value="slow">Slow</option><option value="normal">Normal</option><option value="fast">Fast</option><option value="turbo">Turbo</option>
            </select>
            <Button variant={running ? "outline" : "primary"} onClick={() => setRunning(!running)}>
              {running ? <><Pause size={16} aria-hidden />Pause stream</> : <><Play size={16} aria-hidden />Resume stream</>}
            </Button>
          </>
        }
      />
      {error && <div className="mb-4"><Notice tone="warn">The scoring service did not respond ({error}). The stream is paused; resume it to try again.</Notice></div>}

      {replaying && <div className="mb-5"><ReplayScorecard totals={totals} replay={replay} onRestart={restart} /></div>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Scored" value={totals.analysed.toLocaleString()} sub={<span className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${running ? "animate-pulse bg-ok" : "bg-muted"}`} />{running ? "Live" : "Paused"}</span>} />
        <Stat label="High risk" value={totals.high} tone="bad" sub={totals.analysed ? `${pct(totals.high / totals.analysed, 1)} of transactions` : "—"} />
        <Stat label="Review queue" value={queue} tone="warn" sub="Flagged, no decision yet" />
        <Stat label="Flagged value" value={compactMoney(totals.flaggedVolume)} sub="Sum of review + high risk" />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card title="Transactions" aside={
          <div role="tablist" aria-label="Filter" className="flex flex-wrap gap-1">
            {FILTERS.map((f) => (
              <button key={f.key} role="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)}
                className={`min-h-8 rounded-full px-3 text-[12.5px] font-medium ${filter === f.key ? "bg-ink text-bg" : "text-muted hover:bg-panel-2"}`}>{f.label}</button>
            ))}
          </div>
        } className="!p-0 [&>div:first-child]:px-5 [&>div:first-child]:pt-5">
          {rows.length === 0 ? (
            <p className="px-5 pb-6 text-[14px] text-muted">{txs.length === 0 ? "Waiting for the first transactions…" : "No transactions match this filter yet."}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="tabular w-full min-w-[640px] text-[13.5px]">
                <thead>
                  <tr className="border-y border-line bg-panel-2 text-left text-[12px] text-muted">
                    <th className="px-5 py-2 font-medium">Time</th>
                    <th className="px-2 py-2 font-medium">Type</th>
                    <th className="px-2 py-2 text-right font-medium">Amount</th>
                    <th className="px-2 py-2 font-medium">Fraud score</th>
                    <th className="px-2 py-2 font-medium">Status</th>
                    {replaying && <th className="px-2 py-2 font-medium">Truth</th>}
                    <th className="px-5 py-2 font-medium">Decision</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((t: ScoredTransaction) => (
                    <tr key={t.id} onClick={() => setOpenId(t.id)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setOpenId(t.id))}
                      tabIndex={0} className={`row-new cursor-pointer border-b border-line last:border-0 hover:bg-panel-2 focus:bg-panel-2 ${t.score.risk_band === "high" && !t.review ? "shadow-[inset_3px_0_0_var(--bad)]" : ""}`}>
                      <td className="whitespace-nowrap px-5 py-2.5"><div>{time(t.timestamp)}</div><div className="text-[11.5px] text-muted">{t.id}</div></td>
                      <td className="px-2">{typeLabel(t.transaction_type)}</td>
                      <td className="whitespace-nowrap px-2 text-right font-medium">{money(t.amount)}</td>
                      <td className="px-2">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-16 rounded-full bg-panel-2"><div className={`h-full rounded-full ${t.score.risk_band === "high" ? "bg-bad" : t.score.risk_band === "review" ? "bg-warn" : "bg-ok"}`} style={{ width: `${t.score.probability * 100}%` }} /></div>
                          <span className="w-12 text-[12.5px]">{pct(t.score.probability, 1)}</span>
                        </div>
                      </td>
                      <td className="px-2"><RiskBadge band={t.score.risk_band} /></td>
                      {replaying && <td className="px-2"><Truth tx={t} /></td>}
                      <td className="px-5 text-[12.5px]">{t.review ? <span className={`font-semibold capitalize ${DECISION_CLS[t.review.decision]}`}>{t.review.decision}</span> : t.score.risk_band === "normal" ? <span className="text-muted">—</span> : <span className="text-muted">Open to review</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Score a transaction" aside={<span className="text-[12px] text-muted">POST /api/fraud/score</span>}>
          <p className="-mt-2 mb-4 text-[13px] text-muted">Pick a scenario or type your own values. The result joins the feed and opens its explanation.</p>
          <ScoreForm onSubmit={async (t) => { const tx = await submit(t); setOpenId(tx.id); }} />
        </Card>
      </div>

      <TransactionDrawer tx={open} onClose={() => setOpenId(null)} onDecide={(id, d) => review(id, d)} />
    </>
  );
}

// Replay only: the true label, and whether the model's high-risk decision matched it.
function Truth({ tx }: { tx: ScoredTransaction }) {
  if (tx.actual_fraud === undefined) return <span className="text-muted">—</span>;
  const right = tx.actual_fraud === (tx.score.risk_band === "high");
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap text-[12.5px] font-semibold ${right ? "text-ok" : "text-bad"}`}
      title={right ? "Model was right" : "Model was wrong"}>
      {right ? <Check size={14} aria-label="right" /> : <X size={14} aria-label="wrong" />}
      {tx.actual_fraud ? "Fraud" : "Genuine"}
    </span>
  );
}
