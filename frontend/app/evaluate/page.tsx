"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet, FlaskConical, Lock, Play, Square, Upload } from "lucide-react";
import { API_MODE, api } from "@/lib/api";
import { REQUIRED, TEMPLATE, readTransactions, toCsv, type ParsedFile } from "@/lib/csv";
import { EVALUATED_KEY, money, pct, typeLabel } from "@/lib/format";
import type { EvalResult } from "@/lib/types";
import { Button, Card, Notice, PageHeader, RiskBadge, Stat } from "@/components/ui";

const MAX_ROWS = 20_000;
const CHUNK = 500;

type Run = { status: "idle" | "running" | "done" | "stopped" | "error"; done: number; error?: string };

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

function Confusion({ title, tp, fp, fn, tn }: { title: string; tp: number; fp: number; fn: number; tn: number }) {
  const recall = tp + fn ? tp / (tp + fn) : 0;
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const far = fp + tn ? fp / (fp + tn) : 0;
  return (
    <div className="rounded-xl border border-line bg-panel-2/40 p-4">
      <div className="text-[13px] font-semibold text-ink">{title}</div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div><div className="tabular text-[22px] font-semibold text-ok">{pct(recall, 1)}</div><div className="text-[11.5px] text-muted">fraud caught ({tp}/{tp + fn})</div></div>
        <div><div className="tabular text-[22px] font-semibold text-ink">{pct(precision, 1)}</div><div className="text-[11.5px] text-muted">of alerts were fraud</div></div>
        <div><div className={`tabular text-[22px] font-semibold ${fp ? "text-warn" : "text-ok"}`}>{fp.toLocaleString()}</div><div className="text-[11.5px] text-muted">false alarms ({pct(far, 2)} of genuine)</div></div>
      </div>
      <div className="mt-2 text-[12px] text-muted">{fn.toLocaleString()} fraud missed · {tn.toLocaleString()} genuine correctly allowed</div>
    </div>
  );
}

export default function EvaluatePage() {
  const [file, setFile] = useState<{ name: string; parsed: ParsedFile } | null>(null);
  const [results, setResults] = useState<EvalResult[]>([]);
  const [run, setRun] = useState<Run>({ status: "idle", done: 0 });
  const [loadingSample, setLoadingSample] = useState(false);
  const stop = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function load(name: string, text: string) {
    setResults([]);
    setRun({ status: "idle", done: 0 });
    setFile({ name, parsed: readTransactions(text, MAX_ROWS) });
  }

  async function useSample() {
    setLoadingSample(true);
    try {
      const set = await api.replay();
      const rows = set.transactions.map((t, i) => [
        `PS-${String(i + 1).padStart(4, "0")}`, t.transaction_type, t.amount, t.step, t.old_balance_origin, t.new_balance_origin,
        t.old_balance_destination, t.new_balance_destination, t.name_origin ?? "", t.name_destination ?? "", t.is_fraud ? 1 : 0,
      ]);
      load("sample-paysim-2000.csv", toCsv(["reference", "transaction_type", "amount", "step", "old_balance_origin", "new_balance_origin",
        "old_balance_destination", "new_balance_destination", "name_origin", "name_destination", "is_fraud"], rows));
    } catch (e) {
      setRun({ status: "error", done: 0, error: e instanceof Error ? e.message : "Could not load the sample" });
    } finally {
      setLoadingSample(false);
    }
  }

  async function start() {
    if (!file) return;
    const inputs = file.parsed.inputs;
    const session = `eval-${crypto.randomUUID()}`;
    stop.current = false;
    setResults([]);
    setRun({ status: "running", done: 0 });
    const acc: EvalResult[] = [];
    try {
      for (let i = 0; i < inputs.length; i += CHUNK) {
        if (stop.current) { setRun({ status: "stopped", done: acc.length }); return; }
        const part = await api.evaluateBatch(session, inputs.slice(i, i + CHUNK));
        acc.push(...part);
        setResults([...acc]);
        setRun({ status: "running", done: acc.length });
      }
      setRun({ status: "done", done: acc.length });
      localStorage.setItem(EVALUATED_KEY, "1");
      window.dispatchEvent(new StorageEvent("storage", { key: EVALUATED_KEY }));
    } catch (e) {
      setRun({ status: "error", done: acc.length, error: e instanceof Error ? e.message : "Scoring failed" });
    }
  }

  const p = file?.parsed;
  const n = results.length;
  const labelled = p?.hasLabels ? results.map((r, i) => ({ r, y: p.inputs[i].is_fraud })).filter((x) => x.y !== undefined) : [];
  const conf = (flag: (r: EvalResult) => boolean) => {
    let tp = 0, fp = 0, fn = 0, tn = 0;
    for (const { r, y } of labelled) {
      const f = flag(r);
      if (y && f) tp++; else if (!y && f) fp++; else if (y) fn++; else tn++;
    }
    return { tp, fp, fn, tn };
  };
  const byBand = { high: results.filter((r) => r.risk_band === "high").length, review: results.filter((r) => r.risk_band === "review").length };
  const top = results.map((r, i) => ({ r, i })).sort((a, b) => b.r.probability - a.r.probability).slice(0, 12);
  const missed = labelled.length ? results.map((r, i) => ({ r, i })).filter(({ r, i }) => p!.inputs[i].is_fraud && r.risk_band === "normal").slice(0, 8) : [];

  function downloadResults() {
    if (!p) return;
    const header = [...p.header, "fintrust_probability", "fintrust_risk_band", "fintrust_action", "fintrust_top_reason"];
    const rows = results.map((r, i) => [...p.rows[p.kept[i]], r.probability.toFixed(4), r.risk_band, r.recommended_action, r.top_reason ?? ""]);
    download(`${(file?.name ?? "results").replace(/\.csv$/i, "")}-scored.csv`, toCsv(header, rows));
  }

  return (
    <>
      <PageHeader
        eyebrow={<span className="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand-soft px-2.5 py-0.5 text-[11.5px] font-medium text-brand"><FileSpreadsheet size={12} aria-hidden />Test on your data</span>}
        title="Test the model on your own transactions"
        lead="Upload a CSV of past transactions. FinTrust scores every row in order, as it would live, so earlier payments count as history for later ones. Mark known fraud and you'll see how much it would have caught, and the false alarms."
      />

      <Notice><Lock size={13} className="mr-1 inline -translate-y-px" aria-hidden />Your file is read in this browser and sent to the scoring engine only to be scored. Nothing is stored, and the fraud labels are never shown to the model: they are compared here, after scoring.</Notice>

      {API_MODE !== "live" && <div className="mt-4"><Notice tone="warn">This needs the FinTrust API (set NEXT_PUBLIC_API_URL).</Notice></div>}

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card title="1. Choose a file" description={`CSV with a header row, up to ${MAX_ROWS.toLocaleString()} rows, in the order the payments happened.`}>
          <div
            className="grid place-items-center rounded-xl border border-dashed border-line bg-bg/40 px-4 py-8 text-center"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) f.text().then((t) => load(f.name, t)); }}
          >
            <Upload size={24} className="text-muted" aria-hidden />
            <p className="mt-2 text-[13.5px] text-ink">Drop a CSV here, or</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Button onClick={() => inputRef.current?.click()}><FileSpreadsheet size={15} aria-hidden />Choose a CSV file</Button>
              <Button variant="outline" onClick={useSample} disabled={loadingSample || API_MODE !== "live"}><FlaskConical size={15} aria-hidden />{loadingSample ? "Loading…" : "Use our sample (2,000 labelled)"}</Button>
            </div>
            <input ref={inputRef} type="file" accept=".csv,text/csv" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) f.text().then((t) => load(f.name, t)); e.target.value = ""; }} />
          </div>

          {p && (
            <div className="mt-4 space-y-2 text-[13px]">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-mono text-ink">{file!.name}</span>
                <span className="text-muted">{p.inputs.length.toLocaleString()} rows ready</span>
                {p.skipped.length > 0 && <span className="text-warn">{p.skipped.length} skipped</span>}
                <span className={p.hasLabels ? "text-ok" : "text-muted"}>{p.hasLabels ? "fraud labels found" : "no fraud labels (scores only)"}</span>
              </div>
              {p.missing.length > 0 && <Notice tone="warn">Missing required column{p.missing.length > 1 ? "s" : ""}: <b>{p.missing.join(", ")}</b>. Download the template to see the expected format.</Notice>}
              {p.skipped.length > 0 && (
                <ul className="text-[12px] text-muted">
                  {p.skipped.slice(0, 3).map((s) => <li key={s.line}>Line {s.line}: {s.reason}</li>)}
                  {p.skipped.length > 3 && <li>…and {p.skipped.length - 3} more</li>}
                </ul>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {run.status === "running" ? (
                  <Button variant="outline" onClick={() => { stop.current = true; }}><Square size={14} aria-hidden />Stop</Button>
                ) : (
                  <Button onClick={start} disabled={!p.inputs.length || p.missing.length > 0 || API_MODE !== "live"}><Play size={15} aria-hidden />Score {p.inputs.length.toLocaleString()} transactions</Button>
                )}
                {run.status === "running" && <span className="tabular text-muted">{run.done.toLocaleString()} / {p.inputs.length.toLocaleString()}</span>}
              </div>
              {run.status === "running" && (
                <div className="h-1.5 overflow-hidden rounded-full bg-panel-2"><div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${(run.done / Math.max(1, p.inputs.length)) * 100}%` }} /></div>
              )}
            </div>
          )}
          {run.status === "error" && <div className="mt-3"><Notice tone="warn">{run.error}</Notice></div>}
        </Card>

        <Card title="File format" description="Our column names or PaySim's both work.">
          <ul className="space-y-1 text-[12.5px] text-muted">
            <li><b className="text-ink">Required:</b> {REQUIRED.join(", ")}</li>
            <li><b className="text-ink">transaction_type:</b> PAYMENT, TRANSFER, CASH_OUT, CASH_IN or DEBIT</li>
            <li><b className="text-ink">Recommended:</b> name_origin, name_destination, event_time, device_id, location (the behaviour checks use them)</li>
            <li><b className="text-ink">Optional:</b> reference, step, channel</li>
            <li><b className="text-ink">To measure accuracy:</b> is_fraud (1/0, true/false)</li>
          </ul>
          <Button variant="outline" className="mt-3 w-full" onClick={() => download("fintrust-template.csv", TEMPLATE)}><Download size={14} aria-hidden />Download template</Button>
        </Card>
      </div>

      {n > 0 && p && (
        <section className="mt-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-[18px] font-semibold tracking-tight text-ink">2. Results{run.status === "running" ? " so far" : ""}</h2>
            <Button variant="outline" onClick={downloadResults} disabled={run.status === "running"}><Download size={14} aria-hidden />Download scored CSV</Button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <Stat label="Scored" value={n.toLocaleString()} sub={`of ${p.inputs.length.toLocaleString()} rows`} />
            <Stat label="Hold (high risk)" value={byBand.high.toLocaleString()} tone="bad" sub={pct(byBand.high / n, 2) + " of payments"} />
            <Stat label="Review" value={byBand.review.toLocaleString()} tone="warn" sub={pct(byBand.review / n, 2) + " of payments"} />
            <Stat label="Allowed" value={(n - byBand.high - byBand.review).toLocaleString()} tone="ok" sub="No action recommended" />
          </div>

          {labelled.length > 0 ? (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <Confusion title="If you hold only high-risk payments" {...conf((r) => r.risk_band === "high")} />
              <Confusion title="If you also check review-band payments" {...conf((r) => r.risk_band !== "normal")} />
            </div>
          ) : (
            <div className="mt-4"><Notice>Add an <b>is_fraud</b> column (1 for known fraud, 0 otherwise) to see how much fraud FinTrust would have caught and how many false alarms it would raise.</Notice></div>
          )}

          <div className="mt-4 grid gap-5 lg:grid-cols-2">
            <Card title="Riskiest payments in your file">
              <ResultTable rows={top} parsed={p} />
            </Card>
            {labelled.length > 0 && (
              <Card title="Known fraud it missed" description="Labelled fraud scored as normal: worth a look.">
                {missed.length ? <ResultTable rows={missed} parsed={p} /> : <p className="text-[13px] text-ok">None: every labelled fraud was flagged.</p>}
              </Card>
            )}
          </div>
        </section>
      )}
    </>
  );
}

function ResultTable({ rows, parsed }: { rows: { r: EvalResult; i: number }[]; parsed: ParsedFile }) {
  return (
    <div className="overflow-x-auto">
      <table className="tabular w-full min-w-[460px] text-[12.5px]">
        <thead><tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-muted">
          <th className="py-2 pr-2 font-medium">Row</th><th className="px-2 py-2 font-medium">Type</th><th className="px-2 py-2 text-right font-medium">Amount</th>
          <th className="px-2 py-2 font-medium">Risk</th><th className="py-2 pl-2 font-medium">Main reason</th>
        </tr></thead>
        <tbody className="divide-y divide-line/60">
          {rows.map(({ r, i }) => {
            const t = parsed.inputs[i];
            return (
              <tr key={i}>
                <td className="py-2 pr-2 font-mono text-ink">{t.reference ?? `line ${parsed.kept[i] + 2}`}{t.is_fraud ? <span className="ml-1 text-bad">●</span> : null}</td>
                <td className="px-2">{typeLabel(t.transaction_type)}</td>
                <td className="px-2 text-right">{money(t.amount)}</td>
                <td className="px-2"><div className="flex items-center gap-1.5"><RiskBadge band={r.risk_band} /><span className="font-mono text-[11px] text-muted">{pct(r.probability, 0)}</span></div></td>
                <td className="py-2 pl-2 text-muted">{r.top_reason ?? "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
