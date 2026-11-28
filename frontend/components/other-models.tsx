"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { pct } from "@/lib/format";
import type { OtherModels } from "@/lib/types";
import { Card } from "./ui";

const FEATURE_LABEL: Record<string, string> = {
  pair_prior: "Has the sender paid this recipient before",
  log_secs_since_s_prev_out: "Time since the sender's previous transfer",
  log_secs_since_s_last_in: "Time since money last arrived (pass-through)",
  s_out_prior: "Sender's earlier outgoing transfers",
  s_in_prior: "Sender's earlier incoming transfers",
  s_distinct_receivers: "How many different people the sender has paid",
  r_distinct_senders: "How many different people paid the recipient",
  r_in_prior: "Recipient's earlier incoming transfers",
  amount_vs_sender_mean: "Amount compared with the sender's usual",
  hour: "Hour of day",
};

// Network (IBM AML) model + the separate benchmark datasets. Each was trained and tested
// on its own data; none is mixed with PaySim.
export function OtherModelsSection() {
  const [d, setD] = useState<OtherModels | null>(null);
  useEffect(() => { api.otherModels().then(setD).catch(() => setD({ network: null, benchmarks: null })); }, []);
  if (!d || (!d.network && !d.benchmarks)) return null;
  const n = d.network;

  return (
    <div className="mt-5 grid gap-5 lg:grid-cols-2">
      {n && (
        <Card title="Network model · money laundering (IBM AML)" aside={<span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${n.loaded_in_api ? "bg-ok-soft text-ok" : "bg-panel-2 text-muted"}`}>{n.loaded_in_api ? "live in engine" : "not loaded"}</span>}>
          <p className="-mt-2 mb-3 text-[13px] text-muted">
            Learns how illicit money moves between accounts. Trained on {n.data.rows.toLocaleString()} transactions across {n.data.accounts.toLocaleString()} accounts;
            tested on the final {n.test_rows.toLocaleString()} it never saw ({pct(n.test_laundering_rate, 2)} laundering).
          </p>
          <div className="grid grid-cols-4 gap-2 text-center">
            {[["Precision", pct(n.test.precision, 0)], ["Recall", pct(n.test.recall, 0)], ["PR-AUC", n.test.pr_auc.toFixed(2)], ["× random", `${Math.round(n.test.pr_auc / n.test_laundering_rate)}×`]].map(([l, v]) => (
              <div key={l} className="rounded-lg bg-panel-2 px-2 py-2.5"><div className="tabular text-[19px] font-semibold">{v}</div><div className="text-[11.5px] text-muted">{l}</div></div>
            ))}
          </div>
          <p className="mt-2 text-[12.5px] text-muted">Caught {n.test.confusion.tp.toLocaleString()} of {(n.test.confusion.tp + n.test.confusion.fn).toLocaleString()} laundering transfers, with {n.test.confusion.fp.toLocaleString()} false alarms among {(n.test.confusion.fp + n.test.confusion.tn).toLocaleString()} genuine ones.</p>
          <div className="mt-3 text-[13px] font-semibold">What it learned to look at</div>
          <ul className="mt-1 space-y-1 text-[13px]">
            {n.top_features.slice(0, 4).map(([k, v]) => (
              <li key={k} className="flex items-center gap-2"><div className="h-1.5 w-16 rounded-full bg-panel-2"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, v * 400)}%` }} /></div>{FEATURE_LABEL[k] ?? k}</li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-muted">IBM AML is synthetic. The engine only uses this model when there is account history to read; on brand-new accounts it stays silent rather than guess.</p>
        </Card>
      )}
      {d.benchmarks && (
        <Card title="Same approach on other datasets" aside={<span className="text-[12px] text-muted">Each trained & tested separately</span>}>
          <div className="overflow-x-auto">
            <table className="tabular w-full min-w-[420px] text-[13.5px]">
              <thead><tr className="border-b border-line text-left text-[12px] text-muted"><th className="py-2 font-medium">Dataset</th><th className="py-2 pl-3 text-right font-medium">Precision</th><th className="py-2 pl-3 text-right font-medium">Recall</th><th className="py-2 pl-3 text-right font-medium">PR-AUC</th></tr></thead>
              <tbody>
                {Object.entries(d.benchmarks).map(([k, b]) => (
                  <tr key={k} className="border-b border-line last:border-0 align-top">
                    <td className="py-2.5 pr-3"><div className="font-medium">{k === "creditcard" ? "Credit card (real)" : k === "banksim" ? "BankSim" : k === "ieee" ? "IEEE-CIS" : k}</div><div className="text-[12px] text-muted">{b.description}. {b.rows.toLocaleString()} rows; {b.selected}.</div></td>
                    <td className="text-right">{pct(b.test.precision, 0)}</td><td className="text-right">{pct(b.test.recall, 0)}</td><td className="text-right">{b.test.pr_auc.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[12.5px] text-muted">The real credit-card data is the most realistic test: it is harder than synthetic PaySim, which is why its scores are lower.</p>
        </Card>
      )}
    </div>
  );
}
