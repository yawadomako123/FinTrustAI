"use client";

import { CheckCircle2, RotateCcw, ShieldAlert, ShieldX, XCircle } from "lucide-react";
import type { ReplayState, Totals } from "./stream-provider";
import { Button, Meter, Notice } from "./ui";
import { pct } from "@/lib/format";

// Live scorecard for replay mode: every decision is checked against the true label.
// "Caught" means the model put the transaction in the HIGH-RISK band, the same threshold
// the Model Performance numbers use, so the two screens can be compared directly.
export function ReplayScorecard({ totals, replay, onRestart }: { totals: Totals; replay: ReplayState; onRestart: () => void }) {
  const fraud = totals.tp + totals.fn;
  const legit = totals.fp + totals.tn;
  const recall = fraud ? totals.tp / fraud : null;
  const precision = totals.tp + totals.fp ? totals.tp / (totals.tp + totals.fp) : null;

  if (replay.status === "loading") return <Notice>Loading real test transactions…</Notice>;
  if (replay.status === "error") return <Notice tone="warn">Replay isn&apos;t available: {replay.error}</Notice>;

  const cells = [
    { icon: ShieldAlert, label: "Fraud caught", value: totals.tp, cls: "bg-ok-soft text-ok", sub: fraud ? `of ${fraud} real fraud cases` : "no fraud yet" },
    { icon: ShieldX, label: "Fraud missed", value: totals.fn, cls: "bg-bad-soft text-bad", sub: totals.fraudSentToReview ? `${totals.fraudSentToReview} of these went to review` : "slipped through as normal" },
    { icon: XCircle, label: "False alarms", value: totals.fp, cls: "bg-warn-soft text-warn", sub: "genuine, flagged high risk" },
    { icon: CheckCircle2, label: "Correctly cleared", value: totals.tn, cls: "bg-panel-2 text-ink", sub: legit ? `of ${legit} genuine` : "—" },
  ];

  return (
    <section className="rounded-xl border border-line bg-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">Live accuracy check</h2>
          <p className="mt-0.5 max-w-2xl text-[13px] text-muted">{replay.note} The true answer is hidden from the model and only used to mark each decision.</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="tabular text-[13px] text-muted">{replay.position.toLocaleString()} / {replay.total.toLocaleString()}</span>
          <Button variant="outline" onClick={onRestart}><RotateCcw size={15} aria-hidden />Restart</Button>
        </div>
      </div>
      <div className="mt-2"><Meter value={replay.position} max={Math.max(replay.total, 1)} label="Replay progress" /></div>

      <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {cells.map(({ icon: Icon, label, value, cls, sub }) => (
          <div key={label} className={`rounded-lg px-3.5 py-3 ${cls}`}>
            <div className="flex items-center gap-1.5 text-[12.5px] font-medium"><Icon size={15} aria-hidden />{label}</div>
            <div className="tabular mt-1 text-[28px] font-semibold leading-none">{value.toLocaleString()}</div>
            <div className="mt-1 text-[12px] opacity-80">{sub}</div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[13.5px]">
        <span>Recall so far: <b className="tabular">{recall === null ? "—" : pct(recall, 1)}</b> <span className="text-muted">(fraud caught)</span></span>
        <span>Precision so far: <b className="tabular">{precision === null ? "—" : pct(precision, 1)}</b> <span className="text-muted">(alerts that were real fraud)</span></span>
        {replay.status === "done" && <span className="font-semibold text-brand">Replay complete</span>}
      </div>
    </section>
  );
}
