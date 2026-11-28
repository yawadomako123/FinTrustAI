"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, BarChart3, Gauge, Leaf, ShieldCheck, Swords, UserRoundSearch } from "lucide-react";
import { API_MODE } from "@/lib/api";
import { useStream } from "./stream-provider";

export const NAV = [
  { href: "/", label: "Overview", icon: Gauge },
  { href: "/monitor", label: "Transaction Monitor", icon: Activity },
  { href: "/assess", label: "Assess a Profile", icon: UserRoundSearch },
  { href: "/business", label: "Business Efficiency", icon: Leaf },
  { href: "/performance", label: "Model Performance", icon: BarChart3 },
  { href: "/redteam", label: "Red Team", icon: Swords },
];

export function Sidebar() {
  const path = usePathname();
  const { totals, txs } = useStream();
  const pending = txs.filter((t) => t.score.risk_band === "high" && !t.review).length;

  return (
    <aside className="bg-rail text-rail-ink md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col">
      <div className="flex items-center gap-2.5 px-4 py-4 md:px-5 md:py-6">
        <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand text-white dark:text-[#06251e]"><ShieldCheck size={20} aria-hidden /></span>
        <div>
          <div className="text-[17px] font-semibold leading-tight">FinTrust AI</div>
          <div className="text-[12px] opacity-60">Trust · Access · Readiness</div>
        </div>
      </div>
      <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:overflow-visible md:pb-0">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined}
              className={`flex min-h-10 shrink-0 items-center gap-3 rounded-lg px-3 text-[14px] transition ${active ? "bg-white/12 font-semibold text-white" : "opacity-75 hover:bg-white/8 hover:opacity-100"}`}>
              <Icon size={17} aria-hidden />
              <span className="whitespace-nowrap">{label}</span>
              {href === "/monitor" && pending > 0 && (
                <span className="tabular ml-auto rounded-full bg-bad px-1.5 text-[11px] font-semibold text-white">{pending}</span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto hidden space-y-2 px-5 py-5 text-[12px] opacity-70 md:block">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${API_MODE === "live" ? "bg-ok" : "bg-warn"}`} />
          {API_MODE === "live" ? "Connected to FinTrust API" : "Demo data (no API connected)"}
        </div>
        <div className="tabular">{totals.analysed.toLocaleString()} transactions scored this session</div>
        <p className="leading-snug">Prototype using synthetic data. Actions are recommendations only; no real accounts are affected.</p>
      </div>
    </aside>
  );
}
