"""Task 13: the Decision hash chain. It is tamper-EVIDENT, not immutable.

Each Decision stores the hash of the one before it (``prevHash``) and its own ``hash``:
SHA-256 of ``prevHash`` + the canonical JSON of its fields. Change any stored field and
``verify_chain`` reports the first Decision whose hash no longer matches. Someone with write
access can still change data; the chain shows that they did.

Writes go through ``graph.write_lock`` (one writer), so two decisions can never take the
same ``prevHash``. Screening the same payment twice returns the first Decision.
"""

from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, Field

from app.graph.client import GraphClient
from app.screening.walk import EvidencePath

GENESIS = "GENESIS"
OUTCOMES = ("AUTO_CLEAR", "HOLD")
STATUS_FOR = {"AUTO_CLEAR": "AUTO_CLEARED", "HOLD": "HELD"}


class Decision(BaseModel):
    id: str
    seq: int
    paymentUetr: str  # noqa: N815
    outcome: str
    score: float
    pathJson: str  # noqa: N815
    reasonCodes: list[str] = Field(default_factory=list)  # noqa: N815
    prevHash: str  # noqa: N815
    hash: str
    ts: str

    @property
    def paths(self) -> list[EvidencePath]:
        return [EvidencePath.model_validate(item) for item in json.loads(self.pathJson)]


class ChainReport(BaseModel):
    ok: bool
    checked: int
    brokenAtId: str | None = None  # noqa: N815


def canonical_json(obj: Any) -> str:
    """Sorted keys, no spaces: the same object always gives the same text."""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def compute_hash(prev_hash: str, decision_fields: dict[str, Any]) -> str:
    return hashlib.sha256((prev_hash + canonical_json(decision_fields)).encode()).hexdigest()


def _fields(
    decision_id: str,
    seq: int,
    uetr: str,
    outcome: str,
    score: float,
    path_json: str,
    reason_codes: list[str],
    ts: str,
) -> dict[str, Any]:
    return {
        "id": decision_id,
        "seq": seq,
        "paymentUetr": uetr,
        "outcome": outcome,
        "score": round(float(score), 2),
        "pathJson": path_json,
        "reasonCodes": list(reason_codes),
        "ts": ts,
    }


def decision_id_for(uetr: str) -> str:
    """One Decision per payment: the id comes from the uetr."""
    return f"DEC-{uetr}"


def _from_row(row: dict[str, Any]) -> Decision:
    return Decision(
        id=row["id"],
        seq=int(row["seq"]),
        paymentUetr=row["paymentUetr"],
        outcome=row["outcome"],
        score=float(row["score"]),
        pathJson=row["pathJson"],
        reasonCodes=list(row["reasonCodes"] or []),
        prevHash=row["prevHash"],
        hash=row["hash"],
        ts=row["ts"],
    )


def _iso(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


async def get_decision(client: GraphClient, uetr: str) -> Decision | None:
    rows = await client.run_named("get_decision_for_payment", {"uetr": uetr})
    return _from_row(rows[0]) if rows else None


async def write_decision(
    client: GraphClient,
    uetr: str,
    outcome: str,
    score: float,
    paths: list[EvidencePath],
    reason_codes: list[str],
    now: datetime | None = None,
) -> Decision:
    """Add one Decision to the chain. Returns the existing one if the payment has it."""
    if outcome not in OUTCOMES:
        raise ValueError(f"outcome must be one of {OUTCOMES}")
    path_json = canonical_json([path.model_dump(mode="json") for path in paths])
    async with client.write_lock:
        existing = await get_decision(client, uetr)
        if existing:
            return existing
        last = await client.run_named("last_decision", {})
        prev_hash = last[0]["hash"] if last else GENESIS
        seq = int(last[0]["seq"]) + 1 if last else 1
        decision_id = decision_id_for(uetr)
        ts = _iso(now or datetime.now(UTC))
        fields = _fields(decision_id, seq, uetr, outcome, score, path_json, reason_codes, ts)
        digest = compute_hash(prev_hash, fields)
        await client.run_write(
            "write_decision",
            {
                "id": decision_id,
                "seq": seq,
                "uetr": uetr,
                "outcome": outcome,
                "score": fields["score"],
                "pathJson": path_json,
                "reasonCodes": list(reason_codes),
                "prevHash": prev_hash,
                "hash": digest,
                "ts": ts,
                "status": STATUS_FOR[outcome],
            },
        )
        node_ids = sorted({pid for path in paths for pid in path.party_ids if pid})
        if node_ids:
            await client.run_write(
                "link_decision_evidence", {"id": decision_id, "nodeIds": node_ids}
            )
        return Decision(
            id=decision_id, seq=seq, paymentUetr=uetr, outcome=outcome, score=fields["score"],
            pathJson=path_json, reasonCodes=list(reason_codes), prevHash=prev_hash, hash=digest,
            ts=ts,
        )


async def verify_chain(client: GraphClient) -> ChainReport:
    """Walk the chain in order. ok=False names the first Decision that does not fit."""
    rows = await client.run_named("list_decisions_ordered", {}, limit=10_000)
    expected_prev = GENESIS
    expected_seq = 1
    for row in rows:
        decision = _from_row(row)
        fields = _fields(
            decision.id, decision.seq, decision.paymentUetr, decision.outcome, decision.score,
            decision.pathJson, decision.reasonCodes, decision.ts,
        )
        if (
            decision.seq != expected_seq
            or decision.prevHash != expected_prev
            or decision.hash != compute_hash(decision.prevHash, fields)
        ):
            return ChainReport(ok=False, checked=expected_seq - 1, brokenAtId=decision.id)
        expected_prev = decision.hash
        expected_seq += 1
    return ChainReport(ok=True, checked=len(rows))
