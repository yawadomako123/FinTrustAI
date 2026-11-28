import type { ReactNode } from "react";
import type { RiskBand, SourceType } from "@/lib/types";
import { AlertTriangle, Info } from "lucide-react";

export function PageHeader({
  title,
  lead,
  actions,
  eyebrow,
}: {
  title: string;
  lead?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line/80 pb-5">
      <div className="max-w-3xl">
        {eyebrow && <div className="mb-2 flex flex-wrap items-center gap-2">{eyebrow}</div>}
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-ink sm:text-[32px]">
          {title}
        </h1>
        {lead && <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{lead}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </header>
  );
}

export function Card({
  title,
  description,
  aside,
  children,
  className = "",
}: {
  title?: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`bento-shadow relative rounded-2xl border border-line bg-panel/90 p-5 backdrop-blur-sm ${className}`}
    >
      {(title || aside || description) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-[15px] font-semibold tracking-tight text-ink">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
          </div>
          {aside && <div className="shrink-0">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

const STAT_TONE = {
  ink: { value: "text-ink", glow: "from-white/[0.03]", badge: "bg-panel-2 text-muted border-line" },
  bad: { value: "text-bad", glow: "from-bad/[0.08]", badge: "bg-bad-soft text-bad border-bad/25" },
  warn: { value: "text-warn", glow: "from-warn/[0.08]", badge: "bg-warn-soft text-warn border-warn/25" },
  ok: { value: "text-ok", glow: "from-ok/[0.08]", badge: "bg-ok-soft text-ok border-ok/25" },
  brand: { value: "text-brand", glow: "from-brand/[0.09]", badge: "bg-brand-soft text-brand border-brand/25" },
} as const;

export function Stat({
  label,
  value,
  sub,
  tone = "ink",
  icon,
  badge,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "ink" | "bad" | "warn" | "ok" | "brand";
  icon?: ReactNode;
  badge?: ReactNode;
}) {
  const t = STAT_TONE[tone];
  return (
    <div
      className={`bento-shadow relative overflow-hidden rounded-2xl border border-line bg-gradient-to-br ${t.glow} via-panel to-panel p-4 transition-colors hover:border-line/90`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-medium text-muted">{label}</span>
        {icon && <span className="text-muted/80">{icon}</span>}
        {!icon && badge && (
          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${t.badge}`}>{badge}</span>
        )}
      </div>
      <div className={`tabular mt-2.5 text-[30px] font-semibold leading-none tracking-tight ${t.value}`}>
        {value}
      </div>
      {sub && <div className="mt-2.5 text-[12.5px] text-muted">{sub}</div>}
    </div>
  );
}

const RISK: Record<RiskBand, { label: string; cls: string; dot: string }> = {
  normal: {
    label: "Normal",
    cls: "bg-ok-soft text-ok ring-1 ring-inset ring-ok/25",
    dot: "bg-ok",
  },
  review: {
    label: "Review",
    cls: "bg-warn-soft text-warn ring-1 ring-inset ring-warn/30",
    dot: "bg-warn",
  },
  high: {
    label: "High risk",
    cls: "bg-bad-soft text-bad ring-1 ring-inset ring-bad/30",
    dot: "bg-bad",
  },
};

export function RiskBadge({ band }: { band: RiskBand }) {
  const r = RISK[band];
<<<<<<< HEAD
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${r.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${r.dot}`} aria-hidden />
      {r.label}
    </span>
  );
=======
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${r.cls}`}>{r.label}</span>;
>>>>>>> 424dd416c6d5d00bc08831671fb1344826f3eace
}

const SRC: Record<SourceType, string> = {
  "self-reported": "bg-info-soft text-info ring-1 ring-inset ring-info/25",
  "country context": "bg-panel-2 text-muted border border-line",
  "model-derived": "bg-brand-soft text-brand ring-1 ring-inset ring-brand/25",
};

export function SourceTag({ source }: { source: SourceType }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium ${SRC[source]}`}>
      {source}
    </span>
  );
}

export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  const cls =
    tone === "warn"
      ? "border-warn/35 bg-warn-soft/70 text-ink"
      : "border-line bg-panel-2/80 text-muted";
  const Icon = tone === "warn" ? AlertTriangle : Info;
  return (
    <div className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[13px] leading-relaxed ${cls}`}>
      <Icon size={16} className={`mt-0.5 shrink-0 ${tone === "warn" ? "text-warn" : "text-info"}`} aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function Meter({
  value,
  max = 100,
  tone = "brand",
  label,
}: {
  value: number;
  max?: number;
  tone?: "brand" | "ok" | "warn" | "bad" | "muted";
  label?: string;
}) {
  const bg = { brand: "bg-brand", ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", muted: "bg-muted" }[tone];
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-panel-2 ring-1 ring-inset ring-white/[0.04]"
      role="meter"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-label={label}
    >
      <div
        className={`h-full rounded-full ${bg} transition-[width] duration-500`}
        style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }}
      />
    </div>
  );
}

export function Button({
  children,
  variant = "primary",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" | "outline" }) {
  const cls = {
    primary:
      "bg-brand text-[#041d15] font-semibold shadow-[0_0_20px_-6px_var(--brand)] hover:brightness-110",
    outline:
      "border border-line bg-panel-2/80 text-ink hover:border-white/20 hover:bg-panel-2",
    ghost: "text-muted hover:bg-panel-2 hover:text-ink",
    danger:
      "bg-bad text-white font-semibold shadow-[0_0_20px_-6px_var(--bad)] hover:brightness-110",
  }[variant];
  return (
    <button
      {...rest}
      className={`inline-flex min-h-9 cursor-pointer items-center justify-center gap-2 rounded-lg px-3.5 text-[13.5px] font-medium transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 ${cls} ${rest.className ?? ""}`}
    >
      {children}
    </button>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-line bg-panel-2/50 px-3.5 py-3 transition hover:border-white/15 hover:bg-panel-2">
      <span>
        <span className="block text-[13.5px] font-medium text-ink">{label}</span>
        {hint && <span className="block text-[12px] text-muted">{hint}</span>}
      </span>
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden
        className="relative mt-0.5 h-6 w-10 shrink-0 rounded-full bg-line transition peer-checked:bg-brand peer-focus-visible:ring-2 peer-focus-visible:ring-brand after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-4"
      />
    </label>
  );
}

export const fieldCls =
  "min-h-10 w-full rounded-lg border border-line bg-panel-2/80 px-3 text-[14px] text-ink placeholder:text-muted/60 transition focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";
export const labelCls = "mb-1.5 block text-[12.5px] font-medium text-muted";
