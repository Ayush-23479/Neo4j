"""Dashboard numbers, the payment list and the analyst-only detector re-run."""
import httpx
import pytest
from httpx import ASGITransport

from app.main import app

HIDDEN = "c60fb252-4df7-42ae-a267-e12b65e5f13f"
STUCK = "74661e6f-e1ee-41f1-b3b1-d0dce552d0a8"


async def _client():
    return httpx.AsyncClient(transport=ASGITransport(app=app), base_url="http://t")


async def _token(c, user="analyst", password="analyst-demo"):
    r = await c.post("/auth/login", json={"username": user, "password": password})
    return {"Authorization": f"Bearer {r.json()['token']}"}


async def _viewer(c):
    body = {"username": "reader.one", "password": "correct-horse-battery"}
    r = await c.post("/auth/register", json=body)
    return {"Authorization": f"Bearer {r.json()['token']}"}


async def test_stats_add_up(seeded_store):
    async with app.router.lifespan_context(app), await _client() as c:
        h = await _viewer(c)
        body = (await c.get("/stats", headers=h)).json()
        parts = ("held", "autoCleared", "released", "rejected", "pending")
        assert body["total"] == sum(body[k] for k in parts)
        assert body["total"] > 0


async def test_payment_list_pages_and_filters(seeded_store):
    async with app.router.lifespan_context(app), await _client() as c:
        h = await _viewer(c)
        first = (await c.get("/payments?limit=5", headers=h)).json()
        assert len(first["items"]) == 5 and first["nextOffset"] == 5
        second = (await c.get("/payments?limit=5&offset=5", headers=h)).json()
        assert {i["uetr"] for i in first["items"]}.isdisjoint({i["uetr"] for i in second["items"]})
        stamps = [i["createdAt"] for i in first["items"]]
        assert stamps == sorted(stamps, reverse=True)
        held = (await c.get("/payments?status=HELD&limit=100", headers=h)).json()
        assert all(i["status"] == "HELD" for i in held["items"])


BAD = ["status=bogus", "status=held", "limit=0", "limit=101", "offset=-1"]


@pytest.mark.parametrize("query", BAD)
async def test_payment_list_rejects_bad_input(seeded_store, query):
    async with app.router.lifespan_context(app), await _client() as c:
        h = await _viewer(c)
        assert (await c.get(f"/payments?{query}", headers=h)).status_code == 422


async def test_detect_is_analyst_only_and_finds_the_stuck_payment(seeded_store):
    async with app.router.lifespan_context(app), await _client() as c:
        viewer = await _viewer(c)
        assert (await c.post(f"/payments/{STUCK}/detect", headers=viewer)).status_code == 403
        assert (await c.post(f"/payments/{STUCK}/detect")).status_code == 401
        analyst = await _token(c)
        r = await c.post(f"/payments/{STUCK}/detect", headers=analyst)
        assert r.status_code == 200 and "STUCK" in {f["kind"] for f in r.json()}
        again = await c.post(f"/payments/{STUCK}/detect", headers=analyst)
        assert [f["id"] for f in again.json()] == [f["id"] for f in r.json()]  # no duplicates
        assert (await c.post("/payments/nope-1/detect", headers=analyst)).status_code == 404
