"""Shared training and evaluation helpers.

Every dataset gets its own pipeline: the datasets have different columns and were
generated differently, so they are never merged into one training set.
"""
from __future__ import annotations

import json
import os
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

import numpy as np
import pandas as pd
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, confusion_matrix, precision_recall_fscore_support
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[2]
# Overridable so the pipeline can be smoke-tested without touching real data or the served model.
RAW = Path(os.environ.get("FINTRUST_RAW", ROOT / "ml" / "data" / "raw"))
REPORTS = Path(os.environ.get("FINTRUST_REPORTS", ROOT / "ml" / "reports"))
BACKEND_MODELS = Path(os.environ.get("FINTRUST_MODELS_OUT", ROOT / "backend" / "models"))
SEED = 42

import sys  # noqa: E402
for _s in (sys.stdout, sys.stderr):  # Windows consoles default to cp1252
    if hasattr(_s, "reconfigure"):
        _s.reconfigure(encoding="utf-8", errors="replace")


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def time_split(df: pd.DataFrame, time_col: str, val_frac=0.15, test_frac=0.15) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Train on the past, validate on the next period, test on the latest period.
    Cuts fall on time-value boundaries so one time step never spans two sets."""
    df = df.sort_values(time_col, kind="stable")
    t = df[time_col].to_numpy()
    train_end = np.quantile(t, 1 - val_frac - test_frac)
    val_end = np.quantile(t, 1 - test_frac)
    tr, va, te = df[t <= train_end], df[(t > train_end) & (t <= val_end)], df[t > val_end]
    if min(len(tr), len(va), len(te)) == 0:
        raise ValueError(f"Time split on {time_col!r} produced an empty set; not enough distinct time values.")
    return tr, va, te


def downsample_negatives(X: pd.DataFrame, y: pd.Series, ratio: float | None) -> tuple[pd.DataFrame, pd.Series]:
    """Training-only: keep every fraud case and a random share of normal ones.
    Validation and test sets are never resampled."""
    if not ratio or ratio >= 1:
        return X, y
    rng = np.random.default_rng(SEED)
    keep = (y.to_numpy() == 1) | (rng.random(len(y)) < ratio)
    return X[keep], y[keep]


def candidates(pos_weight: float) -> dict[str, Callable[[], Any]]:
    c: dict[str, Callable[[], Any]] = {
        "Dummy (always 'not fraud')": lambda: DummyClassifier(strategy="most_frequent"),
        "Logistic Regression (class-weighted)": lambda: make_pipeline(
            StandardScaler(), LogisticRegression(class_weight="balanced", max_iter=2000, random_state=SEED)),
        "Random Forest (balanced)": lambda: RandomForestClassifier(
            n_estimators=200, min_samples_leaf=5, class_weight="balanced_subsample", n_jobs=-1, random_state=SEED),
    }
    try:
        from xgboost import XGBClassifier
        c["XGBoost (class-weighted)"] = lambda: XGBClassifier(
            n_estimators=400, max_depth=6, learning_rate=0.08, subsample=0.9, colsample_bytree=0.9,
            scale_pos_weight=pos_weight, tree_method="hist", eval_metric="aucpr", n_jobs=-1, random_state=SEED)
    except ImportError:
        log("xgboost not installed; skipping XGBoost.")
    return c


def proba(model: Any, X: pd.DataFrame) -> np.ndarray:
    p = model.predict_proba(X)
    return p[:, 1] if p.shape[1] > 1 else np.zeros(len(X))


def at_threshold(y: np.ndarray, p: np.ndarray, t: float) -> dict:
    pred = (p >= t).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    prec, rec, f1, _ = precision_recall_fscore_support(y, pred, average="binary", zero_division=0)
    return {"precision": float(prec), "recall": float(rec), "f1": float(f1), "fpr": float(fp / max(fp + tn, 1)),
            "alerts": int(tp + fp), "confusion": {"tp": int(tp), "fp": int(fp), "fn": int(fn), "tn": int(tn)}}


def choose_threshold(y_val: np.ndarray, p_val: np.ndarray, min_precision: float = 0.0) -> float:
    """Pick the high-risk threshold on VALIDATION data: best F1, optionally with a precision floor."""
    best_t, best_f1 = 0.5, -1.0
    for t in np.round(np.arange(0.05, 0.96, 0.01), 2):
        m = at_threshold(y_val, p_val, float(t))
        if m["precision"] >= min_precision and m["f1"] >= best_f1:  # ties → higher threshold, fewer alerts
            best_t, best_f1 = float(t), m["f1"]
    return best_t


def threshold_curve(y: np.ndarray, p: np.ndarray) -> list[dict]:
    out = []
    for t in np.round(np.arange(0.05, 0.951, 0.05), 2):
        m = at_threshold(y, p, float(t))
        out.append({"threshold": float(t), "precision": m["precision"], "recall": m["recall"], "alerts": m["alerts"], "fp": m["confusion"]["fp"]})
    return out


@dataclass
class Result:
    name: str
    model: Any
    val_pr_auc: float
    train_seconds: float


def train_and_compare(Xtr, ytr, Xva, yva, only: list[str] | None = None) -> list[Result]:
    pos_weight = float((ytr == 0).sum() / max((ytr == 1).sum(), 1))
    results = []
    for name, make in candidates(pos_weight).items():
        if only and not any(o.lower() in name.lower() for o in only) and "Dummy" not in name:
            continue
        log(f"Training {name} on {len(Xtr):,} rows …")
        t0 = time.time()
        m = make().fit(Xtr, ytr)
        secs = time.time() - t0
        ap = float(average_precision_score(yva, proba(m, Xva))) if yva.sum() else float("nan")
        log(f"  validation PR-AUC {ap:.4f}  ({secs:.0f}s)")
        results.append(Result(name, m, ap, secs))
    return results


def comparison_rows(results: list[Result], yte, Xte, threshold: float) -> list[dict]:
    rows = []
    for r in results:
        p = proba(r.model, Xte)
        m = at_threshold(yte, p, threshold if "Dummy" not in r.name else 0.5)
        rows.append({"name": r.name, "precision": round(m["precision"], 4), "recall": round(m["recall"], 4),
                     "f1": round(m["f1"], 4), "pr_auc": round(float(average_precision_score(yte, p)), 4)})
    return rows


def write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    log(f"Wrote {path}")
