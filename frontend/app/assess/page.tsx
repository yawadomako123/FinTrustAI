"use client";

import { useEffect, useState } from "react";
import { Building2, CheckCircle2, CircleDashed, User } from "lucide-react";
import { api } from "@/lib/api";
import type { AccessAssessment, AccessProfileInput, CountryContext } from "@/lib/types";
import { useStream } from "@/components/stream-provider";
import { ScoreRing } from "@/components/score-ring";
import { Button, Card, Meter, Notice, PageHeader, SourceTag, Toggle, fieldCls, labelCls } from "@/components/ui";

const BASE: AccessProfileInput = {
  kind: "individual", country: "GHA", has_account: true, receives_digital_payments: false, saves_regularly: true,
  has_id_document: true, owns_mobile_phone: true, uses_internet: false, borrowed_formally: false,
  keeps_records: false, is_registered: false, years_operating: 1, employees_band: "1",
};

const PRESETS: { label: string; p: AccessProfileInput }[] = [
  { label: "Market trader, Ghana", p: { ...BASE, kind: "business", country: "GHA", keeps_records: false, is_registered: false, years_operating: 4, employees_band: "2-5" } },
  { label: "Salaried worker, Kenya", p: { ...BASE, country: "KEN", receives_digital_payments: true, uses_internet: true, borrowed_formally: true } },
  { label: "First-time user, Nigeria", p: { ...BASE, country: "NGA", has_account: false, saves_regularly: false, has_id_document: false } },
];

const TOGGLES: { key: keyof AccessProfileInput; label: string; hint: string; business?: boolean }[] = [
  { key: "has_account", label: "Has a bank or mobile money account", hint: "Any account in their own name" },
  { key: "receives_digital_payments", label: "Receives payments digitally", hint: "Wages, sales or transfers" },
  { key: "saves_regularly", label: "Saves regularly", hint: "Any method, at least monthly" },
  { key: "has_id_document", label: "Has an ID document", hint: "Yes or no only; no ID number is collected" },
  { key: "owns_mobile_phone", label: "Owns a mobile phone", hint: "" },
  { key: "uses_internet", label: "Uses the internet", hint: "In the past year" },
  { key: "borrowed_formally", label: "Has borrowed from a formal lender", hint: "Bank, microfinance or mobile loan" },
  { key: "keeps_records", label: "Keeps business records", hint: "Notebook, spreadsheet or app", business: true },
  { key: "is_registered", label: "Business is registered", hint: "With the national registrar", business: true },
];

const BAND_TONE = { Emerging: "bad", Developing: "warn", Ready: "ok" } as const;

export default function AssessPage() {
  const { countAssessment } = useStream();
  const [p, setP] = useState<AccessProfileInput>(BASE);
  const [countries, setCountries] = useState<CountryContext[]>([]);
  const [result, setResult] = useState<AccessAssessment | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [compareKey, setCompareKey] = useState("account");

  useEffect(() => { api.countries().then(setCountries).catch(() => setErr("Could not load country data.")); }, []);

  const run = async (profile = p) => {
    setBusy(true); setErr(null);
    try { setResult(await api.assessAccess(profile)); countAssessment("profile"); }
    catch (e) { setErr(e instanceof Error ? e.message : "Assessment failed"); }
    finally { setBusy(false); }
  };

  const set = <K extends keyof AccessProfileInput>(k: K, v: AccessProfileInput[K]) => setP((x) => ({ ...x, [k]: v }));
  const ctx = result?.country;
  const compareRows = countries
    .flatMap((c) => { const i = c.indicators.find((x) => x.key === compareKey); return i ? [{ name: c.name, iso3: c.iso3, value: i.value, year: i.year }] : []; })
    .sort((a, b) => b.value - a.value);

  return (
    <>
      <PageHeader title="Assess a Profile" lead="Enter a few non-sensitive facts about a person or small business. FinTrust AI shows which readiness factors are in place, alongside country-level context from Global Findex." />
      <div className="mb-5"><Notice>This is not a credit approval. Use synthetic demo profiles only; never enter a real person&apos;s financial details.</Notice></div>

      <div className="grid gap-5 lg:grid-cols-[400px_minmax(0,1fr)]">
        <Card title="Profile">
          <div className="mb-4 flex flex-wrap gap-2">
            {PRESETS.map((x) => (
              <button key={x.label} onClick={() => { setP(x.p); run(x.p); }} className="min-h-9 rounded-full border border-line px-3 text-[13px] hover:border-brand hover:text-brand">{x.label}</button>
            ))}
          </div>
          <div role="radiogroup" aria-label="Profile type" className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-panel-2 p-1">
            {([["individual", "Individual", User], ["business", "Small business", Building2]] as const).map(([k, label, Icon]) => (
              <button key={k} role="radio" aria-checked={p.kind === k} onClick={() => set("kind", k)}
                className={`flex min-h-10 items-center justify-center gap-2 rounded-md text-[14px] font-medium ${p.kind === k ? "bg-panel shadow-sm" : "text-muted"}`}><Icon size={16} aria-hidden />{label}</button>
            ))}
          </div>
          <label className={labelCls} htmlFor="country">Country</label>
          <select id="country" className={`${fieldCls} mb-4`} value={p.country} onChange={(e) => set("country", e.target.value)}>
            {countries.map((c) => <option key={c.iso3} value={c.iso3}>{c.name}</option>)}
          </select>
          {p.kind === "business" && (
            <div className="mb-4 grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls} htmlFor="years">Years operating</label>
                <input id="years" type="number" min={0} max={80} className={fieldCls} value={p.years_operating ?? 0} onChange={(e) => set("years_operating", Math.max(0, Number(e.target.value) || 0))} />
              </div>
              <div>
                <label className={labelCls} htmlFor="emp">Employees</label>
                <select id="emp" className={fieldCls} value={p.employees_band} onChange={(e) => set("employees_band", e.target.value as AccessProfileInput["employees_band"])}>
                  {["1", "2-5", "6-20", "21+"].map((b) => <option key={b}>{b}</option>)}
                </select>
              </div>
            </div>
          )}
          <div className="space-y-2">
            {TOGGLES.filter((t) => !t.business || p.kind === "business").map((t) => (
              <Toggle key={t.key} label={t.label} hint={t.hint || undefined} checked={!!p[t.key]} onChange={(v) => set(t.key, v as never)} />
            ))}
          </div>
          <Button className="mt-4 w-full" onClick={() => run()} disabled={busy}>{busy ? "Assessing…" : "Assess readiness"}</Button>
          {err && <p className="mt-2 text-[13px] text-bad" role="alert">{err}</p>}
        </Card>

        <div className="space-y-5">
          {!result ? (
            <Card><div className="grid min-h-[280px] place-content-center text-center text-muted"><p className="text-[15px]">Choose a preset or fill in the profile, then press <b className="text-ink">Assess readiness</b>.</p></div></Card>
          ) : (
            <>
              <Card title="Access readiness">
                <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
                  <ScoreRing value={result.readiness_score} label="out of 100" tone={BAND_TONE[result.readiness_band]} />
                  <div>
                    <div className="text-[22px] font-semibold">{result.readiness_band}</div>
                    <p className="mt-1 text-[14px] text-muted">Points come only from the self-reported answers. Country context is shown for comparison and does not change the score.</p>
                    {result.next_steps.length > 0 && (
                      <div className="mt-3">
                        <div className="text-[13px] font-semibold">Suggested next steps</div>
                        <ul className="mt-1 list-disc space-y-1 pl-5 text-[14px]">{result.next_steps.map((s) => <li key={s}>{s}</li>)}</ul>
                      </div>
                    )}
                  </div>
                </div>
              </Card>

              <Card title="Readiness factors" aside={<div className="flex flex-wrap gap-1.5"><SourceTag source="self-reported" /><SourceTag source="country context" /><SourceTag source="model-derived" /></div>}>
                <ul className="divide-y divide-line">
                  {result.factors.map((f) => (
                    <li key={f.label} className="flex items-start gap-3 py-2.5">
                      {f.met ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-ok" aria-label="in place" /> : <CircleDashed size={18} className="mt-0.5 shrink-0 text-muted" aria-label="not yet" />}
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[14px] font-medium">{f.label}<SourceTag source={f.source} /></div>
                        <div className="text-[13px] text-muted">{f.note}</div>
                      </div>
                      <span className="tabular whitespace-nowrap text-[13px] font-semibold">{f.points}/{f.max_points}</span>
                    </li>
                  ))}
                </ul>
              </Card>

              {ctx && (
                <Card title={`Country context · ${ctx.name}`} aside={<SourceTag source="country context" />}>
                  <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                    {ctx.indicators.map((i) => (
                      <li key={i.key}>
                        <div className="mb-1 flex justify-between gap-3 text-[13px]"><span>{i.label}</span><span className="tabular font-semibold">{i.value}%</span></div>
                        <Meter value={i.value} label={i.label} />
                        <div className="mt-0.5 text-[11.5px] text-muted">
                          {i.regional_average != null && <>{ctx.region} average {i.regional_average}%</>}
                          {i.year && <>{i.regional_average != null ? " · " : ""}survey {i.year}</>}
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 text-[12px] text-muted">{ctx.source_note}</p>
                </Card>
              )}
            </>
          )}

          <Card title="Compare countries" aside={
            <select aria-label="Indicator" value={compareKey} onChange={(e) => setCompareKey(e.target.value)} className="min-h-9 max-w-[260px] rounded-lg border border-line bg-panel px-2 text-[13px]">
              {countries[0]?.indicators.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}
            </select>
          }>
            <ul className="space-y-2">
              {compareRows.map((r) => (
                <li key={r.iso3} className="grid grid-cols-[120px_minmax(0,1fr)_44px] items-center gap-3 text-[13.5px]">
                  <span className={r.iso3 === p.country ? "font-semibold text-brand" : ""}>{r.name}{r.year && r.year < 2024 ? <span className="text-[11px] font-normal text-muted"> ({r.year})</span> : null}</span>
                  <Meter value={r.value} tone={r.iso3 === p.country ? "brand" : "muted"} label={r.name} />
                  <span className="tabular text-right font-medium">{r.value}%</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[12px] text-muted">World Bank Global Findex database, share of adults aged 15+. Most recent survey per country; a year in brackets marks older data.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
