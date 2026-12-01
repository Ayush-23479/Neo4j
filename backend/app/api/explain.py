"""Task 15: the plain-English reason, built from the evidence path with a template (no AI)."""
from __future__ import annotations

import hashlib

from app.api.models import GraphLink, GraphNode, PathView
from app.screening.walk import EvidencePath

_HIDDEN_KINDS = ("Address", "Phone")  # never show the street address or the phone number


def _kind(groups: list[str]) -> str:
    for kind in ("SanctionedEntity", "Company", "Person", "Address", "Phone", "BankAccount"):
        if kind in groups:
            return kind
    return "Party" if "Party" in groups else "Other"


def path_view(path: EvidencePath) -> PathView:
    """The path as masked nodes and links. Addresses and phones lose their real text."""
    party_ids = iter(path.party_ids)
    nodes: list[GraphNode] = []
    for index, raw in enumerate(path.labels):
        kind = _kind(path.node_labels[index] if index < len(path.node_labels) else [])
        hidden = kind in _HIDDEN_KINDS
        digest = hashlib.sha256(f"{kind}|{raw}".encode()).hexdigest()[:10]
        nodes.append(
            GraphNode(
                id=f"{kind}-{digest}",
                label=kind if hidden else raw,
                kind=kind,
                partyId=None if hidden else next(party_ids, None),
            )
        )
    links = [
        GraphLink(source=nodes[i].id, target=nodes[i + 1].id, type=link_type)
        for i, link_type in enumerate(path.link_types)
        if i + 1 < len(nodes)
    ]
    return PathView(
        hops=path.hops, nodes=nodes, links=links, sanctionedName=path.sanctioned_name
    )


def _phrase(link_type: str, source: GraphNode, target: GraphNode) -> str:
    if target.kind == "Address":
        return "a registered address"
    if source.kind == "Address":
        return f"which is also the address of {target.label}"
    if target.kind == "Phone":
        return "a phone number"
    if source.kind == "Phone":
        return f"which is also used by {target.label}"
    return {
        "OWNS": f"an ownership link with {target.label}",
        "DIRECTOR_OF": f"a director link with {target.label}",
        "SENT_FUNDS_TO": f"a payment link with {target.label}",
    }.get(link_type, f"a link with {target.label}")


def explain(outcome: str, paths: list[PathView]) -> str:
    if not paths:
        label = "Auto-cleared" if outcome == "AUTO_CLEAR" else "Held"
        return f"{label}: 0 hops to a sanctioned entity within 3 links."
    path = min(paths, key=lambda p: p.hops)
    by_id = {node.id: node for node in path.nodes}
    steps = [
        _phrase(link.type, by_id[link.source], by_id[link.target]) for link in path.links
    ]
    payer = path.nodes[0].label
    target = path.nodes[-1].label
    lead = "Held" if outcome == "HOLD" else "Auto-cleared"
    plural = "hop" if path.hops == 1 else "hops"
    return f"{lead}: {payer} is {path.hops} {plural} from {target}: " + ", ".join(steps) + "."
