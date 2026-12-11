from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Request

from app.api.explain import explain, path_view
from app.api.models import (
    ChainOut,
    DecisionView,
    FindingView,
    LineageOut,
    LoginIn,
    LoginOut,
    LookupOut,
    NeighborhoodOut,
    PartyView,
    PaymentList,
    PaymentListItem,
    PaymentSummary,
    QueueItem,
    RegisterIn,
    ReviewIn,
    ReviewOut,
    StatsOut,
    TimelineEvent,
)
from app.api.neighborhood import neighborhood as build_neighborhood
from app.audit.chain import record_review
from app.auth import User, require_roles
from app.decision.chain import Decision, get_decision, verify_chain
from app.decision.decide import screen_payment
from app.deps import get_graph
from app.detect.runner import run_detectors
from app.detect.timeline import build_timeline
from app.errors import ApiError
from app.graph.client import GraphClient
from app.screening.profile import get_profile
from app.security import limiter, login_limit, screen_limit
from app.users import login_any, register_user

logger = logging.getLogger("app.api")

router = APIRouter(tags=["api"])

Graph = Annotated[GraphClient, Depends(get_graph)]
AnyRole = Annotated[User, Depends(require_roles("analyst", "admin", "viewer"))]
Analyst = Annotated[User, Depends(require_roles("analyst"))]
Uetr = Annotated[str, Path(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9._:-]+$")]


def decision_view(decision: Decision) -> DecisionView:
    paths = [path_view(p) for p in decision.paths]
    hops = min((p.hops for p in paths), default=None)
    return DecisionView(
        id=decision.id,
        outcome=decision.outcome,  # type: ignore[arg-type]
        score=decision.score,
        reasonCodes=decision.reasonCodes,
        paths=paths,
        hopsToSanctioned=hops,
        explanation=explain(decision.outcome, paths),
        ts=decision.ts,
        hash=decision.hash,
        prevHash=decision.prevHash,
    )


async def _payment_or_404(graph: GraphClient, uetr: str) -> dict:
    rows = await graph.run_named("get_payment_fields", {"uetr": uetr})
    if not rows or not rows[0]["payerId"]:
        raise ApiError(404, "payment_not_found", "No such payment.")
    return rows[0]


@router.post("/auth/login", response_model=LoginOut)
@limiter.limit(login_limit)
async def login(request: Request, body: LoginIn, graph: Graph) -> LoginOut:
    token, role, ttl = await login_any(graph, body.username, body.password)
    return LoginOut(token=token, role=role, expiresIn=ttl)


@router.post("/auth/register", response_model=LoginOut, status_code=201)
@limiter.limit(login_limit)
async def register(request: Request, body: RegisterIn, graph: Graph) -> LoginOut:
    """Create a read-only viewer account and sign it in. Viewers cannot release or reject."""
    token, role, ttl = await register_user(graph, body.username, body.password)
    return LoginOut(token=token, role=role, expiresIn=ttl)


_STATUSES = ("HELD", "AUTO_CLEARED", "RELEASED", "REJECTED", "PENDING")


@router.get("/stats", response_model=StatsOut)
async def stats(_: AnyRole, graph: Graph) -> StatsOut:
    """Payment counts per status, for the dashboard."""
    rows = await graph.run_named("count_payments_by_status", {})
    counts = {row["status"]: int(row["n"]) for row in rows}
    return StatsOut(
        held=counts.get("HELD", 0),
        autoCleared=counts.get("AUTO_CLEARED", 0),
        released=counts.get("RELEASED", 0),
        rejected=counts.get("REJECTED", 0),
        pending=counts.get("PENDING", 0),
        total=sum(counts.values()),
    )


@router.get("/payments", response_model=PaymentList)
async def list_payments(
    _: AnyRole,
    graph: Graph,
    status: Annotated[str | None, Query(pattern=r"^[A-Z_]{1,16}$")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0, le=100000)] = 0,
) -> PaymentList:
    """Newest payments first. Ask for one more row than `limit` to know if there is a next page."""
    if status is not None and status not in _STATUSES:
        raise ApiError(422, "invalid_status", "Unknown status.")
    params = {"limit": limit + 1, "offset": offset}
    if status:
        rows = await graph.run_named("list_payments_by_status", {**params, "status": status})
    else:
        rows = await graph.run_named("list_payments", params)
    page = rows[:limit]
    return PaymentList(
        items=[
            PaymentListItem(
                uetr=r["uetr"],
                amount=None if r["amount"] is None else str(r["amount"]),
                currency=r["currency"],
                status=r["status"],
                createdAt=r["createdAt"],
            )
            for r in page
        ],
        nextOffset=offset + limit if len(rows) > limit else None,
    )


@router.get("/payments/lookup", response_model=LookupOut)
async def lookup(
    _: AnyRole,
    graph: Graph,
    q: Annotated[str, Query(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9._:-]+$")],
) -> LookupOut:
    """Find a payment from a UETR, an end-to-end id, or a PayPal, bank or ledger record id."""
    if await graph.run_named("get_payment", {"uetr": q}):
        return LookupOut(uetr=q)
    for query in ("find_payment_by_e2e", "find_payment_by_record"):
        rows = await graph.run_named(query, {"id": q})
        if rows:
            return LookupOut(uetr=rows[0]["uetr"])
    raise ApiError(404, "payment_not_found", "No payment matches that id.")


@router.post("/payments/{uetr}/screen", response_model=DecisionView)
@limiter.limit(screen_limit)
async def screen(request: Request, uetr: Uetr, _: AnyRole, graph: Graph) -> DecisionView:
    """Screen a payment (once: repeating returns the first decision) and run the detectors."""
    decision = await screen_payment(graph, uetr)
    await run_detectors(graph, uetr)
    return decision_view(decision)


@router.post("/payments/{uetr}/detect", response_model=list[FindingView])
@limiter.limit(screen_limit)
async def detect(request: Request, uetr: Uetr, _: Analyst, graph: Graph) -> list[FindingView]:
    """Run the lineage detectors again (analysts only). Findings are saved once per kind."""
    await _payment_or_404(graph, uetr)
    await run_detectors(graph, uetr)
    rows = await graph.run_named("list_findings", {"uetr": uetr})
    return [
        FindingView(id=f["id"], kind=f["kind"], detail=f["detail"], createdAt=f["createdAt"])
        for f in rows
    ]


@router.get("/payments/{uetr}/lineage", response_model=LineageOut)
async def lineage(uetr: Uetr, _: AnyRole, graph: Graph) -> LineageOut:
    fields = await _payment_or_404(graph, uetr)
    payer_name = payer_city = None
    try:
        profile = await get_profile(graph, fields["payerId"])
        payer_name, payer_city = profile.name, profile.city
    except ApiError:
        pass
    decision = await get_decision(graph, uetr)
    findings = await graph.run_named("list_findings", {"uetr": uetr})
    return LineageOut(
        payment=PaymentSummary(
            uetr=uetr,
            amount=None if fields["amount"] is None else str(fields["amount"]),
            currency=fields["currency"],
            status=fields["status"],
            payerName=payer_name,
            payerCity=payer_city,
            createdAt=fields["createdAt"],
        ),
        timeline=[TimelineEvent(**i.model_dump()) for i in await build_timeline(graph, uetr)],
        findings=[
            FindingView(id=f["id"], kind=f["kind"], detail=f["detail"], createdAt=f["createdAt"])
            for f in findings
        ],
        decision=decision_view(decision) if decision else None,
    )


@router.get("/payments/{uetr}/decision", response_model=DecisionView)
async def read_decision(uetr: Uetr, _: AnyRole, graph: Graph) -> DecisionView:
    decision = await get_decision(graph, uetr)
    if decision is None:
        raise ApiError(404, "decision_not_found", "This payment has not been screened.")
    return decision_view(decision)


@router.get("/review/queue", response_model=list[QueueItem])
async def review_queue(_: AnyRole, graph: Graph) -> list[QueueItem]:
    items: list[QueueItem] = []
    for row in await graph.run_named("list_held", {}):
        decision = await get_decision(graph, row["uetr"])
        items.append(
            QueueItem(
                uetr=row["uetr"],
                amount=None if row["amount"] is None else str(row["amount"]),
                currency=row["currency"],
                createdAt=row["createdAt"],
                explanation=decision_view(decision).explanation if decision else None,
            )
        )
    return items


@router.post("/payments/{uetr}/review", response_model=ReviewOut)
async def review(uetr: Uetr, body: ReviewIn, user: Analyst, graph: Graph) -> ReviewOut:
    """Release or reject a HELD payment. Analysts only. Every review is written to the audit trail.

    The Decision is not rewritten: it stays as the tamper-evident record of the screening.
    """
    fields = await _payment_or_404(graph, uetr)
    if fields["status"] != "HELD":
        raise ApiError(409, "not_held", "Only a HELD payment can be released or rejected.")
    new_status = "RELEASED" if body.action == "release" else "REJECTED"
    await record_review(graph, uetr, new_status, user.username)
    logger.info("payment_reviewed uetr=%s status=%s", uetr, new_status)
    return ReviewOut(uetr=uetr, status=new_status)  # type: ignore[arg-type]


@router.get("/decisions/verify", response_model=ChainOut)
async def verify(_: AnyRole, graph: Graph) -> ChainOut:
    report = await verify_chain(graph)
    return ChainOut(ok=report.ok, checked=report.checked, brokenAtId=report.brokenAtId)


@router.get("/parties/{party_id}", response_model=PartyView)
async def party(
    party_id: Annotated[str, Path(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9._:-]+$")],
    _: AnyRole,
    graph: Graph,
) -> PartyView:
    """A party with masked fields: birth year only, city only, phone as last 2 digits."""
    profile = await get_profile(graph, party_id)
    return PartyView(
        id=profile.id,
        name=profile.name,
        kind=profile.kind,
        dobYear=profile.dobYear,
        country=profile.country,
        city=profile.city,
        trustScore=profile.trustScore,
        phones=profile.phones,
    )


@router.get("/graph/neighborhood", response_model=NeighborhoodOut)
async def graph_neighborhood(
    _: AnyRole,
    graph: Graph,
    id: Annotated[str, Query(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9._:-]+$")],
    hops: Annotated[int, Query(ge=1, le=3)] = 2,
    side: Annotated[str, Query(pattern=r"^(payer|payee)$")] = "payer",
) -> NeighborhoodOut:
    """Masked links around one party, or the payer or payee of a payment. 1 to 3 hops, 60 nodes."""
    return await build_neighborhood(graph, id, hops, side)
