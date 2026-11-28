"""Train the NETWORK model on IBM's anti-money-laundering transactions (Kaggle:
ealtman2019/ibm-transactions-for-anti-money-laundering-aml).

It learns how laundering / mule money moves between accounts (fan-in, pass-through,
new recipients, bursts) from account-history features only, built by
backend/app/services/network_features.py, the same code the API uses live.

    python ml/src/train_aml.py                    # uses HI-Small_Trans.csv if present
    python ml/src/train_aml.py --file LI-Small_Trans.csv --neg-ratio 0.2

Writes backend/models/network_model.joblib, network_meta.json and ml/reports/aml_report.json.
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
from app.services.network_features import NETWORK_FEATURES, build_network_features  # noqa: E402

from common import (BACKEND_MODELS, RAW, REPORTS, at_threshold, choose_threshold, comparison_rows,  # noqa: E402
                    downsample_negatives, log, proba, threshold_curve, time_split, train_and_compare, write_json)

NEEDED = ["Timestamp", "From Bank", "Account", "To Bank", "Account.1", "Amount Paid", "Payment Format", "Is Laundering"]


def find_file(explicit: str | None) -> Path:
    if explicit:
        p = Path(explicit)
        return p if p.is_absolute() else RAW / p
    for name in ["HI-Small_Trans.csv", "LI-Small_Trans.csv"]:
        if (RAW / name).exists():
            return RAW / name
    hits = sorted(RAW.glob("*_Trans.csv"))
    if not hits:
        sys.exit(f"No IBM AML *_Trans.csv in {RAW}. Add the Kaggle dataset ealtman2019/ibm-transactions-for-anti-money-laundering-aml.")
    return min(hits, key=lambda p: p.stat().st_size)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--file")
    ap.add_argument("--neg-ratio", type=float, default=0.25, help="share of normal rows kept in TRAINING only")
    ap.add_argument("--models", nargs="*")
    ap.add_argument("--version", default=f"aml-network-{date.today().isoformat()}")
    args = ap.parse_args()

    path = find_file(args.file)
    log(f"Loading {path.name} …")
    head = pd.read_csv(path, nrows=3)
    log(f"Columns: {list(head.columns)}")
    missing = [c for c in NEEDED if c not in head.columns]
    if missing:
        sys.exit(f"Unexpected schema, missing {missing}. First rows:\n{head}")
    # read every column: the file has two columns named "Account" (sender, recipient) and pandas
    # renames the second to "Account.1"; usecols with duplicate names is fragile
    raw = pd.read_csv(path, dtype=str)[NEEDED]

    df = pd.DataFrame({
        "time": pd.to_datetime(raw["Timestamp"], format="%Y/%m/%d %H:%M", utc=True),
        "sender": raw["From Bank"] + "-" + raw["Account"],
        "receiver": raw["To Bank"] + "-" + raw["Account.1"],
        "amount": pd.to_numeric(raw["Amount Paid"], errors="coerce").fillna(0.0),
        "y": raw["Is Laundering"].astype(int),
    })
    checks = {
        "rows": int(len(df)), "laundering_rows": int(df["y"].sum()), "laundering_rate": float(df["y"].mean()),
        "accounts": int(pd.concat([df["sender"], df["receiver"]]).nunique()),
        "time_range": [str(df["time"].min()), str(df["time"].max())],
        "payment_formats": raw["Payment Format"].value_counts().to_dict(),
        "laundering_by_format": {k: int(v) for k, v in pd.to_numeric(raw["Is Laundering"]).groupby(raw["Payment Format"]).sum().items()},
    }
    log(f"Rows {checks['rows']:,} | laundering {checks['laundering_rows']:,} ({checks['laundering_rate']:.4%}) | accounts {checks['accounts']:,}")
    log(f"Time range {checks['time_range']}")

    log("Building account-history features (no look-ahead) …")
    X = build_network_features(df)
    df = pd.concat([df, X], axis=1)
    df["t_num"] = (df["time"] - pd.Timestamp("1970-01-01", tz="UTC")).dt.total_seconds()

    tr, va, te = time_split(df, "t_num")
    log(f"Time split → train {len(tr):,} / validation {len(va):,} / test {len(te):,} "
        f"(test laundering {int(te['y'].sum()):,})")
    Xtr, ytr = downsample_negatives(tr[NETWORK_FEATURES], tr["y"], args.neg_ratio)
    Xva, yva = va[NETWORK_FEATURES], va["y"].to_numpy()
    Xte, yte = te[NETWORK_FEATURES], te["y"].to_numpy()

    results = train_and_compare(Xtr, ytr, Xva, yva, args.models)
    best = max((r for r in results if "Dummy" not in r.name), key=lambda r: r.val_pr_auc)
    log(f"Selected {best.name} (validation PR-AUC {best.val_pr_auc:.4f})")
    p_val = proba(best.model, Xva)
    t_high = choose_threshold(yva, p_val, 0.0)
    t_review = round(max(0.01, t_high / 2), 2)

    p_te = proba(best.model, Xte)
    test = at_threshold(yte, p_te, t_high)
    test["pr_auc"] = float(average_precision_score(yte, p_te))
    log(f"TEST  precision {test['precision']:.3f}  recall {test['recall']:.3f}  F1 {test['f1']:.3f}  "
        f"PR-AUC {test['pr_auc']:.3f} (random = {yte.mean():.4f})  alerts {test['alerts']:,}  {test['confusion']}")

    est = best.model[-1] if hasattr(best.model, "steps") else best.model
    importance = dict(sorted(zip(NETWORK_FEATURES, map(float, getattr(est, "feature_importances_", np.zeros(len(NETWORK_FEATURES))))), key=lambda kv: -kv[1]))
    comparison = comparison_rows(results, yte, Xte, t_high)
    comparison.sort(key=lambda r: r["name"] == best.name)

    BACKEND_MODELS.mkdir(parents=True, exist_ok=True)
    joblib.dump(best.model, BACKEND_MODELS / "network_model.joblib")
    write_json(BACKEND_MODELS / "network_meta.json", {
        "version": args.version, "model": best.name, "features": NETWORK_FEATURES, "dataset": path.name,
        "threshold_review": t_review, "threshold_high": t_high,
    })
    write_json(REPORTS / "aml_report.json", {
        "dataset": f"IBM AML ({path.name})", "data_checks": checks, "selected": best.name, "threshold": t_high,
        "test_rows": int(len(te)), "test_laundering_rate": float(yte.mean()), "test": test, "comparison": comparison,
        "threshold_curve": threshold_curve(yte, p_te), "feature_importance": importance,
        "validation_pr_auc": {r.name: r.val_pr_auc for r in results},
        "limitations": [
            "IBM AML is synthetic (generated by IBM's AMLworld simulator), designed to mimic laundering typologies.",
            "Labels mark laundering, which overlaps with but is not the same as scams; it teaches network behaviour such as fan-in and pass-through.",
            "Only account-history features are used, so the model transfers to our app; raw amounts and currencies are ignored.",
        ],
    })
    log("Done.")


if __name__ == "__main__":
    np.seterr(all="ignore")
    main()
