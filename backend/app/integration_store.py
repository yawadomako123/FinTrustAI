"""Storage for connected apps: API keys, which transactions each app sent, reported outcomes
and webhook deliveries. Same database (PostgreSQL or SQLite) as database.py."""
from __future__ import annotations

import json

from .database import all as q_all, now, one, run, script

SCHEMA = """
CREATE TABLE IF NOT EXISTS apps (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  webhook_url TEXT,
  webhook_secret TEXT NOT NULL,
  notify_on TEXT NOT NULL DEFAULT 'review',
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked_at TEXT
);
CREATE TABLE IF NOT EXISTS app_transactions (
  transaction_id TEXT PRIMARY KEY REFERENCES scored_transactions(id),
  app_id TEXT NOT NULL REFERENCES apps(id),
  reference TEXT NOT NULL,
  result TEXT NOT NULL,
  UNIQUE(app_id, reference)
);
CREATE TABLE IF NOT EXISTS outcomes (
  transaction_id TEXT PRIMARY KEY REFERENCES scored_transactions(id),
  app_id TEXT,
  outcome TEXT NOT NULL,
  note TEXT,
  reported_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  app_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  event TEXT NOT NULL,
  transaction_id TEXT,
  url TEXT NOT NULL,
  status_code INTEGER,
  ok INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  error TEXT,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_apptx_app ON app_transactions(app_id);
CREATE INDEX IF NOT EXISTS ix_deliv_app ON webhook_deliveries(app_id, id);
"""

_APP_COLS = ["id", "name", "key_prefix", "webhook_url", "notify_on", "created_at", "last_used_at", "revoked_at"]


def ensure_schema() -> None:
    script(SCHEMA)


def _n(v) -> int:
    return int(v or 0)


# ---------- apps ----------
def create_app(app_id: str, name: str, key_prefix: str, key_hash: str, webhook_url: str | None,
               webhook_secret: str, notify_on: str) -> None:
    run("INSERT INTO apps(id, name, key_prefix, key_hash, webhook_url, webhook_secret, notify_on, created_at) "
        "VALUES (?,?,?,?,?,?,?,?)",
        (app_id, name, key_prefix, key_hash, webhook_url, webhook_secret, notify_on, now()))


def app_by_key_hash(key_hash: str) -> dict | None:
    return one(f"SELECT {', '.join(_APP_COLS)}, webhook_secret FROM apps WHERE key_hash = ? AND revoked_at IS NULL", (key_hash,))


def get_app(app_id: str) -> dict | None:
    return one(f"SELECT {', '.join(_APP_COLS)}, webhook_secret FROM apps WHERE id = ?", (app_id,))


def list_apps() -> list[dict]:
    cols = ", ".join("a." + c for c in _APP_COLS)
    rows = q_all(f"""
        SELECT {cols},
               COUNT(t.id) AS scored,
               SUM(CASE WHEN t.risk_band <> 'normal' THEN 1 ELSE 0 END) AS flagged,
               SUM(CASE WHEN t.risk_band <> 'normal' AND d.decision IS NULL AND o.outcome IS NULL THEN 1 ELSE 0 END) AS open_alerts,
               SUM(CASE WHEN o.outcome = 'fraud' THEN 1 ELSE 0 END) AS confirmed_fraud,
               SUM(CASE WHEN o.outcome = 'genuine' THEN 1 ELSE 0 END) AS confirmed_genuine
        FROM apps a
        LEFT JOIN app_transactions x ON x.app_id = a.id
        LEFT JOIN scored_transactions t ON t.id = x.transaction_id
        LEFT JOIN review_decisions d ON d.transaction_id = t.id
        LEFT JOIN outcomes o ON o.transaction_id = t.id
        GROUP BY a.id ORDER BY a.created_at DESC""")
    counts = ("scored", "flagged", "open_alerts", "confirmed_fraud", "confirmed_genuine")
    return [{**r, **{k: _n(r[k]) for k in counts}} for r in rows]


_UPDATABLE = {"webhook_url", "notify_on", "key_prefix", "key_hash", "revoked_at", "last_used_at"}


def update_app(app_id: str, **fields) -> None:
    allowed = {k: v for k, v in fields.items() if k in _UPDATABLE}
    if allowed:
        run(f"UPDATE apps SET {', '.join(f'{k} = ?' for k in allowed)} WHERE id = ?", (*allowed.values(), app_id))


# ---------- transactions sent by apps ----------
def link_transaction(tx_id: str, app_id: str, reference: str, result: dict) -> None:
    run("INSERT INTO app_transactions(transaction_id, app_id, reference, result) VALUES (?,?,?,?)",
        (tx_id, app_id, reference, json.dumps(result)))


def result_by_reference(app_id: str, reference: str) -> dict | None:
    r = one("SELECT result FROM app_transactions WHERE app_id = ? AND reference = ?", (app_id, reference))
    return json.loads(r["result"]) if r else None


def app_of_transaction(tx_id: str) -> str | None:
    r = one("SELECT app_id FROM app_transactions WHERE transaction_id = ?", (tx_id,))
    return r["app_id"] if r else None


_TX_SELECT = """
    SELECT x.transaction_id, x.result, x.reference, t.created_at, t.risk_band, t.payload,
           d.decision, d.note, d.decided_at, o.outcome, o.reported_at
    FROM app_transactions x JOIN scored_transactions t ON t.id = x.transaction_id
    LEFT JOIN review_decisions d ON d.transaction_id = t.id
    LEFT JOIN outcomes o ON o.transaction_id = t.id
    WHERE x.app_id = ?"""


def _tx(r: dict) -> dict:
    return {
        "transaction_id": r["transaction_id"], "reference": r["reference"], "created_at": r["created_at"],
        "transaction": json.loads(r["payload"]), "score": json.loads(r["result"]),
        "review": {"decision": r["decision"], "note": r["note"], "at": r["decided_at"]} if r["decision"] else None,
        "outcome": {"outcome": r["outcome"], "at": r["reported_at"]} if r["outcome"] else None,
    }


def app_transaction(app_id: str, tx_id: str) -> dict | None:
    r = one(_TX_SELECT + " AND x.transaction_id = ?", (app_id, tx_id))
    return _tx(r) if r else None


def app_transactions(app_id: str, limit: int = 50, open_alerts_only: bool = False) -> list[dict]:
    q = _TX_SELECT
    if open_alerts_only:
        q += " AND t.risk_band <> 'normal' AND d.decision IS NULL AND o.outcome IS NULL"
    q += " ORDER BY t.created_at DESC LIMIT ?"
    return [_tx(r) for r in q_all(q, (app_id, limit))]


def save_outcome(tx_id: str, app_id: str | None, outcome: str, note: str | None) -> None:
    run("INSERT INTO outcomes(transaction_id, app_id, outcome, note, reported_at) VALUES (?,?,?,?,?) "
        "ON CONFLICT(transaction_id) DO UPDATE SET outcome=excluded.outcome, note=excluded.note, reported_at=excluded.reported_at",
        (tx_id, app_id, outcome, note, now()))


# ---------- webhook deliveries ----------
def log_delivery(app_id: str, event_id: str, event: str, tx_id: str | None, url: str,
                 status_code: int | None, ok: bool, attempts: int, error: str | None) -> None:
    run("INSERT INTO webhook_deliveries(app_id, event_id, event, transaction_id, url, status_code, ok, attempts, error, at) "
        "VALUES (?,?,?,?,?,?,?,?,?,?)",
        (app_id, event_id, event, tx_id, url, status_code, int(ok), attempts, error, now()))


def list_deliveries(app_id: str, limit: int = 30) -> list[dict]:
    rows = q_all("SELECT * FROM webhook_deliveries WHERE app_id = ? ORDER BY id DESC LIMIT ?", (app_id, limit))
    return [{**r, "ok": bool(r["ok"])} for r in rows]


# ---------- the whole workspace (all connected systems) ----------
def workspace_transactions(limit: int = 100, band: str | None = None) -> list[dict]:
    q = """
        SELECT x.transaction_id, x.result, x.reference, x.app_id, a.name AS app_name, t.created_at, t.risk_band, t.payload,
               d.decision, d.note, d.decided_at, o.outcome, o.reported_at
        FROM app_transactions x JOIN scored_transactions t ON t.id = x.transaction_id
        JOIN apps a ON a.id = x.app_id
        LEFT JOIN review_decisions d ON d.transaction_id = t.id
        LEFT JOIN outcomes o ON o.transaction_id = t.id"""
    args: list = []
    if band:
        q += " WHERE t.risk_band = ?"
        args.append(band)
    q += " ORDER BY t.created_at DESC LIMIT ?"
    args.append(limit)
    return [{**_tx(r), "app_id": r["app_id"], "app_name": r["app_name"]} for r in q_all(q, args)]


def workspace_stats() -> dict:
    r = one("""
        SELECT COUNT(t.id) AS scored,
               SUM(CASE WHEN t.risk_band = 'high' THEN 1 ELSE 0 END) AS high,
               SUM(CASE WHEN t.risk_band = 'review' THEN 1 ELSE 0 END) AS review,
               SUM(CASE WHEN t.risk_band <> 'normal' AND d.decision IS NULL AND o.outcome IS NULL THEN 1 ELSE 0 END) AS open_alerts,
               SUM(CASE WHEN d.decision IS NOT NULL THEN 1 ELSE 0 END) AS decided,
               SUM(CASE WHEN o.outcome = 'fraud' THEN 1 ELSE 0 END) AS confirmed_fraud,
               SUM(CASE WHEN o.outcome = 'genuine' THEN 1 ELSE 0 END) AS confirmed_genuine
        FROM app_transactions x JOIN scored_transactions t ON t.id = x.transaction_id
        LEFT JOIN review_decisions d ON d.transaction_id = t.id
        LEFT JOIN outcomes o ON o.transaction_id = t.id""") or {}
    apps = one("SELECT COUNT(*) AS n, SUM(CASE WHEN webhook_url IS NOT NULL THEN 1 ELSE 0 END) AS hooks "
               "FROM apps WHERE revoked_at IS NULL") or {}
    return {**{k: _n(r.get(k)) for k in ("scored", "high", "review", "open_alerts", "decided", "confirmed_fraud", "confirmed_genuine")},
            "apps": _n(apps.get("n")), "apps_with_webhook": _n(apps.get("hooks"))}


def clear_transaction_data() -> dict:
    """Deletes every scored transaction, decision, outcome and webhook log. Connected apps and keys stay."""
    before = workspace_stats()["scored"]
    total = _n((one("SELECT COUNT(*) AS n FROM scored_transactions") or {}).get("n"))
    for table in ("webhook_deliveries", "outcomes", "review_decisions", "app_transactions", "scored_transactions"):
        run(f"DELETE FROM {table}")
    return {"deleted_transactions": total, "of_which_from_apps": before}
