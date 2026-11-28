"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import type { EfficiencyAssessment, EfficiencyInput } from "@/lib/types";
import { UPGRADE_OPTIONS, WASTE_OPTIONS } from "@/lib/mock/assess";
import { useStream } from "@/components/stream-provider";
import { ScoreRing } from "@/components/score-ring";
import { Button, Card, Meter, Notice, PageHeader, fieldCls, labelCls } from "@/components/ui";

const START: EfficiencyInput = {
  business_name: "Ama's Cold Store", sector: "Food & cold storage", energy_cost_band: "15-30%", energy_source: "grid+generator",
  water_use: "medium", tracks_resources: "sometimes", waste_practices: ["Separates waste"], upgrades: ["LED lighting"],
};

const SECTORS = ["Food & cold storage", "Retail shop", "Tailoring & fashion", "Agro-processing", "Hair & beauty", "Restaurant & catering", "Workshop & repairs", "Other"];

const Q = <T extends string>({ id, label, value, options, onChange }: { id: string; label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) => (
  <fieldset>
    <legend className={labelCls}>{label}</legend>
    <div className="grid grid-cols-2 gap-1.5">
      {options.map(([v, l]) => (
        <label key={v} className={`flex min-h-10 cursor-pointer items-center rounded-lg border px-3 text-[13.5px] ${value === v ? "border-brand bg-brand-soft font-medium text-ink" : "border-line hover:bg-panel-2"}`}>
          <input type="radio" name={id} className="sr-only" checked={value === v} onChange={() => onChange(v)} />{l}
        </label>
      ))}
    </div>
  </fieldset>
);

const tone = (n: number) => (n >= 70 ? "ok" : n >= 45 ? "warn" : "bad") as "ok" | "warn" | "bad";

export default function BusinessPage() {
  const { countAssessment } = useStream();
  const [i, setI] = useState<EfficiencyInput>(START);
  const [res, setRes] = useState<EfficiencyAssessment | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof EfficiencyInput>(k: K, v: EfficiencyInput[K]) => setI((x) => ({ ...x, [k]: v }));
  const flip = (k: "waste_practices" | "upgrades", v: string) => set(k, i[k].includes(v) ? i[k].filter((x) => x !== v) : [...i[k], v]);

  const run = async () => {
    setBusy(true); setErr(null);
    try { setRes(await api.assessEfficiency(i)); countAssessment("business"); }
    catch (e) { setErr(e instanceof Error ? e.message : "Assessment failed"); }
    finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Business Efficiency" lead="A resource-efficiency readiness profile for small businesses: how they use energy, water and materials today, and which practical improvements finance could support." />
      <div className="mb-5"><Notice>Everything here is <b>reported by the business</b>, not measured or verified. Treat the result as a conversation starter, not an environmental rating.</Notice></div>

      <div className="grid gap-5 lg:grid-cols-[420px_minmax(0,1fr)]">
        <Card title="Business practices">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls} htmlFor="bn">Business name</label>
                <input id="bn" className={fieldCls} value={i.business_name} maxLength={60} onChange={(e) => set("business_name", e.target.value)} />
              </div>
              <div>
                <label className={labelCls} htmlFor="sector">Main activity</label>
                <select id="sector" className={fieldCls} value={i.sector} onChange={(e) => set("sector", e.target.value)}>{SECTORS.map((s) => <option key={s}>{s}</option>)}</select>
              </div>
            </div>
            <Q id="ecb" label="Energy as a share of monthly costs" value={i.energy_cost_band} onChange={(v) => set("energy_cost_band", v)}
              options={[["<5%", "Under 5%"], ["5-15%", "5–15%"], ["15-30%", "15–30%"], [">30%", "Over 30%"]]} />
            <Q id="es" label="Main power source" value={i.energy_source} onChange={(v) => set("energy_source", v)}
              options={[["grid", "Grid only"], ["grid+generator", "Grid + generator"], ["generator", "Mainly generator"], ["solar-mix", "Solar + grid/battery"]]} />
            <Q id="wu" label="Water use" value={i.water_use} onChange={(v) => set("water_use", v)}
              options={[["not relevant", "Not relevant"], ["low", "Low"], ["medium", "Medium"], ["high", "High"]]} />
            <Q id="tr" label="Tracks energy or water use" value={i.tracks_resources} onChange={(v) => set("tracks_resources", v)}
              options={[["no", "No"], ["sometimes", "Sometimes"], ["monthly", "Every month"]]} />
            {([["waste_practices", "Waste practices", WASTE_OPTIONS], ["upgrades", "Efficiency improvements made", UPGRADE_OPTIONS]] as const).map(([k, label, opts]) => (
              <fieldset key={k}>
                <legend className={labelCls}>{label}</legend>
                <div className="flex flex-wrap gap-1.5">
                  {opts.map((o) => {
                    const on = i[k].includes(o);
                    return (
                      <label key={o} className={`flex min-h-9 cursor-pointer items-center rounded-full border px-3 text-[13px] ${on ? "border-brand bg-brand-soft font-medium" : "border-line hover:bg-panel-2"}`}>
                        <input type="checkbox" className="sr-only" checked={on} onChange={() => flip(k, o)} />{on ? "✓ " : ""}{o}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>
          <Button className="mt-5 w-full" onClick={run} disabled={busy}>{busy ? "Building profile…" : "Build readiness profile"}</Button>
          {err && <p className="mt-2 text-[13px] text-bad" role="alert">{err}</p>}
        </Card>

        <div className="space-y-5">
          {!res ? (
            <Card><div className="grid min-h-[280px] place-content-center text-center text-[15px] text-muted">Answer the questions, then press <b className="text-ink">Build readiness profile</b>.</div></Card>
          ) : (
            <>
              <Card title={i.business_name ? `${i.business_name} · ${i.sector}` : i.sector} aside={<span className="rounded bg-info-soft px-1.5 py-0.5 text-[11px] font-medium text-info">reported, not verified</span>}>
                <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
                  <ScoreRing value={res.overall} label="readiness" tone={tone(res.overall)} />
                  <div className="flex-1">
                    <div className="text-[22px] font-semibold">{res.band}</div>
                    <ul className="mt-3 space-y-3">
                      {res.pillars.map((p) => (
                        <li key={p.key}>
                          <div className="mb-1 flex justify-between text-[13.5px]"><span className="font-medium">{p.label}</span><span className="tabular font-semibold">{p.score}</span></div>
                          <Meter value={p.score} tone={tone(p.score)} label={p.label} />
                          <div className="mt-0.5 text-[12px] text-muted">{p.drivers.join(" · ")}</div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </Card>
              <Card title="Recommended improvements">
                {res.recommendations.length === 0 ? <p className="text-[14px] text-muted">No gaps found in the reported practices.</p> : (
                  <ol className="space-y-3">
                    {res.recommendations.map((r, n) => (
                      <li key={r.title} className="flex gap-3">
                        <span className="tabular grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand">{n + 1}</span>
                        <div className="flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-[14.5px] font-medium">{r.title}<span className="rounded border border-line px-1.5 text-[11px] text-muted">{r.effort} effort</span></div>
                          <div className="text-[13.5px] text-muted">{r.why}</div>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
                <p className="mt-4 text-[12px] text-muted">{res.disclaimer}</p>
              </Card>
            </>
          )}
        </div>
      </div>
    </>
  );
}
