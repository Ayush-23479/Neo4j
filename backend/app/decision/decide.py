from __future__ import annotations

import logging
from datetime import UTC, datetime

from app.config import get_settings
from app.decision.chain import Decision, get_decision, write_decision
from app.decision.scoring import score_payment
from app.errors import ApiError
from app.graph.client import GraphClient
from app.screening.names import NameCandidate, find_candidates, store_candidates
from app.screening.profile import get_profile
from app.screening.walk import EvidencePath, MuleSignal, find_paths, mule_signal

logger = logging.getLogger("app.decision")


def decide(score: float) -> str:
    """AUTO_CLEAR below the threshold, HOLD at or above it (RISK_THRESHOLD, default 50)."""
    return "AUTO_CLEAR" if score < get_settings().risk_threshold else "HOLD"


def _parse_time(value: str | None) -> datetime:
    try:
        moment = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return datetime.now(UTC)
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


async def screen_payment(
    client: GraphClient, uetr: str, now: datetime | None = None
) -> Decision:
    """Screen one payment and write its Decision. Screening twice gives the same Decision."""
    existing = await get_decision(client, uetr)
    if existing:
        return existing
    rows = await client.run_named("get_payment_fields", {"uetr": uetr})
    if not rows or not rows[0]["payerId"]:
        raise ApiError(404, "payment_not_found", "No such payment.")
    payment = rows[0]
    payer_id = payment["payerId"]

    candidates: list[NameCandidate] = []
    trust = None
    try:
        trust = (await get_profile(client, payer_id)).trustScore
        candidates = await find_candidates(client, payer_id)
    except ApiError:  # the payer is not in the graph yet: no name check, no trust score
        logger.info("payer not in graph; screening without a name check")
    paths: list[EvidencePath] = await find_paths(client, payer_id)
    # The mule window ends at the payment time, so the answer does not depend on today's date.
    mule: MuleSignal = await mule_signal(
        client, payment["payeeId"] or "", _parse_time(payment["createdAt"])
    )

    result = score_payment(paths, candidates, mule, trust)
    await store_candidates(client, payer_id, candidates)
    return await write_decision(
        client, uetr, decide(result.score), result.score, paths, result.reasonCodes, now
    )