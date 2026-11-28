"""SQLite store for scored transactions, review decisions and an audit log.

SQLite keeps setup to zero for the hackathon; the queries are plain SQL so moving
to PostgreSQL later is a connection-string change plus minor syntax.
"""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path

DB_PATH = Path(os.environ.get("FINTRUST_DB", Path(__file__).resolve().parents[1] / "data" / "fintrust.db"))
_lock = threading.Lock()
_conn: sqlite3.Connection | None = None

SCHEMA = """
CREATE TABLE IF NOT EXISTS scored_transactions (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  payload TEXT NOT NULL,
  probability REAL NOT NULL,
  risk_band TEXT NOT NULL,
  model_version TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS review_decisions (
  transaction_id TEXT PRIMARY KEY REFERENCES scored_transactions(id),
  decision TEXT NOT NULL,
  note TEXT,
  decided_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  event TEXT NOT NULL,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS ix_tx_created ON scored_transactions(created_at);
"""


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def connect(path: Path | str | None = None) -> sqlite3.Connection:
    global _conn
    p = Path(path) if path else DB_PATH
    if str(p) != ":memory:":
        p.parent.mkdir(parents=True, exist_ok=True)
    _conn = sqlite3.connect(str(p), check_same_thread=False)
    _conn.row_factory = sqlite3.Row
    _conn.executescript(SCHEMA)
    return _conn


def db() -> sqlite3.Connection:
    return _conn or connect()


def audit(event: str, detail: dict | None = None) -> None:
    with _lock:
        db().execute("INSERT INTO audit_events(at, event, detail) VALUES (?,?,?)", (now(), event, json.dumps(detail or {})))
        db().commit()


def save_scored(payload: dict, probability: float, risk_band: str, model_version: str) -> str:
    tx_id = "TX-" + uuid.uuid4().hex[:10].upper()
    with _lock:
        db().execute(
            "INSERT INTO scored_transactions(id, created_at, payload, probability, risk_band, model_version) VALUES (?,?,?,?,?,?)",
            (tx_id, now(), json.dumps(payload), probability, risk_band, model_version),
        )
        db().commit()
    return tx_id


def _row(r: sqlite3.Row) -> dict:
    out = {
        "id": r["id"], "created_at": r["created_at"], "transaction": json.loads(r["payload"]),
        "probability": r["probability"], "risk_band": r["risk_band"], "model_version": r["model_version"], "review": None,
    }
    if r["decision"]:
        out["review"] = {"decision": r["decision"], "note": r["note"], "at": r["decided_at"]}
    return out


_SELECT = """SELECT t.*, d.decision, d.note, d.decided_at FROM scored_transactions t
             LEFT JOIN review_decisions d ON d.transaction_id = t.id"""


def list_transactions(limit: int = 50, band: str | None = None) -> list[dict]:
    q, args = _SELECT, []
    if band:
        q += " WHERE t.risk_band = ?"
        args.append(band)
    q += " ORDER BY t.created_at DESC LIMIT ?"
    args.append(limit)
    return [_row(r) for r in db().execute(q, args).fetchall()]


def get_transaction(tx_id: str) -> dict | None:
    r = db().execute(_SELECT + " WHERE t.id = ?", (tx_id,)).fetchone()
    return _row(r) if r else None


def save_review(tx_id: str, decision: str, note: str | None) -> None:
    with _lock:
        db().execute(
            "INSERT INTO review_decisions(transaction_id, decision, note, decided_at) VALUES (?,?,?,?) "
            "ON CONFLICT(transaction_id) DO UPDATE SET decision=excluded.decision, note=excluded.note, decided_at=excluded.decided_at",
            (tx_id, decision, note, now()),
        )
        db().commit()


def overview() -> dict:
    c = db()
    total, high, review = c.execute(
        "SELECT COUNT(*), SUM(risk_band='high'), SUM(risk_band='review') FROM scored_transactions"
    ).fetchone()
    decided = c.execute("SELECT COUNT(*) FROM review_decisions").fetchone()[0]
    assessed = dict(c.execute("SELECT event, COUNT(*) FROM audit_events WHERE event IN ('access.assess','business.assess') GROUP BY event").fetchall())
    return {
        "transactions_analysed": total or 0, "alerts_high": high or 0, "alerts_review": review or 0,
        "review_decisions": decided, "profiles_assessed": assessed.get("access.assess", 0),
        "businesses_assessed": assessed.get("business.assess", 0),
    }
