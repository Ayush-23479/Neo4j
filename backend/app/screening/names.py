"""Task 11: name matching. The first check, and the weakest one.

A name match is never proof: the same name belongs to thousands of people, so
a hit only becomes a CANDIDATE link. A candidate is never a hop in the
three-hop graph walk (Task 12), and the verdict says how much the other facts
agree:

* `SAME_PERSON_LIKELY` - the name is close and the birth year and the country
  both match.
* `NEEDS_REVIEW` - the name is close but we cannot confirm it, because one of
  the other facts is missing.
* `DIFFERENT_PERSON` - the name is close but a known fact contradicts it, or
  the name is not close at all.

The payer's name, birth year and country come from the party profile of Task
10, which is already masked (birth year only, city only).
"""

from __future__ import annotations

import unicodedata
from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel
from rapidfuzz.distance import JaroWinkler

from app.graph.client import GraphClient
from app.screening.profile import get_profile

# A score at or above this is worth a look. Tune on the watchlist data.
CANDIDATE_MIN_SCORE = 0.88
# Only a score at or above this can be called the same person or ruled out (starting value).
SAME_PERSON_MIN_SCORE = 0.93
MAX_NAME_LENGTH = 200

SAME_PERSON_LIKELY = "SAME_PERSON_LIKELY"
NEEDS_REVIEW = "NEEDS_REVIEW"
DIFFERENT_PERSON = "DIFFERENT_PERSON"

VERDICTS = (SAME_PERSON_LIKELY, NEEDS_REVIEW, DIFFERENT_PERSON)


class NameCandidate(BaseModel):
    """One watchlist entry that looks like the payer. Not proof."""

    party_id: str
    sanctioned_id: str
    sanctioned_name: str
    score: float
    verdict: str
    birth_year_match: bool | None = None
    country_match: bool | None = None


def normalize(name: str) -> str:
    """Lowercase, drop accents and punctuation, collapse the spaces.

    "José Álvarez" and "Jose Alvarez" become the same string, and "Doe John"
    stays "doe john" (the word order is handled separately, in `name_score`).
    """
    if not name:
        return ""
    text = unicodedata.normalize("NFKD", name[:MAX_NAME_LENGTH])
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = text.casefold()
    text = "".join(ch if ch.isalnum() else " " for ch in text)
    return " ".join(text.split())


def name_score(name_a: str, name_b: str) -> float:
    """How close two names are, from 0 (nothing alike) to 1 (the same name).

    Jaro-Winkler from the free rapidfuzz library. The comparison is also made
    with the words in sorted order, so "Doe John" and "John Doe" score the same.
    """
    left = normalize(name_a)
    right = normalize(name_b)
    if not left or not right:
        return 0.0
    direct = JaroWinkler.similarity(left, right)
    sorted_left = " ".join(sorted(left.split()))
    sorted_right = " ".join(sorted(right.split()))
    by_word_order = JaroWinkler.similarity(sorted_left, sorted_right)
    return max(direct, by_word_order)


def decide_verdict(
    score: float,
    birth_year_match: bool | None,
    country_match: bool | None,
) -> str:
    """Turn a name score plus the other facts into a verdict.

    `None` means "we do not know": one side has no birth year or no country.
    A known difference is enough to rule the person out, and both matches are
    needed before we call it the same person.
    """
    if score < CANDIDATE_MIN_SCORE:
        return DIFFERENT_PERSON
    if score >= SAME_PERSON_MIN_SCORE:
        if birth_year_match is False or country_match is False:
            return DIFFERENT_PERSON
        if birth_year_match and country_match:
            return SAME_PERSON_LIKELY
    return NEEDS_REVIEW


def _match(left: Any, right: Any) -> bool | None:
    """True when both sides are known and equal, False when they differ, None if unknown."""
    if left is None or right is None:
        return None
    if str(left).strip() == "" or str(right).strip() == "":
        return None
    return str(left).strip().casefold() == str(right).strip().casefold()


def _iso_utc(value: datetime) -> str:
    """The same timestamp format the seed data uses: 2026-11-20T12:00:00Z."""
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


async def find_candidates(graph: GraphClient, party_id: str) -> list[NameCandidate]:
    """Compare one payer with every watchlist name and keep the close ones."""
    profile = await get_profile(graph, party_id)
    entries = await graph.run_named("list_sanctioned", {})
    candidates: list[NameCandidate] = []
    for entry in entries:
        score = name_score(profile.name, entry.get("name") or "")
        if score < CANDIDATE_MIN_SCORE:
            continue
        year_match = _match(profile.dobYear, entry.get("dobYear"))
        country_match = _match(profile.country, entry.get("country"))
        candidates.append(
            NameCandidate(
                party_id=party_id,
                sanctioned_id=str(entry.get("id") or ""),
                sanctioned_name=str(entry.get("name") or ""),
                score=round(score, 4),
                verdict=decide_verdict(score, year_match, country_match),
                birth_year_match=year_match,
                country_match=country_match,
            )
        )
    candidates.sort(key=lambda candidate: candidate.score, reverse=True)
    return candidates


async def store_candidates(
    graph: GraphClient, party_id: str, candidates: list[NameCandidate]
) -> int:
    """Save every hit as a SAME_AS_CANDIDATE link. Returns how many were written.

    Takes the graph write lock, so do not call it while holding that lock.
    """
    now = _iso_utc(datetime.now(UTC))
    async with graph.write_lock:
        for candidate in candidates:
            await graph.run_write(
                "store_candidate",
                {
                    "partyId": party_id,
                    "sanctionedId": candidate.sanctioned_id,
                    "score": candidate.score,
                    "verdict": candidate.verdict,
                    "now": now,
                },
            )
    return len(candidates)