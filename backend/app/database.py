"""Storage for scored transactions, review decisions and an audit log.

Two backends, same SQL:
- PostgreSQL when DATABASE_URL is set (the hosted API: data survives restarts and redeploys).
- SQLite otherwise (local development: zero setup, file in backend/data/, or FINTRUST_DB).

Queries are written once with `?` placeholders; for PostgreSQL they are converted to `%s`.
Other modules use only all() / one() / run() / script() and never a driver directly.
"""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

DEFAULT_SQLITE = Path(__file__).resolve().parents[1] / "data" / "fintrust.db"

_lock = threading.RLock()  # serialises SQLite access (one shared connection)
_sqlite: Optional[sqlite3.Connection] = None
_pool: Any = None  # psycopg_pool.ConnectionPool when using PostgreSQL
_kind = "sqlite"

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


# ---------------------------------------------------------------- connection
def kind() -> str:
    """'postgres' or 'sqlite' (shown by /api/health)."""
    return _kind


def connect(path: Path | str | None = None) -> None:
    """Opens the database chosen by the environment and creates missing tables."""
    global _sqlite, _pool, _kind
    close()
    url = os.environ.get("DATABASE_URL")
    if url:
        from psycopg.rows import dict_row
        from psycopg_pool import ConnectionPool

        kwargs: dict[str, Any] = {"autocommit": True, "row_factory": dict_row}
        if schema := os.environ.get("FINTRUST_DB_SCHEMA"):  # used by the test suite
            kwargs["options"] = f"-c search_path={schema}"
        _pool = ConnectionPool(url, min_size=1, max_size=int(os.environ.get("FINTRUST_DB_POOL", "5")), kwargs=kwargs,
                               check=ConnectionPool.check_connection, open=True, timeout=30)
        _kind = "postgres"
    else:
        p = Path(path or os.environ.get("FINTRUST_DB") or DEFAULT_SQLITE)
        if str(p) != ":memory:":
            p.parent.mkdir(parents=True, exist_ok=True)
        _sqlite = sqlite3.connect(str(p), check_same_thread=False)
        _sqlite.row_factory = sqlite3.Row
        _kind = "sqlite"
    script(SCHEMA)


def close() -> None:
    global _sqlite, _pool
    if _pool is not None:
        _pool.close()
        _pool = None
    if _sqlite is not None:
        _sqlite.close()
        _sqlite = None


def _ensure() -> None:
    if _pool is None and _sqlite is None:
        connect()


def _pg_sql(sql: str) -> str:
    return sql.replace("?", "%s")


def _pg_ddl(sql: str) -> str:
    return sql.replace("INTEGER PRIMARY KEY AUTOINCREMENT", "BIGSERIAL PRIMARY KEY")


# ---------------------------------------------------------------- query helpers
def all(sql: str, args: tuple | list = ()) -> list[dict]:  # noqa: A001 - deliberate short name
    _ensure()
    if _kind == "postgres":
        with _pool.connection() as c:
            return list(c.execute(_pg_sql(sql), args).fetchall())
    with _lock:
        return [dict(r) for r in _sqlite.execute(sql, args).fetchall()]


def one(sql: str, args: tuple | list = ()) -> Optional[dict]:
    rows = all(sql, args)
    return rows[0] if rows else None


def run(sql: str, args: tuple | list = ()) -> None:
    _ensure()
    if _kind == "postgres":
        with _pool.connection() as c:
            c.execute(_pg_sql(sql), args)
        return
    with _lock:
        _sqlite.execute(sql, args)
        _sqlite.commit()


def script(sql: str) -> None:
    """Runs several ;-separated DDL statements (no placeholders)."""
    _ensure()
    if _kind == "postgres":
        with _pool.connection() as c:
            for stmt in (s.strip() for s in _pg_ddl(sql).split(";")):
                if stmt:
                    c.execute(stmt)
        return
    with _lock:
        _sqlite.executescript(sql)


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------------- domain queries
def audit(event: str, detail: dict | None = None) -> None:
    run("INSERT INTO audit_events(at, event, detail) VALUES (?,?,?)", (now(), event, json.dumps(detail or {})))


def save_scored(payload: dict, probability: float, risk_band: str, model_version: str) -> str:
    tx_id = "TX-" + uuid.uuid4().hex[:10].upper()
    run("INSERT INTO scored_transactions(id, created_at, payload, probability, risk_band, model_version) VALUES (?,?,?,?,?,?)",
        (tx_id, now(), json.dumps(payload), float(probability), risk_band, model_version))
    return tx_id


def _row(r: dict) -> dict:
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
    return [_row(r) for r in all(q, args)]


def get_transaction(tx_id: str) -> dict | None:
    r = one(_SELECT + " WHERE t.id = ?", (tx_id,))
    return _row(r) if r else None


def save_review(tx_id: str, decision: str, note: str | None) -> None:
    run("INSERT INTO review_decisions(transaction_id, decision, note, decided_at) VALUES (?,?,?,?) "
        "ON CONFLICT(transaction_id) DO UPDATE SET decision=excluded.decision, note=excluded.note, decided_at=excluded.decided_at",
        (tx_id, decision, note, now()))


def overview() -> dict:
    t = one("""SELECT COUNT(*) AS total,
                      COALESCE(SUM(CASE WHEN risk_band = 'high' THEN 1 ELSE 0 END), 0) AS high,
                      COALESCE(SUM(CASE WHEN risk_band = 'review' THEN 1 ELSE 0 END), 0) AS review
               FROM scored_transactions""")
    decided = one("SELECT COUNT(*) AS n FROM review_decisions")["n"]
    assessed = {r["event"]: r["n"] for r in all(
        "SELECT event, COUNT(*) AS n FROM audit_events WHERE event IN ('access.assess','business.assess') GROUP BY event")}
    return {
        "transactions_analysed": int(t["total"]), "alerts_high": int(t["high"]), "alerts_review": int(t["review"]),
        "review_decisions": int(decided), "profiles_assessed": int(assessed.get("access.assess", 0)),
        "businesses_assessed": int(assessed.get("business.assess", 0)),
    }
