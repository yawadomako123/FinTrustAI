"use client";

import { Fragment, useState } from "react";
import { Play, ShieldCheck, ShieldX, Swords, UserCheck } from "lucide-react";
import { api } from "@/lib/api";
import { pct } from "@/lib/format";
import type { RedTeamResult, RedTeamRun, RiskBand } from "@/lib/types";
import { Button, Card, Notice, PageHeader, RiskBadge } from "@/components/ui";

function Verdict({ r, band }: { r: RedTeamResult; band: RiskBand }) {
  if (r.attack) {
    if (band === "high") return <span className="inline-flex items-center gap-1 font-semibold text-ok"><ShieldCheck size={15} aria-hidden />Caught</span>;
    if (band === "review") return <span className="inline-flex items-center gap-1 font-semibold text-warn"><ShieldCheck size={15} aria-hidden />Sent to review</span>;
    return <span className="inline-flex items-center gap-1 font-semibold text-bad"><ShieldX size={15} aria-hidden />Got through</span>;
  }
  return band === "normal"
    ? <span className="inline-flex items-center gap-1 font-semibold text-ok"><UserCheck size={15} aria-hidden />Correctly allowed</span>
    : <span className="inline-flex items-center gap-1 font-semibold text-bad"><ShieldX size={15} aria-hidden />False alarm</span>;
}

function Score({ p, band }: { p: number; band: RiskBand }) {
  return <div className="flex items-center gap-2"><span className="tabular w-12 text-right">{pct(p, 1)}</span><RiskBadge band={band} /></div>;
}

function Tally({ label, model, engine, total, good }: { label: string; model: number; engine: number; total: number; good: "high" | "low" }) {
  const better = good === "high" ? engine > model : engine < model;
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <div className="text-[13px] text-muted">{label}</div>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <div><div className="text-[12px] text-muted">Model alone</div><div className="tabular text-[26px] font-semibold leading-none">{model}<span className="text-[15px] text-muted">/{total}</span></div></div>
        <div><div className="text-[12px] text-muted">Full engine</div><div className={`tabular text-[26px] font-semibold leading-none ${better ? "text-brand" : ""}`}>{engine}<span className="text-[15px] text-muted">/{total}</span></div></div>
      </div>
    </div>
  );
}

export default function RedTeamPage() {
  const [run, setRun] = useState<RedTeamRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const go = async () => {
    setBusy(true); setErr(null);
    try { setRun(await api.redTeam()); } catch (e) { setErr(e instanceof Error ? e.message : "Red-team run failed"); }
    finally { setBusy(false); }
  };

  const s = run?.summary;
  const groups: [string, RedTeamResult[]][] = run ? [["Scam attacks", run.results.filter((r) => r.attack)], ["Genuine customers (controls)", run.results.filter((r) => !r.attack)]] : [];

  return (
    <>
      <PageHeader
        title="Red Team"
        lead="We attack our own system the way a scammer would: hiding the theft, splitting it up, using mule accounts and stolen phones. Each attack runs against the ML model alone and against the full engine (model plus behaviour checks on the sender's and recipient's history). Genuine customer behaviour runs too, to check for false alarms."
        actions={<Button onClick={go} disabled={busy}><Play size={16} aria-hidden />{busy ? "Running attacks…" : run ? "Run again" : "Run attack suite"}</Button>}
      />
      <div className="mb-5">
        <Notice>Runs in an isolated sandbox: no live transactions or profiles are touched. The attacks were written by our team, so this shows known tricks are covered. It is not proof against every possible scam; the replay of real unseen data is the independent test.</Notice>
      </div>
      {err && <div className="mb-5"><Notice tone="warn">{err}</Notice></div>}

      {!run ? (
        <Card>
          <div className="grid min-h-[220px] place-content-center justify-items-center gap-3 text-center">
            <Swords size={34} className="text-muted" aria-hidden />
            <p className="max-w-md text-[15px] text-muted">Press <b className="text-ink">Run attack suite</b> to throw 7 scam techniques and 5 genuine customer patterns at FinTrust.</p>
          </div>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <Tally label="Attacks caught as high risk" model={s!.model_caught} engine={s!.engine_caught} total={s!.attacks} good="high" />
            <Tally label="Attacks flagged (high risk or review)" model={s!.model_flagged} engine={s!.engine_flagged} total={s!.attacks} good="high" />
            <Tally label="False alarms on genuine customers" model={s!.model_false_alarms} engine={s!.engine_false_alarms} total={s!.controls} good="low" />
          </div>

          <Card className="mt-5 !p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-[13.5px]">
                <thead>
                  <tr className="border-b border-line bg-panel-2 text-left text-[12px] text-muted">
                    <th className="px-5 py-2.5 font-medium">Scenario</th>
                    <th className="px-2 py-2.5 font-medium">Model alone</th>
                    <th className="px-2 py-2.5 font-medium">Full engine</th>
                    <th className="px-5 py-2.5 font-medium">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map(([label, rows]) => (
                    <Fragment key={label}>
                      <tr><td colSpan={4} className="bg-panel-2/60 px-5 py-2 text-[12px] font-semibold uppercase tracking-wide text-muted">{label}</td></tr>
                      {rows.map((r) => (
                        <Fragment key={r.key}>
                          <tr className="cursor-pointer border-b border-line align-top hover:bg-panel-2" onClick={() => setOpen(open === r.key ? null : r.key)}
                            tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setOpen(open === r.key ? null : r.key))}
                            aria-expanded={open === r.key}>
                            <td className="px-5 py-3">
                              <div className="font-medium">{r.title}</div>
                              <div className="text-[12.5px] text-muted">{r.how}</div>
                            </td>
                            <td className="px-2 py-3"><Score p={r.model.probability} band={r.model.band} /></td>
                            <td className="px-2 py-3"><Score p={r.engine.probability} band={r.engine.band} /></td>
                            <td className="whitespace-nowrap px-5 py-3"><Verdict r={r} band={r.engine.band} /></td>
                          </tr>
                          {open === r.key && (
                            <tr className="border-b border-line bg-panel-2/50">
                              <td colSpan={4} className="px-5 py-3 text-[13px]">
                                {r.signals.length === 0 ? <span className="text-muted">No behaviour checks fired{r.attack ? "." : " (as expected for a genuine customer)."}</span> : (
                                  <>
                                    <div className="mb-1.5 font-semibold">Behaviour checks that fired</div>
                                    <ul className="space-y-1">
                                      {r.signals.map((sg) => (
                                        <li key={sg.rule} className="flex gap-3"><span className="tabular w-10 shrink-0 text-right font-semibold">{pct(sg.weight)}</span><span>{sg.label}</span></li>
                                      ))}
                                    </ul>
                                  </>
                                )}
                                <div className="mt-2 text-[12px] text-muted">{r.transactions} transaction{r.transactions === 1 ? "" : "s"} in this scenario; judged on the most suspicious one.</div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <p className="mt-3 text-[12.5px] text-muted">Click a row to see which behaviour checks fired. &ldquo;Caught&rdquo; = high risk (hold and verify); &ldquo;Sent to review&rdquo; = an analyst checks it before more money moves.</p>
        </>
      )}
    </>
  );
}
