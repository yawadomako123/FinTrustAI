"""Test the trained models on transactions they have never seen.

1. PaySim, FRESH sample: drawn from the held-out test period (never used in training or threshold
   choice), EXCLUDING the 2,000 replay transactions (those were used to tune a behaviour rule, so
   they no longer count as unseen). Kept at the real fraud rate, in time order, and scored by
   (a) the ML model alone and (b) the full engine (model + behaviour + network layers).
2. IBM AML, a DIFFERENT dataset: the network model was trained on HI-Small; here it is tested on
   LI-Small (generated separately, lower laundering rate), which it has never seen at all.

    python ml/src/evaluate_unseen.py --paysim-rows 50000

Writes <FINTRUST_REPORTS>/unseen_report.json.
"""
from __future__ import annotations

import argparse
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))
from app.schemas import TransactionInput  # noqa: E402
from app.services import fraud, network  # noqa: E402
from app.services.behaviour import ProfileStore  # noqa: E402
from app.services.engine import assess  # noqa: E402
from app.services.features import build_features  # noqa: E402
from app.services.network_features import NETWORK_FEATURES, build_network_features  # noqa: E402

from common import RAW, REPORTS, log, time_split, write_json  # noqa: E402

PS_COLS = ["step", "type", "amount", "nameOrig", "oldbalanceOrg", "newbalanceOrig", "nameDest", "oldbalanceDest", "newbalanceDest", "isFraud"]


def summary(y: np.ndarray, flagged: np.ndarray) -> dict:
    tp = int((y & flagged).sum()); fp = int((~y & flagged).sum()); fn = int((y & ~flagged).sum()); tn = int((~y & ~flagged).sum())
    return {"tp": tp, "fp": fp, "fn": fn, "tn": tn,
            "recall": tp / max(tp + fn, 1), "precision": tp / max(tp + fp, 1),
            "false_alarm_rate": fp / max(fp + tn, 1), "accuracy": (tp + tn) / max(len(y), 1),
            "alerts_per_10k": 10_000 * (tp + fp) / max(len(y), 1)}


def paysim(rows: int, seed: int) -> dict:
    hits = sorted(RAW.glob("PS_*.csv")) + sorted(RAW.glob("*paysim*.csv"))
    if not hits:
        log("PaySim not found, skipping.")
        return {}
    df = pd.read_csv(hits[0], usecols=PS_COLS)
    _, _, test = time_split(df, "step")  # identical split to training
    # rebuild the replay sample exactly as make_replay.py did, and remove it
    f, n = test[test.isFraud == 1], test[test.isFraud == 0]
    replay_idx = f.sample(min(150, len(f)), random_state=7).index.union(n.sample(min(1850, len(n)), random_state=7).index)
    pool = test.drop(index=replay_idx)
    s = pool.sample(min(rows, len(pool)), random_state=seed).sort_values("step", kind="stable")
    y = s["isFraud"].to_numpy().astype(bool)
    log(f"PaySim unseen sample: {len(s):,} transactions from steps {s.step.min()}–{s.step.max()} "
        f"(replay rows excluded: {len(replay_idx):,}), fraud {y.sum():,} ({y.mean():.3%})")

    # (a) model alone, vectorised
    fraud.load_model()
    rv, hi = fraud.thresholds()
    p_model = fraud._model.model.predict_proba(build_features(s))[:, 1]

    # (b) full engine, transaction by transaction with a fresh profile store (time = PaySim hours)
    network.load()
    store, T0 = ProfileStore(), datetime(2026, 1, 1, tzinfo=timezone.utc)
    p_eng, band_eng, fired = np.zeros(len(s)), [], {}
    t0 = time.time()
    for i, r in enumerate(s.itertuples(index=False)):
        tx = TransactionInput(transaction_type=r.type, amount=max(float(r.amount), 0.01), step=int(r.step),
                              old_balance_origin=float(r.oldbalanceOrg), new_balance_origin=float(r.newbalanceOrig),
                              old_balance_destination=float(r.oldbalanceDest), new_balance_destination=float(r.newbalanceDest),
                              name_origin=str(r.nameOrig), name_destination=str(r.nameDest), event_time=T0 + timedelta(hours=int(r.step)))
        res = assess(tx, store=store)
        p_eng[i] = res.probability; band_eng.append(res.risk_band)
        for sg in res.signals:
            fired[sg.rule] = fired.get(sg.rule, 0) + 1
        if (i + 1) % 20_000 == 0:
            log(f"  engine scored {i + 1:,} ({(time.time() - t0) / (i + 1) * 1000:.1f} ms each)")
    band_eng = np.array(band_eng)

    out = {
        "rows": int(len(s)), "fraud": int(y.sum()), "fraud_rate": float(y.mean()), "steps": [int(s.step.min()), int(s.step.max())],
        "replay_rows_excluded": int(len(replay_idx)), "thresholds": {"review": rv, "high": hi},
        "model_alone": {**summary(y, p_model >= hi), "pr_auc": float(average_precision_score(y, p_model))},
        "engine_high": {**summary(y, band_eng == "high"), "pr_auc": float(average_precision_score(y, p_eng))},
        "engine_high_or_review": summary(y, band_eng != "normal"),
        "behaviour_rules_fired": fired,
        "ms_per_transaction": (time.time() - t0) / len(s) * 1000,
        "missed_by_type": pd.Series(s["type"].to_numpy()[y & (band_eng != "high")]).value_counts().to_dict(),
    }
    return out


def ibm_other_file(name: str) -> dict:
    path = RAW / name
    if not path.exists():
        log(f"{name} not found, skipping the IBM generalisation test.")
        return {}
    nm = network.load()
    if nm is None:
        log("No network model, skipping.")
        return {}
    raw = pd.read_csv(path, dtype=str)
    df = pd.DataFrame({
        "time": pd.to_datetime(raw["Timestamp"], format="%Y/%m/%d %H:%M", utc=True),
        "sender": raw["From Bank"] + "-" + raw["Account"], "receiver": raw["To Bank"] + "-" + raw["Account.1"],
        "amount": pd.to_numeric(raw["Amount Paid"], errors="coerce").fillna(0.0),
    })
    y = pd.to_numeric(raw["Is Laundering"]).to_numpy().astype(bool)
    log(f"IBM {name}: {len(df):,} transactions, laundering {y.sum():,} ({y.mean():.4%}) — never seen by the model")
    X = build_network_features(df)
    p = nm.model.predict_proba(X[NETWORK_FEATURES])[:, 1]
    return {"file": name, "rows": int(len(df)), "laundering": int(y.sum()), "laundering_rate": float(y.mean()),
            "threshold": nm.threshold_high, "at_threshold": summary(y, p >= nm.threshold_high),
            "pr_auc": float(average_precision_score(y, p)), "pr_auc_random": float(y.mean())}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--paysim-rows", type=int, default=50_000)
    ap.add_argument("--seed", type=int, default=2024)
    ap.add_argument("--ibm-file", default="LI-Small_Trans.csv")
    a = ap.parse_args()
    report = {"paysim": paysim(a.paysim_rows, a.seed), "ibm_generalisation": ibm_other_file(a.ibm_file)}
    write_json(REPORTS / "unseen_report.json", report)

    p = report["paysim"]
    if p:
        print("\n=== PaySim: fresh unseen sample ===")
        print(f"{p['rows']:,} transactions, {p['fraud']:,} fraud ({p['fraud_rate']:.3%}), replay rows excluded")
        for k, label in [("model_alone", "ML model alone (high risk)"), ("engine_high", "Full engine (high risk)"), ("engine_high_or_review", "Full engine (high or review)")]:
            m = p[k]
            print(f"  {label:<32} caught {m['tp']:,}/{m['tp'] + m['fn']:,} ({m['recall']:.1%})  precision {m['precision']:.1%}  "
                  f"false alarms {m['fp']:,} ({m['false_alarm_rate']:.3%})  accuracy {m['accuracy']:.3%}")
        print(f"  rules fired: {p['behaviour_rules_fired']} | missed by type: {p['missed_by_type']} | {p['ms_per_transaction']:.1f} ms per transaction")
    g = report["ibm_generalisation"]
    if g:
        m = g["at_threshold"]
        print(f"\n=== Network model on a different IBM dataset ({g['file']}) ===")
        print(f"{g['rows']:,} transactions, {g['laundering']:,} laundering ({g['laundering_rate']:.4%})")
        print(f"  caught {m['tp']:,}/{m['tp'] + m['fn']:,} ({m['recall']:.1%})  precision {m['precision']:.1%}  "
              f"false alarms {m['fp']:,} ({m['false_alarm_rate']:.3%})  PR-AUC {g['pr_auc']:.3f} (random {g['pr_auc_random']:.4f})")


if __name__ == "__main__":
    np.seterr(all="ignore")
    main()
