from __future__ import annotations

from pydantic import BaseModel, Field

from app.screening.names import NEEDS_REVIEW, SAME_PERSON_LIKELY, NameCandidate
from app.screening.walk import EvidencePath, MuleSignal

# --- starting values: tune on data ------------------------------------------------------
PATH_POINTS = {1: 80.0, 2: 60.0, 3: 50.0}
OWNERSHIP_POINTS = 10.0
NAME_CONFIRMED_POINTS = 70.0  # SAME_PERSON_LIKELY
NAME_UNCONFIRMED_POINTS = 25.0  # NEEDS_REVIEW
MULE_POINTS = 15.0
LOW_TRUST_BELOW = 450
LOW_TRUST_POINTS = 10.0
MAX_SCORE = 100.0

PATH_CODES = {1: "PATH_1_HOP", 2: "PATH_2_HOPS", 3: "PATH_3_HOPS"}


class ScoreResult(BaseModel):
    score: float = Field(ge=0, le=100)
    reasonCodes: list[str] = Field(default_factory=list)  # noqa: N815
    breakdown: dict[str, float] = Field(default_factory=dict)


def score_payment(
    paths: list[EvidencePath],
    candidates: list[NameCandidate],
    mule: MuleSignal,
    trustScore: int | None,  # noqa: N803
) -> ScoreResult:
    """Add up the evidence. Capped at 100. No evidence gives 0."""
    breakdown: dict[str, float] = {}
    codes: list[str] = []

    if paths:
        shortest = min(paths, key=lambda path: path.hops)
        hops = min(max(shortest.hops, 1), 3)
        breakdown[PATH_CODES[hops]] = PATH_POINTS[hops]
        codes.append(PATH_CODES[hops])
        if "OWNS" in shortest.link_types:
            breakdown["OWNERSHIP_LINK"] = OWNERSHIP_POINTS
            codes.append("OWNERSHIP_LINK")

    verdicts = {candidate.verdict for candidate in candidates}
    if SAME_PERSON_LIKELY in verdicts:
        breakdown["NAME_CONFIRMED"] = NAME_CONFIRMED_POINTS
        codes.append("NAME_CONFIRMED")
    elif NEEDS_REVIEW in verdicts:
        breakdown["NAME_UNCONFIRMED"] = NAME_UNCONFIRMED_POINTS
        codes.append("NAME_UNCONFIRMED")

    if mule.is_mule:
        breakdown["MULE_RING"] = MULE_POINTS
        codes.append("MULE_RING")

    if trustScore is not None and trustScore < LOW_TRUST_BELOW:
        breakdown["LOW_TRUST"] = LOW_TRUST_POINTS
        codes.append("LOW_TRUST")

    total = min(sum(breakdown.values()), MAX_SCORE)
    return ScoreResult(score=round(total, 2), reasonCodes=codes, breakdown=breakdown)