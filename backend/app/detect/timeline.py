from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

from app.decision.chain import get_decision
from app.graph.client import GraphClient

Source = Literal["paypal", "bank", "ledger", "screening", "finding"]
_SOURCE = {"PayPalEvent": "paypal", "BankMessage": "bank", "LedgerEntry": "ledger"}
_ORDER = {"paypal": 0, "bank": 1, "ledger": 2, "screening": 3, "finding": 4}


class TimelineItem(BaseModel):
    ts: str
    source: Source
    label: str
    recordId: str  # noqa: N815
    lowConfidence: bool = False  # noqa: N815


def _label(record: dict) -> str:
    kind = record["kind"]
    if kind == "PayPalEvent":
        return f"PayPal: {record.get('type') or 'event'}"
    if kind == "BankMessage":
        return f"Bank: {record.get('type') or 'message'}"
    return f"Ledger: {record.get('side') or 'entry'}"


async def build_timeline(client: GraphClient, uetr: str) -> list[TimelineItem]:
    items: list[TimelineItem] = []
    for record in await client.run_named("payment_records", {"uetr": uetr}):
        items.append(
            TimelineItem(
                ts=record["ts"],
                source=_SOURCE[record["kind"]],
                label=_label(record),
                recordId=record["id"],
                lowConfidence=bool(record.get("lowConfidence")),
            )
        )
    decision = await get_decision(client, uetr)
    if decision:
        label = "Held at screening" if decision.outcome == "HOLD" else "Auto-cleared at screening"
        items.append(
            TimelineItem(ts=decision.ts, source="screening", label=label, recordId=decision.id)
        )
    for finding in await client.run_named("list_findings", {"uetr": uetr}):
        items.append(
            TimelineItem(
                ts=finding["createdAt"],
                source="finding",
                label=f"Finding: {finding['kind']}",
                recordId=finding["id"],
            )
        )
    return sorted(items, key=lambda i: (i.ts, _ORDER[i.source], i.recordId))