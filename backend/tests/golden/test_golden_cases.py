import json
from pathlib import Path

import pytest

EXPECTED = json.loads(
    (Path(__file__).resolve().parents[3] / "data" / "seed" / "expected.json").read_text("utf-8")
)
CASES = {c["caseId"]: c for c in EXPECTED["cases"]}

OUTCOME_FOR = {"AUTO_CLEARED": "AUTO_CLEAR", "HELD": "HOLD"}
CLEARED_TEXT = "Auto-cleared: 0 hops to a sanctioned entity within 3 links."

# What the explanation must say for each case (exact text for the clear ones).
EXPLANATION = {
    "FALSE_ALARM": CLEARED_TEXT,
    "HIDDEN_ADDRESS": (
        "Held: Marta Voss is 3 hops from Orlin Freight Group: an ownership link with "
        "Northwind Trading Ltd, a registered address, which is also the address of "
        "Orlin Freight Group."
    ),
    "HIDDEN_PHONE": (
        "Held: Dmitri Hale is 3 hops from Kestrel Metals JSC: a phone number, which is also "
        "used by Selina Okoro, a director link with Kestrel Metals JSC."
    ),
    "MULE_RING": CLEARED_TEXT,
    "STUCK": CLEARED_TEXT,
    "MISSING_LEG": CLEARED_TEXT,
    "DUPLICATE": CLEARED_TEXT,
    "AMOUNT_MISMATCH": CLEARED_TEXT,
    "OUT_OF_ORDER": CLEARED_TEXT,
    "CLEAN": CLEARED_TEXT,
}

# The detail text of each lineage finding.
FINDING_DETAIL = {
    "STUCK": "pacs.008 sent, no pacs.002 or camt.053 within 30 min.",
    "MISSING_LEG": "Debit booked, matching credit missing.",
    "AMOUNT_MISMATCH": "Sent 1500.00, received 1445.00, declared fee 30.00.",
}


async def _headers(client):
    r = await client.post("/auth/login", json={"username": "analyst", "password": "analyst-demo"})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['token']}"}


async def _screen(client, case_id):
    case = CASES[case_id]
    headers = await _headers(client)
    uetr = case["paymentUetr"]
    decision = (await client.post(f"/payments/{uetr}/screen", headers=headers)).json()
    lineage = (await client.get(f"/payments/{uetr}/lineage", headers=headers)).json()
    return case, decision, lineage


def test_every_planted_case_has_a_golden_test():
    """If a case is added to expected.json, this fails until a test is written for it."""
    assert set(CASES) == set(EXPLANATION)
    assert len(CASES) == 10


@pytest.mark.parametrize("case_id", ["FALSE_ALARM"])
async def test_false_alarm_is_cleared_with_zero_hops(api_client, case_id):
    case, decision, lineage = await _screen(api_client, case_id)
    assert lineage["payment"]["status"] == case["expectedOutcome"] == "AUTO_CLEARED"
    assert decision["outcome"] == "AUTO_CLEAR"
    assert decision["hopsToSanctioned"] is None and decision["paths"] == []
    assert decision["reasonCodes"] == []
    assert decision["explanation"] == EXPLANATION[case_id]
    assert lineage["findings"] == []


@pytest.mark.parametrize("case_id", ["HIDDEN_ADDRESS", "HIDDEN_PHONE"])
async def test_hidden_risk_is_held_with_the_planted_path(api_client, case_id):
    case, decision, lineage = await _screen(api_client, case_id)
    assert lineage["payment"]["status"] == case["expectedOutcome"] == "HELD"
    assert decision["outcome"] == "HOLD"
    assert decision["hopsToSanctioned"] == case["expectedHops"] == 3
    assert "PATH_3_HOPS" in decision["reasonCodes"]
    links = [link["type"] for link in decision["paths"][0]["links"]]
    assert sorted(links) == sorted(case["expectedPathRelationships"])
    assert decision["explanation"] == EXPLANATION[case_id]
    assert lineage["findings"] == []
    queue = (await api_client.get("/review/queue", headers=await _headers(api_client))).json()
    assert case["paymentUetr"] in [item["uetr"] for item in queue]


async def test_hidden_address_adds_the_ownership_reason_code(api_client):
    _, decision, _ = await _screen(api_client, "HIDDEN_ADDRESS")
    assert decision["reasonCodes"] == ["PATH_3_HOPS", "OWNERSHIP_LINK"]
    assert decision["score"] == 60


async def test_mule_ring_adds_to_the_score_but_does_not_hold(api_client):
    case, decision, lineage = await _screen(api_client, "MULE_RING")
    assert lineage["payment"]["status"] == "AUTO_CLEARED"
    assert decision["outcome"] == "AUTO_CLEAR"
    assert case["expectedSignal"] in decision["reasonCodes"]
    assert 0 < decision["score"] < 50
    assert decision["explanation"] == EXPLANATION["MULE_RING"]


@pytest.mark.parametrize("case_id", ["STUCK", "MISSING_LEG", "AMOUNT_MISMATCH"])
async def test_lineage_problem_is_found_and_shown_on_the_timeline(api_client, case_id):
    case, decision, lineage = await _screen(api_client, case_id)
    assert lineage["payment"]["status"] == "AUTO_CLEARED"
    assert decision["explanation"] == EXPLANATION[case_id]
    found = {f["kind"]: f["detail"] for f in lineage["findings"]}
    assert set(found) == set(case["expectedFindings"])
    assert found[case_id] == FINDING_DETAIL[case_id]
    assert any(e["source"] == "finding" for e in lineage["timeline"])
    stamps = [e["ts"] for e in lineage["timeline"]]
    assert stamps == sorted(stamps)  # oldest first


async def test_duplicate_is_found_and_names_the_record(api_client):
    case, decision, lineage = await _screen(api_client, "DUPLICATE")
    assert [f["kind"] for f in lineage["findings"]] == case["expectedFindings"] == ["DUPLICATE"]
    assert "was delivered more than once" in lineage["findings"][0]["detail"]
    assert "x2" in lineage["findings"][0]["detail"]
    assert decision["explanation"] == EXPLANATION["DUPLICATE"]


async def test_out_of_order_messages_still_end_up_on_one_linked_timeline(api_client):
    case, decision, lineage = await _screen(api_client, "OUT_OF_ORDER")
    assert case["expectedLinked"] is True
    assert lineage["findings"] == []
    labels = [e["label"] for e in lineage["timeline"]]
    assert "Bank: pacs.008" in labels and "Bank: pacs.002" in labels
    assert all(e["lowConfidence"] is False for e in lineage["timeline"])
    assert decision["explanation"] == EXPLANATION["OUT_OF_ORDER"]


async def test_clean_payment_has_a_complete_chain_and_no_findings(api_client):
    _, decision, lineage = await _screen(api_client, "CLEAN")
    assert lineage["payment"]["status"] == "AUTO_CLEARED"
    assert lineage["findings"] == []
    labels = [e["label"] for e in lineage["timeline"]]
    needed = ("Bank: pacs.008", "Bank: pacs.002", "Bank: camt.053")
    for label in (*needed, "Ledger: DEBIT", "Ledger: CREDIT"):
        assert label in labels
    assert decision["reasonCodes"] == []
    assert decision["explanation"] == EXPLANATION["CLEAN"]