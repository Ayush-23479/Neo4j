from __future__ import annotations

import asyncio
import re
from datetime import UTC, datetime

import bcrypt

from app import auth
from app.auth import Role
from app.errors import ApiError
from app.graph.client import GraphClient

USERNAME_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{2,31}$")
RESERVED = frozenset({"analyst", "admin"})
MIN_PASSWORD = 10
MAX_PASSWORD_BYTES = 72  # bcrypt ignores everything after 72 bytes, so refuse longer ones
MAX_APP_USERS = 200  # starting value: keeps a public demo from filling the store


def _hash(password: bytes) -> str:
    return bcrypt.hashpw(password, bcrypt.gensalt()).decode()


# Checked when the username is unknown, so a wrong name and a wrong password take equal time.
_DUMMY_HASH = _hash(b"no-such-user-placeholder")


def clean_username(username: str) -> str:
    return username.strip().lower()


def validate_new_credentials(username: str, password: str) -> str:
    """Return the cleaned username, or raise a 422-style ApiError."""
    name = clean_username(username)
    if not USERNAME_RE.match(name):
        raise ApiError(
            422,
            "invalid_username",
            "Username must be 3 to 32 characters: lowercase letters, digits, dot, dash, "
            "or underscore.",
        )
    raw = password.encode()
    if len(password) < MIN_PASSWORD or len(raw) > MAX_PASSWORD_BYTES:
        raise ApiError(
            422,
            "invalid_password",
            f"Password must be {MIN_PASSWORD} to {MAX_PASSWORD_BYTES} characters.",
        )
    if password.lower() == name:
        raise ApiError(422, "invalid_password", "Password must not be the same as the username.")
    return name


async def register_user(
    graph: GraphClient, username: str, password: str
) -> tuple[str, Role, int]:
    """Create a viewer account and sign it in. Returns (token, role, seconds until expiry)."""
    name = validate_new_credentials(username, password)
    if name in RESERVED:
        raise ApiError(409, "username_taken", "That username is not available.")
    digest = await asyncio.to_thread(_hash, password.encode())
    async with graph.write_lock:  # one writer: the check and the create cannot interleave
        if await graph.run_named("get_app_user", {"username": name}):
            raise ApiError(409, "username_taken", "That username is not available.")
        count = (await graph.run_named("count_app_users", {}))[0]["n"]
        if count >= MAX_APP_USERS:
            raise ApiError(
                503, "registration_closed", "New accounts are not accepted right now."
            )
        now = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        await graph.run_write(
            "create_app_user", {"username": name, "passwordHash": digest, "now": now}
        )
    token, ttl = auth.issue_token(name, "viewer")
    return token, "viewer", ttl


async def login_any(
    graph: GraphClient, username: str, password: str
) -> tuple[str, Role, int]:
    """Sign in a seeded demo user (analyst, admin) or a registered viewer."""
    if username in auth._DEMO_PASSWORDS:  # noqa: SLF001
        return auth.login(username, password)
    name = clean_username(username)
    rows = []
    if USERNAME_RE.match(name):
        rows = await graph.run_named("get_app_user", {"username": name})
    stored = rows[0]["passwordHash"] if rows else _DUMMY_HASH
    raw = password.encode()
    too_long = len(raw) > MAX_PASSWORD_BYTES
    ok = await asyncio.to_thread(
        bcrypt.checkpw, raw[:MAX_PASSWORD_BYTES], stored.encode()
    )
    if not rows or too_long or not ok:
        raise ApiError(401, "invalid_credentials", "Wrong username or password.")
    token, ttl = auth.issue_token(name, "viewer")
    return token, "viewer", ttl