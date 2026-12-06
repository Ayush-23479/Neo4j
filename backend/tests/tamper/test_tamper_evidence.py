import httpx
import relate
from httpx import ASGITransport

from app.config import get_settings
from app.main import app

HIDDEN = "c60fb252-4df7-42ae-a267-e12b65e5f13f"
FALSE_ALARM = "4a8abb17-309a-483a-8c9e-a060f66c7331"


def edit_store(cypher: str) -> None:
    """Change the stored data directly in the temporary file, while the app is stopped."""
    conn = relate.connect(get_settings().relate_path)
    try:
        conn.execute(cypher)
    finally:
        conn.close()


async def _session(work):
    """Start the app on the current store, log in as analyst, run `work(client, headers)`."""
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            login = {"username": "analyst", "password": "analyst-demo"}
            r = await c.post("/auth/login", json=login)
            headers = {"Authorization": f"Bearer {r.json()['token']}"}
            return await work(c, headers)


async def test_editing_one_decision_breaks_the_decision_chain(seeded_store):
    async def screen_two(c, h):
        for uetr in (FALSE_ALARM, HIDDEN):
            await c.post(f"/payments/{uetr}/screen", headers=h)
        return (await c.get("/decisions/verify", headers=h)).json()

    assert (await _session(screen_two)) == {"ok": True, "checked": 2, "brokenAtId": None}

    # Someone quietly turns the HOLD into a clear: the outcome and the score change.
    edit_store(
        f"MATCH (d:Decision {{id: 'DEC-{HIDDEN}'}}) SET d.outcome = 'AUTO_CLEAR', d.score = 0"
    )

    async def verify(c, h):
        return (await c.get("/decisions/verify", headers=h)).json()

    report = await _session(verify)
    assert report["ok"] is False
    assert report["brokenAtId"] == f"DEC-{HIDDEN}"
    assert report["checked"] == 1  # the first decision still fits


async def test_editing_one_audit_event_breaks_the_audit_chain(seeded_store):
    async def review_one(c, h):
        await c.post(f"/payments/{HIDDEN}/screen", headers=h)
        r = await c.post(f"/payments/{HIDDEN}/review", json={"action": "release"}, headers=h)
        assert r.status_code == 200
        return (await c.get("/audit/verify", headers=h)).json()

    assert (await _session(review_one)) == {"ok": True, "checked": 1, "brokenAtId": None}

    # Someone rewrites who released the payment.
    edit_store(f"MATCH (a:AuditEvent {{id: 'AUD-{HIDDEN}-RELEASED'}}) SET a.actor = 'mallory'")

    async def verify(c, h):
        return (await c.get("/audit/verify", headers=h)).json()

    report = await _session(verify)
    assert report["ok"] is False
    assert report["brokenAtId"] == f"AUD-{HIDDEN}-RELEASED"


async def test_deleting_the_first_audit_event_is_also_noticed(seeded_store):
    """A chain with a missing link fails: the next event no longer starts from GENESIS."""
    other = "4b5f174b-6c26-4b56-aa9e-dda7761ad914"  # HIDDEN_PHONE, also HELD

    async def review_two(c, h):
        for uetr in (HIDDEN, other):
            await c.post(f"/payments/{uetr}/screen", headers=h)
            await c.post(f"/payments/{uetr}/review", json={"action": "reject"}, headers=h)
        return (await c.get("/audit/verify", headers=h)).json()

    assert (await _session(review_two))["ok"] is True
    edit_store(f"MATCH (a:AuditEvent {{id: 'AUD-{HIDDEN}-REJECTED'}}) DETACH DELETE a")

    async def verify(c, h):
        return (await c.get("/audit/verify", headers=h)).json()

    report = await _session(verify)
    assert report["ok"] is False
    assert report["brokenAtId"] == f"AUD-{other}-REJECTED"