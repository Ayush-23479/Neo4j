import asyncio
import json
from pathlib import Path

import pytest

from app.decision.chain import compute_hash, get_decision, verify_chain
from app.decision.decide import decide, screen_payment
from app.decision.scoring import score_payment
from app.screening.names import NameCandidate
from app.screening.walk import EvidencePath, MuleSignal

EXPECTED = json.loads(
    (Path(__file__).resolve().parents[2] / "data" / "seed" / "expected.json").read_text()
)
CASES = [c for c in EXPECTED["cases"] if c.get("paymentUetr")]
NO_MULE = MuleSignal(is_mule=False, distinct_senders=0, window_hours=24, min_senders=5)


def path(hops: int, links: list[str]) -> EvidencePath:
    return EvidencePath(hops=hops, link_types=links, sanctioned_id="S-1")


def cand(verdict: str) -> NameCandidate:
    return NameCandidate(
        party_id="p", sanctioned_id="s", sanctioned_name="n", score=0.99, verdict=verdict
    )


def test_scoring_weights_and_codes():
    r = score_payment([path(1, ["SHARES_PHONE"])], [], NO_MULE, 700)
    assert (r.score, r.reasonCodes) == (80.0, ["PATH_1_HOP"])
    r = score_payment([path(2, ["OWNS", "OWNS"])], [], NO_MULE, 700)
    assert r.score == 70.0 and r.reasonCodes == ["PATH_2_HOPS", "OWNERSHIP_LINK"]
    r = score_payment([path(3, ["OWNS", "REGISTERED_AT", "REGISTERED_AT"])], [], NO_MULE, 700)
    assert r.score == 60.0
    r = score_payment([], [cand("SAME_PERSON_LIKELY")], NO_MULE, 700)
    assert r.score == 70.0 and r.reasonCodes == ["NAME_CONFIRMED"]
    r = score_payment([], [cand("NEEDS_REVIEW"), cand("DIFFERENT_PERSON")], NO_MULE, 700)
    assert r.score == 25.0 and r.reasonCodes == ["NAME_UNCONFIRMED"]
    assert score_payment([], [cand("DIFFERENT_PERSON")], NO_MULE, 700).score == 0.0
    mule = MuleSignal(is_mule=True, distinct_senders=6, window_hours=24, min_senders=5)
    r = score_payment([], [], mule, 400)
    assert r.score == 25.0 and r.reasonCodes == ["MULE_RING", "LOW_TRUST"]


def test_score_is_capped_at_100():
    mule = MuleSignal(is_mule=True, distinct_senders=6, window_hours=24, min_senders=5)
    r = score_payment(
        [path(1, ["OWNS"])], [cand("SAME_PERSON_LIKELY")], mule, 100
    )
    assert r.score == 100.0


def test_decide_threshold(app_env):
    assert decide(49.99) == "AUTO_CLEAR"
    assert decide(50) == "HOLD"


@pytest.mark.parametrize("case", CASES, ids=[c["caseId"] for c in CASES])
async def test_every_planted_case_has_its_expected_outcome(linked_graph, case):
    decision = await screen_payment(linked_graph, case["paymentUetr"])
    wanted = "HOLD" if case["expectedOutcome"] == "HELD" else "AUTO_CLEAR"
    assert decision.outcome == wanted, (case["caseId"], decision.score, decision.reasonCodes)
    row = (await linked_graph.run_named("get_payment", {"uetr": case["paymentUetr"]}))[0]
    assert row["status"] == case["expectedOutcome"]


async def test_hidden_address_keeps_its_path_as_proof(linked_graph):
    uetr = next(c["paymentUetr"] for c in CASES if c["caseId"] == "HIDDEN_ADDRESS")
    decision = await screen_payment(linked_graph, uetr)
    assert decision.paths and decision.paths[0].hops == 3
    assert "PATH_3_HOPS" in decision.reasonCodes and "OWNERSHIP_LINK" in decision.reasonCodes


async def test_chain_is_ok_after_a_fresh_run(linked_graph):
    for case in CASES:
        await screen_payment(linked_graph, case["paymentUetr"])
    report = await verify_chain(linked_graph)
    assert report.ok and report.checked >= len(CASES) and report.brokenAtId is None


async def test_screening_twice_gives_one_decision(linked_graph):
    uetr = CASES[0]["paymentUetr"]
    first = await screen_payment(linked_graph, uetr)
    second = await screen_payment(linked_graph, uetr)
    assert first.id == second.id and first.hash == second.hash
    assert (await get_decision(linked_graph, uetr)).hash == first.hash
    before = (await verify_chain(linked_graph)).checked
    await screen_payment(linked_graph, uetr)
    assert (await verify_chain(linked_graph)).checked == before


async def test_two_decisions_at_once_never_share_a_prev_hash(linked_graph):
    others = [c["paymentUetr"] for c in EXPECTED["cases"] if c.get("otherPaymentUetrs")]
    uetrs = [u for c in EXPECTED["cases"] for u in c.get("otherPaymentUetrs", [])] or others
    decisions = await asyncio.gather(*(screen_payment(linked_graph, u) for u in uetrs))
    assert len({d.prevHash for d in decisions}) == len(decisions)
    assert (await verify_chain(linked_graph)).ok


def _raw(graph, query: str):
    """Run one write statement straight on the store (test only, to simulate tampering)."""

    def run():
        graph._get_conn().execute(query)

    return asyncio.get_running_loop().run_in_executor(graph._executor, run)


async def test_editing_a_stored_decision_breaks_the_chain(linked_graph):
    for case in CASES:
        await screen_payment(linked_graph, case["paymentUetr"])
    assert (await verify_chain(linked_graph)).ok
    target = CASES[1]["paymentUetr"]
    decision = await get_decision(linked_graph, target)
    await _raw(linked_graph, f"MATCH (d:Decision {{id: '{decision.id}'}}) SET d.score = 1.0")
    report = await verify_chain(linked_graph)
    assert report.ok is False and report.brokenAtId == decision.id
    await _raw(
        linked_graph, f"MATCH (d:Decision {{id: '{decision.id}'}}) SET d.score = {decision.score}"
    )
    assert (await verify_chain(linked_graph)).ok


def test_the_hash_depends_on_the_previous_hash_and_every_field():
    fields = {"id": "a", "score": 1.0}
    assert compute_hash("x", fields) != compute_hash("y", fields)
    assert compute_hash("x", fields) != compute_hash("x", {"id": "a", "score": 2.0})
    assert compute_hash("x", {"b": 1, "a": 2}) == compute_hash("x", {"a": 2, "b": 1})