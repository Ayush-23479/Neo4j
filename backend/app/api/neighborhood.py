"""Graph explorer: the masked neighbourhood of one party (nodes and links within 1 to 3 hops)."""
from __future__ import annotations

import hashlib
from typing import Any

from app.api.models import NeighborEdge, NeighborhoodOut, NeighborNode
from app.errors import ApiError
from app.graph.client import GraphClient

MAX_NODES = 60
MAX_HOPS = 3
# Fixed query names, one per depth. The name never comes from the request.
_QUERIES = {1: "neighborhood_1", 2: "neighborhood_2", 3: "neighborhood_3"}
_HIDDEN = ("Address", "Phone")  # never show the street address or the phone number


def _kind(groups: list[str]) -> str:
    for kind in ("SanctionedEntity", "Company", "Person", "Address", "Phone", "BankAccount"):
        if kind in groups:
            return kind
    return "Party" if "Party" in groups else "Other"


def _node_id(kind: str, key: Any) -> str:
    return f"{kind}-{hashlib.sha256(f'{kind}|{key}'.encode()).hexdigest()[:10]}"


def build_neighborhood(
    root_id: str,
    hops: int,
    rows: list[dict[str, Any]],
    root_name: str | None = None,
    root_kind: str = "Person",
) -> NeighborhoodOut:
    """Turn path rows into masked nodes and links. Nearest first, at most MAX_NODES nodes.

    `rootId` in the answer is the masked id of the starting node, the same kind of id as every
    other node. A party with no links still comes back as one node.
    """
    nodes: dict[str, NeighborNode] = {}
    edges: dict[tuple[str, str, str], NeighborEdge] = {}
    sanctioned: set[tuple[str, str, str]] = set()
    truncated = False
    for row in rows:
        ids: list[str] = []
        kinds: list[str] = []
        ok = True
        for i, groups in enumerate(row["nodeLabels"]):
            kind = _kind(groups)
            key = row["keys"][i]
            if key is None:
                ok = False
                break
            node_id = _node_id(kind, key)
            if node_id not in nodes:
                if len(nodes) >= MAX_NODES:
                    truncated = True
                    ok = False
                    break
                hidden = kind in _HIDDEN
                label = kind if hidden else (row["names"][i] or str(key))
                nodes[node_id] = NeighborNode(
                    id=node_id,
                    label=label,
                    kind=kind,
                    partyId=str(key) if kind in ("Person", "Company") else None,
                    hops=i,
                )
            ids.append(node_id)
            kinds.append(kind)
        if not ok:
            continue
        keys: list[tuple[str, str, str]] = []
        for i, link_type in enumerate(row["linkTypes"]):
            a, b = ids[i], ids[i + 1]
            edge_key = (min(a, b), max(a, b), link_type)
            keys.append(edge_key)
            edges.setdefault(edge_key, NeighborEdge(source=a, target=b, type=link_type))
        if "SanctionedEntity" in kinds[1:]:
            sanctioned.update(keys)
    for edge_key in sanctioned:
        edges[edge_key].onSanctionedPath = True
    root = next((n for n in nodes.values() if n.hops == 0), None)
    if root is None:
        root = NeighborNode(
            id=_node_id(root_kind, root_id), label=root_name or root_id, kind=root_kind,
            partyId=root_id, hops=0,
        )
        nodes[root.id] = root
    return NeighborhoodOut(
        rootId=root.id, hops=hops, nodes=list(nodes.values()), edges=list(edges.values()),
        truncated=truncated,
    )


async def neighborhood(
    graph: GraphClient, ident: str, hops: int, side: str = "payer"
) -> NeighborhoodOut:
    """Find the party (a party id, or the payer or payee of a payment id) and its neighbourhood."""
    query = _QUERIES.get(hops)
    if query is None:
        raise ApiError(422, "bad_hops", "hops must be 1, 2 or 3.")
    party_id = ident
    pay = await graph.run_named("get_payment_fields", {"uetr": ident})
    column = "payeeId" if side == "payee" else "payerId"
    if pay and pay[0].get(column):
        party_id = pay[0][column]
    known = await graph.run_named("get_party_profile", {"partyId": party_id})
    if not known:
        raise ApiError(404, "party_not_found", "No such party or payment.")
    rows = await graph.run_named(query, {"partyId": party_id}, limit=400)
    name = known[0].get("name")
    kind = "Company" if "company" in str(known[0].get("kind") or "").lower() else "Person"
    return build_neighborhood(party_id, hops, rows, name, kind)
