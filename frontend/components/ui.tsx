import type { ReactNode } from "react";
import type { RiskBand, SourceType } from "@/lib/types";
import { AlertTriangle, Info } from "lucide-react";

export function PageHeader({ title, lead, actions }: { title: string; lead?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-3xl">
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight sm:text-[34px]">{title}</h1>
        {lead && <p className="mt-2 text-[15px] text-muted">{lead}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Card({ title, aside, children, className = "" }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-line bg-panel p-5 ${className}`}>
      {(title || aside) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          {title && <h2 className="text-[15px] font-semibold">{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone = "ink" }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "ink" | "bad" | "warn" | "ok" | "brand" }) {
  const color = { ink: "text-ink", bad: "text-bad", warn: "text-warn", ok: "text-ok", brand: "text-brand" }[tone];
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <div className="text-[13px] text-muted">{label}</div>
      <div className={`tabular mt-1 text-[30px] font-semibold leading-none ${color}`}>{value}</div>
      {sub && <div className="mt-2 text-[13px] text-muted">{sub}</div>}
    </div>
  );
}

const RISK: Record<RiskBand, { label: string; cls: string }> = {
  normal: { label: "Normal", cls: "bg-ok-soft text-ok" },
  review: { label: "Review", cls: "bg-warn-soft text-warn" },
  high: { label: "High risk", cls: "bg-bad-soft text-bad" },
};

export function RiskBadge({ band }: { band: RiskBand }) {
  const r = RISK[band];
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${r.cls}`}>{r.label}</span>;
}

const SRC: Record<SourceType, string> = {
  "self-reported": "bg-info-soft text-info",
  "country context": "bg-panel-2 text-muted border border-line",
  "model-derived": "bg-brand-soft text-brand",
};

export function SourceTag({ source }: { source: SourceType }) {
  return <span className={`inline-flex whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium ${SRC[source]}`}>{source}</span>;
}

export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  const cls = tone === "warn" ? "border-warn/40 bg-warn-soft text-ink" : "border-line bg-panel-2 text-muted";
  const Icon = tone === "warn" ? AlertTriangle : Info;
  return (
    <div className={`flex gap-2.5 rounded-lg border px-3.5 py-2.5 text-[13.5px] ${cls}`}>
      <Icon size={16} className={`mt-0.5 shrink-0 ${tone === "warn" ? "text-warn" : "text-muted"}`} aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function Meter({ value, max = 100, tone = "brand", label }: { value: number; max?: number; tone?: "brand" | "ok" | "warn" | "bad" | "muted"; label?: string }) {
  const bg = { brand: "bg-brand", ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", muted: "bg-muted" }[tone];
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-panel-2" role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label}>
      <div className={`h-full rounded-full ${bg} transition-[width] duration-500`} style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }} />
    </div>
  );
}

export function Button({ children, variant = "primary", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" | "outline" }) {
  const cls = {
    primary: "bg-brand text-white hover:opacity-90 dark:text-[#06251e]",
    outline: "border border-line bg-panel text-ink hover:bg-panel-2",
    ghost: "text-muted hover:bg-panel-2 hover:text-ink",
    danger: "bg-bad text-white hover:opacity-90 dark:text-[#2a0a0a]",
  }[variant];
  return (
    <button {...rest} className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3.5 text-[14px] font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${cls} ${rest.className ?? ""}`}>
      {children}
    </button>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-line bg-panel px-3.5 py-3 hover:bg-panel-2">
      <span>
        <span className="block text-[14px] font-medium">{label}</span>
        {hint && <span className="block text-[12.5px] text-muted">{hint}</span>}
      </span>
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className="relative mt-0.5 h-6 w-10 shrink-0 rounded-full bg-line transition peer-checked:bg-brand peer-focus-visible:ring-2 peer-focus-visible:ring-brand after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-4" />
    </label>
  );
}

export const fieldCls = "min-h-11 w-full rounded-lg border border-line bg-panel px-3 text-[15px] text-ink";
export const labelCls = "mb-1.5 block text-[13px] font-medium text-muted";
