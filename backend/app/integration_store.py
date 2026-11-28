"""Storage for connected apps: API keys, which transactions each app sent, reported outcomes
and webhook deliveries. Same SQLite database as database.py."""
from __future__ import annotations

import json
import sqlite3

from .database import _lock, db, now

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
    db().executescript(SCHEMA)


# ---------- apps ----------
def create_app(app_id: str, name: str, key_prefix: str, key_hash: str, webhook_url: str | None,
               webhook_secret: str, notify_on: str) -> None:
    with _lock:
        db().execute(
            "INSERT INTO apps(id, name, key_prefix, key_hash, webhook_url, webhook_secret, notify_on, created_at) "
            "VALUES (?,?,?,?,?,?,?,?)",
            (app_id, name, key_prefix, key_hash, webhook_url, webhook_secret, notify_on, now()),
        )
        db().commit()


def app_by_key_hash(key_hash: str) -> dict | None:
    r = db().execute(f"SELECT {', '.join(_APP_COLS)}, webhook_secret FROM apps WHERE key_hash = ? AND revoked_at IS NULL",
                     (key_hash,)).fetchone()
    return dict(r) if r else None


def get_app(app_id: str) -> dict | None:
    r = db().execute(f"SELECT {', '.join(_APP_COLS)}, webhook_secret FROM apps WHERE id = ?", (app_id,)).fetchone()
    return dict(r) if r else None


def list_apps() -> list[dict]:
    cols = ", ".join("a." + c for c in _APP_COLS)
    rows = db().execute(f"""
        SELECT {cols},
               COUNT(t.id) AS scored,
               COALESCE(SUM(t.risk_band != 'normal'), 0) AS flagged,
               COALESCE(SUM(t.risk_band != 'normal' AND d.decision IS NULL AND o.outcome IS NULL), 0) AS open_alerts,
               COALESCE(SUM(o.outcome = 'fraud'), 0) AS confirmed_fraud,
               COALESCE(SUM(o.outcome = 'genuine'), 0) AS confirmed_genuine
        FROM apps a
        LEFT JOIN app_transactions x ON x.app_id = a.id
        LEFT JOIN scored_transactions t ON t.id = x.transaction_id
        LEFT JOIN review_decisions d ON d.transaction_id = t.id
        LEFT JOIN outcomes o ON o.transaction_id = t.id
        GROUP BY a.id ORDER BY a.created_at DESC""").fetchall()
    return [dict(r) for r in rows]


_UPDATABLE = {"webhook_url", "notify_on", "key_prefix", "key_hash", "revoked_at", "last_used_at"}


def update_app(app_id: str, **fields) -> None:
    allowed = {k: v for k, v in fields.items() if k in _UPDATABLE}
    if not allowed:
        return
    with _lock:
        db().execute(f"UPDATE apps SET {', '.join(f'{k} = ?' for k in allowed)} WHERE id = ?", (*allowed.values(), app_id))
        db().commit()


# ---------- transactions sent by apps ----------
def link_transaction(tx_id: str, app_id: str, reference: str, result: dict) -> None:
    with _lock:
        db().execute("INSERT INTO app_transactions(transaction_id, app_id, reference, result) VALUES (?,?,?,?)",
                     (tx_id, app_id, reference, json.dumps(result)))
        db().commit()


def result_by_reference(app_id: str, reference: str) -> dict | None:
    r = db().execute("SELECT result FROM app_transactions WHERE app_id = ? AND reference = ?", (app_id, reference)).fetchone()
    return json.loads(r["result"]) if r else None


def app_of_transaction(tx_id: str) -> str | None:
    r = db().execute("SELECT app_id FROM app_transactions WHERE transaction_id = ?", (tx_id,)).fetchone()
    return r["app_id"] if r else None


_TX_SELECT = """
    SELECT x.transaction_id, x.result, x.reference, t.created_at, t.risk_band, t.payload,
           d.decision, d.note, d.decided_at, o.outcome, o.reported_at
    FROM app_transactions x JOIN scored_transactions t ON t.id = x.transaction_id
    LEFT JOIN review_decisions d ON d.transaction_id = t.id
    LEFT JOIN outcomes o ON o.transaction_id = t.id
    WHERE x.app_id = ?"""


def _tx(r: sqlite3.Row) -> dict:
    return {
        "transaction_id": r["transaction_id"], "reference": r["reference"], "created_at": r["created_at"],
        "transaction": json.loads(r["payload"]), "score": json.loads(r["result"]),
        "review": {"decision": r["decision"], "note": r["note"], "at": r["decided_at"]} if r["decision"] else None,
        "outcome": {"outcome": r["outcome"], "at": r["reported_at"]} if r["outcome"] else None,
    }


def app_transaction(app_id: str, tx_id: str) -> dict | None:
    r = db().execute(_TX_SELECT + " AND x.transaction_id = ?", (app_id, tx_id)).fetchone()
    return _tx(r) if r else None


def app_transactions(app_id: str, limit: int = 50, open_alerts_only: bool = False) -> list[dict]:
    q = _TX_SELECT
    if open_alerts_only:
        q += " AND t.risk_band != 'normal' AND d.decision IS NULL AND o.outcome IS NULL"
    q += " ORDER BY t.created_at DESC LIMIT ?"
    return [_tx(r) for r in db().execute(q, (app_id, limit)).fetchall()]


def save_outcome(tx_id: str, app_id: str | None, outcome: str, note: str | None) -> None:
    with _lock:
        db().execute(
            "INSERT INTO outcomes(transaction_id, app_id, outcome, note, reported_at) VALUES (?,?,?,?,?) "
            "ON CONFLICT(transaction_id) DO UPDATE SET outcome=excluded.outcome, note=excluded.note, reported_at=excluded.reported_at",
            (tx_id, app_id, outcome, note, now()),
        )
        db().commit()


# ---------- webhook deliveries ----------
def log_delivery(app_id: str, event_id: str, event: str, tx_id: str | None, url: str,
                 status_code: int | None, ok: bool, attempts: int, error: str | None) -> None:
    with _lock:
        db().execute(
            "INSERT INTO webhook_deliveries(app_id, event_id, event, transaction_id, url, status_code, ok, attempts, error, at) "
            "VALUES (?,?,?,?,?,?,?,?,?,?)",
            (app_id, event_id, event, tx_id, url, status_code, int(ok), attempts, error, now()),
        )
        db().commit()


def list_deliveries(app_id: str, limit: int = 30) -> list[dict]:
    rows = db().execute("SELECT * FROM webhook_deliveries WHERE app_id = ? ORDER BY id DESC LIMIT ?", (app_id, limit)).fetchall()
    return [{**dict(r), "ok": bool(r["ok"])} for r in rows]
