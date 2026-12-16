"""Cached read-only Supabase client for the ML service.

Uses the secret key so it can read all tables regardless of RLS.
Pattern mirrors packages/ingest/ingest/db.py.
"""

from __future__ import annotations

from functools import lru_cache
from typing import TYPE_CHECKING

from supabase import create_client

from .config import get_settings

if TYPE_CHECKING:
    from supabase import Client


@lru_cache
def get_db() -> Client:
    """Return the cached supabase-py client (authed with the secret key)."""
    settings = get_settings()
    return create_client(settings.supabase_url, settings.supabase_secret_key)


def clear_db_cache() -> None:
    """Invalidate the cached client — needed in tests."""
    get_db.cache_clear()
