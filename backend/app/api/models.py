"""Task 15: the response shapes. The frontend and the OpenAPI docs (/docs) are built from these.

No answer carries a full birth date or a street address: addresses and phone numbers on a
path are shown as "Address" and "Phone" only.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

Status = Literal["AUTO_CLEARED", "HELD", "RELEASED", "REJECTED", "PENDING"]


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class RegisterIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class LoginOut(BaseModel):
    token: str
    role: Literal["analyst", "admin", "viewer"]
    expiresIn: int  # noqa: N815


class LookupOut(BaseModel):
    uetr: str


class GraphNode(BaseModel):
    id: str
    label: str
    kind: str
    partyId: str | None = None  # noqa: N815


class GraphLink(BaseModel):
    source: str
    target: str
    type: str


class PathView(BaseModel):
    hops: int
    nodes: list[GraphNode]
    links: list[GraphLink]
    sanctionedName: str | None = None  # noqa: N815


class DecisionView(BaseModel):
    id: str
    outcome: Literal["AUTO_CLEAR", "HOLD"]
    score: float
    reasonCodes: list[str]  # noqa: N815
    paths: list[PathView]
    hopsToSanctioned: int | None = None  # noqa: N815  None means no link within 3 hops
    explanation: str
    ts: str
    hash: str
    prevHash: str  # noqa: N815


class TimelineEvent(BaseModel):
    ts: str
    source: str
    label: str
    recordId: str  # noqa: N815
    lowConfidence: bool = False  # noqa: N815


class FindingView(BaseModel):
    id: str
    kind: str
    detail: str
    createdAt: str | None = None  # noqa: N815


class PaymentSummary(BaseModel):
    uetr: str
    amount: str | None = None
    currency: str | None = None
    status: str | None = None
    payerName: str | None = None  # noqa: N815
    payerCity: str | None = None  # noqa: N815
    createdAt: str | None = None  # noqa: N815


class LineageOut(BaseModel):
    payment: PaymentSummary
    timeline: list[TimelineEvent]
    findings: list[FindingView]
    decision: DecisionView | None = None


class QueueItem(BaseModel):
    uetr: str
    amount: str | None = None
    currency: str | None = None
    createdAt: str | None = None  # noqa: N815
    explanation: str | None = None


class PaymentListItem(BaseModel):
    uetr: str
    amount: str | None = None
    currency: str | None = None
    status: str | None = None
    createdAt: str | None = None  # noqa: N815


class PaymentList(BaseModel):
    items: list[PaymentListItem]
    nextOffset: int | None = None  # noqa: N815  None means the last page


class StatsOut(BaseModel):
    held: int
    autoCleared: int  # noqa: N815
    released: int
    rejected: int
    pending: int
    total: int


class ReviewIn(BaseModel):
    action: Literal["release", "reject"]


class ReviewOut(BaseModel):
    uetr: str
    status: Literal["RELEASED", "REJECTED"]


class ChainOut(BaseModel):
    ok: bool
    checked: int
    brokenAtId: str | None = None  # noqa: N815


class PartyView(BaseModel):
    id: str
    name: str
    kind: str
    dobYear: int | None = None  # noqa: N815
    country: str | None = None
    city: str | None = None
    trustScore: int | None = None  # noqa: N815
    phones: list[str] = []



class NeighborNode(BaseModel):
    id: str
    label: str
    kind: str
    partyId: str | None = None  # noqa: N815
    hops: int = 0


class NeighborEdge(BaseModel):
    source: str
    target: str
    type: str
    onSanctionedPath: bool = False  # noqa: N815


class NeighborhoodOut(BaseModel):
    rootId: str  # noqa: N815
    hops: int
    nodes: list[NeighborNode]
    edges: list[NeighborEdge]
    truncated: bool = False
