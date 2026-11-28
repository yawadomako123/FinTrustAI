export function ScoreRing({ value, label, tone = "brand", size = 132 }: { value: number; label: string; tone?: "brand" | "ok" | "warn" | "bad"; size?: number }) {
  const r = 52, c = 2 * Math.PI * r;
  const stroke = { brand: "stroke-brand", ok: "stroke-ok", warn: "stroke-warn", bad: "stroke-bad" }[tone];
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={r} className="fill-none stroke-panel-2" strokeWidth="11" />
        <circle cx="60" cy="60" r={r} className={`fill-none ${stroke} transition-[stroke-dashoffset] duration-700`} strokeWidth="11" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(100, value)) / 100)} />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <div className="tabular text-[34px] font-semibold leading-none">{value}</div>
        <div className="mt-1 text-[12px] text-muted">{label}</div>
      </div>
    </div>
  );
}
