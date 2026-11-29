import json

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

EMPTYING = {
    "transaction_type": "TRANSFER", "amount": 845000, "step": 3,
    "old_balance_origin": 845000, "new_balance_origin": 0,
    "old_balance_destination": 0, "new_balance_destination": 0,
}
SHOP = {
    "transaction_type": "PAYMENT", "amount": 420.5, "step": 14,
    "old_balance_origin": 5300, "new_balance_origin": 4879.5,
    "old_balance_destination": 0, "new_balance_destination": 0,
}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("FINTRUST_DB", str(tmp_path / "test.db"))
    from app.services import fraud
    monkeypatch.setattr(fraud, "MODEL_DIR", tmp_path / "no-model")
    from app.main import app
    with TestClient(app) as c:
        yield c


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["model_loaded"] is False


def test_score_flags_account_emptying_transfer(client):
    r = client.post("/api/fraud/score", json=EMPTYING)
    assert r.status_code == 200
    body = r.json()
    assert body["risk_band"] == "high"
    assert body["recommended_action"] == "hold"
    assert body["transaction_id"] is None  # sandbox: nothing stored
    assert any(x["feature"] == "origin_emptied" for x in body["reasons"])


def test_score_normal_payment(client):
    body = client.post("/api/fraud/score", json=SHOP).json()
    assert body["risk_band"] == "normal"
    assert body["recommended_action"] == "allow"


@pytest.mark.parametrize("patch", [
    {"amount": -5}, {"amount": 0}, {"transaction_type": "BITCOIN"}, {"step": 1.5}, {"old_balance_origin": "lots"},
])
def test_score_rejects_invalid_input(client, patch):
    assert client.post("/api/fraud/score", json={**EMPTYING, **patch}).status_code == 422


def test_score_rejects_missing_field(client):
    bad = dict(EMPTYING)
    del bad["amount"]
    assert client.post("/api/fraud/score", json=bad).status_code == 422


def _connected_app(client):
    key = client.post("/api/integrations/apps", json={"name": "Bank core"}).json()["api_key"]
    return {"Authorization": f"Bearer {key}"}


def test_transactions_and_review_flow(client):
    """The bank's own transactions arrive through /v1 and appear in its workspace."""
    h = _connected_app(client)
    tx_id = client.post("/v1/score", json=EMPTYING, headers=h).json()["transaction_id"]
    client.post("/v1/score", json=SHOP, headers=h)
    assert len(client.get("/api/transactions").json()) == 2
    assert len(client.get("/api/transactions?band=high").json()) == 1
    r = client.post(f"/api/transactions/{tx_id}/review", json={"decision": "held"})
    assert r.status_code == 200 and r.json()["review"]["decision"] == "held"
    assert client.get("/api/overview").json()["review_decisions"] == 1
    assert client.post("/api/transactions/TX-NOPE/review", json={"decision": "held"}).status_code == 404
    assert client.post(f"/api/transactions/{tx_id}/review", json={"decision": "deleted"}).status_code == 422


def test_access_assess(client):
    countries = client.get("/api/access/countries").json()
    assert len(countries) >= 5
    profile = {"kind": "business", "country": "GHA", "has_account": True, "receives_digital_payments": False,
               "saves_regularly": True, "has_id_document": True, "owns_mobile_phone": True, "uses_internet": False,
               "borrowed_formally": False, "keeps_records": False, "is_registered": False, "years_operating": 4}
    body = client.post("/api/access/assess", json=profile).json()
    assert 0 <= body["readiness_score"] <= 100
    assert body["country"]["iso3"] == "GHA"
    assert "not a credit approval" in body["disclaimer"]
    assert client.post("/api/access/assess", json={**profile, "country": "XXX"}).status_code == 422


def test_efficiency_assess(client):
    body = client.post("/api/business/efficiency-assess", json={
        "sector": "Retail shop", "energy_cost_band": "15-30%", "energy_source": "generator",
        "water_use": "not relevant", "tracks_resources": "no", "waste_practices": [], "upgrades": [],
    }).json()
    assert body["verification"] == "reported"
    assert "water" not in {p["key"] for p in body["pillars"]}
    assert any("solar" in r["title"].lower() for r in body["recommendations"])


def test_metrics_placeholder(client, tmp_path, monkeypatch):
    from app.services import metrics
    monkeypatch.setattr(metrics, "METRICS_FILE", tmp_path / "missing.json")
    m = client.get("/api/model/metrics").json()
    assert m["status"] == "placeholder"
    c = m["test"]["confusion"]
    assert c["tp"] + c["fn"] + c["fp"] + c["tn"] == m["dataset"]["rows"]


def test_trained_model_path(tmp_path, monkeypatch):
    """A real sklearn model saved to models/ is loaded and used for the probability."""
    import joblib
    from sklearn.linear_model import LogisticRegression
    from app.services import features, fraud

    rng = np.random.default_rng(0)
    n = 400
    df = pd.DataFrame({
        "type": rng.choice(["PAYMENT", "TRANSFER", "CASH_OUT"], n), "amount": rng.uniform(10, 1e6, n), "step": rng.integers(0, 700, n),
        "oldbalanceOrg": rng.uniform(0, 1e6, n), "oldbalanceDest": rng.uniform(0, 1e6, n),
    })
    df["newbalanceOrig"] = np.where(rng.random(n) < 0.2, 0, df["oldbalanceOrg"] * 0.5)
    df["newbalanceDest"] = df["oldbalanceDest"]
    y = (df["newbalanceOrig"] == 0).astype(int)
    model = LogisticRegression(max_iter=500).fit(features.build_features(df), y)

    mdir = tmp_path / "models"
    mdir.mkdir()
    joblib.dump(model, mdir / "model.joblib")
    (mdir / "model_meta.json").write_text(json.dumps({"version": "test-lr-1", "threshold_review": 0.3, "threshold_high": 0.7}))
    monkeypatch.setattr(fraud, "MODEL_DIR", mdir)
    monkeypatch.setenv("FINTRUST_DB", str(tmp_path / "t.db"))

    from app.main import app
    with TestClient(app) as c:
        assert c.get("/api/health").json()["model_version"] == "test-lr-1"
        body = c.post("/api/fraud/score", json=EMPTYING).json()
        assert body["model_version"] == "test-lr-1"
        assert 0 < body["probability"] < 1


def test_metrics_trained_file_is_consistent(client):
    """When a trained metrics.json is present, it is served as 'trained' and its numbers add up."""
    from app.services import metrics
    if not metrics.METRICS_FILE.exists():
        pytest.skip("no trained metrics.json in backend/models")
    m = client.get("/api/model/metrics").json()
    assert m["status"] == "trained"
    c = m["test"]["confusion"]
    assert c["tp"] + c["fn"] + c["fp"] + c["tn"] == m["dataset"]["rows"]
    assert abs(m["test"]["recall"] - c["tp"] / (c["tp"] + c["fn"])) < 1e-6


def test_replay_missing_then_present(client, tmp_path, monkeypatch):
    import app.main as main
    monkeypatch.setattr(main, "REPLAY_FILE", tmp_path / "none.json")
    assert client.get("/api/replay").status_code == 404
    f = tmp_path / "replay.json"
    f.write_text(json.dumps({"note": "x", "transactions": [{**EMPTYING, "is_fraud": True}]}))
    monkeypatch.setattr(main, "REPLAY_FILE", f)
    body = client.get("/api/replay").json()
    assert body["transactions"][0]["is_fraud"] is True


def test_identity_fields_and_reference(client):
    body = client.post("/api/fraud/score", json={**SHOP, "name_origin": "C-ID1", "name_destination": "M-ID2", "reference": "MOMO-123",
                                                 "channel": "ussd", "device_id": "dev-1", "location": "Kumasi"}).json()
    assert body["reference"] == "MOMO-123"
    h = _connected_app(client)
    tx_id = client.post("/v1/score", json={**SHOP, "reference": "MOMO-124", "channel": "ussd", "location": "Kumasi"}, headers=h).json()["transaction_id"]
    stored = client.get(f"/api/transactions/{tx_id}").json()["transaction"]
    assert stored["location"] == "Kumasi" and stored["channel"] == "ussd"
    assert client.post("/api/fraud/score", json={**SHOP, "channel": "carrier-pigeon"}).status_code == 422


def test_behaviour_catches_split_theft(client):
    """Each piece looks normal to the model; the behaviour layer sees the account being drained."""
    bal, bands = 500_000.0, []
    for i in range(4):
        piece = 110_000.0
        t = {"transaction_type": "TRANSFER", "amount": piece, "step": 14, "old_balance_origin": bal, "new_balance_origin": bal - piece,
             "old_balance_destination": 1000 + i * piece, "new_balance_destination": 1000 + (i + 1) * piece,
             "name_origin": "C-SPLITVICTIM", "name_destination": "C-SPLITMULE", "event_time": f"2026-11-20T14:{i * 5:02d}:00Z"}
        bands.append(client.post("/api/fraud/score", json=t).json()["risk_band"])
        bal -= piece
    assert bands[0] == "normal" and bands[-1] != "normal"


def test_redteam_runs_and_has_no_false_alarms(client, monkeypatch):
    """The claim is about the trained model, so load it (restored after the test)."""
    from pathlib import Path
    from app.services import fraud
    real = Path(__file__).resolve().parents[1] / "models"
    if not (real / "model.joblib").exists():
        pytest.skip("trained model not present")
    monkeypatch.setattr(fraud, "MODEL_DIR", real)
    monkeypatch.setattr(fraud, "_model", fraud._model)
    fraud.load_model()
    s = client.post("/api/redteam/run").json()["summary"]
    assert s["attacks"] >= 5 and s["controls"] >= 3
    assert s["engine_flagged"] >= s["model_flagged"]
    assert s["engine_false_alarms"] == 0


def test_sandbox_scoring_never_stores(client):
    """The dashboard's sandbox (sample feed, replay, manual checks) is scored by the real engine but not stored."""
    r = client.post("/api/fraud/score", json=EMPTYING)
    assert r.status_code == 200
    assert r.json()["risk_band"] == "high" and r.json()["transaction_id"] is None
    assert client.get("/api/transactions").json() == []
    assert client.get("/api/overview").json()["transactions_analysed"] == 0


def test_workspace_data_needs_admin_token(client, monkeypatch):
    monkeypatch.setenv("FINTRUST_ADMIN_TOKEN", "s3cret")
    for path in ["/api/transactions", "/api/overview", "/api/integrations/transactions", "/api/integrations/stats"]:
        assert client.get(path).status_code == 401, path
        assert client.get(path, headers={"X-Admin-Token": "s3cret"}).status_code == 200, path
    assert client.post("/api/transactions/TX-1/review", json={"decision": "held"}).status_code == 401
    # sandbox tools stay open for visitors
    assert client.post("/api/fraud/score", json=SHOP).status_code == 200
    assert client.post("/api/evaluate/batch", json={"session_id": "sess-open-1", "transactions": [SHOP]}).status_code == 200


def test_workspace_feed_stats_and_clear(client):
    h = _connected_app(client)
    client.post("/v1/score", json=EMPTYING, headers=h)
    client.post("/v1/score", json=SHOP, headers=h)
    feed = client.get("/api/integrations/transactions").json()
    assert len(feed) == 2 and feed[0]["app_name"] == "Bank core" and feed[0]["transaction"]["amount"]
    stats = client.get("/api/integrations/stats").json()
    assert stats["scored"] == 2 and stats["high"] == 1 and stats["open_alerts"] == 1 and stats["apps"] == 1
    assert client.post("/api/integrations/clear-data", json={"confirm": "yes"}).status_code == 422
    out = client.post("/api/integrations/clear-data", json={"confirm": "DELETE"}).json()
    assert out["deleted_transactions"] == 2
    assert client.get("/api/integrations/transactions").json() == []
    assert client.get("/api/integrations/stats").json()["apps"] == 1  # apps and keys are kept
    assert client.get("/v1/me", headers=h).status_code == 200


def test_evaluate_uses_history_within_a_file_and_stores_nothing(client):
    """A theft split into pieces: later rows in the same file see the earlier ones as history."""
    bal, rows = 500_000.0, []
    for i in range(4):
        piece = 110_000.0
        rows.append({"transaction_type": "TRANSFER", "amount": piece, "step": 14, "old_balance_origin": bal,
                     "new_balance_origin": bal - piece, "old_balance_destination": 1000 + i * piece,
                     "new_balance_destination": 1000 + (i + 1) * piece, "name_origin": "C-EV", "name_destination": "C-EVMULE",
                     "event_time": f"2026-11-20T14:{i * 5:02d}:00Z", "is_fraud": True, "reference": f"R{i}"})
        bal -= piece
    a = client.post("/api/evaluate/batch", json={"session_id": "session-abc", "transactions": rows[:2]}).json()
    b = client.post("/api/evaluate/batch", json={"session_id": "session-abc", "transactions": rows[2:]}).json()
    assert [x["reference"] for x in a + b] == ["R0", "R1", "R2", "R3"]
    assert a[0]["risk_band"] == "normal" and b[-1]["risk_band"] != "normal"
    assert client.get("/api/transactions").json() == []
    fresh = client.post("/api/evaluate/batch", json={"session_id": "session-new", "transactions": rows[3:]}).json()
    assert fresh[0]["probability"] < b[-1]["probability"]  # no history in a new session


def test_batch_engine_matches_one_by_one(monkeypatch):
    """assess_many (used by Test on your data) must give exactly the scores assess gives row by row."""
    import json as _json
    from pathlib import Path
    from app.schemas import TransactionInput
    from app.services import engine, fraud, network
    from app.services.behaviour import ProfileStore
    root = Path(__file__).resolve().parents[1]
    replay = root / "data" / "paysim_replay.json"
    if not (root / "models" / "model.joblib").exists() or not replay.exists():
        pytest.skip("trained model or replay sample not present")
    monkeypatch.setattr(fraud, "MODEL_DIR", root / "models")
    monkeypatch.setattr(fraud, "_model", fraud._model)
    monkeypatch.setattr(network, "_model", network._model)
    fraud.load_model()
    network.load()
    rows = _json.loads(replay.read_text(encoding="utf-8"))["transactions"][:300]
    ts = [TransactionInput(**{k: v for k, v in r.items() if k != "is_fraud"}) for r in rows]
    one_by_one = [engine.assess(t, store=s) for s in [ProfileStore()] for t in ts]
    batched = engine.assess_many(ts, ProfileStore())
    assert [r.risk_band for r in batched] == [r.risk_band for r in one_by_one]
    assert all(abs(a.probability - b.probability) < 1e-9 for a, b in zip(batched, one_by_one))
    assert [[s.rule for s in r.signals] for r in batched] == [[s.rule for s in r.signals] for r in one_by_one]
