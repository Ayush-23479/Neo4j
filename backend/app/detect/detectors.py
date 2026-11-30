from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

from pydantic import BaseModel, Field

# --- starting values: tune on data -------------------------------------------------------
MAX_WAIT_MINUTES = 30
FEE_TOLERANCE = 0.01  # rounding slack, in currency units

STUCK = "STUCK"
MISSING_LEG = "MISSING_LEG"
DUPLICATE = "DUPLICATE"
AMOUNT_MISMATCH = "AMOUNT_MISMATCH"

Record = dict[str, Any]


class FindingIn(BaseModel):
    kind: str
    uetr: str
    detail: str
    evidenceIds: list[str] = Field(default_factory=list)  # noqa: N815


def parse_ts(value: str | None) -> datetime | None:
    try:
        moment = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


def _bank(records: list[Record], message_type: str) -> list[Record]:
    return [r for r in records if r["kind"] == "BankMessage" and r.get("type") == message_type]


def _ledger(records: list[Record], side: str) -> list[Record]:
    return [r for r in records if r["kind"] == "LedgerEntry" and r.get("side") == side]


def detect_stuck(
    records: list[Record], uetr: str, now: datetime, max_wait_minutes: int = MAX_WAIT_MINUTES
) -> list[FindingIn]:
    """A pacs.008 was sent and no pacs.002 or camt.053 came within max_wait_minutes."""
    findings: list[FindingIn] = []
    replies = _bank(records, "pacs.002") + _bank(records, "camt.053")
    for sent in _bank(records, "pacs.008"):
        sent_at = parse_ts(sent["ts"])
        if sent_at is None:
            continue
        deadline = sent_at + timedelta(minutes=max_wait_minutes)
        answered = any(
            (at := parse_ts(reply["ts"])) is not None and sent_at <= at <= deadline
            for reply in replies
        )
        if not answered and now > deadline:
            findings.append(
                FindingIn(
                    kind=STUCK,
                    uetr=uetr,
                    detail=f"pacs.008 sent, no pacs.002 or camt.053 within {max_wait_minutes} min.",
                    evidenceIds=[sent["id"]],
                )
            )
    return findings


def detect_missing_leg(records: list[Record], uetr: str) -> list[FindingIn]:
    """A debit ledger entry exists and no credit entry matches it."""
    debits = _ledger(records, "DEBIT")
    if debits and not _ledger(records, "CREDIT"):
        return [
            FindingIn(
                kind=MISSING_LEG,
                uetr=uetr,
                detail="Debit booked, matching credit missing.",
                evidenceIds=[d["id"] for d in debits],
            )
        ]
    return []


def detect_duplicate(records: list[Record], uetr: str) -> list[FindingIn]:
    """The same eventId, msgId or entryId was delivered more than once.

    The merged node keeps one copy; ``ingestCount`` keeps how many times it arrived.
    """
    repeated = [r for r in records if int(r.get("ingestCount") or 1) > 1]
    if not repeated:
        return []
    return [
        FindingIn(
            kind=DUPLICATE,
            uetr=uetr,
            detail="The same record was delivered more than once: "
            + ", ".join(f"{r['id']} x{int(r['ingestCount'])}" for r in repeated),
            evidenceIds=[r["id"] for r in repeated],
        )
    ]


def detect_amount_mismatch(
    records: list[Record], uetr: str, fee: float | None
) -> list[FindingIn]:
    """|sent - received| is bigger than the declared fee."""
    debits = _ledger(records, "DEBIT")
    credits = _ledger(records, "CREDIT")
    if not debits or not credits:
        return []
    sent = sum(float(d["amount"]) for d in debits if d.get("amount") is not None)
    received = sum(float(c["amount"]) for c in credits if c.get("amount") is not None)
    allowed = float(fee or 0.0) + FEE_TOLERANCE
    gap = abs(sent - received)
    if gap <= allowed:
        return []
    return [
        FindingIn(
            kind=AMOUNT_MISMATCH,
            uetr=uetr,
            detail=f"Sent {sent:.2f}, received {received:.2f}, declared fee {float(fee or 0):.2f}.",
            evidenceIds=[r["id"] for r in debits + credits],
        )
    ]