import type { PathView } from "../types";
import { LINK_NAMES } from "./names";

export interface GraphElements {
  nodes: { data: { id: string; label: string; kind: string; partyId: string }; position: { x: number; y: number } }[];
  edges: { data: { id: string; source: string; target: string; label: string; type: string } }[];
}

/** Turn one evidence path into Cytoscape elements. Pure, so it can be tested without a canvas. */
export function buildElements(path: PathView, hidden: ReadonlySet<string> = new Set()): GraphElements {
  const nodes = new Map<string, GraphElements["nodes"][number]>();
  // A path is a chain, so the nodes go left to right in path order, slightly staggered
  // so that the link labels do not sit on top of the node labels.
  path.nodes.forEach((n, i) => {
    nodes.set(n.id, {
      data: { id: n.id, label: n.label, kind: n.kind, partyId: n.partyId ?? "" },
      position: { x: i * 170, y: i % 2 === 0 ? 0 : 60 },
    });
  });
  const edges = new Map<string, GraphElements["edges"][number]>();
  for (const l of path.links) {
    if (hidden.has(l.type)) continue;
    const id = `${l.source}|${l.target}|${l.type}`;
    edges.set(id, { data: { id, source: l.source, target: l.target, label: LINK_NAMES[l.type] ?? l.type, type: l.type } });
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}

/** One sentence for screen readers. */
export function describePath(path: PathView): string {
  const first = path.nodes[0]?.label ?? "the payee";
  const last = path.nodes[path.nodes.length - 1]?.label ?? "a sanctioned entity";
  return `Evidence path of ${path.hops} ${path.hops === 1 ? "hop" : "hops"} from ${first} to ${last}`;
}