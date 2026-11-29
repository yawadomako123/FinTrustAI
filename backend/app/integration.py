"""Integration API: how other apps (a mobile-money wallet, a bank, a payment gateway) plug into FinTrust.

Connected app  ->  POST /v1/score            (one transaction, before the money moves)
               ->  POST /v1/score/batch      (up to 200, e.g. end-of-day or back-fill)
               <-  webhook transaction.flagged   (instantly, when a payment is review / high risk)
               <-  webhook transaction.reviewed  (when a FinTrust reviewer clears / holds it)
               ->  GET  /v1/alerts           (polling alternative to webhooks)
               ->  POST /v1/transactions/{id}/outcome  (confirmed fraud / genuine, e.g. after a customer complaint)

Every /v1 call needs the app's API key:  Authorization: Bearer ft_live_...   (or X-API-Key).
Keys are stored only as SHA-256 hashes; the full key is shown once, when created or rotated.

The dashboard manages apps through /api/integrations/... . If FINTRUST_ADMIN_TOKEN is set (do this on any
public server) those endpoints need the header X-Admin-Token.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import threading
import time
import uuid
from collections import defaultdict, deque
from typing import Literal, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field

from . import database
from . import integration_store as store
from .schemas import FraudScore, TransactionInput
from .services import engine, webhooks
from .services.behaviour import ProfileStore

# ---------- keys ----------
KEY_PREFIX = "ft_live_"


def _hash(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


def _new_key() -> tuple[str, str, str]:
    key = KEY_PREFIX + secrets.token_urlsafe(30)
    return key, key[: len(KEY_PREFIX) + 6], _hash(key)


# ---------- rate limit (per app, in memory) ----------
RATE_PER_MINUTE = int(os.environ.get("FINTRUST_RATE_LIMIT", "600"))
_hits: dict[str, deque[float]] = defaultdict(deque)
_hits_lock = threading.Lock()


def _rate_limit(app_id: str, cost: int, response: Response) -> None:
    now = time.monotonic()
    with _hits_lock:
        q = _hits[app_id]
        while q and now - q[0] > 60:
            q.popleft()
        if len(q) + cost > RATE_PER_MINUTE:
            retry = int(60 - (now - q[0])) + 1 if q else 60
            raise HTTPException(429, f"Rate limit is {RATE_PER_MINUTE} transactions per minute", headers={"Retry-After": str(retry)})
        q.extend([now] * cost)
        remaining = RATE_PER_MINUTE - len(q)
    response.headers["X-RateLimit-Limit"] = str(RATE_PER_MINUTE)
    response.headers["X-RateLimit-Remaining"] = str(remaining)


# ---------- behaviour profiles: one per app, so account IDs from different providers never mix ----------
_profiles: dict[str, ProfileStore] = {}
_profiles_lock = threading.Lock()


def profiles_for(app_id: str) -> ProfileStore:
    with _profiles_lock:
        return _profiles.setdefault(app_id, ProfileStore())


# ---------- auth dependencies ----------
def current_app(authorization: Optional[str] = Header(default=None), x_api_key: Optional[str] = Header(default=None)) -> dict:
    key = x_api_key or (authorization[7:].strip() if authorization and authorization.lower().startswith("bearer ") else None)
    if not key:
        raise HTTPException(401, "Missing API key. Send 'Authorization: Bearer <key>'.", headers={"WWW-Authenticate": "Bearer"})
    app = store.app_by_key_hash(_hash(key))
    if not app:
        raise HTTPException(401, "Invalid or revoked API key.", headers={"WWW-Authenticate": "Bearer"})
    store.update_app(app["id"], last_used_at=database.now())
    return app


def require_admin(x_admin_token: Optional[str] = Header(default=None)) -> None:
    token = os.environ.get("FINTRUST_ADMIN_TOKEN")
    if token and not (x_admin_token and hmac.compare_digest(x_admin_token, token)):
        raise HTTPException(401, "Admin token required (X-Admin-Token).")


# ---------- schemas ----------
class BatchInput(BaseModel):
    transactions: list[TransactionInput] = Field(min_length=1, max_length=200)


class OutcomeInput(BaseModel):
    outcome: Literal["fraud", "genuine"]
    note: Optional[str] = Field(default=None, max_length=500)


class AppCreate(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    webhook_url: Optional[str] = Field(default=None, max_length=500)
    notify_on: Literal["review", "high"] = "review"


class AppUpdate(BaseModel):
    webhook_url: Optional[str] = Field(default=None, max_length=500)
    notify_on: Optional[Literal["review", "high"]] = None


def _public(app: dict) -> dict:
    return {k: app.get(k) for k in ("id", "name", "key_prefix", "webhook_url", "notify_on", "created_at", "last_used_at", "revoked_at")}


def _flag_event(result: FraudScore, t: TransactionInput) -> dict:
    return webhooks.build_event("transaction.flagged", {
        "transaction_id": result.transaction_id, "reference": result.reference,
        "risk_band": result.risk_band, "recommended_action": result.recommended_action,
        "probability": round(result.probability, 4),
        "reasons": [r.label for r in result.reasons if r.direction == "raises"][:5],
        "signals": [s.rule for s in result.signals],
        "transaction": t.model_dump(mode="json", exclude_none=True),
    })


def _score_one(app: dict, t: TransactionInput, tasks: BackgroundTasks) -> tuple[FraudScore, bool]:
    """Returns (result, replayed). Same reference from the same app -> the stored result (safe retries)."""
    if t.reference:
        prior = store.result_by_reference(app["id"], t.reference)
        if prior:
            return FraudScore(**prior), True
    result = engine.assess(t, store=profiles_for(app["id"]))
    payload = {**t.model_dump(mode="json"), "reference": result.reference}
    result.transaction_id = database.save_scored(payload, result.probability, result.risk_band, result.model_version)
    store.link_transaction(result.transaction_id, app["id"], result.reference, result.model_dump(mode="json"))
    if result.risk_band != "normal":
        database.audit("fraud.flagged", {"transaction_id": result.transaction_id, "reference": result.reference,
                                         "band": result.risk_band, "app": app["id"], "signals": [s.rule for s in result.signals]})
    if webhooks.wants(app, result.risk_band):
        tasks.add_task(webhooks.deliver, app, _flag_event(result, t))
    return result, False


# =====================================================================================
# /v1 : called by connected apps with their API key
# =====================================================================================
v1 = APIRouter(prefix="/v1", tags=["Integration API (v1)"])


@v1.get("/me")
def me(app: dict = Depends(current_app)):
    """Which app this key belongs to (handy to test a key)."""
    return {**_public(app), "rate_limit_per_minute": RATE_PER_MINUTE}


@v1.post("/score", response_model=FraudScore)
def v1_score(t: TransactionInput, response: Response, tasks: BackgroundTasks, app: dict = Depends(current_app)):
    """Score one transaction before the money moves. Send your own `reference`: retrying with the same
    reference returns the original result instead of scoring it twice."""
    _rate_limit(app["id"], 1, response)
    result, replayed = _score_one(app, t, tasks)
    if replayed:
        response.headers["Idempotent-Replayed"] = "true"
    return result


@v1.post("/score/batch")
def v1_score_batch(body: BatchInput, response: Response, tasks: BackgroundTasks, app: dict = Depends(current_app)):
    """Score up to 200 transactions in order (earlier ones count as history for later ones)."""
    _rate_limit(app["id"], len(body.transactions), response)
    results = [_score_one(app, t, tasks)[0] for t in body.transactions]
    counts = {b: sum(r.risk_band == b for r in results) for b in ("normal", "review", "high")}
    return {"count": len(results), "by_band": counts, "results": results}


@v1.get("/transactions/{transaction_id}")
def v1_transaction(transaction_id: str, app: dict = Depends(current_app)):
    """A transaction this app sent, with its score, any reviewer decision and any reported outcome."""
    tx = store.app_transaction(app["id"], transaction_id)
    if not tx:
        raise HTTPException(404, "Transaction not found for this app")
    return tx


@v1.get("/alerts")
def v1_alerts(limit: int = Query(50, ge=1, le=200), app: dict = Depends(current_app)):
    """Flagged transactions with no decision or outcome yet. Poll this if you can't receive webhooks."""
    return {"alerts": store.app_transactions(app["id"], limit, open_alerts_only=True)}


@v1.post("/transactions/{transaction_id}/outcome")
def v1_outcome(transaction_id: str, body: OutcomeInput, app: dict = Depends(current_app)):
    """Tell FinTrust what really happened (e.g. the customer reported it, or it was confirmed genuine).
    These labels measure live accuracy and become training data for the next model."""
    if not store.app_transaction(app["id"], transaction_id):
        raise HTTPException(404, "Transaction not found for this app")
    store.save_outcome(transaction_id, app["id"], body.outcome, body.note)
    database.audit("outcome.reported", {"transaction_id": transaction_id, "app": app["id"], "outcome": body.outcome})
    return store.app_transaction(app["id"], transaction_id)


# =====================================================================================
# /api/integrations : used by the FinTrust dashboard to manage connected apps
# =====================================================================================
admin = APIRouter(prefix="/api/integrations", tags=["Integrations (dashboard)"], dependencies=[Depends(require_admin)])


def _get_or_404(app_id: str) -> dict:
    app = store.get_app(app_id)
    if not app:
        raise HTTPException(404, "App not found")
    return app


def _checked(url: Optional[str]) -> Optional[str]:
    if not url:
        return None
    try:
        return webhooks.check_url(url.strip())
    except webhooks.UnsafeWebhookURL as e:
        raise HTTPException(422, str(e)) from e


@admin.get("/apps")
def list_apps():
    return store.list_apps()


@admin.post("/apps", status_code=201)
def create_app(body: AppCreate):
    """Creates a connected app. The API key and webhook secret are returned ONCE: store them safely."""
    key, prefix, key_hash = _new_key()
    app_id = "app_" + uuid.uuid4().hex[:12]
    secret = "whsec_" + secrets.token_urlsafe(24)
    store.create_app(app_id, body.name.strip(), prefix, key_hash, _checked(body.webhook_url), secret, body.notify_on)
    database.audit("integration.app_created", {"app": app_id, "name": body.name})
    return {**_public(store.get_app(app_id)), "api_key": key, "webhook_secret": secret}


@admin.patch("/apps/{app_id}")
def update_app(app_id: str, body: AppUpdate):
    _get_or_404(app_id)
    fields = body.model_dump(exclude_unset=True)
    if "webhook_url" in fields:
        fields["webhook_url"] = _checked(fields["webhook_url"])
    store.update_app(app_id, **fields)
    return _public(store.get_app(app_id))


@admin.post("/apps/{app_id}/rotate-key")
def rotate_key(app_id: str):
    """Issues a new key; the old one stops working immediately."""
    app = _get_or_404(app_id)
    if app["revoked_at"]:
        raise HTTPException(409, "App is revoked")
    key, prefix, key_hash = _new_key()
    store.update_app(app_id, key_prefix=prefix, key_hash=key_hash)
    database.audit("integration.key_rotated", {"app": app_id})
    return {**_public(store.get_app(app_id)), "api_key": key}


@admin.post("/apps/{app_id}/revoke")
def revoke(app_id: str):
    _get_or_404(app_id)
    store.update_app(app_id, revoked_at=database.now())
    database.audit("integration.app_revoked", {"app": app_id})
    return _public(store.get_app(app_id))


@admin.get("/apps/{app_id}/secret")
def webhook_secret(app_id: str):
    return {"webhook_secret": _get_or_404(app_id)["webhook_secret"]}


@admin.post("/apps/{app_id}/test-webhook")
def test_webhook(app_id: str):
    """Sends a signed test event right now and reports what the receiver answered."""
    app = _get_or_404(app_id)
    if not app["webhook_url"]:
        raise HTTPException(422, "Set a webhook URL first")
    return webhooks.deliver(app, webhooks.build_event("test.ping", {"message": "Webhook connected to FinTrust AI", "app": app["name"]}))


@admin.get("/apps/{app_id}/deliveries")
def deliveries(app_id: str, limit: int = Query(30, ge=1, le=200)):
    _get_or_404(app_id)
    return store.list_deliveries(app_id, limit)


@admin.get("/apps/{app_id}/transactions")
def app_transactions(app_id: str, limit: int = Query(50, ge=1, le=200), open_only: bool = False):
    _get_or_404(app_id)
    return store.app_transactions(app_id, limit, open_alerts_only=open_only)


def notify_reviewed(transaction_id: str, decision: str, note: Optional[str], tasks: BackgroundTasks) -> None:
    """Called when a FinTrust reviewer decides on a transaction: tells the app that sent it, so it can
    release or keep holding the money."""
    app_id = store.app_of_transaction(transaction_id)
    app = store.get_app(app_id) if app_id else None
    if not app or not app["webhook_url"] or app["revoked_at"]:
        return
    tx = store.app_transaction(app_id, transaction_id)
    tasks.add_task(webhooks.deliver, app, webhooks.build_event("transaction.reviewed", {
        "transaction_id": transaction_id, "reference": tx["reference"] if tx else None,
        "decision": decision, "note": note,
        "action": {"cleared": "release", "held": "keep_holding", "escalated": "keep_holding"}[decision],
    }))


# =====================================================================================
# Built-in test receiver, so a webhook can be tried without running your own server.
# =====================================================================================
sink = APIRouter(prefix="/api/webhook-test", tags=["Integrations (dashboard)"])
_received: dict[str, deque] = defaultdict(lambda: deque(maxlen=25))


@sink.post("/{app_id}", include_in_schema=False)
async def receive(app_id: str, request: Request):
    app = store.get_app(app_id)
    if not app:
        raise HTTPException(404, "Unknown app")
    body = await request.body()
    valid = webhooks.verify(app["webhook_secret"], body, request.headers.get("FinTrust-Signature", ""))
    try:
        import json
        event = json.loads(body)
    except ValueError:
        event = None
    _received[app_id].appendleft({"at": database.now(), "signature_valid": valid,
                                  "type": (event or {}).get("type"), "event": event})
    if not valid:
        raise HTTPException(400, "Bad signature")
    return {"received": True}


@admin.get("/transactions")
def workspace_transactions(limit: int = Query(100, ge=1, le=500), band: Optional[Literal["normal", "review", "high"]] = None):
    """Recent transactions from every connected system, newest first (the Monitor's main view)."""
    return store.workspace_transactions(limit, band)


@admin.get("/stats")
def workspace_stats():
    """Counts for the Overview and the setup checklist."""
    return store.workspace_stats()


class ClearInput(BaseModel):
    confirm: Literal["DELETE"]


@admin.post("/clear-data")
def clear_data(body: ClearInput):
    """Deletes all scored transactions, decisions, outcomes and webhook logs (e.g. after testing).
    Connected apps and their keys are kept. Cannot be undone."""
    out = store.clear_transaction_data()
    _profiles.clear()
    database.audit("workspace.cleared", out)
    return out


@admin.get("/apps/{app_id}/received")
def received(app_id: str):
    """What the built-in test receiver got for this app (newest first)."""
    _get_or_404(app_id)
    return list(_received[app_id])
