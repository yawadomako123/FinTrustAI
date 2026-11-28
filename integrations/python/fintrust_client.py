"""FinTrust AI client for Python. Standard library only: copy this one file into your project.

    from fintrust_client import FinTrust

    ft = FinTrust(api_key=os.environ["FINTRUST_API_KEY"], base_url="https://your-fintrust-api")
    result = ft.score({
        "reference": "PAY-2026-000123",          # your own ID: retries with it are never double-scored
        "transaction_type": "TRANSFER", "amount": 2500.0, "step": 1,
        "old_balance_origin": 2600.0, "new_balance_origin": 100.0,
        "old_balance_destination": 0.0, "new_balance_destination": 2500.0,
        "name_origin": "C12345", "name_destination": "C67890",
        "channel": "app", "device_id": "dev-abc", "location": "Accra",
    })
    if result["recommended_action"] == "hold":
        ...  # pause the payment and wait for the transaction.reviewed webhook

Webhooks: check every request really came from FinTrust with verify_webhook(secret, raw_body, header).
"""
from __future__ import annotations

import hashlib
import hmac
import json
import time
import urllib.error
import urllib.request
from typing import Any, Iterable, Optional

__all__ = ["FinTrust", "FinTrustError", "verify_webhook"]


class FinTrustError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(f"FinTrust API {status}: {message}")
        self.status = status


class FinTrust:
    def __init__(self, api_key: str, base_url: str = "http://127.0.0.1:8000", timeout: float = 10.0, max_retries: int = 3):
        if not api_key:
            raise ValueError("api_key is required")
        self.api_key, self.base = api_key, base_url.rstrip("/")
        self.timeout, self.max_retries = timeout, max_retries

    # ---- calls ----
    def me(self) -> dict:
        """Which app the key belongs to. Use it to test your key."""
        return self._req("GET", "/v1/me")

    def score(self, transaction: dict) -> dict:
        """Score one transaction. Returns risk_band (normal/review/high), recommended_action
        (allow/review/hold), probability, reasons and transaction_id."""
        return self._req("POST", "/v1/score", transaction)

    def score_batch(self, transactions: Iterable[dict]) -> dict:
        """Score up to 200 transactions in order."""
        return self._req("POST", "/v1/score/batch", {"transactions": list(transactions)})

    def transaction(self, transaction_id: str) -> dict:
        return self._req("GET", f"/v1/transactions/{transaction_id}")

    def alerts(self, limit: int = 50) -> list[dict]:
        """Flagged transactions still waiting for a decision (if you poll instead of using webhooks)."""
        return self._req("GET", f"/v1/alerts?limit={int(limit)}")["alerts"]

    def report_outcome(self, transaction_id: str, outcome: str, note: Optional[str] = None) -> dict:
        """outcome = 'fraud' or 'genuine' (e.g. after a customer complaint or a confirmed payment)."""
        return self._req("POST", f"/v1/transactions/{transaction_id}/outcome", {"outcome": outcome, "note": note})

    # ---- transport: retries on network errors, 429 and 5xx with backoff ----
    def _req(self, method: str, path: str, body: Any = None) -> Any:
        data = json.dumps(body).encode() if body is not None else None
        for attempt in range(self.max_retries + 1):
            req = urllib.request.Request(self.base + path, data=data, method=method, headers={
                "Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json",
                "Accept": "application/json", "User-Agent": "fintrust-python/1.0"})
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as r:
                    return json.loads(r.read() or b"null")
            except urllib.error.HTTPError as e:
                retryable = e.code == 429 or e.code >= 500
                if not retryable or attempt == self.max_retries:
                    try:
                        detail = json.loads(e.read()).get("detail")
                    except Exception:  # noqa: BLE001
                        detail = e.reason
                    raise FinTrustError(e.code, str(detail)) from None
                wait = float(e.headers.get("Retry-After") or 0) or 0.5 * 2 ** attempt
            except (urllib.error.URLError, TimeoutError) as e:
                if attempt == self.max_retries:
                    raise FinTrustError(0, f"cannot reach {self.base}: {e}") from None
                wait = 0.5 * 2 ** attempt
            time.sleep(min(wait, 10))
        raise AssertionError("unreachable")


def verify_webhook(secret: str, raw_body: bytes, signature_header: str, tolerance: int = 300) -> bool:
    """True if the webhook was signed by FinTrust with your webhook secret and is less than
    `tolerance` seconds old. Always pass the RAW request body (before JSON parsing)."""
    try:
        parts = dict(p.split("=", 1) for p in signature_header.split(","))
        ts = int(parts["t"])
    except (ValueError, KeyError, AttributeError):
        return False
    if abs(time.time() - ts) > tolerance:
        return False
    expected = hmac.new(secret.encode(), f"{ts}.".encode() + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, parts.get("v1", ""))
