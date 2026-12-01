"""Ingest JWT checks (outside local mode)."""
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
    import app.deps as deps

    monkeypatch.setattr(deps, "settings", get_settings())
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            h = {"Idempotency-Key": "k2"}
            assert (await c.post("/ingest/payment", json=PAYMENT, headers=h)).status_code == 401
            bad = {**h, "Authorization": "Bearer nope"}
            assert (await c.post("/ingest/payment", json=PAYMENT, headers=bad)).status_code == 401
            token = jwt.encode({"sub": "analyst1"}, "s" * 32, algorithm="HS256")
            good = {**h, "Authorization": f"Bearer {token}"}
            assert (await c.post("/ingest/payment", json=PAYMENT, headers=good)).status_code == 200
