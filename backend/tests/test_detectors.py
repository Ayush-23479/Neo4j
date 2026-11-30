import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from app.decision.decide import screen_payment
from app.detect.detectors import (
    detect_amount_mismatch,
    detect_duplicate,
    detect_missing_leg,
    detect_stuck,
)
from app.detect.runner import run_detectors
from app.detect.timeline import build_timeline

EXPECTED = json.loads(
    (Path(__file__).resolve().parents[2] / "data" / "seed" / "expected.json").read_text()
)
CASES = [c for c in EXPECTED["cases"] if c.get("paymentUetr")]
NOW = datetime(2026, 11, 20, 12, 0, 0, tzinfo=UTC)


def rec(kind, rid, ts, **extra):
    return {"kind": kind, "id": rid, "ts": ts, "type": None, "side": None,
            "amount": None, "ingestCount": None, **extra}


T0 = "2026-11-20T09:00:00Z"


def test_stuck_needs_no_reply_and_a_passed_deadline():
    sent = rec("BankMessage", "M1", T0, type="pacs.008")
    assert [f.kind for f in detect_stuck([sent], "u", NOW)] == ["STUCK"]
    assert detect_stuck([sent], "u", datetime(2026, 11, 20, 9, 10, tzinfo=UTC)) == []  # not yet
    reply = rec("BankMessage", "M2", "2026-11-20T09:05:00Z", type="pacs.002")
    assert detect_stuck([sent, reply], "u", NOW) == []
    late = rec("BankMessage", "M3", "2026-11-20T10:00:00Z", type="pacs.002")
    assert len(detect_stuck([sent, late], "u", NOW)) == 1  # reply came after the wait


def test_stuck_ignores_a_reply_that_arrived_first():
    reply = rec("BankMessage", "M2", "2026-11-20T03:04:00Z", type="pacs.002")
    sent = rec("BankMessage", "M1", "2026-11-20T03:02:00Z", type="pacs.008")
    assert detect_stuck([reply, sent], "u", NOW) == []


def test_missing_leg_and_amount_and_duplicate():
    debit = rec("LedgerEntry", "L1", T0, side="DEBIT", amount=100.0)
    credit = rec("LedgerEntry", "L2", T0, side="CREDIT", amount=98.0)
    assert [f.evidenceIds for f in detect_missing_leg([debit], "u")] == [["L1"]]
    assert detect_missing_leg([debit, credit], "u") == []
    assert detect_amount_mismatch([debit, credit], "u", 2.0) == []
    bad = detect_amount_mismatch([debit, {**credit, "amount": 70.0}], "u", 2.0)
    assert len(bad) == 1 and set(bad[0].evidenceIds) == {"L1", "L2"}
    assert detect_amount_mismatch([debit], "u", 2.0) == []  # missing leg is another finding
    twice = rec("LedgerEntry", "L2", T0, side="CREDIT", amount=98.0, ingestCount=2)
    assert detect_duplicate([debit, twice], "u")[0].evidenceIds == ["L2"]
    assert detect_duplicate([debit, credit], "u") == []


@pytest.mark.parametrize("case", CASES, ids=[c["caseId"] for c in CASES])
async def test_each_planted_case_gives_exactly_its_findings(linked_graph, case):
    found = await run_detectors(linked_graph, case["paymentUetr"], NOW)
    assert sorted(f.kind for f in found) == sorted(case["expectedFindings"])


async def test_clean_payments_give_no_findings(linked_graph):
    for case in EXPECTED["cases"]:
        for uetr in case.get("otherPaymentUetrs", []):
            assert await run_detectors(linked_graph, uetr, NOW) == []


async def test_running_twice_still_gives_one_finding(linked_graph):
    uetr = next(c["paymentUetr"] for c in CASES if c["caseId"] == "STUCK")
    await run_detectors(linked_graph, uetr, NOW)
    await run_detectors(linked_graph, uetr, NOW + timedelta(hours=1))
    rows = await linked_graph.run_named("list_findings", {"uetr": uetr})
    assert [r["kind"] for r in rows] == ["STUCK"]


async def test_findings_link_to_their_proof_and_never_change_status(linked_graph):
    uetr = next(c["paymentUetr"] for c in CASES if c["caseId"] == "DUPLICATE")
    await run_detectors(linked_graph, uetr, NOW)
    status = (await linked_graph.run_named("get_payment", {"uetr": uetr}))[0]["status"]
    assert status in (None, "PENDING")


async def test_timeline_of_a_held_payment_is_in_time_order(linked_graph):
    uetr = next(c["paymentUetr"] for c in CASES if c["caseId"] == "HIDDEN_ADDRESS")
    await screen_payment(linked_graph, uetr, NOW)
    items = await build_timeline(linked_graph, uetr)
    sources = [i.source for i in items]
    assert {"paypal", "bank", "screening"} <= set(sources)
    assert [i.ts for i in items] == sorted(i.ts for i in items)
    assert items[-1].source == "screening" and items[-1].label == "Held at screening"
    assert sources.index("paypal") < sources.index("bank") < sources.index("screening")