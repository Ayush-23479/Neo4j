from __future__ import annotations

from datetime import UTC, datetime

from pydantic import BaseModel

from app.detect.detectors import (
    FindingIn,
    detect_amount_mismatch,
    detect_duplicate,
    detect_missing_leg,
    detect_stuck,
)
from app.errors import ApiError
from app.graph.client import GraphClient


class Finding(BaseModel):
    id: str
    kind: str
    uetr: str
    detail: str
    evidenceIds: list[str]  # noqa: N815
    createdAt: str | None = None  # noqa: N815


def finding_id(kind: str, uetr: str) -> str:
    return f"FND-{kind}-{uetr}"


def _iso(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


async def load_records(client: GraphClient, uetr: str) -> list[dict]:
    rows = await client.run_named("payment_records", {"uetr": uetr})
    return [{**row, "ts": row["ts"]} for row in rows]


async def run_detectors(
    client: GraphClient, uetr: str, now: datetime | None = None
) -> list[Finding]:
    """Detect, write and return the Findings of one payment."""
    now = now or datetime.now(UTC)
    payment = await client.run_named("get_payment_fields", {"uetr": uetr})
    if not payment:
        raise ApiError(404, "payment_not_found", "No such payment.")
    records = await load_records(client, uetr)
    found: list[FindingIn] = [
        *detect_stuck(records, uetr, now),
        *detect_missing_leg(records, uetr),
        *detect_duplicate(records, uetr),
        *detect_amount_mismatch(records, uetr, payment[0]["feeAmount"]),
    ]
    saved: list[Finding] = []
    async with client.write_lock:
        for item in found:
            fid = finding_id(item.kind, item.uetr)
            await client.run_write(
                "write_finding",
                {
                    "id": fid,
                    "kind": item.kind,
                    "uetr": item.uetr,
                    "detail": item.detail,
                    "now": _iso(now),
                    "evidenceIds": item.evidenceIds,
                },
            )
            saved.append(Finding(id=fid, **item.model_dump(), createdAt=_iso(now)))
    return saved