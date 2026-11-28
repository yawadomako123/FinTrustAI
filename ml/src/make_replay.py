"""Build the replay sample: real PaySim transactions from the TEST period only
(the model never saw them during training or threshold selection), with their
true labels, for the Transaction Monitor's replay mode.

    python ml/src/make_replay.py --fraud 150 --normal 1850

Fraud is oversampled so a few-minute demo shows enough cases; the UI says so.
Writes <FINTRUST_REPORTS>/paysim_replay.json → copy to backend/data/paysim_replay.json.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

from common import RAW, REPORTS, log, time_split

COLS = ["step", "type", "amount", "nameOrig", "oldbalanceOrg", "newbalanceOrig",
        "nameDest", "oldbalanceDest", "newbalanceDest", "isFraud"]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--fraud", type=int, default=150)
    ap.add_argument("--normal", type=int, default=1850)
    ap.add_argument("--seed", type=int, default=7)
    args = ap.parse_args()

    hits = sorted(RAW.glob("PS_*.csv")) + sorted(RAW.glob("*paysim*.csv"))
    if not hits:
        raise SystemExit(f"PaySim CSV not found in {RAW}")
    df = pd.read_csv(hits[0], usecols=COLS)
    _, _, test = time_split(df, "step")  # identical split to train_paysim.py
    log(f"Test period: steps {test.step.min()}–{test.step.max()}, {len(test):,} rows, {int(test.isFraud.sum()):,} fraud")

    fraud = test[test.isFraud == 1]
    normal = test[test.isFraud == 0]
    s = pd.concat([
        fraud.sample(min(args.fraud, len(fraud)), random_state=args.seed),
        normal.sample(min(args.normal, len(normal)), random_state=args.seed),
    ])
    # shuffle, then stable-sort by hour: time order is kept, and within each hour fraud is mixed in randomly
    s = s.sample(frac=1, random_state=args.seed).sort_values("step", kind="stable")

    rows = [{
        "transaction_type": r.type, "amount": float(r.amount), "step": int(r.step),
        "old_balance_origin": float(r.oldbalanceOrg), "new_balance_origin": float(r.newbalanceOrig),
        "old_balance_destination": float(r.oldbalanceDest), "new_balance_destination": float(r.newbalanceDest),
        "name_origin": str(r.nameOrig), "name_destination": str(r.nameDest), "is_fraud": bool(r.isFraud),
    } for r in s.itertuples(index=False)]

    out = {
        "source": "PaySim (Kaggle ealaxi/paysim1), held-out test period only",
        "test_steps": [int(test.step.min()), int(test.step.max())],
        "test_fraud_rate": float(test.isFraud.mean()),
        "sample_fraud_rate": float(np.mean([r["is_fraud"] for r in rows])),
        "note": f"{len(rows):,} real test transactions the model never saw. Fraud is oversampled "
                f"({sum(r['is_fraud'] for r in rows)} cases) so the demo shows enough of it.",
        "transactions": rows,
    }
    REPORTS.mkdir(parents=True, exist_ok=True)
    path = REPORTS / "paysim_replay.json"
    path.write_text(json.dumps(out), encoding="utf-8")
    log(f"Wrote {path} ({path.stat().st_size / 1e3:.0f} KB, {len(rows):,} rows, {sum(r['is_fraud'] for r in rows)} fraud)")


if __name__ == "__main__":
    main()
