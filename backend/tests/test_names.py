"""Task 11: the name pairs, the John Doe false alarm, and no crashes on odd input."""

import csv
from pathlib import Path

import pytest

from app.screening.names import (
    CANDIDATE_MIN_SCORE,
    DIFFERENT_PERSON,
    SAME_PERSON_LIKELY,
    decide_verdict,
    find_candidates,
    name_score,
    normalize,
    store_candidates,
)

PAIRS_FILE = Path(__file__).resolve().parent / "fixtures" / "name_pairs.csv"


def read_pairs() -> list[dict[str, str]]:
    with PAIRS_FILE.open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def facts_match(left: str, right: str) -> bool | None:
    """True when both facts are known and equal, False when they differ, None if unknown."""
    if not left or not right:
        return None
    return left.strip().casefold() == right.strip().casefold()


def test_the_table_has_ten_pairs():
    assert len(read_pairs()) == 10


@pytest.mark.parametrize(
    "pair",
    read_pairs(),
    ids=lambda pair: f"{pair['name_a'][:18]}|{pair['name_b'][:18]}",
)
def test_every_pair_gives_the_expected_result(pair):
    score = name_score(pair["name_a"], pair["name_b"])
    verdict = decide_verdict(
        score,
        facts_match(pair["birth_year_a"], pair["birth_year_b"]),
        facts_match(pair["country_a"], pair["country_b"]),
    )
    assert verdict == pair["expected_verdict"]
    assert (score >= CANDIDATE_MIN_SCORE) is (pair["expected_candidate"] == "yes")


def test_normalize_folds_case_accents_and_punctuation():
    assert normalize("  José   Álvarez!! ") == "jose alvarez"
    assert normalize("Muller") == "muller"
    assert normalize("") == ""
    assert normalize("   ") == ""


def test_the_score_is_between_zero_and_one():
    for pair in read_pairs():
        assert 0.0 <= name_score(pair["name_a"], pair["name_b"]) <= 1.0


def test_the_same_name_in_the_other_order_scores_the_same():
    assert name_score("Doe John", "John Doe") == name_score("John Doe", "Doe John")


def test_empty_input_does_not_crash():
    assert name_score("", "") == 0.0
    assert name_score("", "John Doe") == 0.0
    assert name_score("John Doe", "") == 0.0
    assert decide_verdict(0.0, None, None) == DIFFERENT_PERSON


def test_ten_thousand_characters_do_not_crash():
    long_name = "Q" * 10_000
    score = name_score(long_name, "John Doe")
    assert 0.0 <= score < CANDIDATE_MIN_SCORE
    assert decide_verdict(score, None, None) == DIFFERENT_PERSON


def test_a_name_alone_is_never_proof():
    assert decide_verdict(1.0, None, None) != SAME_PERSON_LIKELY
    assert decide_verdict(1.0, False, True) == DIFFERENT_PERSON
    assert decide_verdict(1.0, True, False) == DIFFERENT_PERSON
    assert decide_verdict(1.0, True, True) == SAME_PERSON_LIKELY


async def test_john_doe_is_a_candidate_but_a_different_person(seeded_graph):
    candidates = await find_candidates(seeded_graph, "P-FA-001")
    assert candidates
    candidate = next(c for c in candidates if c.sanctioned_id == "SANC-001")
    assert candidate.score >= CANDIDATE_MIN_SCORE
    assert candidate.verdict == DIFFERENT_PERSON
    assert candidate.birth_year_match is False
    assert candidate.country_match is False


async def test_the_candidate_is_stored_with_its_score_and_verdict(seeded_graph):
    candidates = await find_candidates(seeded_graph, "P-FA-001")
    assert await store_candidates(seeded_graph, "P-FA-001", candidates) == len(candidates)
    # Storing again updates the same link instead of adding a second one.
    assert await store_candidates(seeded_graph, "P-FA-001", candidates) == len(candidates)
    rows = await seeded_graph.run_write(
        "store_candidate",
        {
            "partyId": "P-FA-001",
            "sanctionedId": "SANC-001",
            "score": 1.0,
            "verdict": DIFFERENT_PERSON,
            "now": "2026-11-20T12:00:00Z",
        },
    )
    assert rows[0]["score"] == 1.0
    assert rows[0]["verdict"] == DIFFERENT_PERSON
