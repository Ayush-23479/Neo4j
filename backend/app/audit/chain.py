from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel

from app.graph.client import GraphClient

GENESIS = "GENESIS"


class AuditReport(BaseModel):
    ok: bool
    checked: int
    brokenAtId: str | None = None  # noqa: N815


def canonical_json(obj: Any) -> str:
    """Sorted keys, no spaces: the same object always gives the same text."""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def compute_hash(prev_hash: str, fields: dict[str, Any]) -> str:
    return hashlib.sha256((prev_hash + canonical_json(fields)).encode()).hexdigest()


def _fields(audit_id: str, seq: int, uetr: str, action: str, actor: str, ts: str) -> dict[str, Any]:
    return {"id": audit_id, "seq": seq, "uetr": uetr, "action": action, "actor": actor, "ts": ts}


async def record_review(
    client: GraphClient,
    uetr: str,
    status: str,
    actor: str,
    now: datetime | None = None,
) -> str:
    """Set the payment status and add one AuditEvent to the chain. Returns the event id."""
    ts = (now or datetime.now(UTC)).strftime("%Y-%m-%dT%H:%M:%SZ")
    audit_id = f"AUD-{uetr}-{status}"
    async with client.write_lock:
        last = await client.run_named("last_audit_event", {})
        prev_hash = last[0]["hash"] if last else GENESIS
        seq = int(last[0]["seq"]) + 1 if last else 1
        digest = compute_hash(prev_hash, _fields(audit_id, seq, uetr, status, actor, ts))
        await client.run_write(
            "update_payment_status",
            {
                "uetr": uetr,
                "status": status,
                "auditId": audit_id,
                "actor": actor,
                "now": ts,
                "seq": seq,
                "prevHash": prev_hash,
                "hash": digest,
            },
        )
    return audit_id


async def verify_audit_chain(client: GraphClient) -> AuditReport:
    """Walk the chain in order. ok=False names the first event that does not fit."""
    rows = await client.run_named("list_audit_chain", {}, limit=10_000)
    expected_prev = GENESIS
    expected_seq = 1
    for row in rows:
        seq = row["seq"]
        fields = _fields(
            row["id"], seq if seq is not None else -1, row["uetr"], row["action"],
            row["actor"], row["ts"],
        )
        if (
            seq != expected_seq
            or row["prevHash"] != expected_prev
            or row["hash"] != compute_hash(row["prevHash"] or "", fields)
        ):
            return AuditReport(ok=False, checked=expected_seq - 1, brokenAtId=row["id"])
        expected_prev = row["hash"]
        expected_seq += 1
    return AuditReport(ok=True, checked=len(rows))