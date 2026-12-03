"""Ingest JWT checks (outside local mode)."""
from datetime import UTC, datetime, timedelta

import httpx
import jwt
from httpx import ASGITransport

from app.config import get_settings
from app.main import app

UETR = "11111111-2222-4333-8444-5555555555aa"
PAYMENT = {
    "uetr": UETR,
    "endToEndId": "E2E-R1",
    "amount": "10.00",
    "currency": "USD",
    "payerId": "P-1",
    "payeeId": "P-2",
    "createdAt": "2026-11-20T10:00:00Z",
}


async def test_jwt_required_outside_local(app_env, monkeypatch):
    monkeypatch.setenv("DEMO_MODE", "sandbox")
    monkeypatch.setenv("JWT_SECRET", "s" * 32)
    get_settings.cache_clear()
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            h = {"Idempotency-Key": "k2"}
            assert (await c.post("/ingest/payment", json=PAYMENT, headers=h)).status_code == 401
            bad = {**h, "Authorization": "Bearer nope"}
            assert (await c.post("/ingest/payment", json=PAYMENT, headers=bad)).status_code == 401
            exp = datetime.now(UTC) + timedelta(minutes=5)
            analyst = jwt.encode(
                {"sub": "a", "role": "analyst", "exp": exp}, "s" * 32, algorithm="HS256"
            )
            denied = {**h, "Authorization": f"Bearer {analyst}"}
            r = await c.post("/ingest/payment", json=PAYMENT, headers=denied)
            assert r.status_code == 403
            admin = {"sub": "ops", "role": "admin", "exp": exp}
            token = jwt.encode(admin, "s" * 32, algorithm="HS256")
            good = {**h, "Authorization": f"Bearer {token}"}
            assert (await c.post("/ingest/payment", json=PAYMENT, headers=good)).status_code == 200


async def test_security_headers_cors_rate_limit_and_size(app_env, monkeypatch):
    monkeypatch.setenv("LOGIN_RATE_LIMIT", "3/minute")
    get_settings.cache_clear()
    from app.security import limiter

    limiter.reset()
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            health = await c.get("/health")
            assert health.headers["x-content-type-options"] == "nosniff"
            assert "default-src 'none'" in health.headers["content-security-policy"]
            assert health.headers["x-frame-options"] == "DENY"
            # CORS: an unlisted origin gets no allow header
            cors = await c.get("/health", headers={"Origin": "https://evil.example"})
            assert "access-control-allow-origin" not in cors.headers
            # the request size cap
            big = await c.post(
                "/auth/login", content=b"x", headers={"Content-Length": "99999999"}
            )
            assert big.status_code == 413
            # the login rate limit: 3 allowed, then 429
            body = {"username": "analyst", "password": "wrong"}
            codes = [(await c.post("/auth/login", json=body)).status_code for _ in range(5)]
            assert codes == [401, 401, 401, 429, 429]
    limiter.reset()


async def test_wrong_login_is_not_logged_with_the_password(app_env, caplog):
    from app.security import limiter

    limiter.reset()
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            r = await c.post(
                "/auth/login", json={"username": "analyst", "password": "Sup3rSecretPw"}
            )
            assert "Sup3rSecretPw" not in r.text
    assert "Sup3rSecretPw" not in caplog.text
