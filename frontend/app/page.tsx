"use client";

import Link from "next/link";
<<<<<<< HEAD
import { useState } from "react";
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  Clock,
  Globe2,
  Leaf,
  Pause,
  Play,
  ShieldAlert,
  ShieldCheck,
  UserRoundSearch,
} from "lucide-react";
=======
import { useEffect, useState } from "react";
import { ArrowRight, Leaf, ShieldAlert, UserRoundSearch } from "lucide-react";
>>>>>>> 424dd416c6d5d00bc08831671fb1344826f3eace
import { useStream } from "@/components/stream-provider";
import { ScoreStrip } from "@/components/score-strip";
import { TransactionDrawer } from "@/components/transaction-drawer";
import { Button, Card, Meter, Notice, PageHeader, RiskBadge, Stat } from "@/components/ui";
import { compactMoney, pct, time, typeLabel } from "@/lib/format";
import { API_MODE, api } from "@/lib/api";
import type { CountryContext } from "@/lib/types";

const MODULES = [
  {
    href: "/monitor",
    icon: ShieldAlert,
    tag: "Core Team Focus",
    q: "Is this transaction suspicious?",
    a: "Real-time fraud scoring with plain-language risk factors, balance deltas, and reviewer checklists.",
    cta: "Open monitor",
  },
  {
    href: "/assess",
    icon: UserRoundSearch,
    tag: "Financial Inclusion",
    q: "Can this profile access formal finance?",
    a: "Transparent readiness factors paired with Global Findex country context. Decision support only.",
    cta: "Assess profile",
  },
  {
    href: "/business",
    icon: Leaf,
    tag: "Sustainable Potential",
    q: "Is this business resource-efficient?",
    a: "Reported energy, water, waste, and equipment practices translated into actionable upgrade insights.",
    cta: "Evaluate efficiency",
  },
] as const;

export default function OverviewPage() {
<<<<<<< HEAD
  const { txs, totals, profilesAssessed, businessesAssessed, running, setRunning, review, error } = useStream();
  const [countryIso, setCountryIso] = useState(COUNTRIES[0].iso3);
  const [openId, setOpenId] = useState<string | null>(null);

  const alerts = txs.filter((t) => t.score.risk_band !== "normal").slice(0, 6);
  const awaiting = txs.filter((t) => t.score.risk_band === "high" && !t.review).length;
  const openTx = txs.find((t) => t.id === openId) ?? null;
  const country = COUNTRIES.find((c) => c.iso3 === countryIso) ?? COUNTRIES[0];

  const normalShare = totals.analysed ? (totals.normal / totals.analysed) * 100 : 0;
  const reviewShare = totals.analysed ? (totals.review / totals.analysed) * 100 : 0;
  const highShare = totals.analysed ? (totals.high / totals.analysed) * 100 : 0;
=======
  const { txs, totals, profilesAssessed, businessesAssessed, thresholds } = useStream();
  const alerts = txs.filter((t) => t.score.risk_band !== "normal").slice(0, 6);
  const awaiting = txs.filter((t) => t.score.risk_band === "high" && !t.review).length;
  const [country, setCountry] = useState<CountryContext | null>(null);
  useEffect(() => { api.countries().then((cs) => setCountry(cs.find((c) => c.iso3 === "GHA") ?? cs[0] ?? null)).catch(() => setCountry(null)); }, []);
>>>>>>> 424dd416c6d5d00bc08831671fb1344826f3eace

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand-soft px-2.5 py-0.5 text-[11.5px] font-medium text-brand">
              <span className={`h-1.5 w-1.5 rounded-full ${running ? "animate-pulse bg-brand" : "bg-muted"}`} />
              {running ? "Telemetry Live" : "Stream Paused"}
            </span>
            <span className="rounded-full border border-line bg-panel px-2.5 py-0.5 font-mono text-[11px] text-muted">
              {API_MODE === "live" ? "API · localhost:8000" : "Demo · Local Rules"}
            </span>
          </>
        }
        title="Command Overview"
        lead="Monitor incoming transactions for fraud risk while tracking financial-inclusion context and sustainable business readiness across one unified console."
        actions={
          <>
            <Button variant="outline" onClick={() => setRunning(!running)}>
              {running ? (
                <>
                  <Pause size={15} aria-hidden />
                  Pause stream
                </>
              ) : (
                <>
                  <Play size={15} aria-hidden />
                  Resume stream
                </>
              )}
            </Button>
            <Link
              href="/monitor"
              className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-brand px-3.5 text-[13.5px] font-semibold text-[#041d15] shadow-[0_0_20px_-6px_var(--brand)] transition hover:brightness-110"
            >
              Open Monitor <ArrowRight size={15} aria-hidden />
            </Link>
          </>
        }
      />

      {error && (
        <div className="mb-5">
          <Notice tone="warn">
            Backend API did not respond ({error}). Start FastAPI on <code className="font-mono text-ink">localhost:8000</code> and click <b>Resume stream</b>.
          </Notice>
        </div>
      )}

      {!error && API_MODE === "demo" && (
        <div className="mb-5">
          <Notice tone="warn">
            Demo mode: transactions are synthetic and scored by a placeholder rule set until the trained model is connected.
          </Notice>
        </div>
      )}

      {/* Row 1: Bento KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <Stat
          label="Transactions analysed"
          value={totals.analysed.toLocaleString()}
          tone="ink"
          icon={<Activity size={16} />}
          sub={`${compactMoney(totals.volume)} total processed volume`}
        />
        <Stat
          label="High-risk alerts"
          value={totals.high}
          tone="bad"
          icon={<AlertOctagon size={16} className="text-bad" />}
          sub={
            <span className="flex items-center gap-1.5">
              <span className={`h-1.5 w-1.5 rounded-full ${awaiting > 0 ? "bg-bad" : "bg-ok"}`} />
              {awaiting} awaiting reviewer decision
            </span>
          }
        />
        <Stat
          label="Flagged for review"
          value={totals.review}
          tone="warn"
          icon={<Clock size={16} className="text-warn" />}
          sub={
            totals.analysed
              ? `${pct((totals.high + totals.review) / totals.analysed, 1)} combined alert rate`
              : "—"
          }
        />
        <Stat
          label="Inclusion & ESG profiles"
          value={profilesAssessed + businessesAssessed}
          tone="brand"
          icon={<ShieldCheck size={16} className="text-brand" />}
          sub={`${profilesAssessed} access · ${businessesAssessed} efficiency`}
        />
      </div>

<<<<<<< HEAD
      {/* Row 2: Telemetry Chart + Priority Alerts */}
      <div className="mt-5 grid gap-5 lg:grid-cols-12">
        <Card
          className="lg:col-span-7"
          title="Live fraud probability telemetry"
          description="Last 48 transactions (newest on the right). Dashed lines indicate 30% review and 70% hold thresholds."
          aside={
            <Link
              href="/monitor"
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-panel-2 px-2.5 py-1 text-[12.5px] font-medium text-ink transition hover:border-brand/50 hover:text-brand"
            >
              Full feed <ArrowRight size={13} />
            </Link>
          }
        >
          <ScoreStrip txs={txs} height={220} />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line/80 pt-3.5">
            <div className="flex flex-wrap gap-4 text-[12px] text-muted">
              <span className="flex items-center gap-1.5">
                <i className="h-2 w-2 rounded-full bg-ok" />
                Normal ({totals.normal})
              </span>
              <span className="flex items-center gap-1.5">
                <i className="h-2 w-2 rounded-full bg-warn" />
                Review ({totals.review})
              </span>
              <span className="flex items-center gap-1.5">
                <i className="h-2 w-2 rounded-full bg-bad" />
                High risk ({totals.high})
              </span>
            </div>
            {totals.analysed > 0 && (
              <div className="flex h-2 w-44 overflow-hidden rounded-full bg-panel-2 ring-1 ring-inset ring-white/[0.05]">
                <div className="bg-ok/85 transition-all" style={{ width: `${normalShare}%` }} />
                <div className="bg-warn transition-all" style={{ width: `${reviewShare}%` }} />
                <div className="bg-bad transition-all" style={{ width: `${highShare}%` }} />
              </div>
            )}
=======
      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card title="Live fraud scores" aside={<Link href="/monitor" className="inline-flex items-center gap-1 text-[13px] font-medium text-brand">Open monitor <ArrowRight size={14} /></Link>}>
          <p className="-mt-2 mb-3 text-[13px] text-muted">Last 48 transactions, newest on the right. Dashed lines mark the review ({pct(thresholds.review)}) and high-risk ({pct(thresholds.high)}) thresholds.</p>
          <ScoreStrip txs={txs} height={200} thresholds={thresholds} />
          <div className="mt-3 flex flex-wrap gap-4 text-[12.5px] text-muted">
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-ok" />Normal</span>
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-warn" />Review</span>
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-bad" />High risk</span>
>>>>>>> 424dd416c6d5d00bc08831671fb1344826f3eace
          </div>
        </Card>

        <Card
          className="lg:col-span-5"
          title="Priority alert queue"
          description="Click any flagged transaction to inspect reasons and record a decision."
          aside={
            <span className="rounded-full border border-line bg-panel-2 px-2 py-0.5 text-[11px] font-medium text-muted">
              Recommendations only
            </span>
          }
        >
          {alerts.length === 0 ? (
            <div className="grid min-h-[220px] place-content-center rounded-xl border border-dashed border-line bg-bg/40 p-6 text-center text-[13.5px] text-muted">
              No flagged transactions yet. Alerts appear here automatically as the stream runs.
            </div>
          ) : (
            <ul className="divide-y divide-line/80">
              {alerts.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setOpenId(t.id)}
                    className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left transition hover:bg-panel-2"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-[13.5px] font-medium text-ink">
                        <span>{typeLabel(t.transaction_type)}</span>
                        <span className="text-muted">·</span>
                        <span className="tabular font-semibold">{compactMoney(t.amount)}</span>
                        <span className="tabular font-mono text-[11.5px] text-muted">
                          ({pct(t.score.probability, 0)})
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-muted">
                        <span className="font-mono">{t.id}</span>
                        <span>·</span>
                        <span>{time(t.timestamp)}</span>
                        {t.review && (
                          <>
                            <span>·</span>
                            <span className="font-medium capitalize text-ink">{t.review.decision}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <RiskBadge band={t.score.risk_band} />
                      <ArrowRight
                        size={14}
                        className="text-muted opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100"
                      />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

<<<<<<< HEAD
      {/* Row 3: Financial Inclusion Context + Challenge Modules */}
      <div className="mt-5 grid gap-5 lg:grid-cols-12">
        <Card
          className="lg:col-span-5"
          title={
            <span className="inline-flex items-center gap-2">
              <Globe2 size={16} className="text-brand" aria-hidden />
              Inclusion context · {country.name}
            </span>
          }
          aside={
            <select
              aria-label="Select country"
              value={countryIso}
              onChange={(e) => setCountryIso(e.target.value)}
              className="min-h-8 rounded-lg border border-line bg-panel-2 px-2.5 text-[12.5px] text-ink focus:border-brand focus:outline-none"
            >
              {COUNTRIES.map((c) => (
                <option key={c.iso3} value={c.iso3}>
                  {c.name}
                </option>
              ))}
            </select>
          }
        >
=======
      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <Card title={country ? `Financial access context · ${country.name}` : "Financial access context"} aside={<Link href="/assess" className="text-[13px] font-medium text-brand">Compare countries</Link>}>
          {!country ? <p className="text-[14px] text-muted">Loading Global Findex data…</p> : <>
>>>>>>> 424dd416c6d5d00bc08831671fb1344826f3eace
          <ul className="space-y-3">
            {country.indicators.slice(0, 5).map((i) => (
              <li key={i.key}>
                <div className="mb-1 flex justify-between gap-3 text-[13px]">
                  <span className="text-ink/90">{i.label}</span>
                  <span className="tabular font-semibold text-ink">{i.value}%</span>
                </div>
                <Meter value={i.value} label={i.label} />
              </li>
            ))}
          </ul>
<<<<<<< HEAD
          <div className="mt-4 flex items-center justify-between gap-2 border-t border-line/80 pt-3 text-[11.5px] text-muted">
            <span className="truncate">{country.source_note}</span>
            <Link href="/assess" className="shrink-0 font-medium text-brand hover:underline">
              Compare →
            </Link>
          </div>
=======
          <p className="mt-3 text-[12px] text-muted">{country.source_note}</p>
          </>}
>>>>>>> 424dd416c6d5d00bc08831671fb1344826f3eace
        </Card>

        <div className="grid gap-3.5 sm:grid-cols-3 lg:col-span-7">
          {MODULES.map(({ href, icon: Icon, tag, q, a, cta }) => (
            <Link
              key={href}
              href={href}
              className="bento-shadow group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-panel/90 p-5 transition duration-200 hover:-translate-y-0.5 hover:border-brand/50"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand ring-1 ring-inset ring-brand/25 transition group-hover:shadow-[0_0_20px_-6px_var(--brand)]">
                  <Icon size={19} aria-hidden />
                </span>
                <span className="rounded-full border border-line bg-panel-2 px-2 py-0.5 text-[10.5px] font-medium text-muted">
                  {tag}
                </span>
              </div>
              <h3 className="mt-4 text-[15.5px] font-semibold leading-snug tracking-tight text-ink">{q}</h3>
              <p className="mt-2 flex-1 text-[13px] leading-relaxed text-muted">{a}</p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-brand">
                {cta}
                <ArrowRight size={14} className="transition group-hover:translate-x-1" />
              </span>
            </Link>
          ))}
        </div>
      </div>

      <TransactionDrawer tx={openTx} onClose={() => setOpenId(null)} onDecide={(id, d) => review(id, d)} />
    </>
  );
}
