"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity, ArrowRight, BarChart3, Check, FileSpreadsheet, FlaskConical, KeyRound, Leaf, ListChecks, Send, ShieldCheck,
  Swords, UserRoundSearch, Wand2, Webhook, type LucideIcon,
} from "lucide-react";
import { API_BASE, API_MODE, api } from "@/lib/api";
import { EVALUATED_KEY } from "@/lib/format";
import { useStream, type FeedMode } from "@/components/stream-provider";
import { useWorkspace } from "@/components/workspace-provider";
import { WorkspaceSignIn } from "@/components/workspace-signin";
import { Notice } from "@/components/ui";

// Did this browser already run "Test on your data"? (kept locally, nothing is sent anywhere)
function useEvaluated() {
  return useSyncExternalStore(
    (cb) => { window.addEventListener("storage", cb); return () => window.removeEventListener("storage", cb); },
    () => localStorage.getItem(EVALUATED_KEY) === "1",
    () => false,
  );
}

function EngineStatus() {
  // Opening this page wakes the free-hosted API, so it is ready by the time someone needs it.
  const [state, setState] = useState<"checking" | "ready" | "waking">(API_MODE === "live" ? "checking" : "ready");
  useEffect(() => {
    if (API_MODE !== "live") return;
    let alive = true;
    const slow = setTimeout(() => alive && setState((s) => (s === "checking" ? "waking" : s)), 2500);
    api.health().then(() => alive && setState("ready")).catch(() => alive && setState("waking"));
    return () => { alive = false; clearTimeout(slow); };
  }, []);
  const label = { checking: "Connecting to the scoring engine…", ready: "Scoring engine ready", waking: "Waking the scoring engine (up to a minute)…" }[state];
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-line bg-panel px-3 py-1 text-[12px] text-muted">
      <span className={`h-2 w-2 rounded-full ${state === "ready" ? "bg-ok shadow-[0_0_8px_var(--ok)]" : "animate-pulse bg-warn"}`} />
      {label}
    </span>
  );
}

type Step = { icon: LucideIcon; title: string; body: ReactNode; done: boolean; cta: string; href: string };

function Checklist() {
  const { status, stats } = useWorkspace();
  const evaluated = useEvaluated();
  const s = stats;
  const steps: Step[] = [
    { icon: KeyRound, title: "Connect your first system", done: !!s?.apps,
      body: "Create an API key for the system that moves money (core banking, wallet, payment gateway). One key per system.",
      cta: "Create an API key", href: "/integrations" },
    { icon: Send, title: "Send a transaction from your system", done: !!s?.scored,
      body: <>Call <code className="font-mono text-ink">POST {API_BASE || "<your FinTrust URL>"}/v1/score</code> before moving the money. Copy-ready code is on the Integrations page.</>,
      cta: "See the code", href: "/integrations" },
    { icon: Webhook, title: "Choose where alerts go", done: !!s?.apps_with_webhook,
      body: "Give FinTrust a webhook URL so your system hears about risky payments instantly, or poll /v1/alerts.",
      cta: "Set a webhook", href: "/integrations" },
    { icon: ListChecks, title: "Review your first alert", done: !!s?.decided,
      body: "Open a flagged payment in the Monitor, read why, and clear, hold or escalate it. Your system is told the decision.",
      cta: "Open the Monitor", href: "/monitor" },
    { icon: FileSpreadsheet, title: "Test the model on your own history", done: evaluated,
      body: "Upload a CSV of past transactions. Mark known fraud and you'll see how many FinTrust would have caught, and the false alarms.",
      cta: "Test on your data", href: "/evaluate" },
    { icon: ShieldCheck, title: "Report outcomes back", done: !!(s && s.confirmed_fraud + s.confirmed_genuine),
      body: "When a payment is confirmed fraud or genuine, send it to /v1/transactions/{id}/outcome. That measures live accuracy and trains the next model.",
      cta: "How to report", href: "/integrations" },
  ];
  const doneCount = steps.filter((x) => x.done).length;
  const next = steps.find((x) => !x.done);

  if (status === "signed-out") return <WorkspaceSignIn />;
  if (status === "demo") return <Notice tone="warn">The workspace needs the FinTrust API. Set <code className="font-mono">NEXT_PUBLIC_API_URL</code> and start the backend.</Notice>;

  return (
    <section className="rounded-2xl border border-line bg-panel/90 p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-semibold tracking-tight text-ink">Set up your workspace</h2>
          <p className="mt-0.5 text-[13px] text-muted">Each step ticks itself off when it&apos;s done. Steps 1–2 take a developer about 10 minutes.</p>
        </div>
        <span className="tabular text-[13px] font-semibold text-ink">{status === "loading" ? "…" : `${doneCount} of ${steps.length} done`}</span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-panel-2">
        <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className="mt-5 space-y-2.5">
        {steps.map((st, i) => {
          const Icon = st.icon;
          const isNext = st === next;
          return (
            <li key={st.title} className={`flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 ${isNext ? "border-brand/45 bg-brand-soft/20" : "border-line bg-panel-2/40"}`}>
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold ${st.done ? "bg-ok text-[#041d15]" : "bg-panel-2 text-muted ring-1 ring-inset ring-line"}`}>
                {st.done ? <Check size={16} aria-label="done" /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-ink"><Icon size={15} className="text-brand" aria-hidden />{st.title}</div>
                <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{st.body}</p>
              </div>
              <Link href={st.href} className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold transition ${
                isNext ? "bg-brand text-[#041d15] hover:brightness-110" : "border border-line bg-panel-2/80 text-ink hover:border-white/20"}`}>
                {st.done ? "Open" : st.cta}<ArrowRight size={14} aria-hidden />
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

type Try = { icon: LucideIcon; title: string; what: string; href: string; feed?: FeedMode };
const TRY: Try[] = [
  { icon: FlaskConical, title: "Replay real fraud it never saw", what: "Held-out PaySim payments, scored blind, marked ✓ or ✗.", href: "/monitor?view=sandbox", feed: "replay" },
  { icon: Activity, title: "Watch a simulated feed", what: "Everyday payments with scams mixed in.", href: "/monitor?view=sandbox", feed: "simulated" },
  { icon: Wand2, title: "Check one payment", what: "Ready-made examples or your own amounts.", href: "/monitor?view=sandbox#score-a-transaction" },
  { icon: Swords, title: "Try to fool it", what: "7 scam tricks and 5 genuine customers.", href: "/redteam" },
  { icon: BarChart3, title: "See the accuracy", what: "Test-set results and benchmarks.", href: "/performance" },
  { icon: UserRoundSearch, title: "Assess access to finance", what: "With World Bank Global Findex context.", href: "/assess" },
  { icon: Leaf, title: "Business resource efficiency", what: "A readiness profile with upgrades.", href: "/business" },
];

export default function SetupPage() {
  const router = useRouter();
  const { start, setSpeed } = useStream();

  function tryIt(t: Try) {
    if (t.feed) {
      if (t.feed === "replay") setSpeed("fast");
      start(t.feed);
    }
    router.push(t.href);
  }

  return (
    <div className="mx-auto max-w-[1100px]">
      <section className="rounded-3xl border border-line bg-gradient-to-br from-brand/[0.10] via-panel to-panel px-6 py-7 sm:px-9 sm:py-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand-soft px-2.5 py-0.5 text-[11.5px] font-medium text-brand">
            <ShieldCheck size={12} aria-hidden />FinTrust AI
          </span>
          <EngineStatus />
        </div>
        <h1 className="mt-4 max-w-3xl text-[28px] font-semibold leading-[1.15] tracking-tight text-ink sm:text-[36px]">
          Fraud checks for your payments, before the money moves.
        </h1>
        <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-muted">
          Connect your systems to FinTrust. Every payment is scored in milliseconds with a plain-language reason, and your
          team decides what to allow, review or hold. Test it on your own historical data first: nothing you upload is stored.
        </p>
        <dl className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[12.5px] text-muted">
          <div><dt className="sr-only">Unseen fraud caught</dt><dd><b className="text-ink">98.9%</b> of unseen fraud caught</dd></div>
          <div><dt className="sr-only">False alarms</dt><dd><b className="text-ink">0</b> false alarms on 49,812 genuine payments</dd></div>
          <div><dt className="sr-only">Evasion tricks</dt><dd><b className="text-ink">7 of 7</b> evasion tricks flagged</dd></div>
          <div><dt className="sr-only">Speed</dt><dd><b className="text-ink">~15 ms</b> per payment</dd></div>
        </dl>
      </section>

      <div className="mt-6"><Checklist /></div>

      <section className="mt-8">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="text-[16px] font-semibold tracking-tight text-ink">Or explore with sample data</h2>
          <span className="text-[12.5px] text-muted">Sandbox: sample transactions only, separate from your workspace, nothing stored.</span>
        </div>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {TRY.map((t) => {
            const Icon = t.icon;
            return (
              <button key={t.title} type="button" onClick={() => tryIt(t)}
                className="group flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-panel/80 p-3.5 text-left transition hover:border-brand/45">
                <Icon size={17} className="mt-0.5 shrink-0 text-brand" aria-hidden />
                <span>
                  <span className="block text-[13.5px] font-semibold text-ink">{t.title}</span>
                  <span className="block text-[12px] text-muted">{t.what}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <p className="mt-8 border-t border-line/80 pt-4 text-[12px] leading-relaxed text-muted">
        FinTrust recommends; people decide. &ldquo;Hold&rdquo; is advice for your reviewers, never an automatic block. Models were trained on
        public datasets (PaySim, IBM AML); World Bank Global Findex provides country context.
      </p>
    </div>
  );
}
