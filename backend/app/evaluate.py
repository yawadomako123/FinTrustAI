"""Test the model on a bank's own historical data, without storing it.

The dashboard's "Test on your data" page reads a CSV in the browser and sends it here in chunks of up to
500 rows, all with the same `session_id`. Rows are scored in order with one behaviour history per session,
so earlier transactions in the file count as account history for later ones, as they would live.
Nothing is written to the database; the session's history is kept in memory briefly and then dropped.
Labels (`is_fraud`), if present, are never shown to the model: the browser compares them with the scores.
"""
from __future__ import annotations

import threading
import time
from collections import OrderedDict
from typing import Optional

from fastapi import APIRouter
from pydantic import BaseModel, Field

from .schemas import RiskBand, TransactionInput
from .services import engine
from .services.behaviour import ProfileStore

router = APIRouter(prefix="/api/evaluate", tags=["Test on your data"])

MAX_SESSIONS = 30
SESSION_TTL = 30 * 60  # seconds
_sessions: "OrderedDict[str, tuple[float, ProfileStore]]" = OrderedDict()
_lock = threading.Lock()


def _store(session_id: str) -> ProfileStore:
    now = time.time()
    with _lock:
        for sid in [s for s, (t, _) in _sessions.items() if now - t > SESSION_TTL]:
            _sessions.pop(sid, None)
        _, store = _sessions.pop(session_id, (now, None))
        store = store or ProfileStore()
        _sessions[session_id] = (now, store)
        while len(_sessions) > MAX_SESSIONS:
            _sessions.popitem(last=False)
        return store


class EvalRow(TransactionInput):
    is_fraud: Optional[bool] = Field(default=None, description="Your label, if known. Not shown to the model.")


class EvalBatch(BaseModel):
    session_id: str = Field(min_length=8, max_length=64, description="Same id for every chunk of one file")
    transactions: list[EvalRow] = Field(min_length=1, max_length=500)


class EvalResult(BaseModel):
    reference: Optional[str]
    probability: float
    model_probability: Optional[float]
    behaviour_probability: Optional[float]
    risk_band: RiskBand
    recommended_action: str
    top_reason: Optional[str]
    signals: list[str]


@router.post("/batch", response_model=list[EvalResult])
def evaluate_batch(body: EvalBatch):
    """Scores up to 500 rows in order with the full engine. Stores nothing."""
    store = _store(body.session_id)
    ts = [TransactionInput(**row.model_dump(exclude={"is_fraud"})) for row in body.transactions]
    out = []
    for t, r in zip(ts, engine.assess_many(ts, store)):  # models run once per batch, history row by row
        top = next((x.label for x in r.reasons if x.direction == "raises"), None)
        out.append(EvalResult(reference=t.reference, probability=r.probability, model_probability=r.model_probability,
                              behaviour_probability=r.behaviour_probability, risk_band=r.risk_band,
                              recommended_action=r.recommended_action, top_reason=top, signals=[s.rule for s in r.signals]))
    return out
