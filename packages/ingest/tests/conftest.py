"""Shared fixtures and fakes for the ingest test suite (no live network / Supabase)."""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from ingest.config import get_settings
from ingest.db import get_db

FIXTURES = Path(__file__).parent / "fixtures"


def fixture(name: str) -> str:
    """Read an archived HTML fixture by file name."""
    return (FIXTURES / name).read_text(encoding="utf-8")


REQUIRED_ENV = {
    "SUPABASE_URL": "https://fake.supabase.co",
    "SUPABASE_SECRET_KEY": "sb_secret_fake",
    "BRAWLIQ_ENV": "test",
}


class FakeBucket:
    """Records uploads instead of hitting Supabase Storage."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, bytes, dict[str, str]]] = []

    def upload(
        self, path: str, file: bytes, file_options: dict[str, str]
    ) -> dict[str, str]:
        self.calls.append((path, file, file_options))
        return {"path": path}


class FakeStorage:
    """Stand-in for supabase-py's storage client (the slice we use: ``from_``)."""

    def __init__(self) -> None:
        self.bucket = FakeBucket()
        self.last_bucket: str | None = None

    def from_(self, bucket: str) -> FakeBucket:
        self.last_bucket = bucket
        return self.bucket


@pytest.fixture
def ingest_env(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """Set the required env vars and reset cached singletons around the test."""
    for key, value in REQUIRED_ENV.items():
        monkeypatch.setenv(key, value)
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    get_settings.cache_clear()
    get_db.cache_clear()
    yield
    get_settings.cache_clear()
    get_db.cache_clear()


@pytest.fixture
def fake_storage() -> FakeStorage:
    return FakeStorage()


class _Result:
    def __init__(self, data: list[dict[str, Any]]) -> None:
        self.data = data


class _Query:
    """Chainable stand-in for supabase-py's PostgREST query builder."""

    def __init__(self, db: FakeDB, table: str) -> None:
        self._db = db
        self._table = table
        self._op: str | None = None
        self._payload: Any = None
        self._on_conflict: str | None = None
        self._filters: dict[str, Any] = {}
        self._order_col: str | None = None
        self._range: tuple[int, int] | None = None

    def insert(self, data: dict[str, Any]) -> _Query:
        self._op = "insert"
        self._payload = data
        return self

    def upsert(self, data: Any, on_conflict: str | None = None) -> _Query:
        self._op = "upsert"
        self._payload = data
        self._on_conflict = on_conflict
        return self

    def update(self, data: dict[str, Any]) -> _Query:
        self._op = "update"
        self._payload = data
        return self

    def select(self, *_cols: str) -> _Query:
        if self._op is None:
            self._op = "select"
        return self

    def eq(self, col: str, val: Any) -> _Query:
        self._filters[col] = val
        return self

    def order(self, col: str) -> _Query:
        self._order_col = col
        return self

    def range(self, start: int, end: int) -> _Query:
        """Mirror supabase-py's `.range(start, end)`: an inclusive position slice,
        used by `ingest/db.py`'s pagination helper to page past PostgREST's
        default row cap."""
        self._range = (start, end)
        return self

    def _matches(self, row: dict[str, Any]) -> bool:
        return all(row.get(k) == v for k, v in self._filters.items())

    def execute(self) -> _Result:
        rows = self._db.tables.setdefault(self._table, [])
        if self._op == "insert":
            items = (
                self._payload if isinstance(self._payload, list) else [self._payload]
            )
            out = []
            for item in items:
                row = {**item, "id": item.get("id") or str(uuid.uuid4())}
                rows.append(row)
                out.append(row)
            self._db.calls.append(("insert", self._table, items, None))
            return _Result(out)
        if self._op == "upsert":
            items = (
                self._payload if isinstance(self._payload, list) else [self._payload]
            )
            keys = self._on_conflict.split(",") if self._on_conflict else []
            out = []
            for item in items:
                existing = next(
                    (
                        r
                        for r in rows
                        if keys and all(r.get(k) == item.get(k) for k in keys)
                    ),
                    None,
                )
                if existing is not None:
                    existing.update(item)
                    out.append(existing)
                else:
                    row = {**item, "id": item.get("id") or str(uuid.uuid4())}
                    rows.append(row)
                    out.append(row)
            self._db.calls.append(("upsert", self._table, items, self._on_conflict))
            return _Result(out)
        if self._op == "update":
            matched = [r for r in rows if self._matches(r)]
            for row in matched:
                row.update(self._payload)
            self._db.calls.append(("update", self._table, self._payload, self._filters))
            return _Result(matched)
        matched = [r for r in rows if self._matches(r)]
        if self._order_col is not None:
            matched = sorted(matched, key=lambda r: r.get(self._order_col))
        if self._range is not None:
            start, end = self._range
            matched = matched[start : end + 1]  # inclusive end, like supabase-py
        return _Result(matched)


class _RpcCall:
    """Chainable stand-in for supabase-py's `.rpc(name, params).execute()`.

    Only ``replace_fighter_ratings`` is implemented (the one RPC the ingest
    worker calls, Story 7.1) — it mirrors the real Postgres function's
    delete-then-insert-per-league semantics directly against ``db.tables``.
    """

    def __init__(self, db: FakeDB, name: str, params: dict[str, Any]) -> None:
        self._db = db
        self._name = name
        self._params = params

    def execute(self) -> _Result:
        if self._name != "replace_fighter_ratings":
            raise NotImplementedError(f"FakeDB.rpc: unhandled function {self._name!r}")
        league_id = self._params["p_league_id"]
        data_source = self._params["p_data_source"]
        history_table = self._db.tables.setdefault("fighter_rating_history", [])
        ratings_table = self._db.tables.setdefault("fighter_ratings", [])
        history_table[:] = [r for r in history_table if r.get("league_id") != league_id]
        ratings_table[:] = [r for r in ratings_table if r.get("league_id") != league_id]
        for row in self._params["p_history"]:
            history_table.append(
                {
                    **row,
                    "id": str(uuid.uuid4()),
                    "league_id": league_id,
                    "data_source": data_source,
                }
            )
        for row in self._params["p_ratings"]:
            ratings_table.append(
                {
                    **row,
                    "id": str(uuid.uuid4()),
                    "league_id": league_id,
                    "data_source": data_source,
                }
            )
        self._db.calls.append(("rpc", self._name, self._params, None))
        return _Result([])


class FakeDB:
    """In-memory stand-in for the supabase-py client's table API."""

    def __init__(self) -> None:
        self.tables: dict[str, list[dict[str, Any]]] = {}
        self.calls: list[tuple[str, str, Any, Any]] = []
        self.storage = FakeStorage()

    def table(self, name: str) -> _Query:
        return _Query(self, name)

    def rpc(self, name: str, params: dict[str, Any]) -> _RpcCall:
        return _RpcCall(self, name, params)
