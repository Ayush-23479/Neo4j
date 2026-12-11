#!/usr/bin/env bash
# GlassRail UI upgrade: landing page, dashboard, queue, payment tabs, integrity, demo scenarios,
# activity, parties, sandbox ingest, help, plus the backend routes they need.
# Run from the REPOSITORY ROOT:   bash script.sh            (add --no-install to skip npm steps)
set -euo pipefail

if [ ! -d backend ] || [ ! -d frontend ] || [ ! -d graph ]; then
  echo "Run this from the repository root (the folder that contains backend, frontend and graph)." >&2
  exit 1
fi

if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git checkout -b feature/glassrail-ui 2>/dev/null || git checkout feature/glassrail-ui || true
fi

echo "Writing files..."

mkdir -p "$(dirname "backend/app/api/models.py")"
cat > "backend/app/api/models.py" <<'GLASSRAIL_EOF'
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
GLASSRAIL_EOF

mkdir -p "$(dirname "backend/app/api/routes.py")"
cat > "backend/app/api/routes.py" <<'GLASSRAIL_EOF'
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
GLASSRAIL_EOF

mkdir -p "$(dirname "backend/tests/test_stats_list_detect.py")"
cat > "backend/tests/test_stats_list_detect.py" <<'GLASSRAIL_EOF'
"""Dashboard numbers, the payment list and the analyst-only detector re-run."""
import httpx
import pytest
from httpx import ASGITransport

from app.main import app

HIDDEN = "c60fb252-4df7-42ae-a267-e12b65e5f13f"
STUCK = "74661e6f-e1ee-41f1-b3b1-d0dce552d0a8"


async def _client():
    return httpx.AsyncClient(transport=ASGITransport(app=app), base_url="http://t")


async def _token(c, user="analyst", password="analyst-demo"):
    r = await c.post("/auth/login", json={"username": user, "password": password})
    return {"Authorization": f"Bearer {r.json()['token']}"}


async def _viewer(c):
    body = {"username": "reader.one", "password": "correct-horse-battery"}
    r = await c.post("/auth/register", json=body)
    return {"Authorization": f"Bearer {r.json()['token']}"}


async def test_stats_add_up(seeded_store):
    async with app.router.lifespan_context(app), await _client() as c:
        h = await _viewer(c)
        body = (await c.get("/stats", headers=h)).json()
        parts = ("held", "autoCleared", "released", "rejected", "pending")
        assert body["total"] == sum(body[k] for k in parts)
        assert body["total"] > 0


async def test_payment_list_pages_and_filters(seeded_store):
    async with app.router.lifespan_context(app), await _client() as c:
        h = await _viewer(c)
        first = (await c.get("/payments?limit=5", headers=h)).json()
        assert len(first["items"]) == 5 and first["nextOffset"] == 5
        second = (await c.get("/payments?limit=5&offset=5", headers=h)).json()
        assert {i["uetr"] for i in first["items"]}.isdisjoint({i["uetr"] for i in second["items"]})
        stamps = [i["createdAt"] for i in first["items"]]
        assert stamps == sorted(stamps, reverse=True)
        held = (await c.get("/payments?status=HELD&limit=100", headers=h)).json()
        assert all(i["status"] == "HELD" for i in held["items"])


BAD = ["status=bogus", "status=held", "limit=0", "limit=101", "offset=-1"]


@pytest.mark.parametrize("query", BAD)
async def test_payment_list_rejects_bad_input(seeded_store, query):
    async with app.router.lifespan_context(app), await _client() as c:
        h = await _viewer(c)
        assert (await c.get(f"/payments?{query}", headers=h)).status_code == 422


async def test_detect_is_analyst_only_and_finds_the_stuck_payment(seeded_store):
    async with app.router.lifespan_context(app), await _client() as c:
        viewer = await _viewer(c)
        assert (await c.post(f"/payments/{STUCK}/detect", headers=viewer)).status_code == 403
        assert (await c.post(f"/payments/{STUCK}/detect")).status_code == 401
        analyst = await _token(c)
        r = await c.post(f"/payments/{STUCK}/detect", headers=analyst)
        assert r.status_code == 200 and "STUCK" in {f["kind"] for f in r.json()}
        again = await c.post(f"/payments/{STUCK}/detect", headers=analyst)
        assert [f["id"] for f in again.json()] == [f["id"] for f in r.json()]  # no duplicates
        assert (await c.post("/payments/nope-1/detect", headers=analyst)).status_code == 404
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/index.html")"
cat > "frontend/index.html" <<'GLASSRAIL_EOF'
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>GlassRail - Explainable Payment Holds</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/nginx.conf")"
cat > "frontend/nginx.conf" <<'GLASSRAIL_EOF'
# Task 18: rate limit, security headers and a CSP. add_header is set once at server level;
# do not add add_header inside a location, because that would drop these.
limit_req_zone $binary_remote_addr zone=login:10m rate=10r/m;
limit_req_zone $binary_remote_addr zone=api:10m rate=20r/s;

server {
  listen 8080;
  server_name _;
  server_tokens off;
  root /usr/share/nginx/html;
  index index.html;

  add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" always;
  add_header X-Content-Type-Options "nosniff" always;
  add_header X-Frame-Options "DENY" always;
  add_header Referrer-Policy "no-referrer" always;
  add_header Permissions-Policy "geolocation=(), camera=(), microphone=()" always;
  add_header Cross-Origin-Opener-Policy "same-origin" always;
  add_header Cross-Origin-Embedder-Policy "require-corp" always;
  add_header Cross-Origin-Resource-Policy "same-origin" always;

  # The ingest API is for the backend's own network only. The screen routes need a login
  # (analyst or admin token). The PayPal webhook is open because PayPal must reach it.
  location = /api/ingest/paypal/webhook {
    limit_except POST { deny all; }
    client_max_body_size 64k;
    proxy_pass http://backend:8000/ingest/paypal/webhook;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
  }

  location /api/ingest/ {
    return 403;
  }

  # The UI's own door to the ingest API (Sandbox ingest page). POST only, small bodies, rate limited.
  # The backend still requires its own checks: outside local mode only an admin token passes.
  location /api/sandbox/ingest/ {
    limit_except POST { deny all; }
    limit_req zone=api burst=10 nodelay;
    limit_req_status 429;
    client_max_body_size 300k;
    proxy_pass http://backend:8000/ingest/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
  }

  location = /api/auth/login {
    limit_req zone=login burst=5 nodelay;
    limit_req_status 429;
    client_max_body_size 4k;
    proxy_pass http://backend:8000/auth/login;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
  }

  location = /api/auth/register {
    limit_req zone=login burst=5 nodelay;
    limit_req_status 429;
    client_max_body_size 4k;
    proxy_pass http://backend:8000/auth/register;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
  }

  location /api/ {
    limit_req zone=api burst=40 nodelay;
    limit_req_status 429;
    client_max_body_size 256k;
    proxy_pass http://backend:8000/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
  }

  location / {
    try_files $uri /index.html;
  }
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/package.json")"
cat > "frontend/package.json" <<'GLASSRAIL_EOF'
{
  "name": "payment-holds-frontend",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "lint": "tsc --noEmit",
    "preview": "vite preview",
    "test": "vitest run",
    "dev:mock": "VITE_MOCK=1 vite"
  },
  "dependencies": {
    "@emotion/react": "^11.14.0",
    "@emotion/styled": "^11.14.1",
    "@mui/material": "^5.18.0",
    "cytoscape": "^3.35.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-router-dom": "^6.28.0"
  },
  "devDependencies": {
    "@testing-library/dom": "^10.4.2",
    "@testing-library/jest-dom": "^6.9.1",
    "@testing-library/react": "^16.3.3",
    "@testing-library/user-event": "^14.6.14",
    "@types/react": "^18.3.3",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^6.3.0",
    "jsdom": "^26.1.0",
    "typescript": "^5.5.4",
    "vite": "^8.4.0",
    "vitest": "^5.1.2"
  }
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/App.tsx")"
cat > "frontend/src/App.tsx" <<'GLASSRAIL_EOF'
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import AppShell from "./components/AppShell";
import ErrorBoundary from "./components/ErrorBoundary";
import { MOCK_MODE } from "./api/client";
import Activity from "./pages/Activity";
import Help from "./pages/Help";
import Home from "./pages/Home";
import Ingest from "./pages/Ingest";
import Integrity from "./pages/Integrity";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";
import Parties from "./pages/Parties";
import PaymentPage from "./pages/PaymentPage";
import Queue from "./pages/Queue";
import Register from "./pages/Register";
import Scenarios from "./pages/Scenarios";
import { useSession } from "./session";
import type { Role } from "./types";

/** Signed-in pages only; everyone else goes to the sign-in page. */
export function RequireAuth() {
  const { role } = useSession();
  const where = useLocation();
  if (!role) return <Navigate to="/signin" replace state={{ from: where.pathname }} />;
  return <AppShell />;
}

export function RequireRole({ roles, children }: { roles: Role[]; children: JSX.Element }) {
  const { role } = useSession();
  if (!role || !roles.includes(role)) return <Navigate to="/app" replace />;
  return children;
}

export default function App() {
  const { role } = useSession();
  return (
    <ErrorBoundary>
      <a href="#main" className="skip">Skip to content</a>
      {MOCK_MODE && <p className="banner" role="status">Mock mode: built-in synthetic data, no backend.</p>}
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/signin" element={role ? <Navigate to="/app" replace /> : <Login />} />
        <Route path="/register" element={role ? <Navigate to="/app" replace /> : <Register />} />
        <Route path="/app" element={<RequireAuth />}>
          <Route index element={<Home />} />
          <Route path="queue" element={<Queue />} />
          <Route path="payments/:uetr" element={<PaymentPage />} />
          <Route path="activity" element={<Activity />} />
          <Route path="integrity" element={<Integrity />} />
          <Route path="scenarios" element={<Scenarios />} />
          <Route path="parties" element={<Parties />} />
          <Route path="parties/:id" element={<Parties />} />
          <Route path="ingest" element={<RequireRole roles={["analyst", "admin"]}><Ingest /></RequireRole>} />
          <Route path="help" element={<Help />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
      <noscript>This app needs JavaScript.</noscript>
    </ErrorBoundary>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/api/client.ts")"
cat > "frontend/src/api/client.ts" <<'GLASSRAIL_EOF'
import type {
  ChainOut, DecisionView, FindingView, HealthOut, IngestKind, IngestResult, LineageOut, LoginOut,
  PartyView, PaymentList, QueueItem, StatsOut,
} from "../types";
import { mockApi } from "./mock";

// The token lives in this variable only: not in localStorage, not in a cookie.
let token: string | null = null;
let onUnauthorized: () => void = () => undefined;

export function setToken(value: string | null): void { token = value; }
export function setUnauthorizedHandler(fn: () => void): void { onUnauthorized = fn; }

export class ApiFailure extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface Api {
  login(username: string, password: string): Promise<LoginOut>;
  register(username: string, password: string): Promise<LoginOut>;
  lookup(q: string): Promise<{ uetr: string }>;
  screen(uetr: string): Promise<DecisionView>;
  detect(uetr: string): Promise<FindingView[]>;
  lineage(uetr: string): Promise<LineageOut>;
  queue(): Promise<QueueItem[]>;
  stats(): Promise<StatsOut>;
  payments(opts: { status?: string; limit?: number; offset?: number }): Promise<PaymentList>;
  review(uetr: string, action: "release" | "reject"): Promise<{ uetr: string; status: string }>;
  party(id: string): Promise<PartyView>;
  verify(): Promise<ChainOut>;
  auditVerify(): Promise<ChainOut>;
  health(): Promise<HealthOut>;
  ingest(kind: IngestKind, body: string, key: string): Promise<IngestResult>;
}

interface Extra { headers?: Record<string, string>; raw?: string }

async function request<T>(method: string, path: string, body?: unknown, extra: Extra = {}): Promise<T> {
  const headers: Record<string, string> = { ...(extra.headers ?? {}) };
  let payload: string | undefined;
  if (extra.raw !== undefined) payload = extra.raw;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: payload });
  } catch {
    throw new ApiFailure(0, "The backend is not reachable.");
  }
  if (!res.ok) {
    let message = `Request failed (${res.status}).`;
    if (res.status === 429) message = "Too many requests. Wait a minute and try again.";
    try {
      const data = (await res.json()) as { message?: string };
      if (data.message) message = data.message;
    } catch { /* keep the generic message */ }
    if (res.status === 401 && token) onUnauthorized();
    throw new ApiFailure(res.status, message);
  }
  return (await res.json()) as T;
}

const enc = encodeURIComponent;
// nginx only exposes the ingest API to the UI under /sandbox/ingest (authenticated, rate limited).
const INGEST_BASE = import.meta.env.PROD ? "/sandbox/ingest" : "/ingest";

const realApi: Api = {
  login: (username, password) => request<LoginOut>("POST", "/auth/login", { username, password }),
  register: (username, password) => request<LoginOut>("POST", "/auth/register", { username, password }),
  lookup: (q) => request<{ uetr: string }>("GET", `/payments/lookup?q=${enc(q)}`),
  screen: (uetr) => request<DecisionView>("POST", `/payments/${enc(uetr)}/screen`),
  detect: (uetr) => request<FindingView[]>("POST", `/payments/${enc(uetr)}/detect`),
  lineage: (uetr) => request<LineageOut>("GET", `/payments/${enc(uetr)}/lineage`),
  queue: () => request<QueueItem[]>("GET", "/review/queue"),
  stats: () => request<StatsOut>("GET", "/stats"),
  payments: ({ status, limit = 25, offset = 0 }) => {
    const q = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (status) q.set("status", status);
    return request<PaymentList>("GET", `/payments?${q.toString()}`);
  },
  review: (uetr, action) =>
    request<{ uetr: string; status: string }>("POST", `/payments/${enc(uetr)}/review`, { action }),
  party: (id) => request<PartyView>("GET", `/parties/${enc(id)}`),
  verify: () => request<ChainOut>("GET", "/decisions/verify"),
  auditVerify: () => request<ChainOut>("GET", "/audit/verify"),
  health: () => request<HealthOut>("GET", "/health"),
  ingest: (kind, body, key) =>
    request<IngestResult>("POST", `${INGEST_BASE}/${kind}`, undefined, {
      raw: body,
      headers: {
        "Content-Type": kind === "bank-message-xml" ? "application/xml" : "application/json",
        "Idempotency-Key": key,
      },
    }),
};

/** VITE_MOCK=1 runs the whole UI on built-in synthetic data, with no backend. */
export const MOCK_MODE = import.meta.env.VITE_MOCK === "1";
export const api: Api = MOCK_MODE ? mockApi : realApi;
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/api/mock.ts")"
cat > "frontend/src/api/mock.ts" <<'GLASSRAIL_EOF'
import type { Api } from "./client";
import type { DecisionView, FindingView, LineageOut, PaymentListItem, QueueItem, Role } from "../types";
import { SCENARIOS } from "../lib/scenarios";

// Synthetic data only. Same shapes as the backend (backend/app/api/models.py).
export const MOCK_HIDDEN = "c60fb252-4df7-42ae-a267-e12b65e5f13f";
export const MOCK_CLEAR = "4a8abb17-309a-483a-8c9e-a060f66c7331";

const hiddenDecision: DecisionView = {
  id: `DEC-${MOCK_HIDDEN}`,
  outcome: "HOLD",
  score: 50,
  reasonCodes: ["PATH_3_HOPS"],
  hopsToSanctioned: 3,
  explanation:
    "Held: the payee reaches a sanctioned entity in 3 hops. The payee shares a phone with Orchid Trading, " +
    "which is owned by Vale Holdings, which is registered at an address used by Northwind Export (sanctioned).",
  ts: "2026-11-20T10:00:04Z",
  hash: "a1f3c0de".repeat(8),
  prevHash: "0".repeat(64),
  paths: [
    {
      hops: 3,
      sanctionedName: "Northwind Export",
      nodes: [
        { id: "P-HID", label: "Mira Dovan", kind: "Person", partyId: "P-HID" },
        { id: "PH-1", label: "Phone ***42", kind: "Phone", partyId: null },
        { id: "C-ORC", label: "Orchid Trading", kind: "Company", partyId: "C-ORC" },
        { id: "A-1", label: "Address (hidden)", kind: "Address", partyId: null },
        { id: "S-NW", label: "Northwind Export", kind: "SanctionedEntity", partyId: null },
      ],
      links: [
        { source: "P-HID", target: "PH-1", type: "SHARES_PHONE" },
        { source: "PH-1", target: "C-ORC", type: "SHARES_PHONE" },
        { source: "C-ORC", target: "A-1", type: "REGISTERED_AT" },
        { source: "A-1", target: "S-NW", type: "REGISTERED_AT" },
      ],
    },
  ],
};

const clearDecision: DecisionView = {
  id: `DEC-${MOCK_CLEAR}`,
  outcome: "AUTO_CLEAR",
  score: 25,
  reasonCodes: ["NAME_UNCONFIRMED"],
  hopsToSanctioned: null,
  explanation: "Cleared: the name is close to a listed name, but the birth year and country differ. 0 hops to a sanctioned entity.",
  ts: "2026-11-20T10:05:02Z",
  hash: "b7e2aa01".repeat(8),
  prevHash: hiddenDecision.hash,
  paths: [],
};

const state: Record<string, LineageOut> = {
  [MOCK_HIDDEN]: {
    payment: {
      uetr: MOCK_HIDDEN, amount: "9400.00", currency: "USD", status: "HELD",
      payerName: "Sam Reyes", payerCity: "Lisbon", createdAt: "2026-11-20T10:00:00Z",
    },
    timeline: [
      { ts: "2026-11-20T10:00:03Z", source: "bank", label: "Bank message received", recordId: "BM-1", lowConfidence: false },
      { ts: "2026-11-20T10:00:00Z", source: "paypal", label: "PayPal sandbox payment created", recordId: "PP-1", lowConfidence: false },
      { ts: "2026-11-20T10:00:01Z", source: "ledger", label: "Ledger entry booked", recordId: "LE-1", lowConfidence: true },
    ],
    findings: [],
    decision: hiddenDecision,
  },
  [MOCK_CLEAR]: {
    payment: {
      uetr: MOCK_CLEAR, amount: "120.00", currency: "EUR", status: "AUTO_CLEARED",
      payerName: "Jo Marsh", payerCity: "Porto", createdAt: "2026-11-20T10:05:00Z",
    },
    timeline: [
      { ts: "2026-11-20T10:05:00Z", source: "paypal", label: "PayPal sandbox payment created", recordId: "PP-2", lowConfidence: false },
    ],
    findings: [],
    decision: clearDecision,
  },
};

const NOW = "2026-11-20T10:00:00Z";

// The other planted cases, in the same shapes. Synthetic data only.
for (const sc of SCENARIOS) {
  if (state[sc.uetr]) continue;
  const held = sc.expected === "HELD";
  const base = held ? hiddenDecision : clearDecision;
  const decision: DecisionView = {
    ...base,
    id: `DEC-${sc.uetr}`,
    explanation: held
      ? `Held: ${sc.story}`
      : `Cleared: ${sc.story} ${sc.hops === 0 ? "0 hops to a sanctioned entity." : ""}`.trim(),
    reasonCodes: held ? ["PATH_3_HOPS"] : sc.signal ? [sc.signal] : [],
    score: held ? 50 : sc.signal ? 15 : 0,
    paths: held ? base.paths : [],
    hopsToSanctioned: held ? 3 : null,
  };
  state[sc.uetr] = {
    payment: {
      uetr: sc.uetr, amount: "250.00", currency: "EUR", status: held ? "HELD" : "AUTO_CLEARED",
      payerName: "Synthetic payer", payerCity: "Lisbon", createdAt: NOW,
    },
    timeline: [
      { ts: "2026-11-20T10:00:00Z", source: "paypal", label: "PayPal sandbox payment created", recordId: `PP-${sc.id}`, lowConfidence: false },
    ],
    findings: sc.findings.map((kind) => ({ id: `FND-${kind}-${sc.uetr}`, kind, detail: sc.story, createdAt: NOW })),
    decision,
  };
}

const delay = () => new Promise((r) => setTimeout(r, 120));

function need(uetr: string): LineageOut {
  const found = state[uetr];
  if (!found) throw new Error("Payment not found.");
  return found;
}

let role: Role | null = null;
const registered = new Map<string, string>(); // mock accounts live in memory only

function listAll(): PaymentListItem[] {
  const own: PaymentListItem[] = Object.values(state).map((l) => ({
    uetr: l.payment.uetr, amount: l.payment.amount, currency: l.payment.currency,
    status: l.payment.status, createdAt: l.payment.createdAt,
  }));
  return own.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

export const mockApi: Api = {
  async login(username, password) {
    await delay();
    const name = username.trim().toLowerCase();
    if ((name === "analyst" || name === "admin") && password === `${name}-demo`) {
      role = name;
      return { token: "mock-token", role: name, expiresIn: 900 };
    }
    if (registered.get(name) === password) {
      role = "viewer";
      return { token: "mock-token", role: "viewer", expiresIn: 900 };
    }
    throw new Error("Wrong username or password.");
  },
  async register(username, password) {
    await delay();
    const name = username.trim().toLowerCase();
    if (name === "analyst" || name === "admin" || registered.has(name)) {
      throw new Error("That username is not available.");
    }
    registered.set(name, password);
    role = "viewer";
    return { token: "mock-token", role: "viewer", expiresIn: 900 };
  },
  async lookup(q) {
    await delay();
    const key = q.trim().toLowerCase();
    if (key === "hidden") return { uetr: MOCK_HIDDEN };
    if (key === "clear") return { uetr: MOCK_CLEAR };
    const hit = SCENARIOS.find((s) => s.uetr === key || s.id.toLowerCase() === key) ?? null;
    if (hit) return { uetr: hit.uetr };
    if (state[q.trim()]) return { uetr: q.trim() };
    throw new Error("No payment found for that id.");
  },
  async screen(uetr) {
    await delay();
    return need(uetr).decision as DecisionView;
  },
  async detect(uetr) {
    await delay();
    if (role !== "analyst") throw new Error("Your role may not do this.");
    return structuredClone(need(uetr).findings) as FindingView[];
  },
  async lineage(uetr) {
    await delay();
    return structuredClone(need(uetr));
  },
  async queue(): Promise<QueueItem[]> {
    await delay();
    return Object.values(state)
      .filter((l) => l.payment.status === "HELD")
      .map((l) => ({
        uetr: l.payment.uetr, amount: l.payment.amount, currency: l.payment.currency,
        createdAt: l.payment.createdAt, explanation: l.decision?.explanation ?? null,
      }));
  },
  async stats() {
    await delay();
    const all = listAll();
    const n = (s: string) => all.filter((p) => p.status === s).length;
    return {
      held: n("HELD"), autoCleared: n("AUTO_CLEARED"), released: n("RELEASED"),
      rejected: n("REJECTED"), pending: n("PENDING"), total: all.length,
    };
  },
  async payments({ status, limit = 25, offset = 0 }) {
    await delay();
    const all = listAll().filter((p) => !status || p.status === status);
    return { items: all.slice(offset, offset + limit), nextOffset: all.length > offset + limit ? offset + limit : null };
  },
  async review(uetr, action) {
    await delay();
    if (role !== "analyst") throw new Error("Only analysts can release or reject.");
    const item = need(uetr);
    if (item.payment.status !== "HELD") throw new Error("This payment is not held.");
    item.payment.status = action === "release" ? "RELEASED" : "REJECTED";
    return { uetr, status: item.payment.status };
  },
  async party(id) {
    await delay();
    return { id, name: "Synthetic party", kind: "Person", dobYear: 1980, country: "PT", city: "Lisbon", trustScore: 420, phones: ["***42"] };
  },
  async verify() {
    await delay();
    return { ok: true, checked: Object.keys(state).length, brokenAtId: null };
  },
  async auditVerify() {
    await delay();
    return { ok: true, checked: 0, brokenAtId: null };
  },
  async health() {
    await delay();
    return { status: "ok", graph: "ok" };
  },
  async ingest(kind, body, key) {
    await delay();
    if (role !== "analyst" && role !== "admin") throw new Error("Your role may not do this.");
    if (kind !== "bank-message-xml") {
      try { JSON.parse(body); } catch { throw new Error("The body is not valid JSON."); }
    }
    if (kind === "payment") {
      const p = JSON.parse(body) as { uetr?: string; amount?: string | number; currency?: string };
      if (p.uetr && !state[p.uetr]) {
        state[p.uetr] = {
          payment: {
            uetr: p.uetr, amount: String(p.amount ?? ""), currency: p.currency ?? null, status: "PENDING",
            payerName: null, payerCity: null, createdAt: new Date().toISOString(),
          },
          timeline: [], findings: [], decision: null,
        };
      }
    }
    return { id: key, created: true, duplicate: false };
  },
};
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/colorMode.tsx")"
cat > "frontend/src/colorMode.tsx" <<'GLASSRAIL_EOF'
import { createContext, useContext } from "react";
import type { Mode } from "./theme";

export const ColorModeContext = createContext<{ mode: Mode; toggle: () => void }>({ mode: "light", toggle: () => undefined });
export function useColorMode() { return useContext(ColorModeContext); }
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/components/AppShell.tsx")"
cat > "frontend/src/components/AppShell.tsx" <<'GLASSRAIL_EOF'
import Alert from "@mui/material/Alert";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useColorMode } from "../colorMode";
import { useSession } from "../session";
import type { Role } from "../types";
import HealthDot from "./HealthDot";
import Icon from "./Icon";
import Logo from "./Logo";

interface Item { to: string; label: string; icon: string; roles?: Role[] }

const ITEMS: Item[] = [
  { to: "/app", label: "Home", icon: "home" },
  { to: "/app/queue", label: "Review queue", icon: "queue" },
  { to: "/app/activity", label: "Activity", icon: "activity" },
  { to: "/app/integrity", label: "Integrity", icon: "shield" },
  { to: "/app/parties", label: "Parties", icon: "users" },
  { to: "/app/scenarios", label: "Demo scenarios", icon: "flask" },
  { to: "/app/ingest", label: "Sandbox ingest", icon: "upload", roles: ["analyst", "admin"] },
  { to: "/app/help", label: "Help", icon: "help" },
];

const TITLES: Record<string, string> = {
  "/app": "Home", "/app/queue": "Review queue", "/app/activity": "Activity", "/app/integrity": "Integrity",
  "/app/parties": "Parties", "/app/scenarios": "Demo scenarios", "/app/ingest": "Sandbox ingest", "/app/help": "Help",
};

function mmss(s: number | null): string {
  if (s === null) return "";
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Sidebar and top bar around every signed-in page. On small screens the sidebar becomes a scrolling row. */
export default function AppShell() {
  const { role, username, secondsLeft, signOut } = useSession();
  const { mode, toggle } = useColorMode();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [create, setCreate] = useState<HTMLElement | null>(null);
  const title = TITLES[pathname] ?? (pathname.startsWith("/app/payments/") ? "Payment" : pathname.startsWith("/app/parties/") ? "Party" : "GlassRail");
  const items = ITEMS.filter((i) => !i.roles || (role && i.roles.includes(role)));

  return (
    <Box sx={{ display: "flex", flexDirection: { xs: "column", md: "row" }, minHeight: "100vh" }}>
      <Box component="nav" aria-label="Main"
        sx={{ width: { md: 248 }, flexShrink: 0, p: 2, bgcolor: "background.paper", borderRight: { md: 1 }, borderBottom: { xs: 1, md: 0 }, borderColor: "divider",
          display: "flex", flexDirection: { xs: "row", md: "column" }, alignItems: { xs: "center", md: "stretch" }, gap: 1, overflowX: { xs: "auto", md: "visible" } }}>
        <Box sx={{ mb: { md: 2 }, mr: { xs: 1, md: 0 } }}><Logo to="/app" /></Box>
        <Button variant="contained" startIcon={<Icon name="plus" size={18} />} onClick={(e) => setCreate(e.currentTarget)}
          sx={{ bgcolor: "#0B1220", color: "#fff", mb: { md: 2 }, whiteSpace: "nowrap", "&:hover": { bgcolor: "#1f2a44" } }}>
          Create
        </Button>
        <Menu anchorEl={create} open={Boolean(create)} onClose={() => setCreate(null)}>
          <MenuItem onClick={() => { setCreate(null); nav("/app"); }}>Look up a payment</MenuItem>
          {role !== "viewer" && <MenuItem onClick={() => { setCreate(null); nav("/app/ingest"); }}>Ingest a record</MenuItem>}
          <MenuItem onClick={() => { setCreate(null); nav("/app/scenarios"); }}>Open a demo scenario</MenuItem>
        </Menu>
        {items.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.to === "/app"} className={({ isActive }) => `navlink${isActive ? " active" : ""}`}>
            <Icon name={i.icon} size={20} /> <span>{i.label}</span>
          </NavLink>
        ))}
      </Box>

      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Box component="header" sx={{ display: "flex", alignItems: "center", gap: 1.5, px: { xs: 2, md: 4 }, py: 1.5, bgcolor: "background.paper", borderBottom: 1, borderColor: "divider", flexWrap: "wrap" }}>
          <Typography component="p" variant="h5" sx={{ fontWeight: 800, flexGrow: 1 }}>{title}</Typography>
          <HealthDot />
          <Tooltip title={mode === "light" ? "Dark mode" : "Light mode"}>
            <IconButton onClick={toggle} aria-label="Toggle dark mode"><Icon name={mode === "light" ? "moon" : "sun"} /></IconButton>
          </Tooltip>
          <Chip size="small" label={role} color={role === "analyst" ? "primary" : "default"} />
          {secondsLeft !== null && <span className="small muted" aria-label="Session time left">{mmss(secondsLeft)}</span>}
          <IconButton onClick={(e) => setMenu(e.currentTarget)} aria-label="Account menu" aria-haspopup="menu">
            <Avatar sx={{ width: 34, height: 34, bgcolor: "primary.main", fontSize: ".9rem" }}>{(username ?? "?").slice(0, 2).toUpperCase()}</Avatar>
          </IconButton>
          <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)}>
            <MenuItem disabled>{username} ({role})</MenuItem>
            <MenuItem onClick={() => { setMenu(null); signOut(); nav("/"); }}><Icon name="logout" size={18} />&nbsp;Sign out</MenuItem>
          </Menu>
        </Box>
        {role === "viewer" && (
          <Alert severity="info" icon={false} sx={{ borderRadius: 0 }} role="status">
            Read-only account: you can search and read. Only analysts can release or reject a payment.
          </Alert>
        )}
        <Box component="main" id="main" sx={{ px: { xs: 2, md: 4 }, py: 3, maxWidth: 1100 }}>
          <Outlet />
        </Box>
      </Box>
    </Box>
  );
}

export function Page({ children }: { children: ReactNode }) { return <div>{children}</div>; }
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/components/AuthShell.tsx")"
cat > "frontend/src/components/AuthShell.tsx" <<'GLASSRAIL_EOF'
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { LogoMark } from "./Logo";

/** The frame of the Sign in and Register pages: a centred bordered card. */
export default function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <Box component="main" id="main" sx={{ minHeight: "calc(100vh - 40px)", display: "grid", placeItems: "center", px: 2, py: 6 }}>
      <Paper variant="outlined" sx={{ width: "100%", maxWidth: 440, p: { xs: 3, sm: 5 }, borderRadius: 4 }}>
        <Box sx={{ display: "flex", justifyContent: "center", mb: 2 }}><LogoMark size={44} /></Box>
        <Typography component="h1" variant="h5" textAlign="center">{title}</Typography>
        <Typography variant="body2" color="text.secondary" textAlign="center" sx={{ mb: 3, mt: 0.5 }}>{subtitle}</Typography>
        {children}
      </Paper>
    </Box>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/components/ChainVerifier.tsx")"
cat > "frontend/src/components/ChainVerifier.tsx" <<'GLASSRAIL_EOF'
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import { useState } from "react";
import { formatTime } from "../lib/format";
import type { ChainOut } from "../types";

interface Props { title: string; text: string; run: () => Promise<ChainOut> }

/** One verify button and its result: green when the chain is intact, red with the broken id. */
export default function ChainVerifier({ title, text, run }: Props) {
  const [result, setResult] = useState<ChainOut | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function verify() {
    setBusy(true);
    setError(null);
    try {
      setResult(await run());
      setAt(new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby={`${title}-h`}>
      <h3 id={`${title}-h`}>{title}</h3>
      <p className="muted">{text}</p>
      <Button variant="contained" color="inherit" sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}
        onClick={() => void verify()} disabled={busy}>
        {busy ? "Verifying..." : "Verify now"}
      </Button>
      <div aria-live="polite" style={{ marginTop: 12 }}>
        {error && <Alert severity="error">{error}</Alert>}
        {result && result.ok && <Alert severity="success">Chain intact. {result.checked} records checked.</Alert>}
        {result && !result.ok && <Alert severity="error">Chain broken at <code>{result.brokenAtId ?? "unknown"}</code>. {result.checked} records checked before the break.</Alert>}
        {at && <p className="small muted">Last checked {formatTime(at)}</p>}
      </div>
    </section>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/components/ConfirmDialog.tsx")"
cat > "frontend/src/components/ConfirmDialog.tsx" <<'GLASSRAIL_EOF'
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";

interface Props {
  open: boolean;
  title: string;
  text: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** MUI's dialog traps focus and closes on Escape. */
export default function ConfirmDialog({ open, title, text, confirmLabel, danger, busy, onConfirm, onCancel }: Props) {
  return (
    <Dialog open={open} onClose={onCancel} aria-labelledby="confirm-title" aria-describedby="confirm-text">
      <DialogTitle id="confirm-title">{title}</DialogTitle>
      <DialogContent><DialogContentText id="confirm-text">{text}</DialogContentText></DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onCancel} color="inherit">Cancel</Button>
        <Button onClick={onConfirm} variant="contained" color={danger ? "error" : "primary"} disabled={busy} autoFocus>
          {busy ? "Working..." : confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/components/CopyButton.tsx")"
cat > "frontend/src/components/CopyButton.tsx" <<'GLASSRAIL_EOF'
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import { useState } from "react";
import Icon from "./Icon";

export default function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      window.setTimeout(() => setDone(false), 1500);
    } catch { /* clipboard not available: nothing to do */ }
  }
  return (
    <Tooltip title={done ? "Copied" : label}>
      <IconButton size="small" onClick={() => void copy()} aria-label={`${label}: ${value}`}>
        <Icon name={done ? "check" : "copy"} size={16} />
      </IconButton>
    </Tooltip>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/components/ErrorBoundary.tsx")"
cat > "frontend/src/components/ErrorBoundary.tsx" <<'GLASSRAIL_EOF'
import Button from "@mui/material/Button";
import { Component, type ErrorInfo, type ReactNode } from "react";

export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error("UI error", error.message, info.componentStack); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main style={{ maxWidth: 520, margin: "80px auto", padding: 16, textAlign: "center" }}>
        <h1>Something went wrong</h1>
        <p>The page hit an unexpected problem. Your data is safe. Reload to try again.</p>
        <Button variant="contained" color="inherit" onClick={() => window.location.assign("/")}>Reload</Button>
      </main>
    );
  }
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/components/HashChainDemo.tsx")"
cat > "frontend/src/components/HashChainDemo.tsx" <<'GLASSRAIL_EOF'
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import { useState } from "react";
import { SAMPLE, buildChain, firstBroken, tamper, type Block } from "../lib/chainDemo";

/** A model of tamper detection. Synthetic blocks in this page only: nothing is read or written on the server. */
export default function HashChainDemo() {
  const [blocks, setBlocks] = useState<Block[]>(() => buildChain(SAMPLE));
  const bad = firstBroken(blocks);
  return (
    <section className="card" aria-labelledby="demo-title">
      <h3 id="demo-title">See how tampering is caught</h3>
      <p className="muted">Each block stores the hash of the one before it. Change block 3 and every block from there on stops checking out.</p>
      <Box sx={{ display: "flex", gap: 1.5, overflowX: "auto", pb: 1 }} role="list" aria-label="Sample hash chain">
        {blocks.map((b) => {
          const red = bad !== -1 && b.index >= bad;
          return (
            <Box key={b.index} role="listitem"
              sx={{ minWidth: 150, p: 1.5, borderRadius: 3, border: 2, borderColor: red ? "error.main" : "success.main", bgcolor: red ? "rgba(185,28,28,.07)" : "rgba(21,128,61,.07)" }}>
              <strong>Block {b.index + 1}</strong>
              <div className="small">{b.data}</div>
              <div className="mono small muted">prev {b.prev}</div>
              <div className="mono small muted">hash {b.hash}</div>
              <div className="small" style={{ fontWeight: 700, color: red ? "#B91C1C" : "#15803D" }}>{red ? "Does not verify" : "Verifies"}</div>
            </Box>
          );
        })}
      </Box>
      <div className="row" style={{ marginTop: 8 }}>
        <Button variant="outlined" color="error" onClick={() => setBlocks((bs) => tamper(bs, 2))} disabled={bad !== -1}>Edit block 3</Button>
        <Button variant="outlined" color="inherit" onClick={() => setBlocks(buildChain(SAMPLE))}>Reset</Button>
      </div>
      <p aria-live="polite" className="small">{bad === -1 ? "All blocks verify." : `The chain breaks at block ${bad + 1}.`}</p>
      <p className="small muted">This is a model of how tampering is detected. The real chain is verified above.</p>
    </section>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/components/HealthDot.tsx")"
cat > "frontend/src/components/HealthDot.tsx" <<'GLASSRAIL_EOF'
import Tooltip from "@mui/material/Tooltip";
import { useEffect, useState } from "react";
import { api } from "../api/client";

type State = "up" | "down" | "unknown";

/** Polls /health every 30 s, and pauses while the tab is hidden. */
export function useHealth(): { state: State; graph: string | null } {
  const [state, setState] = useState<State>("unknown");
  const [graph, setGraph] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    async function check() {
      if (document.hidden) return;
      try {
        const h = await api.health();
        if (live) { setState(h.status === "ok" ? "up" : "down"); setGraph(h.graph); }
      } catch {
        if (live) setState("down");
      }
    }
    void check();
    const id = window.setInterval(() => void check(), 30000);
    return () => { live = false; window.clearInterval(id); };
  }, []);
  return { state, graph };
}

export default function HealthDot() {
  const { state } = useHealth();
  const color = state === "up" ? "#15803D" : state === "down" ? "#B91C1C" : "#94A3B8";
  const text = state === "up" ? "Backend is up" : state === "down" ? "Backend is not reachable" : "Checking backend";
  return (
    <Tooltip title={text}>
      <span role="status" aria-label={text} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: ".85rem" }}>
        <span style={{ width: 10, height: 10, borderRadius: "50%", background: color }} />
        <span className="hide-xs">{state === "up" ? "Online" : state === "down" ? "Offline" : "..."}</span>
      </span>
    </Tooltip>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/components/Icon.tsx")"
cat > "frontend/src/components/Icon.tsx" <<'GLASSRAIL_EOF'
const PATHS: Record<string, string> = {
  home: "M3 11l9-8 9 8M5 10v10h14V10",
  queue: "M4 6h16M4 12h16M4 18h10",
  activity: "M3 12h4l3-8 4 16 3-8h4",
  search: "M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  users: "M16 11a4 4 0 10-8 0 4 4 0 008 0zM4 21c0-4 4-6 8-6s8 2 8 6",
  upload: "M12 16V4M7 9l5-5 5 5M4 20h16",
  flask: "M9 3h6M10 3v6l-5 9a2 2 0 002 3h10a2 2 0 002-3l-5-9V3",
  help: "M12 17v.01M9.5 9a2.5 2.5 0 115 0c0 2-2.5 2-2.5 4M12 22a10 10 0 100-20 10 10 0 000 20z",
  plus: "M12 5v14M5 12h14",
  copy: "M9 9h10v12H9zM5 15V3h10",
  check: "M5 13l4 4L19 7",
  moon: "M21 13A9 9 0 1111 3a7 7 0 0010 10z",
  sun: "M12 7a5 5 0 100 10 5 5 0 000-10zM12 1v3M12 20v3M1 12h3M20 12h3M4 4l2 2M18 18l2 2M4 20l2-2M18 6l2-2",
  logout: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
  bell: "M6 17V11a6 6 0 1112 0v6l2 2H4zM10 21h4",
};

export default function Icon({ name, size = 20 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name] ?? PATHS.help} />
    </svg>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/components/KpiCard.tsx")"
cat > "frontend/src/components/KpiCard.tsx" <<'GLASSRAIL_EOF'
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import Typography from "@mui/material/Typography";
import { Link as RouterLink } from "react-router-dom";

export function KpiCard({ label, value, tone, to }: { label: string; value: number | string; tone?: string; to?: string }) {
  const body = (
    <div style={{ padding: 16 }}>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      <Typography variant="h4" component="p" sx={{ fontWeight: 800, color: tone }}>{value}</Typography>
    </div>
  );
  return (
    <Card sx={{ flex: "1 1 160px" }}>
      {to ? <CardActionArea component={RouterLink} to={to}>{body}</CardActionArea> : body}
    </Card>
  );
}

export function QuickTile({ label, to, icon }: { label: string; to: string; icon: ReactIcon }) {
  return (
    <CardActionArea component={RouterLink} to={to}
      sx={{ width: 132, textAlign: "center", p: 1.5, borderRadius: 3 }}>
      <div style={{ width: 52, height: 52, margin: "0 auto 8px", borderRadius: "50%", background: "rgba(26,115,232,.1)", display: "grid", placeItems: "center" }}>
        {icon}
      </div>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>{label}</Typography>
    </CardActionArea>
  );
}

type ReactIcon = React.ReactNode;
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/components/Logo.tsx")"
cat > "frontend/src/components/Logo.tsx" <<'GLASSRAIL_EOF'
import Box from "@mui/material/Box";
import { Link as RouterLink } from "react-router-dom";

/** Our own mark: two rails and a glass lens in the middle. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="9" fill="#0B1220" />
      <path d="M5 11h22M5 21h22" stroke="#7DB3FF" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="16" cy="16" r="5.2" fill="#1A73E8" stroke="#fff" strokeWidth="1.8" />
    </svg>
  );
}

export default function Logo({ to = "/", light = false }: { to?: string; light?: boolean }) {
  return (
    <Box component={RouterLink} to={to} aria-label="GlassRail home"
      sx={{ display: "inline-flex", alignItems: "center", gap: 1, textDecoration: "none", color: light ? "#fff" : "text.primary", fontWeight: 800, fontSize: "1.2rem" }}>
      <LogoMark />
      GlassRail
    </Box>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/components/LookupForm.tsx")"
cat > "frontend/src/components/LookupForm.tsx" <<'GLASSRAIL_EOF'
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import TextField from "@mui/material/TextField";
import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { LOOKUP_RE, shortId } from "../lib/format";

const recent: { id: string; uetr: string }[] = []; // in memory only, gone on reload

/** Find a payment by UETR, end-to-end id, or a PayPal, bank or ledger record id. */
export default function LookupForm() {
  const nav = useNavigate();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!LOOKUP_RE.test(q)) {
      setError("Use letters, digits and . _ : - only (up to 128 characters).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { uetr } = await api.lookup(q);
      if (!recent.some((r) => r.uetr === uetr)) recent.unshift({ id: q, uetr });
      recent.splice(5);
      nav(`/app/payments/${encodeURIComponent(uetr)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} role="search" aria-label="Look up a payment">
      <div className="row">
        <TextField label="PayPal id, bank reference or UETR" value={query} onChange={(e) => setQuery(e.target.value)}
          size="small" sx={{ flex: 1, minWidth: 220 }} inputProps={{ maxLength: 128 }} required />
        <Button type="submit" variant="contained" disabled={busy} sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}>
          {busy ? "Searching..." : "Go"}
        </Button>
      </div>
      <div aria-live="polite" style={{ marginTop: 8 }}>{error && <Alert severity="error">{error}</Alert>}</div>
      {recent.length > 0 && (
        <div className="row" style={{ marginTop: 8 }} aria-label="Recent searches">
          {recent.map((r) => (
            <Chip key={r.uetr} size="small" label={shortId(r.id)} onClick={() => nav(`/app/payments/${encodeURIComponent(r.uetr)}`)} />
          ))}
        </div>
      )}
    </form>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/components/ScoreBreakdown.tsx")"
cat > "frontend/src/components/ScoreBreakdown.tsx" <<'GLASSRAIL_EOF'
import Box from "@mui/material/Box";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { HOLD_THRESHOLD, MAX_SCORE, scoreParts, scoreTotal, verdict } from "../lib/scoring";

const COLORS = ["#1A73E8", "#B45309", "#B91C1C", "#15803D", "#6D28D9", "#0F766E"];

/** How the score is built from the reason codes, and where the hold line sits. */
export default function ScoreBreakdown({ codes, score }: { codes: string[]; score: number }) {
  const parts = scoreParts(codes);
  const total = scoreTotal(parts);
  const matches = Math.abs(total - score) < 0.01;
  return (
    <section className="card" aria-labelledby="score-title">
      <h3 id="score-title">How the score is built</h3>
      {parts.length === 0 ? (
        <p className="muted">No risk evidence was found, so the score is 0.</p>
      ) : (
        <>
          <Box role="img" aria-label={`Score ${total} of ${MAX_SCORE}. Hold line at ${HOLD_THRESHOLD}.`}
            sx={{ position: "relative", display: "flex", height: 22, borderRadius: 999, overflow: "hidden", bgcolor: "action.hover", my: 2 }}>
            {parts.map((p, i) => (
              <Box key={p.code} sx={{ width: `${(p.points / MAX_SCORE) * 100}%`, bgcolor: COLORS[i % COLORS.length] }} />
            ))}
            <Box sx={{ position: "absolute", left: `${HOLD_THRESHOLD}%`, top: 0, bottom: 0, width: 2, bgcolor: "text.primary" }} />
          </Box>
          <Typography variant="caption" color="text.secondary">The dark line is the hold threshold ({HOLD_THRESHOLD}).</Typography>
          <Table size="small" aria-label="Score parts">
            <TableBody>
              {parts.map((p, i) => (
                <TableRow key={p.code}>
                  <TableCell sx={{ width: 16, p: 0 }}><span style={{ display: "block", width: 12, height: 12, borderRadius: 3, background: COLORS[i % COLORS.length] }} /></TableCell>
                  <TableCell><strong>{p.code}</strong><br /><span className="muted small">{p.label}</span></TableCell>
                  <TableCell align="right">+{p.points}</TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell />
                <TableCell><strong>Total (capped at {MAX_SCORE})</strong></TableCell>
                <TableCell align="right"><strong>{total}</strong></TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </>
      )}
      <p className="small muted" style={{ marginBottom: 0 }}>
        {verdict(total) === "HOLD"
          ? `At or above ${HOLD_THRESHOLD}: the payment is held for a human.`
          : `Below ${HOLD_THRESHOLD}: the payment clears automatically. A higher score needs more evidence.`}
        {!matches && " (The server score differs from this table, so the server value is the one that counts.)"}
      </p>
    </section>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/lib/chainDemo.ts")"
cat > "frontend/src/lib/chainDemo.ts" <<'GLASSRAIL_EOF'
// A small MODEL of a hash chain, for the Integrity page. It never touches the server.
// The hash is a simple non-cryptographic one (FNV-1a), good enough to show the idea.
export interface Block { index: number; data: string; prev: string; hash: string }

export function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export function blockHash(prev: string, data: string): string { return fnv(`${prev}|${data}`); }

export function buildChain(data: string[]): Block[] {
  const blocks: Block[] = [];
  let prev = "00000000";
  data.forEach((d, index) => {
    const hash = blockHash(prev, d);
    blocks.push({ index, data: d, prev, hash });
    prev = hash;
  });
  return blocks;
}

/** Index of the first block that does not check out, or -1 when the chain is intact. */
export function firstBroken(blocks: Block[]): number {
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const linked = i === 0 ? b.prev === "00000000" : b.prev === blocks[i - 1].hash;
    if (!linked || blockHash(b.prev, b.data) !== b.hash) return i;
  }
  return -1;
}

export const SAMPLE = [
  "Decision DEC-1: HOLD (3 hops)",
  "Decision DEC-2: AUTO_CLEAR",
  "Review: payment 7 RELEASED by analyst",
  "Decision DEC-3: AUTO_CLEAR",
  "Review: payment 9 REJECTED by analyst",
];

/** Change one block's text but leave its stored hash alone, as a tamperer would. */
export function tamper(blocks: Block[], index: number): Block[] {
  return blocks.map((b) => (b.index === index ? { ...b, data: `${b.data} (edited)` } : b));
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/lib/format.ts")"
cat > "frontend/src/lib/format.ts" <<'GLASSRAIL_EOF'
export function shortId(id: string): string {
  return id.length > 13 ? `${id.slice(0, 8)}...${id.slice(-4)}` : id;
}

export function formatTime(ts: string | null): string {
  if (!ts) return "unknown";
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? ts : d.toLocaleString();
}

export function money(amount: string | null, currency: string | null): string {
  return amount ? `${amount} ${currency ?? ""}`.trim() : "unknown";
}

export const LOOKUP_RE = /^[A-Za-z0-9._:-]{1,128}$/;
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/lib/lib.test.ts")"
cat > "frontend/src/lib/lib.test.ts" <<'GLASSRAIL_EOF'
import seedRaw from "../../../data/seed/expected.json?raw";
import { describe, expect, it } from "vitest";
import { SAMPLE, buildChain, firstBroken, tamper } from "./chainDemo";
import { SCENARIOS } from "./scenarios";
import { HOLD_THRESHOLD, scoreParts, scoreTotal, verdict } from "./scoring";

describe("score breakdown", () => {
  it("adds the points of the reason codes", () => {
    const parts = scoreParts(["PATH_3_HOPS", "NAME_UNCONFIRMED"]);
    expect(parts.map((p) => p.points)).toEqual([50, 25]);
    expect(scoreTotal(parts)).toBe(75);
  });
  it("caps at 100 and knows the hold line", () => {
    expect(scoreTotal(scoreParts(["PATH_1_HOP", "NAME_CONFIRMED"]))).toBe(100);
    expect(verdict(HOLD_THRESHOLD)).toBe("HOLD");
    expect(verdict(HOLD_THRESHOLD - 1)).toBe("AUTO_CLEAR");
    expect(scoreTotal([])).toBe(0);
  });
  it("gives an unknown code zero points instead of crashing", () => {
    expect(scoreParts(["NEW_CODE"])[0].points).toBe(0);
  });
});

describe("hash chain model", () => {
  it("verifies an untouched chain", () => {
    expect(firstBroken(buildChain(SAMPLE))).toBe(-1);
  });
  it("finds the first edited block", () => {
    const chain = tamper(buildChain(SAMPLE), 2);
    expect(firstBroken(chain)).toBe(2);
  });
  it("is deterministic", () => {
    expect(buildChain(SAMPLE)).toEqual(buildChain(SAMPLE));
  });
});

describe("demo scenarios", () => {
  it("match the seeded cases and their outcomes", () => {
    const seed = JSON.parse(seedRaw) as {
      cases: { caseId: string; paymentUetr: string; expectedOutcome: string }[];
    };
    for (const c of seed.cases) {
      const s = SCENARIOS.find((x) => x.id === c.caseId);
      expect(s, c.caseId).toBeDefined();
      expect(s?.uetr).toBe(c.paymentUetr);
      expect(s?.expected).toBe(c.expectedOutcome);
    }
    expect(new Set(SCENARIOS.map((s) => s.uetr)).size).toBe(SCENARIOS.length);
  });
});
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/lib/scenarios.ts")"
cat > "frontend/src/lib/scenarios.ts" <<'GLASSRAIL_EOF'
// The planted demo cases (see docs/planted-cases.md and data/seed/expected.json). Synthetic data only.
export interface Scenario {
  id: string;
  title: string;
  story: string;
  uetr: string;
  expected: "HELD" | "AUTO_CLEARED";
  hops: number | null;
  findings: string[];
  signal?: string;
}

export const SCENARIOS: Scenario[] = [
  { id: "HIDDEN_ADDRESS", title: "Hidden address link", expected: "HELD", hops: 3, findings: [],
    uetr: "c60fb252-4df7-42ae-a267-e12b65e5f13f",
    story: "A clean-looking payer owns a company registered at an address shared with a sanctioned company. Three hops, no name match." },
  { id: "HIDDEN_PHONE", title: "Hidden phone link", expected: "HELD", hops: 3, findings: [],
    uetr: "4b5f174b-6c26-4b56-aa9e-dda7761ad914",
    story: "The payer shares a phone number with a director of a sanctioned company." },
  { id: "FALSE_ALARM", title: "False alarm (near name)", expected: "AUTO_CLEARED", hops: 0, findings: [],
    uetr: "4a8abb17-309a-483a-8c9e-a060f66c7331",
    story: "A common name matches a watchlist entry, but birth year, country, address and history all differ. Cleared." },
  { id: "MULE_RING", title: "Mule ring signal", expected: "AUTO_CLEARED", hops: null, findings: [], signal: "MULE_RING",
    uetr: "84581f73-b0a0-41cd-8df6-c527eb45bc38",
    story: "Six different senders pay one receiver inside 24 hours. The signal adds to the score but does not hold by itself." },
  { id: "STUCK", title: "Stuck payment", expected: "AUTO_CLEARED", hops: null, findings: ["STUCK"],
    uetr: "74661e6f-e1ee-41f1-b3b1-d0dce552d0a8",
    story: "The instruction was sent, no status reply came back and nothing was booked." },
  { id: "MISSING_LEG", title: "Missing ledger leg", expected: "AUTO_CLEARED", hops: null, findings: ["MISSING_LEG"],
    uetr: "a6091ad0-b114-44aa-92f6-9081400564b8",
    story: "The debit was booked but the matching credit is missing." },
  { id: "DUPLICATE", title: "Duplicate delivery", expected: "AUTO_CLEARED", hops: null, findings: ["DUPLICATE"],
    uetr: "bbb71494-b7e7-47d4-a9fb-832ccbe68571",
    story: "The same credit ledger entry was delivered twice." },
  { id: "AMOUNT_MISMATCH", title: "Amount mismatch", expected: "AUTO_CLEARED", hops: null, findings: ["AMOUNT_MISMATCH"],
    uetr: "730bc657-b4cb-4613-9d39-e9c217584f23",
    story: "Sent minus received is 25.00 more than the declared fee." },
  { id: "OUT_OF_ORDER", title: "Out-of-order messages", expected: "AUTO_CLEARED", hops: null, findings: [],
    uetr: "b5103e9c-8618-440d-95d6-a6585ce9dbbc",
    story: "The status message (pacs.002) arrives before the instruction (pacs.008). The timeline still puts them in order." },
  { id: "CLEAN", title: "Clean payment", expected: "AUTO_CLEARED", hops: 0, findings: [],
    uetr: "82fc9294-f9a6-4522-8a83-5709ba146757",
    story: "A normal payment with a complete chain and no risk links." },
];

export const DETECTORS: { kind: string; text: string }[] = [
  { kind: "STUCK", text: "Instruction sent, but no status reply and nothing booked after the allowed time." },
  { kind: "MISSING_LEG", text: "One side of the ledger (debit or credit) is booked and the other is missing." },
  { kind: "DUPLICATE", text: "The same ledger entry was delivered more than once." },
  { kind: "AMOUNT_MISMATCH", text: "Sent minus received differs from the declared fee." },
];
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/lib/scoring.ts")"
cat > "frontend/src/lib/scoring.ts" <<'GLASSRAIL_EOF'
// Mirrors backend/app/decision/scoring.py (starting values). The score is the sum of the points
// of the reason codes, capped at 100; a score at or above the threshold is a HOLD.
export const POINTS: Record<string, { points: number; label: string }> = {
  PATH_1_HOP: { points: 80, label: "Sanctioned entity is 1 hop away" },
  PATH_2_HOPS: { points: 60, label: "Sanctioned entity is 2 hops away" },
  PATH_3_HOPS: { points: 50, label: "Sanctioned entity is 3 hops away" },
  OWNERSHIP_LINK: { points: 10, label: "The path includes an ownership link" },
  NAME_CONFIRMED: { points: 70, label: "Name matches a listed name and the details agree" },
  NAME_UNCONFIRMED: { points: 25, label: "Name is close to a listed name, details do not confirm it" },
  MULE_RING: { points: 15, label: "Payee receives from many senders in 24 hours" },
  LOW_TRUST: { points: 10, label: "Low trust score" },
};
export const HOLD_THRESHOLD = 50; // RISK_THRESHOLD default
export const MAX_SCORE = 100;

export interface Part { code: string; points: number; label: string }

export function scoreParts(codes: string[]): Part[] {
  return codes.map((code) => ({ code, points: POINTS[code]?.points ?? 0, label: POINTS[code]?.label ?? code }));
}

export function scoreTotal(parts: Part[]): number {
  return Math.min(parts.reduce((sum, p) => sum + p.points, 0), MAX_SCORE);
}

export function verdict(total: number): "HOLD" | "AUTO_CLEAR" {
  return total >= HOLD_THRESHOLD ? "HOLD" : "AUTO_CLEAR";
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/main.tsx")"
cat > "frontend/src/main.tsx" <<'GLASSRAIL_EOF'
import React, { useMemo, useState } from "react";
import ReactDOM from "react-dom/client";
import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { ColorModeContext } from "./colorMode";
import { SessionProvider } from "./session";
import { makeTheme, type Mode } from "./theme";
import { ToastProvider } from "./toast";
import "./styles.css";

function Root() {
  // The colour mode is kept in memory only (no storage), like the sign-in.
  const [mode, setMode] = useState<Mode>("light");
  const theme = useMemo(() => makeTheme(mode), [mode]);
  const value = useMemo(() => ({ mode, toggle: () => setMode((m) => (m === "light" ? "dark" : "light")) }), [mode]);
  return (
    <ColorModeContext.Provider value={value}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <ToastProvider>
          <SessionProvider>
            <BrowserRouter>
              <App />
            </BrowserRouter>
          </SessionProvider>
        </ToastProvider>
      </ThemeProvider>
    </ColorModeContext.Provider>
  );
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/pages/Activity.tsx")"
cat > "frontend/src/pages/Activity.tsx" <<'GLASSRAIL_EOF'
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Skeleton from "@mui/material/Skeleton";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import StatusBadge from "../components/StatusBadge";
import { formatTime, shortId } from "../lib/format";
import type { PaymentListItem } from "../types";

const STATUSES = ["HELD", "AUTO_CLEARED", "RELEASED", "REJECTED", "PENDING"];
const PAGE = 20;

export default function Activity() {
  const [params, setParams] = useSearchParams();
  const status = STATUSES.includes(params.get("status") ?? "") ? (params.get("status") as string) : "";
  const [items, setItems] = useState<PaymentListItem[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (offset: number) => {
    setBusy(true);
    setError(null);
    try {
      const page = await api.payments({ status: status || undefined, limit: PAGE, offset });
      setItems((cur) => (offset === 0 || !cur ? page.items : [...cur, ...page.items]));
      setNext(page.nextOffset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load payments.");
    } finally {
      setBusy(false);
    }
  }, [status]);

  useEffect(() => { setItems(null); void load(0); }, [load]);

  return (
    <section className="card" aria-labelledby="act-title">
      <div className="row spread">
        <h2 id="act-title" className="h2s">Recent payments</h2>
        <TextField size="small" select label="Status" value={status} sx={{ minWidth: 170 }}
          onChange={(e) => setParams(e.target.value ? { status: e.target.value } : {})}>
          <MenuItem value="">All statuses</MenuItem>
          {STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
        </TextField>
      </div>
      {error && <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => void load(0)}>Retry</Button>}>{error}</Alert>}
      {items === null && !error && <Skeleton variant="rounded" height={160} sx={{ mt: 2 }} />}
      {items && items.length === 0 && <p className="muted">No payments with this status.</p>}
      {items && items.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <Table size="small" aria-label="Payments, newest first">
            <TableHead><TableRow><TableCell>Payment</TableCell><TableCell>Amount</TableCell><TableCell>Created</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
            <TableBody>
              {items.map((p) => (
                <TableRow key={p.uetr} hover>
                  <TableCell><RouterLink className="mono" to={`/app/payments/${encodeURIComponent(p.uetr)}`}>{shortId(p.uetr)}</RouterLink></TableCell>
                  <TableCell>{p.amount} {p.currency}</TableCell>
                  <TableCell>{formatTime(p.createdAt)}</TableCell>
                  <TableCell><StatusBadge status={p.status} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {next !== null && <Button sx={{ mt: 2 }} variant="outlined" color="inherit" disabled={busy} onClick={() => void load(next)}>{busy ? "Loading..." : "Load more"}</Button>}
    </section>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/pages/Help.tsx")"
cat > "frontend/src/pages/Help.tsx" <<'GLASSRAIL_EOF'
import { DETECTORS } from "../lib/scenarios";
import { HOLD_THRESHOLD, POINTS } from "../lib/scoring";

export default function Help() {
  return (
    <div>
      <section className="card"><h2 className="h2s">How a payment is decided</h2>
        <ol className="steps">
          <li><strong>Collect.</strong> PayPal sandbox events, bank messages and ledger entries are joined into one payment by their ids.</li>
          <li><strong>Walk the graph.</strong> From payer and payee we look for a link of up to 3 hops to a sanctioned entity (shared phone, shared address, ownership).</li>
          <li><strong>Check names.</strong> A near name match is only confirmed if birth year, country and other details agree.</li>
          <li><strong>Score.</strong> Evidence adds points (below). {HOLD_THRESHOLD} or more means HOLD. A hold is a recommendation: an analyst decides.</li>
        </ol>
        <ul className="list">{Object.entries(POINTS).map(([c, p]) => <li key={c}><strong>{c}</strong> (+{p.points}): {p.label}</li>)}</ul>
        <p className="small muted">These are starting values and are tuned on the synthetic data.</p>
      </section>
      <section className="card"><h2 className="h2s">What the detectors check</h2>
        <ul className="list">{DETECTORS.map((d) => <li key={d.kind}><strong>{d.kind}</strong>: {d.text}</li>)}</ul>
      </section>
      <section className="card"><h2 className="h2s">Glossary</h2>
        <dl>
          <dt>UETR</dt><dd>Unique end-to-end transaction reference: the id that follows a payment through every bank.</dd>
          <dt>Hold</dt><dd>The payment waits for a human before it is released or rejected.</dd>
          <dt>Hop</dt><dd>One link in the graph, for example "shares a phone with".</dd>
          <dt>Hash chain</dt><dd>Records that each store the hash of the one before, so a change anywhere is detectable.</dd>
        </dl>
      </section>
      <section className="card"><h2 className="h2s">Read the graph yourself</h2>
        <p>The graph can be read through a read-only MCP server or exported to a local Neo4j copy (<code>scripts/export_to_neo4j.py</code>).
          The export is a <strong>copy</strong>: it is not live and it is not the source of truth. See <code>docs/mcp.md</code>.</p>
      </section>
      <section className="card"><h2 className="h2s">About</h2>
        <p>All data is synthetic. PayPal is sandbox only. The layout takes design inspiration from Material Dashboard React (MIT licence, Creative Tim); no template code or external fonts are shipped.</p>
      </section>
    </div>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/pages/Home.tsx")"
cat > "frontend/src/pages/Home.tsx" <<'GLASSRAIL_EOF'
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Skeleton from "@mui/material/Skeleton";
import { useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { api } from "../api/client";
import Icon from "../components/Icon";
import { KpiCard, QuickTile } from "../components/KpiCard";
import { useHealth } from "../components/HealthDot";
import LookupForm from "../components/LookupForm";
import { useSession } from "../session";
import type { StatsOut } from "../types";

export default function Home() {
  const { role } = useSession();
  const [stats, setStats] = useState<StatsOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const health = useHealth();

  useEffect(() => {
    let live = true;
    api.stats().then((s) => { if (live) setStats(s); })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : "Could not load the numbers."); });
    return () => { live = false; };
  }, []);

  return (
    <div>
      <section className="card" aria-labelledby="held-title">
        <p className="eyebrow">Held payments</p>
        {error && <Alert severity="error">{error}</Alert>}
        {!error && stats === null && <Skeleton variant="text" width={120} height={64} />}
        {stats && <p id="held-title" className="bigstat">{stats.held}<span className="small muted"> waiting for review</span></p>}
        <Button component={RouterLink} to="/app/queue" variant="outlined" color="inherit">Open queue</Button>
      </section>

      <div className="row kpis" style={{ marginBottom: 16, alignItems: "stretch" }}>
        <KpiCard label="Held" value={stats?.held ?? "-"} tone="#B91C1C" to="/app/activity?status=HELD" />
        <KpiCard label="Auto-cleared" value={stats?.autoCleared ?? "-"} tone="#15803D" to="/app/activity?status=AUTO_CLEARED" />
        <KpiCard label="Released" value={stats?.released ?? "-"} to="/app/activity?status=RELEASED" />
        <KpiCard label="Rejected" value={stats?.rejected ?? "-"} to="/app/activity?status=REJECTED" />
      </div>

      <section className="card" aria-labelledby="qa-title">
        <h2 id="qa-title" className="h2s">Quick access</h2>
        <div className="row" style={{ gap: 12 }}>
          <QuickTile label="Review queue" to="/app/queue" icon={<Icon name="queue" size={24} />} />
          <QuickTile label="Activity" to="/app/activity" icon={<Icon name="activity" size={24} />} />
          <QuickTile label="Verify logs" to="/app/integrity" icon={<Icon name="shield" size={24} />} />
          <QuickTile label="Parties" to="/app/parties" icon={<Icon name="users" size={24} />} />
          <QuickTile label="Demo scenarios" to="/app/scenarios" icon={<Icon name="flask" size={24} />} />
          {role !== "viewer" && <QuickTile label="Sandbox ingest" to="/app/ingest" icon={<Icon name="upload" size={24} />} />}
          <QuickTile label="Help" to="/app/help" icon={<Icon name="help" size={24} />} />
        </div>
      </section>

      <section className="card" aria-labelledby="look-title">
        <h2 id="look-title" className="h2s">Look up a payment</h2>
        <LookupForm />
      </section>

      <section className="card" aria-labelledby="health-title">
        <h2 id="health-title" className="h2s">System health</h2>
        <p className="muted" style={{ margin: 0 }}>
          API: <strong>{health.state === "up" ? "up" : health.state === "down" ? "not reachable" : "checking"}</strong>
          {" "}| Graph: <strong>{health.graph ?? "unknown"}</strong>. All data is synthetic. PayPal is sandbox only.
        </p>
      </section>
    </div>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/pages/Ingest.tsx")"
cat > "frontend/src/pages/Ingest.tsx" <<'GLASSRAIL_EOF'
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useSession } from "../session";
import type { IngestKind, IngestResult } from "../types";

const NOW = "2026-11-20T12:00:00Z";
const XML_PACS008 = '<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.008.001.08"><FIToFICstmrCdtTrf><GrpHdr><MsgId>DEMO-MSG-1</MsgId><CreDtTm>2026-11-20T12:00:00Z</CreDtTm></GrpHdr><CdtTrfTxInf><PmtId><EndToEndId>DEMO-E2E-1</EndToEndId><UETR>11111111-2222-4333-8444-555555555501</UETR></PmtId><IntrBkSttlmAmt Ccy="EUR">120.00</IntrBkSttlmAmt><Dbtr><Nm>Synthetic Payer</Nm></Dbtr><Cdtr><Nm>Synthetic Payee</Nm></Cdtr></CdtTrfTxInf></FIToFICstmrCdtTrf></Document>';

export interface Kind { id: IngestKind; label: string; max: number; example: string }

const KINDS: Kind[] = [
  { id: "payment", label: "Payment", max: 65536, example: JSON.stringify({ uetr: "11111111-2222-4333-8444-555555555501", endToEndId: "DEMO-E2E-1", amount: "120.00", currency: "EUR", payerId: "P-FA-001", payeeId: "P-FA-001", createdAt: NOW }, null, 2) },
  { id: "paypal-event", label: "PayPal sandbox event", max: 65536, example: JSON.stringify({ eventId: "WH-DEMO-1", type: "PAYMENT.CAPTURE.COMPLETED", ts: NOW, customId: "DEMO-E2E-1", amount: "120.00", currency: "EUR" }, null, 2) },
  { id: "bank-message", label: "Bank message (JSON)", max: 65536, example: JSON.stringify({ msgId: "DEMO-MSG-1", type: "pacs.008", ts: NOW, uetr: "11111111-2222-4333-8444-555555555501", endToEndId: "DEMO-E2E-1", amount: "120.00", currency: "EUR" }, null, 2) },
  { id: "bank-message-xml", label: "Bank message (ISO 20022 XML)", max: 262144, example: XML_PACS008 },
  { id: "ledger-entry", label: "Ledger entry", max: 65536, example: JSON.stringify({ entryId: "LE-DEMO-1", uetr: "11111111-2222-4333-8444-555555555501", endToEndId: "DEMO-E2E-1", amount: "120.00", currency: "EUR", ts: NOW, side: "DEBIT" }, null, 2) },
];

/** Returns a problem with the text, or null. The server checks everything again. */
export function checkBody(kind: Kind, text: string): string | null {
  if (!text.trim()) return "Paste a message or load the example.";
  if (new TextEncoder().encode(text).length > kind.max) return `The message is bigger than ${kind.max} bytes.`;
  if (kind.id !== "bank-message-xml") {
    try { JSON.parse(text); } catch { return "This is not valid JSON."; }
  } else if (!text.trim().startsWith("<")) return "This does not look like XML.";
  return null;
}

export default function Ingest() {
  const { role } = useSession();
  const nav = useNavigate();
  const [tab, setTab] = useState(0);
  const [text, setText] = useState(KINDS[0].example);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IngestResult | null>(null);
  const kind = KINDS[tab];

  if (role !== "analyst" && role !== "admin") {
    return <Alert severity="info">This page is not available for your role.</Alert>;
  }

  async function submit() {
    const problem = checkBody(kind, text);
    if (problem) { setError(problem); setResult(null); return; }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.ingest(kind.id, text, `ui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "The message was refused.");
    } finally { setBusy(false); }
  }

  let uetr: string | null = null;
  if (kind.id !== "bank-message-xml") {
    try { uetr = (JSON.parse(text) as { uetr?: string }).uetr ?? null; } catch { uetr = null; }
  }

  return (
    <div>
      <Alert severity="warning" sx={{ mb: 2 }}>
        Sandbox only. Everything you send here is synthetic and goes through the same checks as the real ingest API.
        Outside local mode only the admin role may ingest.
      </Alert>
      <Tabs value={tab} onChange={(_, v: number) => { setTab(v); setText(KINDS[v].example); setError(null); setResult(null); }}
        variant="scrollable" scrollButtons="auto" aria-label="Message type" sx={{ mb: 2 }}>
        {KINDS.map((k) => <Tab key={k.id} label={k.label} />)}
      </Tabs>
      <section className="card" aria-labelledby="ing-title">
        <h2 id="ing-title" className="h2s">{kind.label}</h2>
        <TextField multiline minRows={10} fullWidth value={text} onChange={(e) => setText(e.target.value)}
          label={kind.id === "bank-message-xml" ? "XML message" : "JSON message"}
          inputProps={{ spellCheck: false, style: { fontFamily: "ui-monospace, Menlo, monospace", fontSize: 13 } }} />
        <div className="row" style={{ marginTop: 12 }}>
          <Button variant="contained" disabled={busy} onClick={() => void submit()} sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}>
            {busy ? "Sending..." : "Send"}
          </Button>
          <Button variant="outlined" color="inherit" onClick={() => setText(kind.example)}>Load example</Button>
        </div>
        <div aria-live="polite" style={{ marginTop: 12 }}>
          {error && <Alert severity="error">{error}</Alert>}
          {result && (
            <Alert severity={result.duplicate ? "info" : "success"}>
              {result.duplicate ? "Already received (duplicate)." : "Stored."} Record <code>{result.id}</code>.
              {uetr && <> <Button size="small" onClick={() => nav(`/app/payments/${encodeURIComponent(uetr)}`)}>Open payment</Button></>}
            </Alert>
          )}
        </div>
      </section>
      <section className="card" aria-labelledby="hook-title">
        <h3 id="hook-title">PayPal sandbox webhook</h3>
        <p className="muted" style={{ margin: 0 }}>
          PayPal posts to <code>/api/ingest/paypal/webhook</code>. The signature is verified on the server against the sandbox
          only; no PayPal secret is ever shown or sent from this page.
        </p>
      </section>
    </div>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/pages/Integrity.tsx")"
cat > "frontend/src/pages/Integrity.tsx" <<'GLASSRAIL_EOF'
import ChainVerifier from "../components/ChainVerifier";
import HashChainDemo from "../components/HashChainDemo";
import { api } from "../api/client";

export default function Integrity() {
  return (
    <div>
      <p className="muted">
        Every decision and every release or reject is written to a hash chain: each record stores the hash of the one
        before it, so changing an old record breaks every record after it. These checks re-compute the chains from the stored data.
      </p>
      <ChainVerifier title="Decision log" text="Checks the chain of screening decisions (what was decided, and why)." run={() => api.verify()} />
      <ChainVerifier title="Audit trail" text="Checks the chain of review events (who released or rejected which payment)." run={() => api.auditVerify()} />
      <HashChainDemo />
    </div>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/pages/Landing.tsx")"
cat > "frontend/src/pages/Landing.tsx" <<'GLASSRAIL_EOF'
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import Logo from "../components/Logo";
import { useSession } from "../session";

const PILL = { bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } } as const;

const ROLES = {
  analyst: { title: "Analyst", text: "Review the queue, read the evidence path and release or reject a held payment. Every review goes to the audit trail." },
  viewer: { title: "Viewer", text: "Register in seconds. Search, read the explanation and verify the logs. Viewers cannot release or reject." },
} as const;

/** A tiny original illustration of an evidence path (payee, phone, company, address, sanctioned entity). */
function PathArt() {
  const nodes = [["Payee", "#1A73E8"], ["Phone", "#64748B"], ["Company", "#0F766E"], ["Address", "#64748B"], ["Sanctioned", "#B91C1C"]];
  return (
    <svg viewBox="0 0 560 120" role="img" aria-label="Example path: payee, phone, company, address, sanctioned entity" style={{ width: "100%", height: "auto" }}>
      <line x1="40" y1="50" x2="520" y2="50" stroke="#B91C1C" strokeWidth="3" strokeDasharray="6 5" />
      {nodes.map(([label, color], i) => (
        <g key={label} transform={`translate(${40 + i * 120} 50)`}>
          <circle r="16" fill={color} stroke="#fff" strokeWidth="3" />
          <text y="42" textAnchor="middle" fontSize="13" fill="currentColor">{label}</text>
        </g>
      ))}
    </svg>
  );
}

export default function Landing() {
  const { role } = useSession();
  const [who, setWho] = useState<keyof typeof ROLES>("analyst");
  return (
    <div>
      <Box component="header" sx={{ display: "flex", alignItems: "center", gap: 2, px: { xs: 2, md: 8 }, py: 2, bgcolor: "background.paper", flexWrap: "wrap" }}>
        <Logo />
        <Box component="nav" aria-label="Sections" sx={{ display: "flex", gap: 3, ml: { md: 4 }, flexGrow: 1 }}>
          <a href="#features" className="toplink">Features</a>
          <a href="#how" className="toplink">How it works</a>
          <a href="#security" className="toplink">Security</a>
        </Box>
        {role ? (
          <Button component={RouterLink} to="/app" variant="contained" sx={PILL}>Open the app</Button>
        ) : (
          <>
            <Button component={RouterLink} to="/signin" variant="contained" color="inherit" sx={{ bgcolor: "action.hover", boxShadow: "none" }}>Log in</Button>
            <Button component={RouterLink} to="/register" variant="contained" sx={PILL}>Sign up</Button>
          </>
        )}
      </Box>

      <Box component="main" id="main">
        <Box sx={{ bgcolor: "#DCEBFB", color: "#0B1220", textAlign: "center", px: 2, py: { xs: 6, md: 10 } }}>
          <ToggleButtonGroup exclusive value={who} onChange={(_, v: keyof typeof ROLES | null) => v && setWho(v)} aria-label="Choose a role"
            sx={{ bgcolor: "rgba(255,255,255,.6)", borderRadius: 999, p: 0.5, "& .MuiToggleButton-root": { border: 0, borderRadius: 999, px: 3, fontWeight: 700 } }}>
            <ToggleButton value="analyst">Analyst</ToggleButton>
            <ToggleButton value="viewer">Viewer</ToggleButton>
          </ToggleButtonGroup>
          <Typography component="h1" sx={{ fontSize: { xs: "2.4rem", md: "4.2rem" }, fontWeight: 800, lineHeight: 1.05, mt: 4, mb: 2 }}>
            See why a payment<br />was held.
          </Typography>
          <Typography sx={{ maxWidth: 620, mx: "auto", mb: 3 }}>
            GlassRail turns a payment hold into a clear path you can read, check and prove. Synthetic data, PayPal sandbox only.
          </Typography>
          <Button component={RouterLink} to={role ? "/app" : "/register"} variant="contained" size="large" sx={PILL}>
            {role ? "Open the app" : "Get started"}
          </Button>
          <Box sx={{ maxWidth: 640, mx: "auto", mt: 6, p: 3, bgcolor: "#fff", borderRadius: 6, textAlign: "left" }}>
            <Typography variant="h6" component="h2">{ROLES[who].title}</Typography>
            <Typography color="text.secondary" sx={{ mb: 2 }}>{ROLES[who].text}</Typography>
            <PathArt />
          </Box>
        </Box>

        <Box id="features" sx={{ px: { xs: 2, md: 8 }, py: 8 }}>
          <Typography component="h2" variant="h4" sx={{ mb: 3 }}>Explain, verify, review</Typography>
          <div className="grid">
            <section className="card"><h3>Explain</h3><p>Every hold comes with a plain sentence and the exact path of links to the sanctioned entity, drawn as a graph and as a list.</p></section>
            <section className="card"><h3>Verify</h3><p>Decisions and reviews sit in hash chains. One click re-computes them and shows if anything was changed.</p></section>
            <section className="card"><h3>Review</h3><p>Analysts release or reject from a queue. The action is confirmed, recorded and cannot be done by a read-only account.</p></section>
          </div>
        </Box>

        <Box id="how" sx={{ px: { xs: 2, md: 8 }, pb: 8 }}>
          <Typography component="h2" variant="h4" sx={{ mb: 3 }}>How a hold is decided</Typography>
          <div className="grid four">
            {[["1", "Collect", "PayPal, bank and ledger records are joined by their ids."], ["2", "Walk", "Look for a link of up to 3 hops to a sanctioned entity."], ["3", "Score", "Evidence adds points. 50 or more is a hold."], ["4", "Decide", "A person releases or rejects. The decision is signed into the chain."]].map(([n, t, d]) => (
              <section key={n} className="card"><p className="eyebrow">Step {n}</p><h3>{t}</h3><p style={{ marginBottom: 0 }}>{d}</p></section>
            ))}
          </div>
        </Box>

        <Box id="security" sx={{ px: { xs: 2, md: 8 }, pb: 8 }}>
          <section className="card">
            <h2 className="h2s">Built with safe defaults</h2>
            <p style={{ marginBottom: 0 }}>Sign-in tokens live in memory only. Personal data is masked (birth year, city, last phone digits). Only named queries touch the graph. Strict content security policy, rate limits and an audit trail.</p>
          </section>
        </Box>
      </Box>

      <Box component="footer" sx={{ bgcolor: "#0B1220", color: "#cbd5e1", px: { xs: 2, md: 8 }, py: 5 }}>
        <Logo light />
        <p style={{ marginBottom: 0 }}>All data is synthetic. PayPal is sandbox only. Built for the Relate by Neo4j Hackathon.</p>
      </Box>
    </div>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/pages/Login.tsx")"
cat > "frontend/src/pages/Login.tsx" <<'GLASSRAIL_EOF'
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { api, setToken, MOCK_MODE } from "../api/client";
import AuthShell from "../components/AuthShell";
import { useSession } from "../session";

export default function Login() {
  const { signIn, notice, clearNotice } = useSession();
  const nav = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    clearNotice();
    try {
      const out = await api.login(username.trim(), password);
      setToken(out.token);
      signIn(out.role, out.expiresIn, username.trim().toLowerCase());
      nav("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Log in to GlassRail" subtitle="Review held payments and see why each one was held.">
      <form onSubmit={submit} aria-label="Sign in">
        <Stack spacing={2}>
          {notice && <Alert severity="warning">{notice}</Alert>}
          <TextField label="Username" value={username} onChange={(e) => setUsername(e.target.value)}
            autoComplete="username" required autoFocus fullWidth />
          <TextField label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password" required fullWidth />
          <div aria-live="polite">{error && <Alert severity="error">{error}</Alert>}</div>
          <Button type="submit" variant="contained" size="large" disabled={busy} sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}>
            {busy ? "Signing in..." : "Log in"}
          </Button>
          <Divider>or</Divider>
          <Button component={RouterLink} to="/register" variant="outlined" size="large" color="inherit">Sign up</Button>
          <Typography variant="caption" color="text.secondary" textAlign="center">
            New accounts are read-only. Only analysts can release or reject a held payment.
          </Typography>
          {MOCK_MODE && (
            <Typography variant="caption" color="text.secondary">
              Mock mode: analyst / analyst-demo, admin / admin-demo, or register a new viewer.
            </Typography>
          )}
        </Stack>
      </form>
    </AuthShell>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/pages/NotFound.tsx")"
cat > "frontend/src/pages/NotFound.tsx" <<'GLASSRAIL_EOF'
import Button from "@mui/material/Button";
import { Link as RouterLink } from "react-router-dom";

export default function NotFound() {
  return (
    <div style={{ textAlign: "center", padding: "64px 16px" }}>
      <h1>Page not found</h1>
      <p className="muted">There is nothing at this address.</p>
      <Button component={RouterLink} to="/" variant="contained" color="inherit">Go to the start</Button>
    </div>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/pages/Parties.tsx")"
cat > "frontend/src/pages/Parties.tsx" <<'GLASSRAIL_EOF'
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import { FormEvent, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api/client";
import { LOOKUP_RE } from "../lib/format";
import type { PartyView } from "../types";

export default function Parties() {
  const { id } = useParams();
  const nav = useNavigate();
  const [q, setQ] = useState(id ?? "");
  const [party, setParty] = useState<PartyView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setParty(null);
    setError(null);
    if (!id) return;
    if (!LOOKUP_RE.test(id)) { setError("That is not a valid party id."); return; }
    let live = true;
    api.party(id).then((p) => { if (live) setParty(p); })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : "Could not load the party."); });
    return () => { live = false; };
  }, [id]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const v = q.trim();
    if (v) nav(`/app/parties/${encodeURIComponent(v)}`);
  }

  return (
    <div>
      <form className="card" onSubmit={submit} role="search" aria-label="Find a party">
        <div className="row">
          <TextField size="small" label="Party id (for example P-FA-001)" value={q} onChange={(e) => setQ(e.target.value)} sx={{ flex: 1, minWidth: 220 }} />
          <Button type="submit" variant="contained" sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}>Find</Button>
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>Profiles are masked on purpose: birth year, city and the last digits of a phone only.</p>
      </form>
      <div aria-live="polite">{error && <Alert severity="error">{error}</Alert>}</div>
      {party && (
        <section className="card" aria-labelledby="party-title">
          <p className="eyebrow">{party.kind}</p>
          <h2 id="party-title" className="h2s">{party.name}</h2>
          <dl>
            <dt>Birth year</dt><dd>{party.dobYear ?? "unknown"}</dd>
            <dt>Country</dt><dd>{party.country ?? "unknown"}</dd>
            <dt>City</dt><dd>{party.city ?? "unknown"}</dd>
            <dt>Trust score</dt><dd>{party.trustScore ?? "unknown"}</dd>
            <dt>Phones</dt><dd>{party.phones.length ? party.phones.join(", ") : "none"}</dd>
          </dl>
        </section>
      )}
    </div>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/pages/PaymentPage.tsx")"
cat > "frontend/src/pages/PaymentPage.tsx" <<'GLASSRAIL_EOF'
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Skeleton from "@mui/material/Skeleton";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Tooltip from "@mui/material/Tooltip";
import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import { api } from "../api/client";
import ConfirmDialog from "../components/ConfirmDialog";
import CopyButton from "../components/CopyButton";
import DecisionCard from "../components/DecisionCard";
import ChainVerifier from "../components/ChainVerifier";
import ReviewActions from "../components/ReviewActions";
import ScoreBreakdown from "../components/ScoreBreakdown";
import StatusBadge from "../components/StatusBadge";
import Timeline from "../components/Timeline";
import PathGraph from "../graph/PathGraph";
import { DETECTORS } from "../lib/scenarios";
import { POINTS } from "../lib/scoring";
import { formatTime, money } from "../lib/format";
import { useSession } from "../session";
import { useToast } from "../toast";
import type { FindingView, LineageOut } from "../types";

const TABS = ["Overview", "Why held", "Timeline", "Findings", "Raw ids"] as const;

export default function PaymentPage() {
  const { uetr = "" } = useParams();
  const { role } = useSession();
  const toast = useToast();
  const [tab, setTab] = useState(0);
  const [lineage, setLineage] = useState<LineageOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"release" | "reject" | null>(null);
  const [screened, setScreened] = useState(false);

  const load = useCallback(async () => {
    setLineage(null);
    setError(null);
    try { setLineage(await api.lineage(uetr)); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not load the payment."); }
  }, [uetr]);
  useEffect(() => { setTab(0); void load(); }, [load]);

  async function screen() {
    setBusy(true);
    try {
      await api.screen(uetr);
      setScreened(true);
      toast("Screened. Repeating this returns the same decision.", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Screening failed.", "error");
    } finally { setBusy(false); }
  }

  async function review(action: "release" | "reject") {
    if (!lineage) return;
    const before = lineage;
    const status = action === "release" ? "RELEASED" : "REJECTED";
    setBusy(true);
    setLineage({ ...before, payment: { ...before.payment, status } }); // optimistic
    try {
      await api.review(uetr, action);
      toast("Recorded in the audit trail.", "success");
      setLineage(await api.lineage(uetr));
    } catch (err) {
      setLineage(before); // roll back
      toast(err instanceof Error ? err.message : "The review failed.", "error");
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  async function rerun() {
    setBusy(true);
    try {
      const findings: FindingView[] = await api.detect(uetr);
      setLineage((cur) => (cur ? { ...cur, findings } : cur));
      toast(`Detectors ran. ${findings.length} finding${findings.length === 1 ? "" : "s"}.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "The detectors failed.", "error");
    } finally { setBusy(false); }
  }

  if (error) return <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => void load()}>Retry</Button>}>{error}</Alert>;
  if (!lineage) return <Skeleton variant="rounded" height={260} />;

  const { payment, timeline, findings, decision } = lineage;

  return (
    <div>
      <p><RouterLink to="/app/queue">Back to the queue</RouterLink></p>
      <section className="card" aria-labelledby="pay-title">
        <div className="row spread">
          <h2 id="pay-title" className="h2s">Payment</h2>
          <StatusBadge status={payment.status} />
        </div>
        <p className="amount">{money(payment.amount, payment.currency)}</p>
        <p className="muted" style={{ margin: "4px 0" }}>
          From {payment.payerName ?? "unknown payer"}{payment.payerCity ? ` (${payment.payerCity})` : ""} | created {formatTime(payment.createdAt)}
        </p>
        <p className="mono small muted" style={{ margin: 0 }}>{payment.uetr}<CopyButton value={payment.uetr} label="Copy UETR" /></p>
        {!decision && (
          <div style={{ marginTop: 12 }}>
            <Button variant="contained" disabled={busy} onClick={() => void screen()}
              sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}>Screen this payment</Button>
            <span className="small muted"> Screening is safe to repeat: it returns the first decision.</span>
          </div>
        )}
        {decision && screened && <Chip size="small" color="success" label="Already screened" sx={{ mt: 1 }} />}
      </section>

      <Tabs value={tab} onChange={(_, v: number) => setTab(v)} variant="scrollable" scrollButtons="auto" aria-label="Payment sections" sx={{ mb: 2 }}>
        {TABS.map((t) => <Tab key={t} label={t === "Findings" ? `Findings (${findings.length})` : t} />)}
      </Tabs>

      {tab === 0 && (
        <div>
          {decision ? <DecisionCard decision={decision} /> : <p className="muted">No decision yet.</p>}
          <ReviewActions role={role ?? "viewer"} status={payment.status} busy={busy}
            onReview={(a) => setConfirm(a)} />
          {decision && (
            <section className="card" aria-labelledby="integ-title">
              <h3 id="integ-title">Decision integrity</h3>
              <p className="mono small" style={{ margin: 0 }}>decision {decision.id}<CopyButton value={decision.id} label="Copy decision id" /></p>
              <p className="mono small" style={{ margin: 0 }}>hash {decision.hash.slice(0, 16)}...<CopyButton value={decision.hash} label="Copy hash" /></p>
              <p className="mono small" style={{ margin: 0 }}>previous {decision.prevHash.slice(0, 16)}...</p>
              <ChainVerifier title="Verify the decision log" text="Re-computes the whole chain, so one changed record shows up here." run={() => api.verify()} />
            </section>
          )}
        </div>
      )}

      {tab === 1 && (
        decision ? (
          <div>
            <DecisionCard decision={decision} />
            <section className="card" aria-labelledby="why-title">
              <h3 id="why-title">Reason codes</h3>
              <div className="row">
                {decision.reasonCodes.length === 0 && <span className="muted">None</span>}
                {decision.reasonCodes.map((c) => (
                  <Tooltip key={c} title={POINTS[c]?.label ?? c}><Chip label={`${c} (+${POINTS[c]?.points ?? 0})`} /></Tooltip>
                ))}
              </div>
              <p style={{ marginBottom: 0 }}>
                <strong>Hops to a sanctioned entity:</strong>{" "}
                {decision.hopsToSanctioned === null ? "no link within 3 hops" : decision.hopsToSanctioned}
              </p>
            </section>
            <ScoreBreakdown codes={decision.reasonCodes} score={decision.score} />
            <PathGraph path={decision.paths[0] ?? null} />
          </div>
        ) : <p className="muted">This payment has not been screened yet. Use "Screen this payment" above.</p>
      )}

      {tab === 2 && (
        <section className="card" aria-labelledby="tl-title">
          <h3 id="tl-title">Timeline</h3>
          <Timeline events={timeline} />
        </section>
      )}

      {tab === 3 && (
        <section className="card" aria-labelledby="fd-title">
          <div className="row spread">
            <h3 id="fd-title" style={{ margin: 0 }}>Findings</h3>
            {role === "analyst" && <Button variant="outlined" color="inherit" disabled={busy} onClick={() => void rerun()}>Re-run detectors</Button>}
          </div>
          {findings.length === 0 ? <p className="muted">No findings. The records look consistent.</p> : (
            <ul className="list" style={{ marginTop: 8 }}>{findings.map((f) => <li key={f.id}><strong>{f.kind}</strong>: {f.detail}</li>)}</ul>
          )}
          <details style={{ marginTop: 12 }}>
            <summary>What the detectors check</summary>
            <ul className="list">{DETECTORS.map((d) => <li key={d.kind}><strong>{d.kind}</strong>: {d.text}</li>)}</ul>
          </details>
        </section>
      )}

      {tab === 4 && (
        <section className="card" aria-labelledby="raw-title">
          <h3 id="raw-title">Raw ids</h3>
          <p className="muted small">Record ids from each source system. Use them to search for this payment.</p>
          <ul className="list">
            <li>UETR: <span className="mono">{payment.uetr}</span><CopyButton value={payment.uetr} /></li>
            {timeline.map((e) => <li key={`${e.source}-${e.recordId}`}>{e.source}: <span className="mono">{e.recordId}</span><CopyButton value={e.recordId} /></li>)}
          </ul>
        </section>
      )}

      <ConfirmDialog
        open={confirm !== null}
        title={confirm === "release" ? "Release this payment?" : "Reject this payment?"}
        text={`This is written to the audit trail with your name and cannot be undone. ${money(payment.amount, payment.currency)}.`}
        confirmLabel={confirm === "release" ? "Release" : "Reject"}
        danger={confirm === "reject"}
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => confirm && void review(confirm)}
      />
    </div>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/pages/Queue.tsx")"
cat > "frontend/src/pages/Queue.tsx" <<'GLASSRAIL_EOF'
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Skeleton from "@mui/material/Skeleton";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TableSortLabel from "@mui/material/TableSortLabel";
import TextField from "@mui/material/TextField";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import CopyButton from "../components/CopyButton";
import StatusBadge from "../components/StatusBadge";
import { formatTime, shortId } from "../lib/format";
import type { QueueItem } from "../types";

type SortKey = "createdAt" | "amount";

/** Pure helper (tested): filter by currency and text, then sort. */
export function viewItems(items: QueueItem[], currency: string, text: string, key: SortKey, dir: "asc" | "desc"): QueueItem[] {
  const t = text.trim().toLowerCase();
  const rows = items.filter((i) =>
    (!currency || i.currency === currency) &&
    (!t || i.uetr.toLowerCase().includes(t) || (i.explanation ?? "").toLowerCase().includes(t)));
  const val = (i: QueueItem) => (key === "amount" ? Number(i.amount ?? 0) : Date.parse(i.createdAt ?? "") || 0);
  return rows.sort((a, b) => (dir === "asc" ? val(a) - val(b) : val(b) - val(a)));
}

export default function Queue() {
  const nav = useNavigate();
  const [items, setItems] = useState<QueueItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currency, setCurrency] = useState("");
  const [text, setText] = useState("");
  const [key, setKey] = useState<SortKey>("createdAt");
  const [dir, setDir] = useState<"asc" | "desc">("desc");

  const load = useCallback(async () => {
    setItems(null);
    setError(null);
    try { setItems(await api.queue()); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not load the queue."); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const currencies = useMemo(() => [...new Set((items ?? []).map((i) => i.currency).filter(Boolean))] as string[], [items]);
  const rows = useMemo(() => (items ? viewItems(items, currency, text, key, dir) : []), [items, currency, text, key, dir]);

  function sortBy(k: SortKey) {
    if (k === key) setDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setKey(k); setDir("desc"); }
  }

  return (
    <section className="card" aria-labelledby="queue-title">
      <div className="row spread">
        <h2 id="queue-title" className="h2s">Held payments</h2>
        <Button variant="outlined" color="inherit" onClick={() => void load()}>Refresh</Button>
      </div>
      <div className="row" style={{ margin: "12px 0" }}>
        <TextField size="small" label="Filter by id or explanation" value={text} onChange={(e) => setText(e.target.value)} sx={{ minWidth: 240 }} />
        <TextField size="small" select label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)} sx={{ minWidth: 130 }}>
          <MenuItem value="">All</MenuItem>
          {currencies.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
        </TextField>
      </div>
      {error && <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => void load()}>Retry</Button>}>{error}</Alert>}
      {!error && items === null && <Skeleton variant="rounded" height={120} />}
      {items && items.length === 0 && <p className="muted">No held payments. Open a demo scenario to screen one.{" "}<RouterLink to="/app/scenarios">Demo scenarios</RouterLink></p>}
      {items && items.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <Table size="small" aria-label="Held payments">
            <TableHead>
              <TableRow>
                <TableCell>Payment</TableCell>
                <TableCell sortDirection={key === "amount" ? dir : false}>
                  <TableSortLabel active={key === "amount"} direction={dir} onClick={() => sortBy("amount")}>Amount</TableSortLabel>
                </TableCell>
                <TableCell sortDirection={key === "createdAt" ? dir : false}>
                  <TableSortLabel active={key === "createdAt"} direction={dir} onClick={() => sortBy("createdAt")}>Created</TableSortLabel>
                </TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Why</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((i) => (
                <TableRow key={i.uetr} hover tabIndex={0} sx={{ cursor: "pointer" }}
                  onClick={() => nav(`/app/payments/${encodeURIComponent(i.uetr)}`)}
                  onKeyDown={(e) => { if (e.key === "Enter") nav(`/app/payments/${encodeURIComponent(i.uetr)}`); }}>
                  <TableCell>
                    <RouterLink to={`/app/payments/${encodeURIComponent(i.uetr)}`} className="mono" onClick={(e) => e.stopPropagation()}>{shortId(i.uetr)}</RouterLink>
                    <span onClick={(e) => e.stopPropagation()}><CopyButton value={i.uetr} label="Copy UETR" /></span>
                  </TableCell>
                  <TableCell><strong>{i.amount} {i.currency}</strong></TableCell>
                  <TableCell>{formatTime(i.createdAt)}</TableCell>
                  <TableCell><StatusBadge status="HELD" /></TableCell>
                  <TableCell sx={{ maxWidth: 360 }}><span className="small muted">{i.explanation}</span></TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && <TableRow><TableCell colSpan={5}>No payments match the filters.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/pages/Register.tsx")"
cat > "frontend/src/pages/Register.tsx" <<'GLASSRAIL_EOF'
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { api, setToken } from "../api/client";
import AuthShell from "../components/AuthShell";
import { useSession } from "../session";

export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;
export const MIN_PASSWORD = 10;

/** What is wrong with the form, or null. The backend checks the same rules again. */
export function checkForm(username: string, password: string, confirm: string): string | null {
  const name = username.trim().toLowerCase();
  if (!USERNAME_RE.test(name)) {
    return "Username must be 3 to 32 characters: lowercase letters, digits, dot, dash or underscore.";
  }
  if (password.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters.`;
  if (new TextEncoder().encode(password).length > 72) return "Password must be at most 72 characters.";
  if (password.toLowerCase() === name) return "Password must not be the same as the username.";
  if (password !== confirm) return "The two passwords do not match.";
  return null;
}

export default function Register() {
  const { signIn } = useSession();
  const nav = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = checkForm(username, password, confirm);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const out = await api.register(username.trim(), password);
      setToken(out.token);
      signIn(out.role, out.expiresIn, username.trim().toLowerCase());
      nav("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Create your account" subtitle="Create a read-only account. All data here is synthetic.">
      <form onSubmit={submit} aria-label="Register">
        <Stack spacing={2}>
          <TextField label="Username" value={username} onChange={(e) => setUsername(e.target.value)}
            autoComplete="username" required autoFocus fullWidth
            helperText="3 to 32 characters: letters, digits, dot, dash, underscore." />
          <TextField label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password" required fullWidth helperText={`At least ${MIN_PASSWORD} characters.`} />
          <TextField label="Confirm password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password" required fullWidth />
          <div aria-live="polite">{error && <Alert severity="error">{error}</Alert>}</div>
          <Button type="submit" variant="contained" size="large" disabled={busy}
            sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}>
            {busy ? "Creating account..." : "Create account"}
          </Button>
          <Button component={RouterLink} to="/signin" variant="outlined" size="large" color="inherit">
            I already have an account
          </Button>
          <Typography variant="caption" color="text.secondary" textAlign="center">
            Registered users can search and read. Only analysts can release or reject a held payment.
          </Typography>
        </Stack>
      </form>
    </AuthShell>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/pages/Scenarios.tsx")"
cat > "frontend/src/pages/Scenarios.tsx" <<'GLASSRAIL_EOF'
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useToast } from "../toast";
import StatusBadge from "../components/StatusBadge";
import { SCENARIOS } from "../lib/scenarios";
import { useSession } from "../session";

export default function Scenarios() {
  const nav = useNavigate();
  const toast = useToast();
  const { role } = useSession();

  async function screen(uetr: string) {
    try {
      await api.screen(uetr);
      toast("Screened. The decision was written to the decision log.", "success");
      nav(`/app/payments/${encodeURIComponent(uetr)}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Screening failed.", "error");
    }
  }

  return (
    <div>
      <p className="muted">Planted cases from the synthetic data set. Each one shows a different thing the system can explain.</p>
      <div className="grid">
        {SCENARIOS.map((s) => (
          <section key={s.id} className="card" aria-labelledby={`sc-${s.id}`}>
            <div className="row spread">
              <h3 id={`sc-${s.id}`} style={{ margin: 0 }}>{s.title}</h3>
              <StatusBadge status={s.expected} />
            </div>
            <p>{s.story}</p>
            <div className="row" style={{ marginBottom: 8 }}>
              {s.hops !== null && <Chip size="small" label={`${s.hops} hops`} />}
              {s.findings.map((f) => <Chip key={f} size="small" color="warning" label={f} />)}
              {s.signal && <Chip size="small" color="warning" label={s.signal} />}
            </div>
            <div className="row">
              <Button variant="contained" size="small" sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}
                onClick={() => nav(`/app/payments/${encodeURIComponent(s.uetr)}`)}>Look up</Button>
              {role === "analyst" && <Button variant="outlined" color="inherit" size="small" onClick={() => void screen(s.uetr)}>Screen it</Button>}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/pages/pages.test.tsx")"
cat > "frontend/src/pages/pages.test.tsx" <<'GLASSRAIL_EOF'
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../App";
import { SessionProvider, useSession } from "../session";
import { ToastProvider } from "../toast";
import type { QueueItem, Role } from "../types";
import { checkBody } from "./Ingest";
import { viewItems } from "./Queue";

function SignInAs({ role }: { role: Role }) {
  const { signIn } = useSession();
  useEffect(() => { signIn(role, 900, "tester"); }, [role, signIn]);
  return null;
}

function renderApp(path: string, role?: Role) {
  return render(
    <ToastProvider>
      <SessionProvider>
        {role && <SignInAs role={role} />}
        <MemoryRouter initialEntries={[path]}><App /></MemoryRouter>
      </SessionProvider>
    </ToastProvider>,
  );
}

describe("route guards", () => {
  it("sends a signed-out visitor from /app to the sign-in page", async () => {
    renderApp("/app");
    expect(await screen.findByRole("heading", { name: /log in to glassrail/i })).toBeInTheDocument();
  });

  it("shows the landing page with Log in and Sign up", () => {
    renderApp("/");
    expect(screen.getAllByRole("link", { name: /log in/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /sign up/i }).length).toBeGreaterThan(0);
  });

  it("shows a viewer the read-only notice and no ingest link", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ status: "ok", graph: "ok", held: 0, autoCleared: 0, released: 0, rejected: 0, pending: 0, total: 0 }), { status: 200 })));
    renderApp("/app", "viewer");
    expect(await screen.findByText(/read-only account/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /sandbox ingest/i })).toBeNull();
    vi.unstubAllGlobals();
  });

  it("keeps a viewer out of /app/ingest", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ status: "ok", graph: "ok", held: 0, autoCleared: 0, released: 0, rejected: 0, pending: 0, total: 0 }), { status: 200 })));
    renderApp("/app/ingest", "viewer");
    await waitFor(() => expect(screen.queryByRole("heading", { name: /sandbox ingest/i })).toBeNull());
    expect(await screen.findByText(/held payments/i)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("shows an analyst the ingest link", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ status: "ok", graph: "ok", held: 1, autoCleared: 0, released: 0, rejected: 0, pending: 0, total: 1 }), { status: 200 })));
    renderApp("/app", "analyst");
    expect((await screen.findAllByRole("link", { name: /sandbox ingest/i })).length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it("answers an unknown address with a not-found page", () => {
    renderApp("/nope");
    expect(screen.getByRole("heading", { name: /page not found/i })).toBeInTheDocument();
  });
});

describe("sign-in form", () => {
  it("shows the server's error and signs nobody in", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "Wrong username or password." }), { status: 401 })));
    renderApp("/signin");
    await userEvent.type(screen.getByLabelText(/username/i), "analyst");
    await userEvent.type(screen.getByLabelText(/password/i), "bad");
    await userEvent.click(screen.getByRole("button", { name: /^log in$/i }));
    expect(await screen.findByText(/wrong username or password/i)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});

describe("queue view", () => {
  const items: QueueItem[] = [
    { uetr: "aaa", amount: "100.00", currency: "USD", createdAt: "2026-11-20T10:00:00Z", explanation: "phone link" },
    { uetr: "bbb", amount: "900.00", currency: "EUR", createdAt: "2026-11-21T10:00:00Z", explanation: "address link" },
  ];
  it("filters by currency and text", () => {
    expect(viewItems(items, "EUR", "", "createdAt", "desc").map((i) => i.uetr)).toEqual(["bbb"]);
    expect(viewItems(items, "", "PHONE", "createdAt", "desc").map((i) => i.uetr)).toEqual(["aaa"]);
  });
  it("sorts by amount and by date", () => {
    expect(viewItems(items, "", "", "amount", "desc").map((i) => i.uetr)).toEqual(["bbb", "aaa"]);
    expect(viewItems(items, "", "", "createdAt", "asc").map((i) => i.uetr)).toEqual(["aaa", "bbb"]);
  });
});

describe("ingest checks", () => {
  const json = { id: "payment" as const, label: "x", max: 100, example: "" };
  it("refuses empty, invalid and oversized bodies", () => {
    expect(checkBody(json, "  ")).not.toBeNull();
    expect(checkBody(json, "{nope")).not.toBeNull();
    expect(checkBody(json, JSON.stringify({ a: "x".repeat(200) }))).not.toBeNull();
    expect(checkBody(json, '{"a":1}')).toBeNull();
  });
  it("wants XML for the XML tab", () => {
    const xml = { id: "bank-message-xml" as const, label: "x", max: 1000, example: "" };
    expect(checkBody(xml, '{"a":1}')).not.toBeNull();
    expect(checkBody(xml, "<Document/>")).toBeNull();
  });
});
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/session.tsx")"
cat > "frontend/src/session.tsx" <<'GLASSRAIL_EOF'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { setToken, setUnauthorizedHandler } from "./api/client";
import type { Role } from "./types";

interface SessionValue {
  role: Role | null;
  username: string | null;
  secondsLeft: number | null;
  notice: string | null;
  signIn: (role: Role, expiresIn: number, username: string) => void;
  signOut: (reason?: string) => void;
  clearNotice: () => void;
}

const Ctx = createContext<SessionValue | null>(null);

/** The signed-in user lives in memory only: a page reload signs you out on purpose. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<Role | null>(null);
  const [username, setUsername] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const signOut = useCallback((reason?: string) => {
    setToken(null);
    setRole(null);
    setUsername(null);
    setExpiresAt(null);
    setSecondsLeft(null);
    if (reason) setNotice(reason);
  }, []);

  const signIn = useCallback((r: Role, expiresIn: number, name: string) => {
    setRole(r);
    setUsername(name);
    setNotice(null);
    setExpiresAt(Date.now() + expiresIn * 1000);
    setSecondsLeft(expiresIn);
  }, []);

  useEffect(() => { setUnauthorizedHandler(() => signOut("Your session expired. Please sign in again.")); }, [signOut]);

  useEffect(() => {
    if (expiresAt === null) return;
    const tick = () => {
      const left = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) signOut("Your session expired. Please sign in again.");
    };
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [expiresAt, signOut]);

  const value = useMemo<SessionValue>(
    () => ({ role, username, secondsLeft, notice, signIn, signOut, clearNotice: () => setNotice(null) }),
    [role, username, secondsLeft, notice, signIn, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession must be used inside SessionProvider");
  return v;
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/styles.css")"
cat > "frontend/src/styles.css" <<'GLASSRAIL_EOF'
:root {
  --bg: #f4f5fb; --surface: #ffffff; --ink: #0f172a; --muted: #475569; --line: #e2e8f0;
  --brand: #4338ca; --brand-ink: #ffffff; --red: #b91c1c; --red-bg: #fef2f2;
  --green: #15803d; --green-bg: #f0fdf4; --orange: #c2410c; --orange-bg: #fff7ed;
  --radius: 12px; --shadow: 0 1px 2px rgba(15, 23, 42, .06), 0 4px 16px rgba(15, 23, 42, .05);
  font-family: Inter, system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--ink); background: var(--bg);
}
* { box-sizing: border-box; }
body { margin: 0; line-height: 1.5; }
h1, h2, h3 { line-height: 1.25; }

.top { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; justify-content: space-between; padding: 14px 24px; background: #111827; color: #fff; }
.top h1 { display: flex; align-items: center; gap: 10px; font-size: 1.05rem; margin: 0; letter-spacing: .01em; }
.logo { width: 14px; height: 14px; border-radius: 4px; background: linear-gradient(135deg, #818cf8, #4338ca); display: inline-block; }
.top nav { display: flex; gap: 8px; }
.banner { margin: 0; padding: 6px 16px; text-align: center; background: #fef3c7; color: #78350f; font-size: .85rem; }
main { max-width: none; margin: 0; padding: 0; }
footer { text-align: center; padding: 24px 16px; color: var(--muted); font-size: .85rem; }

.card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 18px 20px; margin: 0 0 16px; box-shadow: var(--shadow); }
.card h2, .card h3 { margin: 0 0 8px; }
.eyebrow { margin: 0 0 2px; font-size: .72rem; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }

.row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.row.spread { justify-content: space-between; }
.row input { flex: 1; min-width: 200px; }
.actions { margin: 0 0 16px; }

label { display: block; margin: 10px 0; font-weight: 600; }
input[type="text"], input[type="password"], input:not([type]) { display: block; width: 100%; margin-top: 4px; padding: 10px 12px; border: 1px solid #94a3b8; border-radius: 8px; font-size: 1rem; background: #fff; color: var(--ink); }
label.inline { display: inline-flex; align-items: center; gap: 6px; margin: 0 14px 0 0; font-weight: 500; }

button { padding: 10px 16px; border-radius: 8px; border: 0; background: var(--brand); color: var(--brand-ink); font-size: 1rem; font-weight: 600; cursor: pointer; }
button:hover:not(:disabled) { filter: brightness(1.1); }
button.secondary { background: #e2e8f0; color: var(--ink); }
button.ghost { background: transparent; color: #e5e7eb; border: 1px solid #374151; padding: 6px 12px; font-size: .9rem; }
button.danger { background: var(--red); }
button.link { background: none; color: var(--brand); padding: 0; font-weight: 600; text-decoration: underline; text-align: left; word-break: break-all; }
button:disabled { opacity: .6; cursor: wait; }
:focus-visible { outline: 3px solid #f59e0b; outline-offset: 2px; }
.skip { position: absolute; left: -999px; }
.skip:focus { left: 8px; top: 8px; background: #fff; padding: 8px; z-index: 10; border-radius: 6px; }

.login { max-width: 400px; margin: 48px auto; }
.error { color: var(--red); margin: 8px 0 0; }
.muted { color: var(--muted); }
.small { font-size: .85rem; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; word-break: break-all; }
.amount { font-size: 1.9rem; font-weight: 700; margin: 4px 0 0; }
.list { padding-left: 18px; margin: 0; }

.badge { display: inline-block; padding: 3px 12px; border-radius: 999px; font-weight: 700; font-size: .85rem; border: 1px solid transparent; }
.badge-red { background: var(--red-bg); color: var(--red); border-color: #fecaca; }
.badge-green { background: var(--green-bg); color: var(--green); border-color: #bbf7d0; }
.badge-orange { background: var(--orange-bg); color: var(--orange); border-color: #fed7aa; }
.badge-grey { background: #f1f5f9; color: var(--muted); border-color: var(--line); }

.decision { border-left: 6px solid var(--muted); }
.decision.hold { border-left-color: var(--red); background: var(--red-bg); }
.decision.clear { border-left-color: var(--green); background: var(--green-bg); }
.decision h3 { font-size: 1.35rem; }
.explain { font-size: 1.05rem; margin: 8px 0; }
.proof { margin-top: 8px; font-size: .9rem; }
.proof summary { cursor: pointer; color: var(--muted); }

.queue { list-style: none; margin: 0; padding: 0; }
.queue li { padding: 12px 0; border-top: 1px solid var(--line); }
.queue li:first-child { border-top: 0; }

.timeline { list-style: none; margin: 0; padding: 0 0 0 4px; border-left: 2px solid var(--line); margin-left: 6px; }
.timeline li { position: relative; display: flex; gap: 12px; padding: 0 0 14px 18px; }
.tl-dot { position: absolute; left: -7px; top: 6px; width: 12px; height: 12px; border-radius: 50%; background: var(--brand); border: 2px solid #fff; }
.tl-ts { font-size: .8rem; color: var(--muted); margin-right: 8px; }
.tl-source { font-size: .72rem; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--brand); }

.graph { height: 340px; border: 1px solid var(--line); border-radius: 10px; background: #fafbff; margin-bottom: 8px; }
.filters { border: 0; padding: 0; margin: 0 0 10px; }
.filters legend { font-size: .85rem; color: var(--muted); padding: 0; margin-bottom: 4px; }
.steps { margin: 8px 0 0; padding-left: 22px; }
.steps li { margin: 4px 0; }
.via { color: var(--red); font-size: .9rem; }
details summary { cursor: pointer; font-weight: 600; }
.details { margin-top: 12px; padding: 12px; background: #f1f5f9; border-radius: 10px; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 14px; margin: 8px 0 0; }
dd { margin: 0; }

@media (max-width: 640px) {
  main { padding: 12px 8px 0; }
  .top { padding: 12px 16px; }
  .card { padding: 14px 14px; }
  .graph { height: 260px; }
  .amount { font-size: 1.6rem; }
}
@media (prefers-reduced-motion: no-preference) { button { transition: filter .15s; } }
/* GlassRail v2: dashboard layout */
:root { --bg: #f0f2f5; --brand: #1a73e8; }
body { background: var(--bg); }
.h2s { font-size: 1.25rem; margin: 0 0 8px; }
.bigstat { font-size: 3.2rem; font-weight: 800; line-height: 1.1; margin: 4px 0 12px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; }
.grid.four { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
.grid .card { margin: 0; }
.card { border-radius: 16px; }
.navlink { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 12px; color: inherit; text-decoration: none; font-weight: 600; white-space: nowrap; }
.navlink:hover { background: rgba(26, 115, 232, .08); }
.navlink.active { background: #dbe8fb; color: #0b1220; }
.toplink { color: inherit; text-decoration: none; font-weight: 600; }
.toplink:hover { text-decoration: underline; }
.hide-xs { display: inline; }
@media (max-width: 640px) { .hide-xs { display: none; } .bigstat { font-size: 2.4rem; } }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }
@media print {
  nav, header, footer, .banner, button, .skip { display: none !important; }
  main { max-width: none; padding: 0; }
  .card { box-shadow: none; break-inside: avoid; }
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/theme.ts")"
cat > "frontend/src/theme.ts" <<'GLASSRAIL_EOF'
import { createTheme } from "@mui/material/styles";

// GlassRail look: soft grey page, white cards, black pill buttons, rail-blue accents.
// Layout ideas follow modern payment dashboards; the brand, colours and logo are our own.
export const INK = "#0B1220";
export const RAIL = "#1A73E8";
export const ICE = "#E8F1FC";
export const GREY = "#F0F2F5";
export const GRADIENT_INFO = "linear-gradient(195deg, #49a3f1, #1a73e8)";
export const GRADIENT_DARK = "linear-gradient(195deg, #42424a, #191919)";

export type Mode = "light" | "dark";

export function makeTheme(mode: Mode) {
  const dark = mode === "dark";
  return createTheme({
    palette: {
      mode,
      primary: { main: dark ? "#7DB3FF" : RAIL },
      error: { main: dark ? "#F87171" : "#B91C1C" },
      warning: { main: dark ? "#FBBF24" : "#B45309" },
      success: { main: dark ? "#4ADE80" : "#15803D" },
      background: { default: dark ? "#0B1220" : GREY, paper: dark ? "#111B2E" : "#FFFFFF" },
      text: { primary: dark ? "#E5EDF9" : INK, secondary: dark ? "#A8B5CB" : "#475569" },
    },
    shape: { borderRadius: 16 },
    typography: {
      fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      button: { textTransform: "none", fontWeight: 700 },
      h1: { fontWeight: 800 }, h2: { fontWeight: 800 }, h3: { fontWeight: 700 },
    },
    components: {
      MuiButton: { styleOverrides: { root: { borderRadius: 999, paddingInline: 20 } } },
      MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
      MuiCard: { defaultProps: { variant: "outlined" } },
    },
  });
}
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/toast.tsx")"
cat > "frontend/src/toast.tsx" <<'GLASSRAIL_EOF'
import Alert from "@mui/material/Alert";
import Snackbar from "@mui/material/Snackbar";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type Severity = "success" | "error" | "info" | "warning";
const Ctx = createContext<(message: string, severity?: Severity) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; severity: Severity } | null>(null);
  const push = useCallback((message: string, severity: Severity = "info") => setToast({ message, severity }), []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <Snackbar open={toast !== null} autoHideDuration={5000} onClose={() => setToast(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        {toast ? <Alert severity={toast.severity} variant="filled" onClose={() => setToast(null)}>{toast.message}</Alert> : undefined}
      </Snackbar>
    </Ctx.Provider>
  );
}

export function useToast() { return useContext(Ctx); }
GLASSRAIL_EOF

mkdir -p "$(dirname "frontend/src/types.ts")"
cat > "frontend/src/types.ts" <<'GLASSRAIL_EOF'
// Response shapes of the backend (see backend/app/api/models.py).
export type Role = "analyst" | "admin" | "viewer";

export interface LoginOut { token: string; role: Role; expiresIn: number }
export interface GraphNode { id: string; label: string; kind: string; partyId: string | null }
export interface GraphLink { source: string; target: string; type: string }
export interface PathView { hops: number; nodes: GraphNode[]; links: GraphLink[]; sanctionedName: string | null }
export interface DecisionView {
  id: string;
  outcome: "AUTO_CLEAR" | "HOLD";
  score: number;
  reasonCodes: string[];
  paths: PathView[];
  hopsToSanctioned: number | null;
  explanation: string;
  ts: string;
  hash: string;
  prevHash: string;
}
export interface TimelineEvent { ts: string; source: string; label: string; recordId: string; lowConfidence: boolean }
export interface FindingView { id: string; kind: string; detail: string; createdAt: string | null }
export interface PaymentSummary {
  uetr: string;
  amount: string | null;
  currency: string | null;
  status: string | null;
  payerName: string | null;
  payerCity: string | null;
  createdAt: string | null;
}
export interface LineageOut { payment: PaymentSummary; timeline: TimelineEvent[]; findings: FindingView[]; decision: DecisionView | null }
export interface QueueItem { uetr: string; amount: string | null; currency: string | null; createdAt: string | null; explanation: string | null }
export interface PartyView { id: string; name: string; kind: string; dobYear: number | null; country: string | null; city: string | null; trustScore: number | null; phones: string[] }

export interface StatsOut { held: number; autoCleared: number; released: number; rejected: number; pending: number; total: number }
export interface PaymentListItem { uetr: string; amount: string | null; currency: string | null; status: string | null; createdAt: string | null }
export interface PaymentList { items: PaymentListItem[]; nextOffset: number | null }
export interface HealthOut { status: string; graph: string }
export interface ChainOut { ok: boolean; checked: number; brokenAtId: string | null }
export interface IngestResult { id: string; created: boolean; duplicate: boolean }
export type IngestKind = "payment" | "ledger-entry" | "paypal-event" | "bank-message" | "bank-message-xml";
GLASSRAIL_EOF

mkdir -p "$(dirname "graph/queries/count_payments_by_status.cypher")"
cat > "graph/queries/count_payments_by_status.cypher" <<'GLASSRAIL_EOF'
// How many payments are in each status (for the dashboard cards).
MATCH (p:Payment)
RETURN p.status AS status, count(p) AS n
GLASSRAIL_EOF

mkdir -p "$(dirname "graph/queries/list_payments.cypher")"
cat > "graph/queries/list_payments.cypher" <<'GLASSRAIL_EOF'
// Newest payments first, any status. The caller passes a row limit and a skip count.
MATCH (p:Payment)
RETURN p.uetr AS uetr, p.amount AS amount, p.currency AS currency, p.status AS status,
  p.createdAt AS createdAt
ORDER BY createdAt DESC, uetr
SKIP $offset LIMIT $limit
GLASSRAIL_EOF

mkdir -p "$(dirname "graph/queries/list_payments_by_status.cypher")"
cat > "graph/queries/list_payments_by_status.cypher" <<'GLASSRAIL_EOF'
// Same as list_payments, for one status (HELD, AUTO_CLEARED, RELEASED, REJECTED, PENDING).
MATCH (p:Payment {status: $status})
RETURN p.uetr AS uetr, p.amount AS amount, p.currency AS currency, p.status AS status,
  p.createdAt AS createdAt
ORDER BY createdAt DESC, uetr
SKIP $offset LIMIT $limit
GLASSRAIL_EOF


# Old pages that the new router replaces
rm -f frontend/src/pages/Payment.tsx frontend/src/pages/Search.tsx

# Security notes (added once)
if ! grep -q "Accepted trade-offs added with the GlassRail UI" docs/security-findings.md 2>/dev/null; then
  cat >> docs/security-findings.md <<'GLASSRAIL_EOF'

## Accepted trade-offs added with the GlassRail UI

- **Sandbox ingest route for the UI** (`/api/sandbox/ingest/*` in `frontend/nginx.conf`): POST only, rate limited, bodies up to 300 KB, proxied to `/ingest/*`. The backend still decides: outside `DEMO_MODE=local` only an admin token may ingest, and the PayPal webhook keeps its signature check. `/api/ingest/*` stays blocked from outside. Accepted because the data is synthetic and the route is not usable without a valid token.
- **New read routes** `GET /stats` and `GET /payments` are open to analyst, admin and viewer (counts and masked list fields only, no personal data). Covered by `test_stats_list_detect.py` and the route auth walk.
- **New write route** `POST /payments/{uetr}/detect` is analyst only and rate limited. Findings are written once per kind (idempotent).
- **Score table in the UI** is a copy of the starting values in `scoring.py`. The server score is the one that counts; the UI says so when they differ.
- **Hash chain model** on the Integrity page is client-side and synthetic. It never reads or writes the server.
GLASSRAIL_EOF
fi

echo "Files written: 51"

if [ "${1:-}" = "--no-install" ]; then
  echo "Skipped npm steps. Next: cd frontend && npm install && npm run lint && npm test && npm run build"
  exit 0
fi

cd frontend
npm install --no-audit --no-fund
npm run lint
npm test
npm run build
cd ..

cat <<'DONE'

All frontend checks passed.

Next:
  1. Backend tests:      make test            (about 4 minutes)
  2. Try it, no backend:  cd frontend && npm run dev:mock     then open http://localhost:5173
  3. Full app:           make demo
  4. Docker + nginx:     docker compose down && docker compose up --build   then http://localhost:3000
  5. Do not commit data/graph.rl after testing Register:  git checkout data/graph.rl
  6. Commit:  git add -A && git commit -m "Add GlassRail dashboard UI, stats, payment list and detector re-run"
DONE
