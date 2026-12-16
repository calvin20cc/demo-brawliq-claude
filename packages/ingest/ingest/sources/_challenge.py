"""Solver for ufcstats.com's SHA-256 proof-of-work anti-bot interstitial.

ufcstats serves a small "Checking your browser…" page to datacenter IPs instead
of real HTML: inline JS brute-forces an integer ``n`` until
``sha256(f"{nonce}:{n}")`` starts with a run of hex zeros, POSTs ``nonce``/``n``
to ``/__c`` (which sets a clearance cookie), then reloads. We replicate it in
pure Python so the worker can scrape without a headless browser. The difficulty
is tiny (a 2-zero prefix ⇒ ~256 hashes), so this is microseconds of work.
"""

from __future__ import annotations

import hashlib
import re
from urllib.parse import urljoin

import httpx

_MARKER = "Checking your browser"
_NONCE_RE = re.compile(r'nonce="([0-9a-f]+)"')
# The difficulty has been served two ways; accept both so a markup tweak
# doesn't break ingest:
#   target=new Array(2+1).join('0');  (original)  -> difficulty 2
#   target="00";                      (2026-12)    -> difficulty 2 (literal prefix)
_TARGET_ARRAY_RE = re.compile(r"target\s*=\s*new Array\((\d+)\+1\)")
_TARGET_LITERAL_RE = re.compile(r"""target\s*=\s*(["'])(0+)\1""")


def _parse_difficulty(body: str) -> int | None:
    array = _TARGET_ARRAY_RE.search(body)
    if array is not None:
        return int(array.group(1))
    literal = _TARGET_LITERAL_RE.search(body)
    if literal is not None:
        return len(literal.group(2))
    return None


# Safety bound: a legitimate difficulty is 2–4 zeros (≤ ~16M hashes). Anything
# beyond this means the scheme changed — fail loudly instead of spinning forever.
_MAX_ITER = 16_000_000


class ChallengeError(RuntimeError):
    """Raised when the anti-bot challenge is present but cannot be solved."""


def is_challenge(body: str) -> bool:
    """True if ``body`` is the proof-of-work interstitial, not real content."""
    return _MARKER in body and "/__c" in body


def solve_nonce(nonce: str, difficulty: int) -> int:
    """Return smallest ``n`` where ``sha256(nonce:n)`` has ``difficulty`` hex zeros."""
    if difficulty <= 0:
        # An empty target ("") matches every hash, so n=0 would always "solve" it.
        # A non-positive difficulty means the scheme changed — fail loudly.
        raise ChallengeError(f"invalid challenge difficulty: {difficulty}")
    target = "0" * difficulty
    n = 0
    while n < _MAX_ITER:
        if hashlib.sha256(f"{nonce}:{n}".encode()).hexdigest().startswith(target):
            return n
        n += 1
    raise ChallengeError(
        f"proof-of-work unsolved after {_MAX_ITER} iterations (difficulty={difficulty})"
    )


def pass_challenge(client: httpx.Client, url: str, body: str) -> int:
    """Solve the challenge in ``body`` and POST clearance to ``/__c`` (same origin).

    The clearance cookie lands on ``client``'s cookie jar, so the caller's retry
    GET on the same client returns real HTML. Returns the solved ``n`` (for logs/tests).
    """
    nonce_match = _NONCE_RE.search(body)
    difficulty = _parse_difficulty(body)
    if nonce_match is None or difficulty is None:
        raise ChallengeError(
            "challenge interstitial present but nonce/target not found"
        )
    nonce = nonce_match.group(1)
    n = solve_nonce(nonce, difficulty)
    clearance = client.post(
        urljoin(url, "/__c"),
        data={"nonce": nonce, "n": str(n)},
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    # A rejected clearance (403/429/5xx) must not look like success: otherwise the
    # caller burns a rate-limited retry and reports a misleading "still challenged".
    if clearance.status_code >= 400:
        raise ChallengeError(
            f"clearance POST to /__c rejected (status {clearance.status_code})"
        )
    return n
