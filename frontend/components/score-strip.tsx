"use client";

import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ScoredTransaction } from "@/lib/types";
import { pct, typeLabel } from "@/lib/format";

const FILL = { normal: "fill-ok", review: "fill-warn", high: "fill-bad" } as const;

// Fraud probability of the most recent transactions, oldest on the left.
export function ScoreStrip({ txs, height = 180, thresholds = { review: 0.3, high: 0.7 } }: { txs: ScoredTransaction[]; height?: number; thresholds?: { review: number; high: number } }) {
  const data = [...txs].slice(0, 48).reverse().map((t) => ({ id: t.id, p: t.score.probability, band: t.score.risk_band, type: t.transaction_type }));
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 6, right: 4, bottom: 0, left: -18 }} barCategoryGap={2}>
          <XAxis dataKey="id" hide />
          <YAxis domain={[0, 1]} ticks={[0, thresholds.review, thresholds.high, 1]} tickFormatter={(v) => `${Math.round(v * 100)}%`} tick={{ fontSize: 11, className: "fill-muted" }} axisLine={false} tickLine={false} />
          <ReferenceLine y={thresholds.high} className="stroke-bad" strokeDasharray="3 3" />
          <ReferenceLine y={thresholds.review} className="stroke-warn" strokeDasharray="3 3" />
          <Tooltip
            cursor={{ className: "fill-panel-2" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as (typeof data)[number];
              return (
                <div className="rounded-md border border-line bg-panel px-2.5 py-1.5 text-[12px] shadow-sm">
                  <div className="font-semibold">{d.id}</div>
                  <div className="text-muted">{typeLabel(d.type)} · {pct(d.p, 1)} fraud probability</div>
                </div>
              );
            }}
          />
          <Bar dataKey="p" radius={[3, 3, 0, 0]} minPointSize={3} isAnimationActive={false}>
            {data.map((d) => <Cell key={d.id} className={FILL[d.band]} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
