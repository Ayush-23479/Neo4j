"""Task 15: login, roles, lookup, screen, lineage, review queue, review, chain check."""
import httpx
import jwt
import loader
import pytest
import relate
from httpx import ASGITransport

from app.main import app

FALSE_ALARM = "4a8abb17-309a-483a-8c9e-a060f66c7331"
HIDDEN = "c60fb252-4df7-42ae-a267-e12b65e5f13f"


@pytest.fixture
async def client(app_env, seed_dir):
    old = loader.SEED_DIR
    loader.SEED_DIR = seed_dir
    conn = relate.connect(str(app_env / "app_test.rl"))
    try:
        loader.load_seed(conn)
    finally:
        conn.close()
        loader.SEED_DIR = old
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            yield c


async def _login(c, user):
    r = await c.post("/auth/login", json={"username": user, "password": f"{user}-demo"})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['token']}"}


async def test_login_rejects_bad_password_and_unknown_user(client):
    for body in ({"username": "analyst", "password": "x"}, {"username": "nobody", "password": "x"}):
        r = await client.post("/auth/login", json=body)
        assert r.status_code == 401
        assert r.json()["error"] == "invalid_credentials"


async def test_everything_needs_a_token(client):
    for method, url in (
        ("GET", f"/payments/{HIDDEN}/lineage"),
        ("GET", "/review/queue"),
        ("POST", f"/payments/{HIDDEN}/screen"),
        ("GET", "/decisions/verify"),
    ):
        assert (await client.request(method, url)).status_code == 401
    forged = jwt.encode({"sub": "analyst", "role": "analyst"}, "wrong" * 8, algorithm="HS256")
    r = await client.get("/review/queue", headers={"Authorization": f"Bearer {forged}"})
    assert r.status_code == 401


async def test_hidden_risk_is_held_with_masked_path_and_explanation(client):
    h = await _login(client, "analyst")
    r = await client.post(f"/payments/{HIDDEN}/screen", headers=h)
    assert r.status_code == 200
    body = r.json()
    assert body["outcome"] == "HOLD"
    assert body["hopsToSanctioned"] == 3
    assert body["explanation"].startswith("Held: Marta Voss is 3 hops from Orlin Freight Group")
    assert "ownership link with Northwind Trading Ltd" in body["explanation"]
    kinds = [n["kind"] for n in body["paths"][0]["nodes"]]
    assert "Address" in kinds
    labels = [n["label"] for n in body["paths"][0]["nodes"] if n["kind"] == "Address"]
    assert labels == ["Address", "Address"][: len(labels)]  # real text never shown
    lineage = (await client.get(f"/payments/{HIDDEN}/lineage", headers=h)).json()
    assert lineage["payment"]["status"] == "HELD"
    assert any(e["source"] == "screening" for e in lineage["timeline"])
    queue = (await client.get("/review/queue", headers=h)).json()
    assert [q["uetr"] for q in queue] == [HIDDEN]


async def test_false_alarm_clears_with_zero_hops(client):
    h = await _login(client, "analyst")
    body = (await client.post(f"/payments/{FALSE_ALARM}/screen", headers=h)).json()
    assert body["outcome"] == "AUTO_CLEAR"
    assert body["hopsToSanctioned"] is None
    assert body["explanation"] == "Auto-cleared: 0 hops to a sanctioned entity within 3 links."


async def test_only_analysts_release_or_reject_and_it_is_audited(client):
    analyst = await _login(client, "analyst")
    admin = await _login(client, "admin")
    await client.post(f"/payments/{HIDDEN}/screen", headers=analyst)
    url = f"/payments/{HIDDEN}/review"
    assert (await client.post(url, json={"action": "release"}, headers=admin)).status_code == 403
    assert (await client.post(url, json={"action": "release"})).status_code == 401
    assert (await client.post(url, json={"action": "bogus"}, headers=analyst)).status_code == 422
    ok = await client.post(url, json={"action": "reject"}, headers=analyst)
    assert ok.status_code == 200
    assert ok.json()["status"] == "REJECTED"
    again = await client.post(url, json={"action": "release"}, headers=analyst)
    assert again.status_code == 409
    graph = app.state.graph
    rows = await graph.run_named("get_payment", {"uetr": HIDDEN})
    assert rows[0]["status"] == "REJECTED"
    audit = await graph.run_named("list_audit_events", {"uetr": HIDDEN})
    assert [(a["action"], a["actor"]) for a in audit] == [("REJECTED", "analyst")]
    assert (await client.get("/review/queue", headers=analyst)).json() == []


async def test_lookup_by_any_id_and_chain_verifies(client):
    h = await _login(client, "admin")
    assert (await client.get(f"/payments/lookup?q={HIDDEN}", headers=h)).json() == {"uetr": HIDDEN}
    assert (await client.get("/payments/lookup?q=nope-123", headers=h)).status_code == 404
    assert (await client.get("/payments/lookup?q=a'%20OR%201=1", headers=h)).status_code == 422
    await client.post(f"/payments/{HIDDEN}/screen", headers=h)
    chain = (await client.get("/decisions/verify", headers=h)).json()
    assert chain["ok"] is True
    assert chain["checked"] == 1
