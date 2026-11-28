"""Integration API: keys, scoring, idempotency, alerts, outcomes, webhooks, admin token, rate limit."""
import json

import httpx
import pytest
from fastapi.testclient import TestClient

EMPTYING = {
    "transaction_type": "TRANSFER", "amount": 845000, "step": 3,
    "old_balance_origin": 845000, "new_balance_origin": 0,
    "old_balance_destination": 0, "new_balance_destination": 0,
    "name_origin": "C100", "name_destination": "C200",
}
SHOP = {
    "transaction_type": "PAYMENT", "amount": 420.5, "step": 14,
    "old_balance_origin": 5300, "new_balance_origin": 4879.5,
    "old_balance_destination": 0, "new_balance_destination": 0,
    "name_origin": "C300", "name_destination": "M400",
}


@pytest.fixture
def sent(monkeypatch):
    """Captures webhook POSTs instead of sending them."""
    calls = []

    def fake_post(url, content, headers, **_):
        calls.append({"url": url, "body": content, "headers": headers})
        return httpx.Response(200)

    from app.services import webhooks
    monkeypatch.setattr(webhooks.httpx, "post", fake_post)
    monkeypatch.setattr(webhooks, "RETRY_DELAYS", (0.0, 0.0, 0.0))
    return calls


@pytest.fixture
def client(tmp_path, monkeypatch, sent):
    monkeypatch.setenv("FINTRUST_DB", str(tmp_path / "test.db"))
    monkeypatch.delenv("FINTRUST_ADMIN_TOKEN", raising=False)
    from app.services import fraud
    monkeypatch.setattr(fraud, "MODEL_DIR", tmp_path / "no-model")
    from app import integration
    integration._hits.clear()
    integration._profiles.clear()
    from app.main import app
    with TestClient(app) as c:
        yield c


def make_app(client, **kw):
    r = client.post("/api/integrations/apps", json={"name": "Wallet", "webhook_url": "https://hooks.example.com/ft", **kw})
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["api_key"].startswith("ft_live_") and body["webhook_secret"].startswith("whsec_")
    return body, {"Authorization": f"Bearer {body['api_key']}"}


def test_v1_needs_a_valid_key(client):
    assert client.post("/v1/score", json=SHOP).status_code == 401
    assert client.post("/v1/score", json=SHOP, headers={"Authorization": "Bearer ft_live_nope"}).status_code == 401


def test_key_is_never_stored_or_listed(client):
    app, _ = make_app(client)
    listed = client.get("/api/integrations/apps").json()[0]
    assert "api_key" not in listed and app["api_key"] not in json.dumps(listed)
    assert listed["key_prefix"] == app["api_key"][: len(listed["key_prefix"])]


def test_score_flags_and_sends_signed_webhook(client, sent):
    app, h = make_app(client)
    r = client.post("/v1/score", json={**EMPTYING, "reference": "PAY-1"}, headers=h)
    assert r.status_code == 200
    body = r.json()
    assert body["risk_band"] == "high" and body["reference"] == "PAY-1" and body["transaction_id"]
    assert r.headers["X-RateLimit-Limit"]

    assert len(sent) == 1
    event = json.loads(sent[0]["body"])
    assert event["type"] == "transaction.flagged" and event["data"]["reference"] == "PAY-1"
    from app.services.webhooks import verify
    assert verify(app["webhook_secret"], sent[0]["body"], sent[0]["headers"]["FinTrust-Signature"])
    assert not verify("whsec_wrong", sent[0]["body"], sent[0]["headers"]["FinTrust-Signature"])

    d = client.get(f"/api/integrations/apps/{app['id']}/deliveries").json()
    assert d[0]["ok"] and d[0]["event"] == "transaction.flagged"


def test_normal_payment_sends_no_webhook(client, sent):
    _, h = make_app(client)
    assert client.post("/v1/score", json=SHOP, headers=h).json()["risk_band"] == "normal"
    assert sent == []


def test_same_reference_is_not_scored_twice(client, sent):
    _, h = make_app(client)
    a = client.post("/v1/score", json={**EMPTYING, "reference": "PAY-9"}, headers=h)
    b = client.post("/v1/score", json={**EMPTYING, "reference": "PAY-9"}, headers=h)
    assert a.json()["transaction_id"] == b.json()["transaction_id"]
    assert b.headers.get("Idempotent-Replayed") == "true"
    assert len(sent) == 1


def test_apps_cannot_see_each_others_transactions(client):
    _, h1 = make_app(client)
    _, h2 = make_app(client, name="Bank")
    tx = client.post("/v1/score", json=EMPTYING, headers=h1).json()["transaction_id"]
    assert client.get(f"/v1/transactions/{tx}", headers=h1).status_code == 200
    assert client.get(f"/v1/transactions/{tx}", headers=h2).status_code == 404
    assert client.post(f"/v1/transactions/{tx}/outcome", json={"outcome": "fraud"}, headers=h2).status_code == 404


def test_alerts_outcome_and_review_loop(client, sent):
    app, h = make_app(client)
    tx = client.post("/v1/score", json={**EMPTYING, "reference": "PAY-2"}, headers=h).json()["transaction_id"]
    client.post("/v1/score", json=SHOP, headers=h)
    alerts = client.get("/v1/alerts", headers=h).json()["alerts"]
    assert [a["transaction_id"] for a in alerts] == [tx]

    # reviewer holds it in the dashboard -> the app is told
    client.post(f"/api/transactions/{tx}/review", json={"decision": "held"})
    reviewed = [json.loads(c["body"]) for c in sent if json.loads(c["body"])["type"] == "transaction.reviewed"]
    assert reviewed and reviewed[0]["data"]["action"] == "keep_holding"
    assert client.get("/v1/alerts", headers=h).json()["alerts"] == []

    # the app confirms it was fraud
    out = client.post(f"/v1/transactions/{tx}/outcome", json={"outcome": "fraud"}, headers=h).json()
    assert out["outcome"]["outcome"] == "fraud"
    stats = client.get("/api/integrations/apps").json()[0]
    assert stats["scored"] == 2 and stats["flagged"] == 1 and stats["confirmed_fraud"] == 1


def test_batch_keeps_order_and_counts(client):
    _, h = make_app(client)
    r = client.post("/v1/score/batch", json={"transactions": [SHOP, EMPTYING, SHOP]}, headers=h).json()
    assert r["count"] == 3 and r["by_band"]["high"] == 1
    assert [x["risk_band"] for x in r["results"]] == ["normal", "high", "normal"]


def test_revoked_and_rotated_keys_stop_working(client):
    app, h = make_app(client)
    new = client.post(f"/api/integrations/apps/{app['id']}/rotate-key").json()["api_key"]
    assert client.get("/v1/me", headers=h).status_code == 401
    h2 = {"X-API-Key": new}
    assert client.get("/v1/me", headers=h2).json()["name"] == "Wallet"
    client.post(f"/api/integrations/apps/{app['id']}/revoke")
    assert client.get("/v1/me", headers=h2).status_code == 401


def test_rate_limit(client, monkeypatch):
    from app import integration
    monkeypatch.setattr(integration, "RATE_PER_MINUTE", 2)
    _, h = make_app(client)
    assert client.post("/v1/score", json=SHOP, headers=h).status_code == 200
    assert client.post("/v1/score", json=SHOP, headers=h).status_code == 200
    r = client.post("/v1/score", json=SHOP, headers=h)
    assert r.status_code == 429 and r.headers["Retry-After"]


def test_admin_token_protects_app_management(client, monkeypatch):
    monkeypatch.setenv("FINTRUST_ADMIN_TOKEN", "s3cret")
    assert client.get("/api/integrations/apps").status_code == 401
    assert client.get("/api/integrations/apps", headers={"X-Admin-Token": "s3cret"}).status_code == 200


def test_private_webhook_urls_blocked_on_public_servers(client, monkeypatch):
    monkeypatch.setenv("FINTRUST_BLOCK_PRIVATE_WEBHOOKS", "1")
    for url in ["http://hooks.example.com/x", "https://127.0.0.1/x", "https://localhost/x", "https://10.0.0.5/x"]:
        r = client.post("/api/integrations/apps", json={"name": "x", "webhook_url": url})
        assert r.status_code == 422, url
    assert client.post("/api/integrations/apps", json={"name": "x", "webhook_url": "ftp://a/b"}).status_code == 422


def test_built_in_receiver_checks_signatures(client):
    from app.services.webhooks import build_event, sign
    app, _ = make_app(client)
    body = json.dumps(build_event("test.ping", {"ok": True})).encode()
    good = client.post(f"/api/webhook-test/{app['id']}", content=body, headers={"FinTrust-Signature": sign(app["webhook_secret"], body)})
    bad = client.post(f"/api/webhook-test/{app['id']}", content=body, headers={"FinTrust-Signature": sign("whsec_x", body)})
    assert good.status_code == 200 and bad.status_code == 400
    got = client.get(f"/api/integrations/apps/{app['id']}/received").json()
    assert [g["signature_valid"] for g in got] == [False, True]
