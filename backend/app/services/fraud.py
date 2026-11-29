"""Fraud scoring.

Uses the trained model in backend/models/ when it exists:
    model.joblib       a fitted scikit-learn-compatible pipeline/classifier with predict_proba
    model_meta.json    {"version": "...", "threshold_review": 0.3, "threshold_high": 0.7}
Otherwise falls back to a transparent rule-based placeholder so the app works before training.
The plain-language reasons come from pattern checks in both cases; SHAP values can replace
them once the model is trained (see ml/src/explain.py).
"""
from __future__ import annotations

import json
import logging
import math
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from ..schemas import FraudScore, ScoreReason, TransactionInput

log = logging.getLogger("fintrust.fraud")

MODEL_DIR = Path(__file__).resolve().parents[2] / "models"
PLACEHOLDER_VERSION = "demo-rules-0.1 (placeholder)"
NAME = {"PAYMENT": "Payment", "TRANSFER": "Transfer", "CASH_OUT": "Cash-out", "CASH_IN": "Cash-in", "DEBIT": "Debit"}


@dataclass
class LoadedModel:
    model: Any
    version: str
    threshold_review: float
    threshold_high: float


_model: Optional[LoadedModel] = None


def single_thread(model):
    """Scoring one transaction at a time: thread start-up costs more than the work (measured 41 ms -> 15 ms)."""
    est = model[-1] if hasattr(model, "steps") else model
    if hasattr(est, "n_jobs"):
        est.n_jobs = 1
    return model


def load_model() -> Optional[LoadedModel]:
    """Called once at startup."""
    global _model
    path, meta_path = MODEL_DIR / "model.joblib", MODEL_DIR / "model_meta.json"
    if not path.exists():
        log.info("No trained model at %s; using placeholder rules.", path)
        _model = None
        return None
    import joblib  # imported lazily so the API runs without ML libraries

    meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    _model = LoadedModel(
        model=single_thread(joblib.load(path)),
        version=str(meta.get("version", "trained-model")),
        threshold_review=float(meta.get("threshold_review", 0.3)),
        threshold_high=float(meta.get("threshold_high", 0.7)),
    )
    log.info("Loaded fraud model %s", _model.version)
    return _model


def thresholds() -> tuple[float, float]:
    """(review, high-risk) probability cut-offs currently in use."""
    return (_model.threshold_review, _model.threshold_high) if _model else (0.3, 0.7)


def model_version() -> str:
    return _model.version if _model else PLACEHOLDER_VERSION


def _pattern_checks(t: TransactionInput) -> list[tuple[str, str, float]]:
    """(feature, plain-language label, rule weight). Positive raises risk."""
    risky = t.transaction_type in ("TRANSFER", "CASH_OUT")
    parts: list[tuple[str, str, float]] = []
    if risky:
        parts.append(("transaction_type", f"{NAME[t.transaction_type]} is the type most often used to move stolen funds", 1.6))
    else:
        parts.append(("transaction_type", f"{NAME[t.transaction_type]} transactions are rarely fraudulent", -2.2))

    if t.old_balance_origin > 0 and t.new_balance_origin <= 0.5 and t.amount >= t.old_balance_origin * 0.98:
        parts.append(("origin_emptied", "Sender's account was emptied in a single transaction", 2.6))
    if risky and t.old_balance_destination == 0 and t.new_balance_destination == 0:
        parts.append(("destination_balance", "Receiving account shows no balance change (possible mule or pass-through account)", 1.4))
    if t.transaction_type != "CASH_IN" and t.old_balance_origin > 0 and abs(t.old_balance_origin - t.amount - t.new_balance_origin) > 1:
        parts.append(("balance_mismatch", "Sender's balances don't add up after the transfer", 0.8))

    if t.amount > 1_000_000:
        parts.append(("amount", "Very large amount compared with typical transactions", 1.5))
    elif t.amount > 200_000:
        parts.append(("amount", "Amount is higher than most transactions", 0.8))
    else:
        parts.append(("amount", "Amount is within the usual range", -0.4))

    if t.step % 24 <= 5:
        parts.append(("step", "Sent between midnight and 6 a.m.", 0.5))
    return parts


def _checklist(t: TransactionInput, feats: set[str]) -> list[str]:
    items = []
    if "origin_emptied" in feats:
        items.append("Contact the sender on a known phone number to confirm they made this payment.")
    if "destination_balance" in feats:
        items.append("Check the receiving account's age, recent inbound transfers and KYC status.")
    if t.transaction_type in ("TRANSFER", "CASH_OUT"):
        items.append("Look for other transfers to the same receiver in the last 24 hours.")
    if t.amount > 200_000:
        items.append("Compare the amount with the sender's usual transaction size.")
    if t.step % 24 <= 5:
        items.append("Check for a recent password reset, SIM swap or new device login.")
    return items or ["No action needed; spot-check only."]


def predict_many(ts: list[TransactionInput]) -> Optional[list[float]]:
    """Model probabilities for many transactions in ONE predict call (much faster than one by one,
    especially on a small server). None when no trained model is loaded."""
    if _model is None or not ts:
        return None
    import pandas as pd

    from .features import API_TO_PAYSIM, build_features

    frame = pd.DataFrame([{API_TO_PAYSIM[k]: t.model_dump()[k] for k in API_TO_PAYSIM} for t in ts])
    return [float(p) for p in _model.model.predict_proba(build_features(frame))[:, 1]]


def score(t: TransactionInput, probability: Optional[float] = None) -> FraudScore:
    """`probability`: the model's output if already computed in a batch (see predict_many)."""
    parts = _pattern_checks(t)

    if _model is not None:
        if probability is None:
            from .features import api_row_to_frame, build_features

            X = build_features(api_row_to_frame(t.model_dump()))
            probability = float(_model.model.predict_proba(X)[0, 1])
        review_at, high_at = _model.threshold_review, _model.threshold_high
    else:
        z = -3.6 + sum(w for _, _, w in parts)
        probability = 1 / (1 + math.exp(-z))
        review_at, high_at = 0.3, 0.7

    probability = min(0.995, max(0.001, probability))
    band = "high" if probability >= high_at else "review" if probability >= review_at else "normal"

    total = sum(abs(w) for _, _, w in parts) or 1.0
    reasons = sorted(
        (ScoreReason(feature=f, label=lbl, direction="raises" if w >= 0 else "lowers", weight=abs(w) / total) for f, lbl, w in parts),
        key=lambda r: r.weight, reverse=True,
    )
    return FraudScore(
        probability=probability,
        risk_band=band,
        recommended_action={"high": "hold", "review": "review", "normal": "allow"}[band],
        reasons=reasons,
        reviewer_checklist=_checklist(t, {f for f, _, w in parts if w > 0}),
        model_version=model_version(),
        scored_at=datetime.now(timezone.utc).isoformat(),
    )
