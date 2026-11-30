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


async def test_review_releases_held_payment(app_env):
    async with app.router.lifespan_context(app):
        graph = app.state.graph
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            r = await c.post("/ingest/payment", json=PAYMENT, headers={"Idempotency-Key": "k1"})
            assert r.status_code == 200
            url = f"/ingest/payment/{UETR}/review"
            bad = await c.post(url, params={"new_status": "HELD"})
            assert bad.status_code == 400
            not_held = await c.post(url, params={"new_status": "RELEASED"})
            assert not_held.status_code == 400
            await graph.run_write(
                "update_payment_status",
                {"uetr": UETR, "status": "HELD", "auditId": "A0", "actor": "t", "now": "x"},
            )
            ok = await c.post(url, params={"new_status": "RELEASED"})
            assert ok.status_code == 200
            rows = await graph.run_named("get_payment", {"uetr": UETR})
            assert rows[0]["status"] == "RELEASED"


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
