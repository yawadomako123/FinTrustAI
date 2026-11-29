"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Activity, AlertOctagon, ArrowRight, Banknote, Building2, Check, Clock, FlaskConical, Pause, Play, Search, X } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { WorkspaceSignIn } from "@/components/workspace-signin";
import { useStream, type FeedMode, type Speed } from "@/components/stream-provider";
import { ReplayScorecard } from "@/components/replay-scorecard";
import { API_HOST } from "@/lib/api";
import { TransactionDrawer } from "@/components/transaction-drawer";
import { ScoreForm } from "@/components/score-form";
import { Button, Card, Notice, PageHeader, RiskBadge, Stat, fieldCls } from "@/components/ui";
import { compactMoney, money, pct, time, typeLabel } from "@/lib/format";
import type { ScoredTransaction, TransactionType } from "@/lib/types";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "high", label: "High risk" },
  { key: "review", label: "Review" },
  { key: "queue", label: "Needs decision" },
  { key: "decided", label: "Decided" },
  { key: "mistakes", label: "Model mistakes" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const DECISION_STYLE = {
  cleared: "bg-ok-soft text-ok ring-1 ring-inset ring-ok/25",
  held: "bg-bad-soft text-bad ring-1 ring-inset ring-bad/25",
  escalated: "bg-warn-soft text-warn ring-1 ring-inset ring-warn/25",
} as const;

const TYPE_BADGE: Record<TransactionType, string> = {
  TRANSFER: "bg-info-soft text-info ring-info/25",
  CASH_OUT: "bg-warn-soft text-warn ring-warn/25",
  PAYMENT: "bg-panel-2 text-ink/85 ring-line",
  CASH_IN: "bg-brand-soft text-brand ring-brand/25",
  DEBIT: "bg-panel-2 text-muted ring-line",
};

const SPEED_OPTIONS: { value: Speed; label: string }[] = [
  { value: "slow", label: "Slow" },
  { value: "normal", label: "Normal" },
  { value: "fast", label: "Fast" },
  { value: "turbo", label: "Turbo" },
];

const FEEDS: [FeedMode, string][] = [
  ["simulated", "Simulated feed"],
  ["replay", "Replay real test data"],
];

// Replay only: the model's high-risk decision disagreed with the true label.
const isMistake = (t: ScoredTransaction) =>
  t.actual_fraud !== undefined && t.actual_fraud !== (t.score.risk_band === "high");

function SandboxMonitor() {
  const { txs, totals, running, setRunning, speed, setSpeed, review, submit, error, mode, setMode, replay, restart, start, idle } = useStream();
  const replaying = mode === "replay";
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const open = txs.find((t) => t.id === openId) ?? null;

  const counts = useMemo(
    () => ({
      all: txs.length,
      high: txs.filter((t) => t.score.risk_band === "high").length,
      review: txs.filter((t) => t.score.risk_band === "review").length,
      queue: txs.filter((t) => t.score.risk_band !== "normal" && !t.review).length,
      decided: txs.filter((t) => !!t.review).length,
      mistakes: txs.filter(isMistake).length,
    }),
    [txs],
  );

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return txs
      .filter((t) => {
        if (filter === "high" && t.score.risk_band !== "high") return false;
        if (filter === "review" && t.score.risk_band !== "review") return false;
        if (filter === "queue" && (t.score.risk_band === "normal" || !!t.review)) return false;
        if (filter === "decided" && !t.review) return false;
        if (filter === "mistakes" && !isMistake(t)) return false;
        if (!q) return true;
        return (
          t.id.toLowerCase().includes(q) ||
          t.transaction_type.toLowerCase().includes(q) ||
          (t.name_origin?.toLowerCase().includes(q) ?? false) ||
          (t.name_destination?.toLowerCase().includes(q) ?? false)
        );
      })
      .slice(0, 80);
  }, [txs, filter, query]);

  return (
    <>
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-2.5 py-0.5 text-[11.5px] font-medium text-ink">
            <span className={`h-1.5 w-1.5 rounded-full ${running ? "animate-pulse bg-ok" : "bg-muted"}`} />
            {idle ? "Not started" : !running ? "Stream paused" : replaying ? "Replaying real PaySim test data" : "Streaming simulated transactions"}
          </span>
        }
        title="Sandbox"
        lead={
          replaying
            ? "Replaying real PaySim transactions from the held-out test period. The trained model scores each one live, and the true answer shows whether it got it right."
            : "Sample data to try FinTrust before connecting your systems. Scored by the real engine; nothing is stored and decisions stay in this browser."
        }
        actions={
          <>
            <div role="radiogroup" aria-label="Feed" className="inline-flex rounded-lg border border-line bg-panel p-0.5">
              {FEEDS.map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => (mode !== m ? setMode(m) : !running && start(m))}
                  className={`min-h-8 cursor-pointer rounded-md px-2.5 text-[12.5px] font-medium transition ${
                    mode === m ? "bg-brand-soft text-brand ring-1 ring-inset ring-brand/30" : "text-muted hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div role="group" aria-label="Stream speed" className="inline-flex rounded-lg border border-line bg-panel p-0.5">
              {SPEED_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSpeed(opt.value)}
                  className={`min-h-8 cursor-pointer rounded-md px-2.5 text-[12.5px] font-medium transition ${
                    speed === opt.value ? "bg-panel-2 text-ink shadow-sm" : "text-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <Button variant={running ? "outline" : "primary"} onClick={() => setRunning(!running)}>
              {running ? (
                <>
                  <Pause size={15} aria-hidden />
                  Pause stream
                </>
              ) : (
                <>
                  <Play size={15} aria-hidden />
                  {idle ? "Start stream" : "Resume stream"}
                </>
              )}
            </Button>
          </>
        }
      />

      {error && (
        <div className="mb-4">
          <Notice tone="warn">
            Reconnecting to the scoring API at <code className="font-mono text-ink">{API_HOST}</code> ({error}). The stream
            carries on by itself once it answers; a free hosted API can take about a minute to wake up.
          </Notice>
        </div>
      )}

      {idle && (
        <section className="mb-5 rounded-2xl border border-brand/35 bg-brand-soft/20 p-5">
          <h2 className="text-[16px] font-semibold text-ink">Nothing is running yet. What would you like to watch?</h2>
          <p className="mt-1 text-[13px] text-muted">Or skip the feed and check a payment yourself in <a href="#score-a-transaction" className="font-medium text-brand hover:underline">Score a transaction</a>.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={() => { setSpeed("fast"); start("replay"); }}
              className="cursor-pointer rounded-xl border border-brand/45 bg-panel/80 p-4 text-left transition hover:border-brand">
              <span className="flex items-center gap-2 text-[14.5px] font-semibold text-ink"><FlaskConical size={16} className="text-brand" aria-hidden />Real fraud it has never seen</span>
              <span className="mt-1 block text-[12.5px] text-muted">Held-out PaySim payments. Each is scored blind, then marked ✓ right or ✗ wrong.</span>
            </button>
            <button type="button" onClick={() => start("simulated")}
              className="cursor-pointer rounded-xl border border-line bg-panel/80 p-4 text-left transition hover:border-brand/50">
              <span className="flex items-center gap-2 text-[14.5px] font-semibold text-ink"><Activity size={16} className="text-brand" aria-hidden />Simulated live feed</span>
              <span className="mt-1 block text-[12.5px] text-muted">A stream of everyday payments with scams mixed in. Open flagged ones and decide.</span>
            </button>
          </div>
        </section>
      )}

      {replaying && (
        <div className="mb-5">
          <ReplayScorecard totals={totals} replay={replay} onRestart={restart} />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <Stat
          label="Scored"
          value={totals.analysed.toLocaleString()}
          icon={<Activity size={16} />}
          sub={
            <span className="inline-flex items-center gap-1.5">
              <span className={`h-1.5 w-1.5 rounded-full ${running ? "animate-pulse bg-ok" : "bg-muted"}`} />
              {running ? `Live · ${speed} pace` : "Paused"}
            </span>
          }
        />
        <Stat
          label="High risk"
          value={totals.high}
          tone="bad"
          icon={<AlertOctagon size={16} className="text-bad" />}
          sub={totals.analysed ? `${pct(totals.high / totals.analysed, 1)} of all transactions` : "—"}
        />
        <Stat
          label="Review queue"
          value={counts.queue}
          tone="warn"
          icon={<Clock size={16} className="text-warn" />}
          sub="Flagged, awaiting decision"
        />
        <Stat
          label="Flagged value"
          value={compactMoney(totals.flaggedVolume)}
          tone="brand"
          icon={<Banknote size={16} className="text-brand" />}
          sub="Sum of review + high risk"
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_390px]">
        <Card
          title="Live transaction feed"
          description="Click any row to open the explainability & decision drawer."
          aside={
            <div className="relative w-full sm:w-56">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search ID, account, type…"
                aria-label="Search transactions"
                className={`${fieldCls} !min-h-8 pl-8 text-[12.5px]`}
              />
            </div>
          }
          className="!p-0 [&>div:first-child]:px-5 [&>div:first-child]:pt-5 [&>div:first-child]:mb-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/80 px-5 pb-3">
            <div role="tablist" aria-label="Filter" className="flex flex-wrap gap-1.5">
              {FILTERS.map((f) => {
                const active = filter === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(f.key)}
                    className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition ${
                      active
                        ? "bg-brand-soft text-brand ring-1 ring-inset ring-brand/30"
                        : "border border-line bg-panel-2/60 text-muted hover:text-ink"
                    }`}
                  >
                    <span>{f.label}</span>
                    <span className="tabular opacity-75">{counts[f.key]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {rows.length === 0 ? (
            <div className="px-5 py-12 text-center text-[13.5px] text-muted">
              {txs.length === 0 ? "Waiting for the first transactions…" : "No transactions match the current filter."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="tabular w-full min-w-[660px] text-[13px]">
                <thead>
                  <tr className="border-b border-line bg-panel-2/70 text-left text-[11.5px] uppercase tracking-wider text-muted">
                    <th className="px-5 py-2.5 font-medium">Transaction</th>
                    <th className="px-2 py-2.5 font-medium">Type</th>
                    <th className="px-2 py-2.5 text-right font-medium">Amount</th>
                    <th className="px-3 py-2.5 font-medium">Fraud score</th>
                    <th className="px-2 py-2.5 font-medium">Status</th>
                    {replaying && <th className="px-2 py-2.5 font-medium">Truth</th>}
                    <th className="px-5 py-2.5 text-right font-medium">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {rows.map((t: ScoredTransaction) => {
                    const needsAttention = t.score.risk_band === "high" && !t.review;
                    return (
                      <tr
                        key={t.id}
                        onClick={() => setOpenId(t.id)}
                        onKeyDown={(e) =>
                          (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setOpenId(t.id))
                        }
                        tabIndex={0}
                        className={`row-new group cursor-pointer transition hover:bg-panel-2/80 focus:bg-panel-2/80 ${
                          needsAttention ? "bg-bad-soft/20 shadow-[inset_3px_0_0_var(--bad)]" : ""
                        }`}
                      >
                        <td className="whitespace-nowrap px-5 py-2.5">
                          <div className="font-mono text-[12.5px] font-medium text-ink">{t.id}</div>
                          <div className="text-[11.5px] text-muted">
                            {time(t.timestamp)}
                            {t.name_origin ? ` · ${t.name_origin}` : ""}
                          </div>
                        </td>
                        <td className="px-2 py-2.5">
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 font-mono text-[11px] font-medium ring-1 ring-inset ${TYPE_BADGE[t.transaction_type]}`}
                          >
                            {typeLabel(t.transaction_type)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5 text-right font-semibold text-ink">
                          {money(t.amount)}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-panel-2 ring-1 ring-inset ring-white/[0.05]">
                              <div
                                className={`h-full rounded-full ${
                                  t.score.risk_band === "high"
                                    ? "bg-bad"
                                    : t.score.risk_band === "review"
                                      ? "bg-warn"
                                      : "bg-ok"
                                }`}
                                style={{ width: `${t.score.probability * 100}%` }}
                              />
                            </div>
                            <span className="w-11 font-mono text-[12px] text-ink/90">
                              {pct(t.score.probability, 1)}
                            </span>
                          </div>
                        </td>
                        <td className="px-2 py-2.5">
                          <RiskBadge band={t.score.risk_band} />
                        </td>
                        {replaying && (
                          <td className="px-2 py-2.5">
                            <Truth tx={t} />
                          </td>
                        )}
                        <td className="px-5 py-2.5 text-right text-[12px]">
                          {t.review ? (
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${DECISION_STYLE[t.review.decision]}`}
                            >
                              {t.review.decision}
                            </span>
                          ) : t.score.risk_band === "normal" ? (
                            <span className="text-muted/60">—</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-brand opacity-80 group-hover:opacity-100">
                              Review <ArrowRight size={12} />
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div id="score-a-transaction" className="scroll-mt-6 space-y-5">
          <Card
            title="Score a transaction"
            description="Test custom payloads or presets directly against the fraud scorer."
            aside={
              <span className="rounded-md border border-line bg-panel-2 px-2 py-0.5 font-mono text-[11px] text-muted">
                POST /api/fraud/score
              </span>
            }
          >
            <ScoreForm
              onSubmit={async (t) => {
                const tx = await submit(t);
                setOpenId(tx.id);
              }}
            />
          </Card>
        </div>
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

// ---------------------------------------------------------------------------------------------------
// The bank's own transactions, sent by its connected systems through /v1/score.
const WS_FILTERS = FILTERS.filter((f) => f.key !== "mistakes");

function WorkspaceMonitor() {
  const { status, txs, stats, review, error } = useWorkspace();
  const [filter, setFilter] = useState<FilterKey>("queue");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const open = txs.find((t) => t.id === openId) ?? null;

  const counts = useMemo(() => ({
    all: txs.length,
    high: txs.filter((t) => t.score.risk_band === "high").length,
    review: txs.filter((t) => t.score.risk_band === "review").length,
    queue: txs.filter((t) => t.score.risk_band !== "normal" && !t.review).length,
    decided: txs.filter((t) => !!t.review).length,
    mistakes: 0,
  }), [txs]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return txs.filter((t) => {
      if (filter === "high" && t.score.risk_band !== "high") return false;
      if (filter === "review" && t.score.risk_band !== "review") return false;
      if (filter === "queue" && (t.score.risk_band === "normal" || !!t.review)) return false;
      if (filter === "decided" && !t.review) return false;
      if (!q) return true;
      return [t.id, t.reference, t.app_name, t.name_origin, t.name_destination, t.transaction_type]
        .some((v) => v?.toLowerCase().includes(q));
    });
  }, [txs, filter, query]);

  if (status === "signed-out") return <div className="max-w-2xl"><WorkspaceSignIn /></div>;
  if (status === "demo") return <Notice tone="warn">Your workspace needs the FinTrust API. Use the Sandbox tab to try sample data.</Notice>;

  return (
    <>
      <PageHeader
        eyebrow={<span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-2.5 py-0.5 text-[11.5px] font-medium text-ink"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ok" />Your workspace · refreshes every few seconds</span>}
        title="Transaction Monitor"
        lead="Payments your connected systems sent to FinTrust, newest first. Open a flagged one to see why, then clear, hold or escalate it: the system that sent it is told your decision."
      />
      {error && status !== "ready" && <div className="mb-4"><Notice tone="warn">Can&apos;t reach your workspace right now ({error}). Retrying automatically.</Notice></div>}
      {saveError && <div className="mb-4"><Notice tone="warn">Decision not saved: {saveError}</Notice></div>}

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <Stat label="Payments scored" value={(stats?.scored ?? 0).toLocaleString()} icon={<Activity size={16} />} sub="From your connected systems" />
        <Stat label="Needs a decision" value={stats?.open_alerts ?? 0} tone={stats?.open_alerts ? "bad" : "ok"} icon={<Clock size={16} />} sub="Flagged, nobody has decided yet" />
        <Stat label="High risk" value={stats?.high ?? 0} tone="bad" icon={<AlertOctagon size={16} className="text-bad" />} sub={`${stats?.review ?? 0} more sent to review`} />
        <Stat label="Outcomes reported" value={(stats?.confirmed_fraud ?? 0) + (stats?.confirmed_genuine ?? 0)} tone="brand" icon={<Check size={16} className="text-brand" />} sub={`${stats?.confirmed_fraud ?? 0} confirmed fraud`} />
      </div>

      <div className="mt-5">
        <Card
          title="Your transactions"
          description="Click a row to see the reasons and decide."
          aside={
            <div className="relative w-full sm:w-64">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search reference, account, system…"
                aria-label="Search transactions" className={`${fieldCls} !min-h-8 pl-8 text-[12.5px]`} />
            </div>
          }
          className="!p-0 [&>div:first-child]:px-5 [&>div:first-child]:pt-5 [&>div:first-child]:mb-3"
        >
          <div className="flex flex-wrap gap-1.5 border-b border-line/80 px-5 pb-3" role="tablist" aria-label="Filter">
            {WS_FILTERS.map((f) => (
              <button key={f.key} type="button" role="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)}
                className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition ${
                  filter === f.key ? "bg-brand-soft text-brand ring-1 ring-inset ring-brand/30" : "border border-line bg-panel-2/60 text-muted hover:text-ink"}`}>
                <span>{f.label}</span><span className="tabular opacity-75">{counts[f.key]}</span>
              </button>
            ))}
          </div>

          {status === "loading" ? (
            <div className="px-5 py-12 text-center text-[13.5px] text-muted">Loading your workspace…</div>
          ) : txs.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <Building2 size={28} className="mx-auto text-muted" aria-hidden />
              <p className="mt-3 text-[15px] font-semibold text-ink">No payments from your systems yet</p>
              <p className="mx-auto mt-1 max-w-md text-[13px] text-muted">
                Connect a system and send its payments to <code className="font-mono text-ink">/v1/score</code>. They appear here within seconds.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Link href="/integrations" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-[13px] font-semibold text-[#041d15]">Connect a system <ArrowRight size={14} aria-hidden /></Link>
                <Link href="/monitor?view=sandbox" className="inline-flex min-h-9 items-center rounded-lg border border-line bg-panel-2/80 px-3.5 text-[13px] font-medium text-ink">Try the sandbox</Link>
              </div>
            </div>
          ) : rows.length === 0 ? (
            <div className="px-5 py-12 text-center text-[13.5px] text-muted">
              {filter === "queue" ? "Nothing waiting for a decision. " : "No transactions match. "}
              <button type="button" onClick={() => setFilter("all")} className="cursor-pointer font-medium text-brand hover:underline">Show all</button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="tabular w-full min-w-[720px] text-[13px]">
                <thead>
                  <tr className="border-b border-line bg-panel-2/70 text-left text-[11.5px] uppercase tracking-wider text-muted">
                    <th className="px-5 py-2.5 font-medium">Payment</th>
                    <th className="px-2 py-2.5 font-medium">From system</th>
                    <th className="px-2 py-2.5 font-medium">Type</th>
                    <th className="px-2 py-2.5 text-right font-medium">Amount</th>
                    <th className="px-3 py-2.5 font-medium">Risk</th>
                    <th className="px-5 py-2.5 text-right font-medium">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {rows.slice(0, 100).map((t) => {
                    const attention = t.score.risk_band === "high" && !t.review;
                    return (
                      <tr key={t.id} tabIndex={0} onClick={() => setOpenId(t.id)}
                        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setOpenId(t.id))}
                        className={`cursor-pointer transition hover:bg-panel-2/80 focus:bg-panel-2/80 ${attention ? "bg-bad-soft/20 shadow-[inset_3px_0_0_var(--bad)]" : ""}`}>
                        <td className="whitespace-nowrap px-5 py-2.5">
                          <div className="font-mono text-[12.5px] font-medium text-ink">{t.reference ?? t.id}</div>
                          <div className="text-[11.5px] text-muted">{time(t.timestamp)} · {t.id}</div>
                        </td>
                        <td className="px-2 py-2.5 text-[12.5px] text-ink/90">{t.app_name}</td>
                        <td className="px-2 py-2.5"><span className={`inline-flex rounded-md px-2 py-0.5 font-mono text-[11px] font-medium ring-1 ring-inset ${TYPE_BADGE[t.transaction_type]}`}>{typeLabel(t.transaction_type)}</span></td>
                        <td className="whitespace-nowrap px-2 py-2.5 text-right font-semibold text-ink">{money(t.amount)}</td>
                        <td className="px-3 py-2.5"><div className="flex items-center gap-2"><RiskBadge band={t.score.risk_band} /><span className="font-mono text-[11.5px] text-muted">{pct(t.score.probability, 0)}</span></div></td>
                        <td className="px-5 py-2.5 text-right text-[12px]">
                          {t.review ? <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${DECISION_STYLE[t.review.decision]}`}>{t.review.decision}</span>
                            : t.score.risk_band === "normal" ? <span className="text-muted/60">—</span>
                            : <span className="inline-flex items-center gap-1 font-medium text-brand">Decide <ArrowRight size={12} /></span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <TransactionDrawer tx={open} onClose={() => setOpenId(null)}
        onDecide={(id, d) => { setSaveError(null); review(id, d).catch((e) => setSaveError(e instanceof Error ? e.message : "API error")); }} />
    </>
  );
}

type View = "workspace" | "sandbox";

function MonitorTabs() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const view: View = params.get("view") === "sandbox" ? "sandbox" : "workspace";
  const tabs: { key: View; label: string; Icon: typeof Building2 }[] = [
    { key: "workspace", label: "Your transactions", Icon: Building2 },
    { key: "sandbox", label: "Sandbox (sample data)", Icon: FlaskConical },
  ];
  return (
    <>
      <div role="tablist" aria-label="Data source" className="mb-5 inline-flex rounded-xl border border-line bg-panel p-1">
        {tabs.map(({ key, label, Icon }) => (
          <button key={key} type="button" role="tab" aria-selected={view === key}
            onClick={() => router.replace(key === "sandbox" ? `${path}?view=sandbox` : path, { scroll: false })}
            className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-3.5 text-[13px] font-semibold transition ${
              view === key ? "bg-brand-soft text-brand ring-1 ring-inset ring-brand/30" : "text-muted hover:text-ink"}`}>
            <Icon size={14} aria-hidden />{label}
          </button>
        ))}
      </div>
      {view === "sandbox" ? <SandboxMonitor /> : <WorkspaceMonitor />}
    </>
  );
}

export default function MonitorPage() {
  return (
    <Suspense fallback={null}>
      <MonitorTabs />
    </Suspense>
  );
}
