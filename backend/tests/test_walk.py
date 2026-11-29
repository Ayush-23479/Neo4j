"""Task 12: the three-hop walk on the seeded graph, and the mule-ring check."""

import time
from datetime import UTC, datetime

import pytest

from app.graph.client import GraphTimeout
from app.screening.names import DIFFERENT_PERSON, find_candidates, store_candidates
from app.screening.walk import HOP_RELATIONSHIPS, find_paths, mule_signal

REFERENCE_NOW = datetime(2026, 11, 20, 12, 0, 0, tzinfo=UTC)
HOSTILE_PARTY_ID = "x' }) DETACH DELETE (n) //"


async def test_hidden_address_returns_one_three_hop_path(seeded_graph):
    paths = await find_paths(seeded_graph, "P-HA-001")
    assert len(paths) == 1
    path = paths[0]
    assert path.hops == 3
    assert path.link_types == ["OWNS", "REGISTERED_AT", "REGISTERED_AT"]
    assert path.sanctioned_id == "SANC-002"
    # The names along the path: the payer, the company, the shared address and
    # the sanctioned company.
    assert path.labels[0] == "Marta Voss"
    assert path.labels[1] == "Northwind Trading Ltd"
    assert path.sanctioned_name == "Orlin Freight Group"


async def test_hidden_phone_returns_a_path(seeded_graph):
    paths = await find_paths(seeded_graph, "P-HP-001")
    assert paths
    path = paths[0]
    assert path.hops == 3
    assert path.link_types == ["SHARES_PHONE", "SHARES_PHONE", "DIRECTOR_OF"]
    assert path.sanctioned_id == "SANC-003"


async def test_false_alarm_returns_no_path(seeded_graph):
    assert await find_paths(seeded_graph, "P-FA-001") == []


async def test_the_mule_ring_reports_six_senders(seeded_graph):
    signal = await mule_signal(seeded_graph, "P-MR-000", REFERENCE_NOW)
    assert signal.distinct_senders == 6
    assert signal.is_mule is True
    assert signal.window_hours == 24
    assert signal.min_senders == 5


async def test_a_receiver_with_few_senders_is_not_a_mule(seeded_graph):
    signal = await mule_signal(seeded_graph, "P-FA-001", REFERENCE_NOW)
    assert signal.distinct_senders < 5
    assert signal.is_mule is False


async def test_a_name_candidate_is_never_a_hop(seeded_graph):
    candidates = await find_candidates(seeded_graph, "P-FA-001")
    assert any(candidate.verdict == DIFFERENT_PERSON for candidate in candidates)
    assert await store_candidates(seeded_graph, "P-FA-001", candidates) == len(candidates)
    # The candidate link exists, but it is not one of the hop relationships and
    # the walk still finds nothing.
    assert "SAME_AS_CANDIDATE" not in HOP_RELATIONSHIPS
    assert await find_paths(seeded_graph, "P-FA-001") == []


async def test_a_hostile_party_id_returns_nothing_and_changes_nothing(seeded_graph):
    before = await find_paths(seeded_graph, "P-HA-001")
    assert before
    assert await find_paths(seeded_graph, HOSTILE_PARTY_ID) == []
    # The graph still holds the planted path and the whole watchlist, so the
    # hostile id stayed plain text.
    assert await find_paths(seeded_graph, "P-HA-001") == before
    assert len(await seeded_graph.run_named("list_sanctioned", {})) == 12


async def test_the_query_respects_the_timeout(seeded_graph):
    # A budget the query cannot meet raises GraphTimeout instead of hanging.
    with pytest.raises(GraphTimeout):
        await seeded_graph.run_named(
            "three_hop_to_sanctioned", {"partyId": "P-HA-001"}, timeout_s=0.0
        )


async def test_the_query_finishes_inside_the_timeout(seeded_graph):
    start = time.perf_counter()
    rows = await seeded_graph.run_named(
        "three_hop_to_sanctioned", {"partyId": "P-HA-001"}, timeout_s=5.0
    )
    elapsed = time.perf_counter() - start
    assert rows
    assert elapsed < 5.0
