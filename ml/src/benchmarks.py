"""Separate comparison experiments on other fraud datasets.

Each dataset is trained and evaluated ON ITS OWN, with the same model line-up and
the same time-aware split, to show how the approach holds up on different kinds of
payments. These models are NOT served by the API (their inputs differ from the
PaySim-style transaction the app sends).

    python ml/src/benchmarks.py                      # every dataset found in ml/data/raw
    python ml/src/benchmarks.py --only creditcard    # one dataset
    python ml/src/benchmarks.py --only ieee --nrows 200000

Writes ml/reports/benchmarks.json.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score

from common import (REPORTS, RAW, at_threshold, choose_threshold, comparison_rows, downsample_negatives, log, proba,
                    time_split, train_and_compare, write_json)


# ---------- loaders: each returns (frame with features + "y" + time column, time column name, description) ----------
def load_creditcard(nrows=None):
    """ULB credit card: Time, V1..V28 (PCA, anonymised), Amount, Class."""
    f = RAW / "creditcard.csv"
    if not f.exists():
        return None
    df = pd.read_csv(f, nrows=nrows)
    df = df.rename(columns={"Class": "y"})
    df["log_amount"] = np.log1p(df["Amount"])
    df["hour"] = (df["Time"] // 3600) % 24
    return df, "Time", "European card transactions (Sept 2013), real but PCA-anonymised"


def load_banksim(nrows=None):
    """BankSim: step, customer, age, gender, zipcodeOri, merchant, zipMerchant, category, amount, fraud.
    Text values come wrapped in single quotes in the raw file."""
    hits = sorted(RAW.glob("bs140513*.csv")) or sorted(RAW.glob("*banksim*.csv"))
    if not hits:
        return None
    df = pd.read_csv(hits[0], nrows=nrows, quotechar="'")
    for c in [c for c in df.columns if not pd.api.types.is_numeric_dtype(df[c])]:
        df[c] = df[c].str.strip("'")
    df = df.rename(columns={"fraud": "y"})
    df = df.sort_values("step", kind="stable")
    # Behavioural feature using only the customer's PAST transactions (no look-ahead).
    g = df.groupby("customer")["amount"]
    df["cust_prev_mean"] = g.transform(lambda s: s.shift().expanding().mean()).fillna(df["amount"])
    df["amount_vs_usual"] = df["amount"] / (df["cust_prev_mean"] + 1)
    df["cust_prev_count"] = df.groupby("customer").cumcount()
    out = pd.get_dummies(df[["step", "amount", "amount_vs_usual", "cust_prev_count", "y", "category", "age", "gender"]],
                         columns=["category", "age", "gender"], dtype=int)
    return out, "step", "Synthetic bank card payments (Spain), simulated from real aggregates"


def load_ieee(nrows=None):
    """IEEE-CIS: train_transaction.csv (TransactionDT, isFraud, numeric + categorical). Numeric columns only here."""
    f = RAW / "train_transaction.csv"
    if not f.exists():
        return None
    df = pd.read_csv(f, nrows=nrows)
    num = df.select_dtypes("number").drop(columns=["TransactionID"], errors="ignore")
    num = num.rename(columns={"isFraud": "y"}).fillna(-999)
    return num, "TransactionDT", "E-commerce transactions (Vesta), real; competition data, numeric columns only"


LOADERS = {"creditcard": load_creditcard, "banksim": load_banksim, "ieee": load_ieee}


def run(name: str, loaded, neg_ratio, models) -> dict:
    df, tcol, desc = loaded
    log(f"=== {name}: {len(df):,} rows, fraud rate {df['y'].mean():.4%}")
    tr, va, te = time_split(df, tcol)
    feats = [c for c in df.columns if c != "y"]
    Xtr, ytr = downsample_negatives(tr[feats], tr["y"].astype(int), neg_ratio)
    Xva, yva = va[feats], va["y"].astype(int).to_numpy()
    Xte, yte = te[feats], te["y"].astype(int).to_numpy()

    results = train_and_compare(Xtr, ytr, Xva, yva, models)
    best = max((r for r in results if "Dummy" not in r.name), key=lambda r: r.val_pr_auc)
    t = choose_threshold(yva, proba(best.model, Xva), 0.3)
    p = proba(best.model, Xte)
    test = at_threshold(yte, p, t)
    test["pr_auc"] = float(average_precision_score(yte, p))
    log(f"{name} TEST ({best.name}, threshold {t}): precision {test['precision']:.3f} recall {test['recall']:.3f} PR-AUC {test['pr_auc']:.3f}")
    comp = comparison_rows(results, yte, Xte, t)
    comp.sort(key=lambda r: r["name"] == best.name)
    return {"dataset": name, "description": desc, "rows": int(len(df)), "fraud_rate": float(df["y"].mean()),
            "test_rows": int(len(te)), "selected": best.name, "threshold": t, "test": test, "comparison": comp}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=list(LOADERS))
    ap.add_argument("--nrows", type=int)
    ap.add_argument("--neg-ratio", type=float)
    ap.add_argument("--models", nargs="*")
    args = ap.parse_args()

    out_file = REPORTS / "benchmarks.json"
    report = json.loads(out_file.read_text()) if out_file.exists() else {}
    for name, loader in LOADERS.items():
        if args.only and name != args.only:
            continue
        loaded = loader(args.nrows)
        if loaded is None:
            log(f"{name}: file not found in {RAW}, skipping.")
            continue
        report[name] = run(name, loaded, args.neg_ratio, args.models)
    write_json(out_file, report)


if __name__ == "__main__":
    np.seterr(all="ignore")
    main()
