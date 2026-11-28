"""Model metrics for the Model Performance screen.

Serves backend/models/metrics.json (written by ml/src/evaluate.py) when it exists,
with status "trained". Until then, PLACEHOLDER numbers with status "placeholder",
which makes the UI show a "do not quote" banner.
"""
from __future__ import annotations

import json
from pathlib import Path

METRICS_FILE = Path(__file__).resolve().parents[2] / "models" / "metrics.json"

N, P = 100_000, 130  # illustrative test-set size and fraud count


def _placeholder() -> dict:
    curve = []
    for i in range(1, 20):
        t = round(i * 0.05, 2)
        recall = max(0.05, 1 - (t ** 2.4) * 0.75 - t * 0.08)
        tp = round(P * recall)
        fp = round(2400 * (1 - t) ** 3.2 + 4)
        curve.append({"threshold": t, "recall": tp / P, "precision": tp / (tp + fp), "alerts": tp + fp, "fp": fp})
    chosen = next(p for p in curve if p["threshold"] == 0.6)
    tp = round(chosen["recall"] * P)
    fp = chosen["fp"]
    f1 = 2 * chosen["precision"] * chosen["recall"] / (chosen["precision"] + chosen["recall"])
    return {
        "status": "placeholder",
        "model_version": "not-trained-yet",
        "dataset": {
            "name": "PaySim (synthetic mobile-money transactions)", "rows": N, "fraud_rate": P / N,
            "split": "Time-aware split on step: train → validation → test",
            "note": "Numbers on this screen are placeholders until the model is trained.",
        },
        "threshold": 0.6,
        "test": {
            "precision": chosen["precision"], "recall": chosen["recall"], "f1": f1, "pr_auc": 0.86,
            "fpr": fp / (N - P), "alerts": chosen["alerts"], "confusion": {"tp": tp, "fp": fp, "fn": P - tp, "tn": N - P - fp},
        },
        "comparison": [
            {"name": "Dummy (always 'not fraud')", "precision": 0, "recall": 0, "f1": 0, "pr_auc": P / N},
            {"name": "Logistic Regression (class-weighted)", "precision": 0.21, "recall": 0.81, "f1": 0.33, "pr_auc": 0.52},
            {"name": "Random Forest", "precision": 0.33, "recall": 0.69, "f1": 0.45, "pr_auc": 0.78},
            {"name": "XGBoost (class-weighted)", "precision": round(chosen["precision"], 2), "recall": round(chosen["recall"], 2), "f1": round(f1, 2), "pr_auc": 0.86},
        ],
        "threshold_curve": curve,
        "limitations": [
            "PaySim is synthetic. Good results here do not prove the model works on a real institution's data.",
            "Fraud is rare, so accuracy is misleading; we report precision, recall and PR-AUC instead.",
            "The threshold is chosen on validation data and evaluated once on the held-out test set.",
            "Patterns change over time. A deployed model needs monitoring and regular retraining.",
            "Flags are recommendations for a human reviewer. Nothing is blocked automatically.",
        ],
    }


def get_metrics() -> dict:
    if METRICS_FILE.exists():
        data = json.loads(METRICS_FILE.read_text(encoding="utf-8"))
        data["status"] = "trained"
        return data
    return _placeholder()
