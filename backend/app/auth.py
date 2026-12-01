"""Task 15: basic login with analyst and admin roles. Deny by default.

Users come from the environment (ANALYST_PASSWORD, ADMIN_PASSWORD). Only with DEMO_MODE=local do
they fall back to documented synthetic demo passwords. Tokens are short-lived JWTs (HS256) that
carry the role. Task 18 hardens this further (rate limits, secret rotation).
"""
from __future__ import annotations

import hmac
import os
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

import jwt
from fastapi import Depends, Request

from app.config import get_settings
from app.errors import ApiError

Role = Literal["analyst", "admin"]

_DEMO_PASSWORDS = {"analyst": "analyst-demo", "admin": "admin-demo"}
_PROCESS_SECRET = secrets.token_urlsafe(48)  # used only when JWT_SECRET is unset (local mode)


class User:
    def __init__(self, username: str, role: Role) -> None:
        self.username = username
        self.role = role


def _secret() -> str:
    return get_settings().jwt_secret or _PROCESS_SECRET


def _expected_password(username: str) -> str | None:
    configured = os.getenv(f"{username.upper()}_PASSWORD")
    if configured:
        return configured
    if get_settings().demo_mode == "local":
        return _DEMO_PASSWORDS.get(username)
    return None


def login(username: str, password: str) -> tuple[str, Role, int]:
    """Check the credentials and return (token, role, seconds until expiry)."""
    expected = _expected_password(username) if username in _DEMO_PASSWORDS else None
    # Compare even when the user is unknown, so timing does not reveal valid usernames.
    ok = hmac.compare_digest(password.encode(), (expected or secrets.token_hex(8)).encode())
    if expected is None or not ok:
        raise ApiError(401, "invalid_credentials", "Wrong username or password.")
    role: Role = "admin" if username == "admin" else "analyst"
    ttl = get_settings().jwt_ttl_minutes * 60
    now = datetime.now(UTC)
    token = jwt.encode(
        {"sub": username, "role": role, "iat": now, "exp": now + timedelta(seconds=ttl)},
        _secret(),
        algorithm="HS256",
    )
    return token, role, ttl


def current_user(request: Request) -> User:
    """The caller from the Bearer token. Always required, also in local mode."""
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        raise ApiError(401, "unauthorized", "Missing or invalid Authorization header.")
    try:
        claims = jwt.decode(
            header[len("Bearer "):], _secret(), algorithms=["HS256"], options={"require": ["exp"]}
        )
    except jwt.PyJWTError:
        raise ApiError(401, "unauthorized", "Invalid or expired token.") from None
    role = claims.get("role")
    sub = claims.get("sub")
    if role not in ("analyst", "admin") or not sub:
        raise ApiError(401, "unauthorized", "Invalid token.")
    return User(str(sub), role)


def require_roles(*roles: Role):
    """Dependency factory: only the listed roles pass, everyone else gets 403."""

    def check(user: Annotated[User, Depends(current_user)]) -> User:
        if user.role not in roles:
            raise ApiError(403, "forbidden", "Your role may not do this.")
        return user

    return check
