"""FinTrust AI API.

Run:  uvicorn app.main:app --reload --port 8000   (from the backend folder)
Docs: http://localhost:8000/docs
"""
from __future__ import annotations

import json
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal, Optional

from fastapi import BackgroundTasks, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from . import database, integration, integration_store
from .schemas import (
    AccessAssessment, AccessProfileInput, CountryContext, EfficiencyAssessment, EfficiencyInput,
    FraudScore, ReviewInput, StoredTransaction, TransactionInput,
)
from .services import engine, fraud, network, redteam
from .services.assess import assess_access, assess_efficiency
from .services.findex import COUNTRIES, get_country
from .services.metrics import get_metrics

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("fintrust")


@asynccontextmanager
async def lifespan(_: FastAPI):
    database.connect(os.environ.get("FINTRUST_DB") or None)
    integration_store.ensure_schema()
    fraud.load_model()  # loaded once, not per request
    network.load()
    database.audit("api.start", {"model_version": fraud.model_version(), "database": database.kind()})
    yield
    database.close()


app = FastAPI(
    title="FinTrust AI API",
    version="0.1.0",
    description="Fraud scoring, financial-access context and business efficiency readiness. "
    "Synthetic-data prototype: scores are recommendations for human reviewers; nothing is blocked.",
    lifespan=lifespan,
)

origins = [o.strip() for o in os.environ.get("FINTRUST_CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",") if o.strip()]
# Optional pattern for hosted front ends whose address changes per deploy (e.g. https://.*\.vercel\.app).
origin_regex = os.environ.get("FINTRUST_CORS_REGEX") or None
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_origin_regex=origin_regex,
                   allow_methods=["GET", "POST", "PATCH"],
                   allow_headers=["Content-Type", "Authorization", "X-API-Key", "X-Admin-Token"],
                   expose_headers=["X-RateLimit-Limit", "X-RateLimit-Remaining", "Idempotent-Replayed", "Retry-After"])

app.include_router(integration.v1)
app.include_router(integration.admin)
app.include_router(integration.sink)


@app.get("/api/health")
def health():
    review, high = fraud.thresholds()
    return {"status": "ok", "model_version": fraud.model_version(), "model_loaded": fraud._model is not None,
            "threshold_review": review, "threshold_high": high,
            "network_model": network.loaded().version if network.loaded() else None,
            "database": database.kind()}


@app.get("/api/overview")
def overview():
    return database.overview()


# ---------- Fraud ----------
@app.post("/api/fraud/score", response_model=FraudScore)
def score_transaction(t: TransactionInput, save: bool = Query(True, description="false = score only, don't store (the dashboard's simulated feed)")):
    """Scores with the full engine: ML model + behaviour profile of the sender and recipient."""
    result = engine.assess(t)
    if not save:
        return result  # no transaction_id: nothing was written
    payload = {**t.model_dump(mode="json"), "reference": result.reference}
    result.transaction_id = database.save_scored(payload, result.probability, result.risk_band, result.model_version)
    if result.risk_band != "normal":
        database.audit("fraud.flagged", {"transaction_id": result.transaction_id, "reference": result.reference, "band": result.risk_band,
                                         "model": result.model_version, "signals": [s.rule for s in result.signals]})
    return result


@app.post("/api/redteam/run")
def redteam_run():
    """Runs scripted evasion attacks and genuine controls in an isolated sandbox (live data untouched)."""
    out = redteam.run()
    database.audit("redteam.run", out["summary"])
    return out


@app.get("/api/transactions", response_model=list[StoredTransaction])
def list_transactions(limit: int = Query(50, ge=1, le=500), band: Optional[Literal["normal", "review", "high"]] = None):
    return database.list_transactions(limit, band)


@app.get("/api/transactions/{transaction_id}", response_model=StoredTransaction)
def get_transaction(transaction_id: str):
    tx = database.get_transaction(transaction_id)
    if not tx:
        raise HTTPException(404, "Transaction not found")
    return tx


@app.post("/api/transactions/{transaction_id}/review", response_model=StoredTransaction)
def review_transaction(transaction_id: str, body: ReviewInput, tasks: BackgroundTasks):
    if not database.get_transaction(transaction_id):
        raise HTTPException(404, "Transaction not found")
    database.save_review(transaction_id, body.decision, body.note)
    database.audit("review.decision", {"transaction_id": transaction_id, "decision": body.decision})
    integration.notify_reviewed(transaction_id, body.decision, body.note, tasks)  # tell the app that sent it
    return database.get_transaction(transaction_id)


# ---------- Financial access ----------
@app.get("/api/access/countries", response_model=list[CountryContext])
def countries():
    return COUNTRIES


@app.post("/api/access/assess", response_model=AccessAssessment)
def access_assess(p: AccessProfileInput):
    country = get_country(p.country)
    if not country:
        raise HTTPException(422, f"Unknown country code {p.country!r}")
    database.audit("access.assess", {"kind": p.kind, "country": country.iso3})  # no personal data stored
    return assess_access(p, country)


# ---------- Business efficiency ----------
@app.post("/api/business/efficiency-assess", response_model=EfficiencyAssessment)
def efficiency_assess(i: EfficiencyInput):
    database.audit("business.assess", {"sector": i.sector})
    return assess_efficiency(i)


# ---------- Model ----------
@app.get("/api/model/metrics")
def model_metrics():
    return get_metrics()


REPORTS_DIR = Path(__file__).resolve().parents[2] / "ml" / "reports"


@app.get("/api/model/other")
def other_models():
    """Network (IBM AML) model and the separate benchmark datasets, from the training reports."""
    def load(name):
        f = REPORTS_DIR / name
        return json.loads(f.read_text(encoding="utf-8")) if f.exists() else None
    aml = load("aml_report.json")
    network_summary = None
    if aml:
        network_summary = {k: aml[k] for k in ("dataset", "selected", "threshold", "test_rows", "test_laundering_rate", "test", "comparison", "limitations")}
        network_summary["top_features"] = list(aml.get("feature_importance", {}).items())[:6]
        network_summary["data"] = {k: aml["data_checks"].get(k) for k in ("rows", "laundering_rows", "accounts", "time_range")}
        network_summary["loaded_in_api"] = network.loaded() is not None
    return {"network": network_summary, "benchmarks": load("benchmarks.json")}


REPLAY_FILE = Path(__file__).resolve().parents[1] / "data" / "paysim_replay.json"


@app.get("/api/replay")
def replay_set():
    """Real held-out PaySim test transactions WITH their true labels, for the Monitor's replay mode.
    The labels are for scoring the model's answers on screen; they are never sent to the model."""
    if not REPLAY_FILE.exists():
        raise HTTPException(404, "No replay sample yet. Run ml/notebooks/make_replay_on_kaggle.ipynb and put paysim_replay.json in backend/data/.")
    return json.loads(REPLAY_FILE.read_text(encoding="utf-8"))
