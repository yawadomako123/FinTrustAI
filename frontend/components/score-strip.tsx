"use client";

import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ScoredTransaction } from "@/lib/types";
import { money, pct, typeLabel } from "@/lib/format";

const FILL = { normal: "fill-ok/85", review: "fill-warn", high: "fill-bad" } as const;

// Fraud probability of the most recent transactions, oldest on the left.
export function ScoreStrip({ txs, height = 210 }: { txs: ScoredTransaction[]; height?: number }) {
  const data = [...txs]
    .slice(0, 48)
    .reverse()
    .map((t) => ({
      id: t.id,
      p: t.score.probability,
      band: t.score.risk_band,
      type: t.transaction_type,
      amount: t.amount,
    }));

  if (data.length === 0) {
    return (
      <div
        style={{ height }}
        className="ops-grid grid w-full place-content-center rounded-xl border border-dashed border-line text-[13px] text-muted"
      >
        Waiting for scored transactions…
      </div>
    );
  }

  return (
    <div style={{ height }} className="ops-grid w-full rounded-xl border border-line/70 bg-bg/50 px-2 pt-3 pb-1">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 2, left: -18 }} barCategoryGap={2}>
          <CartesianGrid stroke="rgba(255,255,255,0.05)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="id" hide />
          <YAxis
            domain={[0, 1]}
            ticks={[0, 0.3, 0.7, 1]}
            tickFormatter={(v) => `${v * 100}%`}
            tick={{ fontSize: 11, className: "fill-muted" }}
            axisLine={false}
            tickLine={false}
          />
          <ReferenceLine y={0.7} stroke="var(--bad)" strokeOpacity={0.7} strokeDasharray="4 4" />
          <ReferenceLine y={0.3} stroke="var(--warn)" strokeOpacity={0.7} strokeDasharray="4 4" />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as (typeof data)[number];
              return (
                <div className="rounded-xl border border-line bg-panel/95 px-3 py-2 text-[12px] shadow-xl backdrop-blur-md">
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-mono font-semibold text-ink">{d.id}</span>
                    <span
                      className={`font-semibold ${
                        d.band === "high" ? "text-bad" : d.band === "review" ? "text-warn" : "text-ok"
                      }`}
                    >
                      {pct(d.p, 1)}
                    </span>
                  </div>
                  <div className="mt-1 text-muted">
                    {typeLabel(d.type)} · <span className="tabular text-ink">{money(d.amount)}</span>
                  </div>
                </div>
              );
            }}
          />
          <Bar dataKey="p" radius={[4, 4, 0, 0]} minPointSize={3} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.id} className={FILL[d.band]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
