"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Leaf, ShieldAlert, UserRoundSearch } from "lucide-react";
import { useStream } from "@/components/stream-provider";
import { ScoreStrip } from "@/components/score-strip";
import { Card, Meter, Notice, PageHeader, RiskBadge, Stat } from "@/components/ui";
import { compactMoney, pct, time, typeLabel } from "@/lib/format";
import { API_MODE, api } from "@/lib/api";
import type { CountryContext } from "@/lib/types";

const MODULES = [
  { href: "/monitor", icon: ShieldAlert, q: "Is this transaction suspicious?", a: "Scores each transaction for fraud risk and explains why, so a reviewer can decide quickly." },
  { href: "/assess", icon: UserRoundSearch, q: "Can this person or business access formal finance?", a: "Shows readiness factors next to Global Findex country context. Not a credit decision." },
  { href: "/business", icon: Leaf, q: "Could this business use finance productively?", a: "A transparent resource-efficiency readiness profile from reported business practices." },
];

export default function OverviewPage() {
  const { txs, totals, profilesAssessed, businessesAssessed, thresholds } = useStream();
  const alerts = txs.filter((t) => t.score.risk_band !== "normal").slice(0, 6);
  const awaiting = txs.filter((t) => t.score.risk_band === "high" && !t.review).length;
  const [country, setCountry] = useState<CountryContext | null>(null);
  useEffect(() => { api.countries().then((cs) => setCountry(cs.find((c) => c.iso3 === "GHA") ?? cs[0] ?? null)).catch(() => setCountry(null)); }, []);

  return (
    <>
      <PageHeader
        title="Overview"
        lead="FinTrust AI helps lenders and payment providers spot suspicious transactions, understand access to finance, and see which small businesses are ready to use finance well. Three separate modules, each explained honestly."
      />
      {API_MODE === "demo" && (
        <div className="mb-5"><Notice tone="warn">Demo mode: transactions are synthetic and scored by a placeholder rule set until the trained model is connected.</Notice></div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Transactions analysed" value={totals.analysed.toLocaleString()} sub={`${compactMoney(totals.volume)} total volume`} />
        <Stat label="High-risk alerts" value={totals.high} tone="bad" sub={`${awaiting} waiting for a decision`} />
        <Stat label="Sent for review" value={totals.review} tone="warn" sub={totals.analysed ? `${pct((totals.high + totals.review) / totals.analysed, 1)} of all transactions flagged` : "—"} />
        <Stat label="Profiles assessed" value={profilesAssessed + businessesAssessed} tone="brand" sub={`${profilesAssessed} access · ${businessesAssessed} efficiency`} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card title="Live fraud scores" aside={<Link href="/monitor" className="inline-flex items-center gap-1 text-[13px] font-medium text-brand">Open monitor <ArrowRight size={14} /></Link>}>
          <p className="-mt-2 mb-3 text-[13px] text-muted">Last 48 transactions, newest on the right. Dashed lines mark the review ({pct(thresholds.review)}) and high-risk ({pct(thresholds.high)}) thresholds.</p>
          <ScoreStrip txs={txs} height={200} thresholds={thresholds} />
          <div className="mt-3 flex flex-wrap gap-4 text-[12.5px] text-muted">
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-ok" />Normal</span>
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-warn" />Review</span>
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-bad" />High risk</span>
          </div>
        </Card>

        <Card title="Latest alerts" aside={<span className="text-[12px] text-muted">Recommendations only</span>}>
          {alerts.length === 0 ? (
            <p className="text-[14px] text-muted">No alerts yet. Flagged transactions appear here as they arrive.</p>
          ) : (
            <ul className="divide-y divide-line">
              {alerts.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div>
                    <div className="text-[14px] font-medium">{typeLabel(t.transaction_type)} · <span className="tabular">{compactMoney(t.amount)}</span></div>
                    <div className="text-[12.5px] text-muted">{t.id} · {time(t.timestamp)}{t.review ? ` · ${t.review.decision}` : ""}</div>
                  </div>
                  <RiskBadge band={t.score.risk_band} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <Card title={country ? `Financial access context · ${country.name}` : "Financial access context"} aside={<Link href="/assess" className="text-[13px] font-medium text-brand">Compare countries</Link>}>
          {!country ? <p className="text-[14px] text-muted">Loading Global Findex data…</p> : <>
          <ul className="space-y-3">
            {country.indicators.slice(0, 5).map((i) => (
              <li key={i.key}>
                <div className="mb-1 flex justify-between gap-3 text-[13.5px]"><span>{i.label}</span><span className="tabular font-semibold">{i.value}%</span></div>
                <Meter value={i.value} label={i.label} />
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-muted">{country.source_note}</p>
          </>}
        </Card>

        <div className="grid gap-3 sm:grid-cols-3">
          {MODULES.map(({ href, icon: Icon, q, a }) => (
            <Link key={href} href={href} className="group flex flex-col rounded-xl border border-line bg-panel p-5 transition hover:border-brand">
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-brand-soft text-brand"><Icon size={20} aria-hidden /></span>
              <h3 className="mt-4 text-[16px] font-semibold leading-snug">{q}</h3>
              <p className="mt-2 flex-1 text-[13.5px] text-muted">{a}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-brand">Open <ArrowRight size={14} className="transition group-hover:translate-x-0.5" /></span>
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
