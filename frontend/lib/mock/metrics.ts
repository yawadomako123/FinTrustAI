import type { ModelMetrics, ThresholdPoint } from "../types";

// PLACEHOLDER metrics so the Model Performance screen can be built before
// training. status: "placeholder" makes the UI show a clear banner. The real
// values come from ml/reports/metrics.json via GET /api/model/metrics.
const N = 100_000; // illustrative test-set size
const P = 130; // illustrative fraud cases in it

function curve(): ThresholdPoint[] {
  const pts: ThresholdPoint[] = [];
  for (let t = 0.05; t <= 0.951; t += 0.05) {
    const recall = Math.max(0.05, 1 - Math.pow(t, 2.4) * 0.75 - t * 0.08);
    const tp = Math.round(P * recall);
    const fp = Math.round(2400 * Math.pow(1 - t, 3.2) + 4);
    pts.push({ threshold: +t.toFixed(2), recall: tp / P, precision: tp / (tp + fp), alerts: tp + fp, fp });
  }
  return pts;
}

const threshold_curve = curve();
const chosen = threshold_curve.find((p) => p.threshold === 0.6)!;
const tp = Math.round(chosen.recall * P);
const fp = chosen.fp;
const fn = P - tp;
const tn = N - P - fp;
const f1 = (2 * chosen.precision * chosen.recall) / (chosen.precision + chosen.recall);

export const PLACEHOLDER_METRICS: ModelMetrics = {
  status: "placeholder",
  model_version: "not-trained-yet",
  dataset: {
    name: "PaySim (synthetic mobile-money transactions)",
    rows: N,
    fraud_rate: P / N,
    split: "Time-aware split on step: train → validation → test",
    note: "Numbers on this screen are placeholders until the model is trained.",
  },
  threshold: 0.6,
  test: { precision: chosen.precision, recall: chosen.recall, f1, pr_auc: 0.86, fpr: fp / (N - P), alerts: chosen.alerts, confusion: { tp, fp, fn, tn } },
  comparison: [
    { name: "Dummy (always 'not fraud')", precision: 0, recall: 0, f1: 0, pr_auc: P / N },
    { name: "Logistic Regression (class-weighted)", precision: 0.21, recall: 0.81, f1: 0.33, pr_auc: 0.52 },
    { name: "Random Forest", precision: 0.33, recall: 0.69, f1: 0.45, pr_auc: 0.78 },
    { name: "XGBoost (class-weighted)", precision: +chosen.precision.toFixed(2), recall: +chosen.recall.toFixed(2), f1: +f1.toFixed(2), pr_auc: 0.86 },
  ],
  threshold_curve,
  limitations: [
    "PaySim is synthetic. Good results here do not prove the model works on a real institution's data.",
    "Fraud is rare, so accuracy is misleading; we report precision, recall and PR-AUC instead.",
    "The threshold is chosen on validation data and evaluated once on the held-out test set.",
    "Patterns change over time. A deployed model needs monitoring and regular retraining.",
    "Flags are recommendations for a human reviewer. Nothing is blocked automatically.",
  ],
};
