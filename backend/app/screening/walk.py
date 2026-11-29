"""Task 12: the three-hop graph walk and the mule-ring check.

This is the core of the screening. The walk starts at the payer and follows
the hop relationships up to three links, looking for a sanctioned entity. The
path it finds is the evidence: the names along it, the link types and the
number of hops.

No rows means zero hops, which is the AUTO-CLEAR case.

A name candidate is NOT one of the hop relationships. A name match is never
proof and never counts as a hop.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

from pydantic import BaseModel, Field

from app.config import get_settings
from app.graph.client import GraphClient

# The query caps the rows at five too. This is the second cap, on the client.
MAX_PATHS = 5
MAX_HOPS = 3

# The only relationships the walk may follow.
HOP_RELATIONSHIPS = (
    "OWNS",
    "DIRECTOR_OF",
    "REGISTERED_AT",
    "SHARES_PHONE",
    "SENT_FUNDS_TO",
)


class EvidencePath(BaseModel):
    """One path from the payer to a sanctioned entity, and the proof along it."""

    hops: int
    labels: list[str] = Field(default_factory=list)
    node_labels: list[list[str]] = Field(default_factory=list)
    party_ids: list[str] = Field(default_factory=list)
    link_types: list[str] = Field(default_factory=list)
    sanctioned_id: str
    sanctioned_name: str | None = None


class MuleSignal(BaseModel):
    """The mule-ring signal for one receiver."""

    is_mule: bool
    distinct_senders: int
    window_hours: int
    min_senders: int


def _iso_utc(value: datetime) -> str:
    """The same timestamp format the seed data uses: 2026-11-20T12:00:00Z."""
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _path_from_row(row: dict[str, Any]) -> EvidencePath:
    return EvidencePath(
        hops=int(row["hops"]),
        labels=[str(value) for value in (row.get("labels") or [])],
        node_labels=[[str(part) for part in group] for group in (row.get("nodeLabels") or [])],
        party_ids=[str(value) for value in (row.get("partyIds") or []) if value is not None],
        link_types=[str(value) for value in (row.get("linkTypes") or [])],
        sanctioned_id=str(row.get("sanctionedId") or ""),
        sanctioned_name=row.get("sanctionedName"),
    )


async def find_paths(graph: GraphClient, party_id: str) -> list[EvidencePath]:
    """Every path from the payer to a sanctioned entity, up to three hops.

    The payer id is a parameter. The rows come back shortest first, at most
    five of them. An empty list means zero hops: no link to a sanctioned
    entity within three hops.
    """
    rows = await graph.run_named(
        "three_hop_to_sanctioned", {"partyId": party_id}, limit=MAX_PATHS
    )
    return [_path_from_row(row) for row in rows]


async def mule_signal(graph: GraphClient, receiver_id: str, now: datetime) -> MuleSignal:
    """Is this receiver collecting money from many different senders?

    The window and the minimum number of senders come from settings. They are
    starting numbers to tune on the data.
    """
    settings = get_settings()
    since = now - timedelta(hours=settings.mule_window_hours)
    rows = await graph.run_named(
        "mule_ring", {"receiverId": receiver_id, "since": _iso_utc(since)}
    )
    senders = int(rows[0]["distinctSenders"]) if rows else 0
    return MuleSignal(
        is_mule=senders >= settings.mule_min_senders,
        distinct_senders=senders,
        window_hours=settings.mule_window_hours,
        min_senders=settings.mule_min_senders,
    )
