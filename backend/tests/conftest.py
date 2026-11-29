"""Test database setup.

By default every test uses its own temporary SQLite file (each test's fixture sets FINTRUST_DB).
To run the same tests against PostgreSQL, set FINTRUST_TEST_DATABASE_URL: each test then gets a
fresh, empty schema `fintrust_test`, so real data in the database is never touched.

    set FINTRUST_TEST_DATABASE_URL=postgresql://user:pass@host/db
    .venv\\Scripts\\python -m pytest -q
"""
import os

import pytest

PG_URL = os.environ.get("FINTRUST_TEST_DATABASE_URL")
SCHEMA = "fintrust_test"


def _reset_schema() -> None:
    import psycopg

    with psycopg.connect(PG_URL, autocommit=True) as c:
        c.execute(f"DROP SCHEMA IF EXISTS {SCHEMA} CASCADE")
        c.execute(f"CREATE SCHEMA {SCHEMA}")


@pytest.fixture(autouse=True)
def _database(monkeypatch):
    if PG_URL:
        _reset_schema()
        monkeypatch.setenv("DATABASE_URL", PG_URL)
        monkeypatch.setenv("FINTRUST_DB_SCHEMA", SCHEMA)
    else:
        monkeypatch.delenv("DATABASE_URL", raising=False)  # never hit a real database by accident
    yield
    from app import database
    database.close()
    if PG_URL:
        import psycopg

        with psycopg.connect(PG_URL, autocommit=True) as c:
            c.execute(f"DROP SCHEMA IF EXISTS {SCHEMA} CASCADE")
