"""Signed webhooks to connected apps.

Every event is POSTed as JSON with the header

    FinTrust-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>" with the app's webhook secret>

so the receiver can check it really came from FinTrust and is fresh (see verify()). Failed deliveries are
retried (3 attempts) and every attempt is logged so the dashboard can show it.
"""
from __future__ import annotations

import hashlib
import hmac
import ipaddress
import json
import logging
import os
import socket
import time
import uuid
from datetime import datetime, timezone
from urllib.parse import urlparse

import httpx

from .. import integration_store as store

log = logging.getLogger("fintrust.webhooks")
RETRY_DELAYS = (0.0, 1.0, 3.0)
TIMEOUT = 5.0
TOLERANCE_SECONDS = 300


class UnsafeWebhookURL(ValueError):
    pass


def _block_private() -> bool:
    return os.environ.get("FINTRUST_BLOCK_PRIVATE_WEBHOOKS", "").lower() in {"1", "true", "yes"}


def check_url(url: str) -> str:
    """Rejects anything that is not an http(s) URL. On a public server (FINTRUST_BLOCK_PRIVATE_WEBHOOKS=1)
    it also requires https and refuses addresses inside private networks, so the API can't be used to
    reach internal services."""
    p = urlparse(url)
    if p.scheme not in {"http", "https"} or not p.hostname:
        raise UnsafeWebhookURL("Webhook URL must start with http:// or https://")
    if _block_private():
        if p.scheme != "https":
            raise UnsafeWebhookURL("Webhook URL must use https")
        try:
            infos = socket.getaddrinfo(p.hostname, p.port or 443, proto=socket.IPPROTO_TCP)
        except socket.gaierror as e:
            raise UnsafeWebhookURL(f"Cannot resolve {p.hostname}") from e
        for info in infos:
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified:
                raise UnsafeWebhookURL("Webhook URL points to a private or local address")
    return url


def sign(secret: str, body: bytes, ts: int | None = None) -> str:
    ts = int(time.time()) if ts is None else ts
    mac = hmac.new(secret.encode(), f"{ts}.".encode() + body, hashlib.sha256).hexdigest()
    return f"t={ts},v1={mac}"


def verify(secret: str, body: bytes, header: str, tolerance: int = TOLERANCE_SECONDS) -> bool:
    """What a receiver does: recompute the HMAC and check the timestamp is recent (stops replays)."""
    try:
        parts = dict(p.split("=", 1) for p in header.split(","))
        ts = int(parts["t"])
    except (ValueError, KeyError):
        return False
    if abs(time.time() - ts) > tolerance:
        return False
    expected = sign(secret, body, ts).split("v1=", 1)[1]
    return hmac.compare_digest(expected, parts.get("v1", ""))


def build_event(event: str, data: dict) -> dict:
    return {"id": "evt_" + uuid.uuid4().hex[:20], "type": event,
            "created_at": datetime.now(timezone.utc).isoformat(), "data": data}


def deliver(app: dict, event: dict) -> dict:
    """Sends one event with retries. Returns the logged result. Safe to run in a background task."""
    url = app.get("webhook_url")
    tx_id = (event.get("data") or {}).get("transaction_id")
    if not url:
        return {"ok": False, "error": "No webhook URL set"}
    body = json.dumps(event, separators=(",", ":")).encode()
    status, error, attempts = None, None, 0
    for delay in RETRY_DELAYS:
        if delay:
            time.sleep(delay)
        attempts += 1
        try:
            check_url(url)  # re-checked on every send (DNS can change)
            r = httpx.post(url, content=body, timeout=TIMEOUT, follow_redirects=False, headers={
                "Content-Type": "application/json", "User-Agent": "FinTrust-Webhooks/1.0",
                "FinTrust-Event-Id": event["id"], "FinTrust-Event": event["type"],
                "FinTrust-Signature": sign(app["webhook_secret"], body),
            })
            status = r.status_code
            if 200 <= r.status_code < 300:
                error = None
                break
            error = f"HTTP {r.status_code}"
            if 400 <= r.status_code < 500 and r.status_code not in (408, 429):
                break  # the receiver rejected it; retrying will not help
        except UnsafeWebhookURL as e:
            error = str(e)
            break
        except httpx.HTTPError as e:
            error = type(e).__name__ + (f": {e}" if str(e) else "")
    ok = error is None
    store.log_delivery(app["id"], event["id"], event["type"], tx_id, url, status, ok, attempts, error)
    if not ok:
        log.warning("Webhook %s to %s failed after %d attempts: %s", event["type"], url, attempts, error)
    return {"ok": ok, "status_code": status, "attempts": attempts, "error": error, "event_id": event["id"]}


BAND_RANK = {"normal": 0, "review": 1, "high": 2}


def wants(app: dict, risk_band: str) -> bool:
    """notify_on = 'review' (review + high) or 'high' (high only)."""
    return bool(app.get("webhook_url")) and BAND_RANK[risk_band] >= BAND_RANK.get(app.get("notify_on") or "review", 1)
