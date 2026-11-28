"use client";

import { useEffect, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/api";
import type { ModelMetrics } from "@/lib/types";
import { Card, Notice, PageHeader, Stat } from "@/components/ui";
import { OtherModelsSection } from "@/components/other-models";
import { pct } from "@/lib/format";

export default function PerformancePage() {
  const [m, setM] = useState<ModelMetrics | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [t, setT] = useState<number | null>(null);

  useEffect(() => {
    api.modelMetrics().then((x) => { setM(x); setT(x.threshold); }).catch((e) => setErr(e instanceof Error ? e.message : "Could not load metrics"));
  }, []);

  if (err) return <><PageHeader title="Model Performance" /><Notice tone="warn">Could not load model metrics: {err}</Notice></>;
  if (!m || t === null) return <><PageHeader title="Model Performance" /><p className="text-muted">Loading metrics…</p></>;

  const c = m.test.confusion;
  const positives = c.tp + c.fn;
  const curve = m.threshold_curve;
  const at = curve.reduce((best, p) => (Math.abs(p.threshold - t) < Math.abs(best.threshold - t) ? p : best), curve[0]);
  const caught = Math.round(at.recall * positives);

  return (
    <>
      <PageHeader title="Model Performance" lead="How well the fraud model separates fraud from normal transactions on held-out test data, and what the alert threshold trades off." />
      {m.status === "placeholder" && (
        <div className="mb-5"><Notice tone="warn"><b>Placeholder numbers.</b> The model has not been trained yet. Every figure on this page will be replaced by the evaluation report (metrics.json) once training is done; do not quote these.</Notice></div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Precision" value={pct(m.test.precision, 1)} sub="Alerts that were real fraud" />
        <Stat label="Recall" value={pct(m.test.recall, 1)} sub="Fraud cases caught" tone="brand" />
        <Stat label="F1 score" value={m.test.f1.toFixed(2)} sub="Balance of the two" />
        <Stat label="PR-AUC" value={m.test.pr_auc.toFixed(2)} sub={`Random guessing: ${m.dataset.fraud_rate.toFixed(4)}`} />
        <Stat label="False-positive rate" value={pct(m.test.fpr, 2)} sub="Genuine flagged as fraud" tone="warn" />
        <Stat label="Alerts generated" value={m.test.alerts.toLocaleString()} sub={`At threshold ${m.threshold}`} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <Card title="Confusion matrix" aside={<span className="text-[12px] text-muted">Test set · threshold {m.threshold}</span>}>
          <div className="grid grid-cols-[auto_1fr_1fr] gap-1.5 text-center text-[13px]">
            <div />
            <div className="pb-1 text-[12px] font-medium text-muted">Predicted fraud</div>
            <div className="pb-1 text-[12px] font-medium text-muted">Predicted normal</div>
            <div className="flex items-center pr-2 text-left text-[12px] font-medium text-muted">Actual fraud</div>
            <Cell n={c.tp} label="Caught (true positive)" cls="bg-ok-soft text-ok" />
            <Cell n={c.fn} label="Missed fraud" cls="bg-bad-soft text-bad" />
            <div className="flex items-center pr-2 text-left text-[12px] font-medium text-muted">Actual normal</div>
            <Cell n={c.fp} label="False alarms" cls="bg-warn-soft text-warn" />
            <Cell n={c.tn} label="Correctly ignored" cls="bg-panel-2 text-ink" />
          </div>
          <p className="mt-4 text-[13px] text-muted">
            Of {positives.toLocaleString()} fraud cases, the model caught {c.tp.toLocaleString()} and missed {c.fn.toLocaleString()}. Reviewers would also see {c.fp.toLocaleString()} false alarms.
          </p>
        </Card>

        <Card title="Choosing the alert threshold">
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={curve} margin={{ top: 6, right: 12, bottom: 4, left: -16 }}>
                <CartesianGrid className="stroke-line" strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="threshold" type="number" domain={[0, 1]} ticks={[0, 0.2, 0.4, 0.6, 0.8, 1]} tick={{ fontSize: 11, className: "fill-muted" }} tickLine={false} />
                <YAxis domain={[0, 1]} tickFormatter={(v) => `${v * 100}%`} tick={{ fontSize: 11, className: "fill-muted" }} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v, name) => [pct(Number(v), 1), name]} labelFormatter={(l) => `Threshold ${l}`} contentStyle={{ background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12 }} />
                <ReferenceLine x={at.threshold} className="stroke-ink" strokeDasharray="3 3" />
                <Line type="monotone" dataKey="precision" name="Precision" className="text-info" stroke="currentColor" strokeWidth={2.5} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="recall" name="Recall" className="text-brand" stroke="currentColor" strokeWidth={2.5} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex gap-4 text-[12.5px] text-muted">
            <span className="flex items-center gap-1.5"><i className="h-0.5 w-4 bg-info" />Precision</span>
            <span className="flex items-center gap-1.5"><i className="h-0.5 w-4 bg-brand" />Recall</span>
          </div>
          <label htmlFor="thr" className="mt-4 flex justify-between text-[13px] font-medium"><span>Try a threshold</span><span className="tabular">{at.threshold.toFixed(2)}</span></label>
          <input id="thr" type="range" min={0.05} max={0.95} step={0.05} value={t} onChange={(e) => setT(Number(e.target.value))} className="mt-1 w-full accent-[var(--brand)]" />
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <Mini label="Alerts" value={at.alerts.toLocaleString()} />
            <Mini label="Fraud caught" value={`${caught} of ${positives}`} />
            <Mini label="False alarms" value={at.fp.toLocaleString()} />
          </div>
          <p className="mt-3 text-[13px] text-muted">Lower thresholds catch more fraud but send more genuine customers to review. The threshold is chosen on validation data, then tested once.</p>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card title="Models compared" aside={<span className="text-[12px] text-muted">Same test set</span>}>
          <div className="overflow-x-auto">
            <table className="tabular w-full min-w-[480px] text-[13.5px]">
              <thead><tr className="border-b border-line text-left text-[12px] text-muted"><th className="py-2 font-medium">Model</th><th className="py-2 text-right font-medium">Precision</th><th className="py-2 text-right font-medium">Recall</th><th className="py-2 text-right font-medium">F1</th><th className="py-2 text-right font-medium">PR-AUC</th></tr></thead>
              <tbody>
                {m.comparison.map((r, n) => (
                  <tr key={r.name} className={`border-b border-line last:border-0 ${n === m.comparison.length - 1 ? "font-semibold" : ""}`}>
                    <td className="py-2.5 pr-3">{r.name}{n === m.comparison.length - 1 && <span className="ml-2 rounded bg-brand-soft px-1.5 py-0.5 text-[11px] text-brand">selected</span>}</td>
                    <td className="text-right">{r.precision.toFixed(2)}</td><td className="text-right">{r.recall.toFixed(2)}</td><td className="text-right">{r.f1.toFixed(2)}</td><td className="text-right">{r.pr_auc.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[12.5px] text-muted">The dummy baseline is the reason we don&apos;t report accuracy: predicting &ldquo;never fraud&rdquo; is over 99% accurate and catches nothing.</p>
        </Card>
        <Card title="Dataset and limitations">
          <dl className="space-y-1.5 text-[13.5px]">
            <div className="flex justify-between gap-3"><dt className="text-muted">Dataset</dt><dd className="text-right font-medium">{m.dataset.name}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Test rows</dt><dd className="tabular font-medium">{m.dataset.rows.toLocaleString()}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Fraud rate</dt><dd className="tabular font-medium">{pct(m.dataset.fraud_rate, 2)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Split</dt><dd className="text-right font-medium">{m.dataset.split}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Model version</dt><dd className="font-medium">{m.model_version}</dd></div>
          </dl>
          <ul className="mt-4 list-disc space-y-1.5 pl-5 text-[13.5px]">{m.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
        </Card>
      </div>

      <OtherModelsSection />
    </>
  );
}

function Cell({ n, label, cls }: { n: number; label: string; cls: string }) {
  return (
    <div className={`rounded-lg px-2 py-4 ${cls}`}>
      <div className="tabular text-[24px] font-semibold leading-none">{n.toLocaleString()}</div>
      <div className="mt-1.5 text-[12px]">{label}</div>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-panel-2 px-2 py-2.5">
      <div className="tabular text-[17px] font-semibold">{value}</div>
      <div className="text-[11.5px] text-muted">{label}</div>
    </div>
  );
}
