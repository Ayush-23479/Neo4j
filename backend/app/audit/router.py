from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.models import ChainOut
from app.audit.chain import verify_audit_chain
from app.auth import User, require_roles
from app.deps import get_graph
from app.graph.client import GraphClient

router = APIRouter(prefix="/audit", tags=["audit"])

Graph = Annotated[GraphClient, Depends(get_graph)]
AnyRole = Annotated[User, Depends(require_roles("analyst", "admin", "viewer"))]


@router.get("/verify", response_model=ChainOut)
async def verify(_: AnyRole, graph: Graph) -> ChainOut:
    """Check the hash chain of release and reject events."""
    report = await verify_audit_chain(graph)
    return ChainOut(ok=report.ok, checked=report.checked, brokenAtId=report.brokenAtId)