"""The graph explorer route: nearby links around one party, masked, capped, any signed-in role."""
import httpx
import pytest
from httpx import ASGITransport

from app.api.neighborhood import MAX_NODES, build_neighborhood
from app.main import app

HIDDEN_UETR = "c60fb252-4df7-42ae-a267-e12b65e5f13f"
HIDDEN_PAYER = "P-HA-001"
FALSE_ALARM_PAYER = "P-FA-001"
URL = f"/graph/neighborhood?id={HIDDEN_PAYER}"


async def _client():
    return httpx.AsyncClient(transport=ASGITransport(app=app), base_url="http://t")


async def _token(c, user="analyst", password="analyst-demo"):
    r = await c.post("/auth/login", json={"username": user, "password": password})
    return {"Authorization": f"Bearer {r.json()['token']}"}


async def test_three_hops_reach_the_sanctioned_entity_and_mark_the_path(seeded_store):
    async with app.router.lifespan_context(app), await _client() as c:
        h = await _token(c)
        r = await c.get(f"/graph/neighborhood?id={HIDDEN_PAYER}&hops=3", headers=h)
        assert r.status_code == 200
        body = r.json()
        kinds = {n["kind"] for n in body["nodes"]}
        assert "SanctionedEntity" in kinds
        red = [e for e in body["edges"] if e["onSanctionedPath"]]
        assert len(red) >= 3
        assert any(e["type"] == "OWNS" for e in red)


async def test_a_payment_id_resolves_to_its_payer(seeded_store):
    async with app.router.lifespan_context(app), await _client() as c:
        h = await _token(c)
        body = (await c.get(f"/graph/neighborhood?id={HIDDEN_UETR}&hops=1", headers=h)).json()
        root = next(n for n in body["nodes"] if n["id"] == body["rootId"])
        assert root["partyId"] == HIDDEN_PAYER
        assert body["hops"] == 1


async def test_payee_side_returns_the_receiver(seeded_store):
    async with app.router.lifespan_context(app), await _client() as c:
        h = await _token(c)
        mule = "84581f73-b0a0-41cd-8df6-c527eb45bc38"
        body = (await c.get(f"/graph/neighborhood?id={mule}&hops=1&side=payee", headers=h)).json()
        payer = (await c.get(f"/graph/neighborhood?id={mule}&hops=1", headers=h)).json()
        assert body["rootId"] != payer["rootId"]
        senders = [e for e in body["edges"] if e["type"] == "SENT_FUNDS_TO"]
        assert len(senders) >= 5
        assert (await c.get(f"{URL}&side=other", headers=h)).status_code == 422


async def test_one_hop_is_smaller_than_three(seeded_store):
    async with app.router.lifespan_context(app), await _client() as c:
        h = await _token(c)
        one = (await c.get(f"/graph/neighborhood?id={HIDDEN_PAYER}&hops=1", headers=h)).json()
        three = (await c.get(f"/graph/neighborhood?id={HIDDEN_PAYER}&hops=3", headers=h)).json()
        assert len(one["nodes"]) < len(three["nodes"])
        assert max(n["hops"] for n in one["nodes"]) == 1


async def test_clean_party_has_no_red_path(seeded_store):
    async with app.router.lifespan_context(app), await _client() as c:
        h = await _token(c)
        body = (await c.get(f"/graph/neighborhood?id={FALSE_ALARM_PAYER}&hops=3", headers=h)).json()
        assert not any(e["onSanctionedPath"] for e in body["edges"])


async def test_no_raw_address_or_phone_in_the_answer(seeded_store):
    async with app.router.lifespan_context(app), await _client() as c:
        h = await _token(c)
        text = (await c.get(f"/graph/neighborhood?id={HIDDEN_PAYER}&hops=3", headers=h)).text
        assert "market sq" not in text.lower()
        assert "+99-" not in text
        body = (await c.get(f"/graph/neighborhood?id={HIDDEN_PAYER}&hops=2", headers=h)).json()
        for n in body["nodes"]:
            if n["kind"] in ("Address", "Phone"):
                assert n["label"] == n["kind"]
                assert n["partyId"] is None


async def test_every_role_can_read(seeded_store):
    async with app.router.lifespan_context(app), await _client() as c:
        for user, pw in (("analyst", "analyst-demo"), ("admin", "admin-demo")):
            h = await _token(c, user, pw)
            assert (await c.get(URL, headers=h)).status_code == 200
        body = {"username": "graph.viewer", "password": "correct-horse-battery"}
        reg = await c.post("/auth/register", json=body)
        h = {"Authorization": f"Bearer {reg.json()['token']}"}
        assert (await c.get(URL, headers=h)).status_code == 200


async def test_no_token_is_401_and_unknown_is_404(seeded_store):
    async with app.router.lifespan_context(app), await _client() as c:
        assert (await c.get(f"/graph/neighborhood?id={HIDDEN_PAYER}")).status_code == 401
        h = await _token(c)
        assert (await c.get("/graph/neighborhood?id=NOPE-123", headers=h)).status_code == 404


@pytest.mark.parametrize("query", ["hops=0", "hops=4", "hops=x", "id=a%20b", "id=a;b"])
async def test_bad_input_is_422(seeded_store, query):
    async with app.router.lifespan_context(app), await _client() as c:
        h = await _token(c)
        url = f"/graph/neighborhood?{query}" if query.startswith("id") else f"{URL}&{query}"
        assert (await c.get(url, headers=h)).status_code == 422


def test_node_cap_is_enforced():
    rows = [
        {"hops": 1, "nodeLabels": [["Party", "Person"], ["Party", "Company"]],
         "keys": ["P-1", f"CO-{i}"], "names": ["Root", f"Co {i}"], "linkTypes": ["OWNS"]}
        for i in range(MAX_NODES + 20)
    ]
    out = build_neighborhood("P-1", 1, rows)
    assert len(out.nodes) == MAX_NODES
    assert out.truncated is True


def test_a_party_with_no_links_is_still_one_node():
    out = build_neighborhood("P-LONE", 2, [], "Lone Person", "Person")
    assert [n.label for n in out.nodes] == ["Lone Person"]
    assert out.edges == [] and out.rootId == out.nodes[0].id
