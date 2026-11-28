"""Train the fraud model that the API serves, on PaySim.

    python ml/src/train_paysim.py                       # full run
    python ml/src/train_paysim.py --neg-ratio 0.1       # faster: keep 10% of normal rows in TRAINING only
    python ml/src/train_paysim.py --models xgboost      # only XGBoost (+ dummy baseline)

Reads  ml/data/raw/PS_20174392719_1491204439457_log.csv (or any paysim*.csv / PS_*.csv there)
Writes backend/models/model.joblib, model_meta.json, metrics.json and ml/reports/paysim_report.json.
Restart the API afterwards; it loads the new model automatically.
"""
from __future__ import annotations

import argparse
import sys
from datetime import date
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))
from app.services.features import FEATURES, build_features  # noqa: E402  (same features as the API)

from common import (BACKEND_MODELS, RAW, REPORTS, at_threshold, choose_threshold, comparison_rows,  # noqa: E402
                    downsample_negatives, log, proba, threshold_curve, time_split, train_and_compare, write_json)

REQUIRED = ["step", "type", "amount", "oldbalanceOrg", "newbalanceOrig", "oldbalanceDest", "newbalanceDest", "isFraud"]


def find_file(explicit: str | None) -> Path:
    if explicit:
        return Path(explicit)
    hits = sorted(RAW.glob("PS_*.csv")) + sorted(RAW.glob("*paysim*.csv"))
    if not hits:
        sys.exit(f"PaySim CSV not found in {RAW}. Download it from https://www.kaggle.com/datasets/ealaxi/paysim1 and unzip it there.")
    return hits[0]


def inspect(df: pd.DataFrame) -> dict:
    """Data checks the plan asks for, recorded in the report."""
    summary = {
        "rows": int(len(df)),
        "fraud_rows": int(df["isFraud"].sum()),
        "fraud_rate": float(df["isFraud"].mean()),
        "missing_values": int(df[REQUIRED].isna().sum().sum()),
        "duplicate_rows": int(df.duplicated().sum()),
        "steps": [int(df["step"].min()), int(df["step"].max())],
        "fraud_by_type": {k: int(v) for k, v in df.groupby("type")["isFraud"].sum().items()},
    }
    log(f"Rows {summary['rows']:,} | fraud {summary['fraud_rows']:,} ({summary['fraud_rate']:.4%}) | "
        f"missing {summary['missing_values']} | duplicates {summary['duplicate_rows']}")
    log(f"Fraud by type: {summary['fraud_by_type']}")
    return summary


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--file")
    ap.add_argument("--neg-ratio", type=float, default=None, help="Share of normal rows kept in TRAINING (e.g. 0.1). Val/test untouched.")
    ap.add_argument("--models", nargs="*", help="Subset to train, e.g. xgboost forest logistic")
    ap.add_argument("--min-precision", type=float, default=0.3, help="Precision floor when choosing the high-risk threshold")
    ap.add_argument("--version", default=f"paysim-{date.today().isoformat()}")
    args = ap.parse_args()

    path = find_file(args.file)
    log(f"Loading {path.name} …")
    df = pd.read_csv(path, usecols=lambda c: c in REQUIRED, dtype={"type": "category"})
    missing = set(REQUIRED) - set(df.columns)
    if missing:
        sys.exit(f"Columns missing from {path.name}: {sorted(missing)}. Is this the PaySim file?")
    df["type"] = df["type"].astype(str)
    data_summary = inspect(df)

    tr, va, te = time_split(df, "step")
    log(f"Time split → train steps {tr.step.min()}–{tr.step.max()} ({len(tr):,}), "
        f"val {va.step.min()}–{va.step.max()} ({len(va):,}), test {te.step.min()}–{te.step.max()} ({len(te):,})")

    Xtr, ytr = build_features(tr), tr["isFraud"].astype(int)
    Xva, yva = build_features(va), va["isFraud"].astype(int).to_numpy()
    Xte, yte = build_features(te), te["isFraud"].astype(int).to_numpy()
    Xtr, ytr = downsample_negatives(Xtr, ytr, args.neg_ratio)

    results = train_and_compare(Xtr, ytr, Xva, yva, args.models)
    best = max((r for r in results if "Dummy" not in r.name), key=lambda r: r.val_pr_auc)
    log(f"Selected {best.name} (best validation PR-AUC {best.val_pr_auc:.4f})")

    p_val = proba(best.model, Xva)
    t_high = choose_threshold(yva, p_val, args.min_precision)
    t_review = round(max(0.01, t_high / 2), 2)
    log(f"Thresholds from validation: review ≥ {t_review}, high risk ≥ {t_high}")

    # ---- single evaluation on the held-out test set ----
    p_te = proba(best.model, Xte)
    test = at_threshold(yte, p_te, t_high)
    test["pr_auc"] = float(average_precision_score(yte, p_te))
    log(f"TEST  precision {test['precision']:.3f}  recall {test['recall']:.3f}  F1 {test['f1']:.3f}  "
        f"PR-AUC {test['pr_auc']:.3f}  alerts {test['alerts']:,}  confusion {test['confusion']}")

    importances = None
    est = best.model[-1] if hasattr(best.model, "steps") else best.model
    if hasattr(est, "feature_importances_"):
        importances = dict(sorted(zip(FEATURES, map(float, est.feature_importances_)), key=lambda kv: -kv[1]))

    split_note = f"Time-aware split on step: train ≤ {tr.step.max()}, validation ≤ {va.step.max()}, test > {va.step.max()}"
    if args.neg_ratio:
        split_note += f"; training kept {args.neg_ratio:.0%} of normal rows"
    metrics = {
        "status": "trained",
        "model_version": args.version,
        "dataset": {
            "name": "PaySim (synthetic mobile-money transactions)", "rows": int(len(te)),
            "fraud_rate": float(yte.mean()), "split": split_note,
            "note": f"Test set = final {len(te):,} transactions by time. Full dataset {data_summary['rows']:,} rows.",
        },
        "threshold": t_high,
        "test": test,
        "comparison": comparison_rows(results, yte, Xte, t_high),
        "threshold_curve": threshold_curve(yte, p_te),
        "limitations": [
            "PaySim is synthetic. Good results here do not prove the model works on a real institution's data.",
            "In PaySim, fraud only occurs in TRANSFER and CASH_OUT, and balance fields leak strong signals; real fraud is harder.",
            "Fraud is rare, so accuracy is misleading; we report precision, recall and PR-AUC instead.",
            "The threshold was chosen on validation data and evaluated once on the held-out test set.",
            "Flags are recommendations for a human reviewer. Nothing is blocked automatically.",
        ],
    }
    # Reorder comparison so the selected model is last (the UI marks the last row as selected).
    metrics["comparison"].sort(key=lambda r: r["name"] == best.name)

    BACKEND_MODELS.mkdir(parents=True, exist_ok=True)
    joblib.dump(best.model, BACKEND_MODELS / "model.joblib")
    write_json(BACKEND_MODELS / "model_meta.json", {"version": args.version, "model": best.name, "features": FEATURES,
                                                    "threshold_review": t_review, "threshold_high": t_high})
    write_json(BACKEND_MODELS / "metrics.json", metrics)
    write_json(REPORTS / "paysim_report.json", {"data_checks": data_summary, "selected": best.name,
                                                "validation_pr_auc": {r.name: r.val_pr_auc for r in results},
                                                "train_seconds": {r.name: round(r.train_seconds, 1) for r in results},
                                                "feature_importance": importances, "metrics": metrics})
    log("Done. Restart the API to load the new model.")


if __name__ == "__main__":
    np.seterr(all="ignore")
    main()
