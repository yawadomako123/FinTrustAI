"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Activity, BarChart3, Compass, FileSpreadsheet, Gauge, Leaf, Plug, Radio, ShieldCheck, Swords, UserRoundSearch, type LucideIcon } from "lucide-react";
import { API_HOST, API_MODE, api } from "@/lib/api";
import { useStream } from "./stream-provider";
import { useWorkspace } from "./workspace-provider";

const NAV_GROUPS: { label: string; items: { href: string; label: string; icon: LucideIcon }[] }[] = [
  {
    label: "Begin",
    items: [{ href: "/", label: "Set up", icon: Compass }],
  },
  {
    label: "Your workspace",
    items: [
      { href: "/overview", label: "Overview", icon: Gauge },
      { href: "/monitor", label: "Transaction Monitor", icon: Activity },
      { href: "/evaluate", label: "Test on your data", icon: FileSpreadsheet },
      { href: "/integrations", label: "Integrations", icon: Plug },
    ],
  },
  {
    label: "Inclusion & ESG",
    items: [
      { href: "/assess", label: "Assess a Profile", icon: UserRoundSearch },
      { href: "/business", label: "Business Efficiency", icon: Leaf },
    ],
  },
  {
    label: "Proof & sandbox",
    items: [
      { href: "/performance", label: "Model Performance", icon: BarChart3 },
      { href: "/redteam", label: "Red Team", icon: Swords },
    ],
  },
];

export const NAV = NAV_GROUPS.flatMap((g) => g.items);

export function Sidebar() {
  const path = usePathname();
  const { running } = useStream();
  const { stats } = useWorkspace();
  // Only after hydration: the sidebar can hydrate after the workspace data has already arrived.
  const hydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const pending = hydrated ? stats?.open_alerts ?? 0 : 0; // the bank's own alerts waiting for a decision
  const [health, setHealth] = useState<{ state: "checking" | "ok" | "offline"; version?: string }>({
    state: API_MODE === "live" ? "checking" : "ok",
    version: API_MODE === "demo" ? "demo-rules" : undefined,
  });

  useEffect(() => {
    if (API_MODE !== "live") return;
    let alive = true;
    api
      .health()
      .then((h) => alive && setHealth({ state: "ok", version: h.model_version }))
      .catch(() => alive && setHealth({ state: "offline" }));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <aside className="border-b border-line bg-rail text-rail-ink md:sticky md:top-0 md:flex md:h-screen md:w-[264px] md:shrink-0 md:flex-col md:border-b-0 md:border-r">
      <div className="flex items-center justify-between gap-2.5 px-4 py-3.5 md:px-5 md:py-5">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand/15 text-brand ring-1 ring-inset ring-brand/30 shadow-[0_0_20px_-6px_var(--brand)]">
            <ShieldCheck size={19} aria-hidden />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[16px] font-semibold tracking-tight text-white">FinTrust AI</span>
              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-muted">
                Ops
              </span>
            </div>
            <div className="text-[11.5px] text-muted">Fraud · Access · Readiness</div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-2 py-0.5 text-[11px] text-muted md:hidden">
          <span className={`h-1.5 w-1.5 rounded-full ${running ? "animate-pulse bg-ok" : "bg-muted"}`} />
          {running ? "Live" : "Paused"}
        </span>
      </div>

      <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:gap-4 md:overflow-visible md:px-3.5 md:pb-0">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="flex shrink-0 gap-1 md:flex-col md:gap-1">
            <div className="hidden px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted/70 md:block">
              {group.label}
            </div>
            {group.items.map(({ href, label, icon: Icon }) => {
              const active = href === "/" ? path === "/" : path.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`group relative flex min-h-9 shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] transition ${
                    active
                      ? "bg-white/[0.08] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                      : "text-muted hover:bg-white/[0.04] hover:text-ink"
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden
                      className="hidden h-4 w-0.5 rounded-full bg-brand md:absolute md:left-0 md:block"
                    />
                  )}
                  <Icon
                    size={16}
                    aria-hidden
                    className={active ? "text-brand" : "text-muted transition group-hover:text-ink"}
                  />
                  <span className="whitespace-nowrap">{label}</span>
                  {href === "/monitor" && pending > 0 && (
                    <span className="tabular ml-auto rounded-full bg-bad-soft px-1.5 py-0.5 text-[11px] font-semibold text-bad ring-1 ring-inset ring-bad/30">
                      {pending}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="mt-auto hidden p-3.5 md:block">
        <div className="rounded-xl border border-line bg-panel/80 p-3.5 text-[12px]">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-medium text-ink">
              <span
                className={`h-2 w-2 rounded-full ${
                  health.state === "ok"
                    ? "bg-ok shadow-[0_0_8px_var(--ok)]"
                    : health.state === "checking"
                      ? "animate-pulse bg-warn"
                      : "bg-bad"
                }`}
              />
              {API_MODE === "live"
                ? health.state === "ok"
                  ? "API Connected"
                  : health.state === "checking"
                    ? "Connecting API…"
                    : "API Offline"
                : "Demo Mode"}
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-muted">
              <Radio size={11} className={running ? "text-brand" : "text-muted"} aria-hidden />
              {running ? "LIVE" : "PAUSED"}
            </span>
          </div>

          {health.version && (
            <div className="mt-2 truncate rounded-md bg-panel-2 px-2 py-1 font-mono text-[11px] text-muted">
              model: <span className="text-ink">{health.version}</span>
            </div>
          )}
          {API_MODE === "live" && health.state === "offline" && (
            <div className="mt-2 rounded-md bg-bad-soft/60 px-2 py-1 text-[11px] text-bad">
              Waiting for {API_HOST} (it may be waking up)
            </div>
          )}

          <div className="mt-2.5 flex items-center justify-between border-t border-line/80 pt-2.5 text-[11.5px] text-muted">
            <span>Payments scored</span>
            <span className="tabular font-semibold text-ink">{hydrated ? (stats?.scored ?? 0).toLocaleString() : "—"}</span>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted/80">
            Synthetic prototype. Flags are recommendations only; no real accounts are impacted.
          </p>
        </div>
      </div>
    </aside>
  );
}
