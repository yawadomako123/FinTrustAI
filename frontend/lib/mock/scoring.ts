import type { FraudScore, ScoreReason, TransactionInput } from "../types";

// Transparent placeholder scorer that mimics patterns known in PaySim-style
// fraud (account-emptying TRANSFER / CASH_OUT). Replaced by the trained model
// once the backend serves /api/fraud/score.
export const DEMO_MODEL_VERSION = "demo-rules-0.1 (placeholder)";

const NAME: Record<string, string> = { PAYMENT: "Payment", TRANSFER: "Transfer", CASH_OUT: "Cash-out", CASH_IN: "Cash-in", DEBIT: "Debit" };

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export function scoreTransaction(t: TransactionInput): FraudScore {
  const parts: { feature: string; label: string; z: number }[] = [];
  const risky = t.transaction_type === "TRANSFER" || t.transaction_type === "CASH_OUT";

  parts.push(
    risky
      ? { feature: "transaction_type", label: `${NAME[t.transaction_type]} is the type most often used to move stolen funds`, z: 1.6 }
      : { feature: "transaction_type", label: `${NAME[t.transaction_type]} transactions are rarely fraudulent`, z: -2.2 },
  );

  const emptied = t.old_balance_origin > 0 && t.new_balance_origin <= 0.5 && t.amount >= t.old_balance_origin * 0.98;
  if (emptied) parts.push({ feature: "origin_emptied", label: "Sender's account was emptied in a single transaction", z: 2.6 });

  const destUnchanged = t.old_balance_destination === 0 && t.new_balance_destination === 0 && risky;
  if (destUnchanged) parts.push({ feature: "destination_balance", label: "Receiving account shows no balance change (possible mule or pass-through account)", z: 1.4 });

  const origError = Math.abs(t.old_balance_origin - t.amount - t.new_balance_origin);
  if (t.transaction_type !== "CASH_IN" && origError > 1 && t.old_balance_origin > 0)
    parts.push({ feature: "balance_mismatch", label: "Sender's balances don't add up after the transfer", z: 0.8 });

  if (t.amount > 1_000_000) parts.push({ feature: "amount", label: "Very large amount compared with typical transactions", z: 1.5 });
  else if (t.amount > 200_000) parts.push({ feature: "amount", label: "Amount is higher than most transactions", z: 0.8 });
  else parts.push({ feature: "amount", label: "Amount is within the usual range", z: -0.4 });

  const hour = t.step % 24;
  if (hour <= 5) parts.push({ feature: "step", label: "Sent between midnight and 6 a.m.", z: 0.5 });

  const z = -3.6 + parts.reduce((s, p) => s + p.z, 0);
  const probability = Math.min(0.995, Math.max(0.001, sigmoid(z)));
  const risk_band = probability >= 0.7 ? "high" : probability >= 0.3 ? "review" : "normal";

  const total = parts.reduce((s, p) => s + Math.abs(p.z), 0) || 1;
  const reasons: ScoreReason[] = parts
    .map((p) => ({ feature: p.feature, label: p.label, direction: (p.z >= 0 ? "raises" : "lowers") as ScoreReason["direction"], weight: Math.abs(p.z) / total }))
    .sort((a, b) => b.weight - a.weight);

  const checklist: string[] = [];
  if (emptied) checklist.push("Contact the sender on a known phone number to confirm they made this payment.");
  if (destUnchanged) checklist.push("Check the receiving account's age, recent inbound transfers and KYC status.");
  if (risky) checklist.push("Look for other transfers to the same receiver in the last 24 hours.");
  if (t.amount > 200_000) checklist.push("Compare the amount with the sender's usual transaction size.");
  if (hour <= 5) checklist.push("Check for a recent password reset, SIM swap or new device login.");
  if (!checklist.length) checklist.push("No action needed; spot-check only.");

  return {
    probability,
    risk_band,
    recommended_action: risk_band === "high" ? "hold" : risk_band === "review" ? "review" : "allow",
    reasons,
    reviewer_checklist: checklist,
    model_version: DEMO_MODEL_VERSION,
    scored_at: new Date().toISOString(),
  };
}
