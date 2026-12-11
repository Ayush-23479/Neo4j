import type { NeighborhoodOut } from "../types";
import { LINK_NAMES } from "./names";

export interface ExplorerElements {
  nodes: { data: { id: string; label: string; kind: string; partyId: string; hops: number; isRoot: boolean } }[];
  edges: { data: { id: string; source: string; target: string; label: string; type: string; red: boolean } }[];
}

/**
 * Hide the link types the user switched off, then keep only what can still be reached from the
 * starting party. Pure, so it can be tested without a canvas.
 */
export function visibleGraph(data: NeighborhoodOut, hidden: ReadonlySet<string> = new Set(), only?: ReadonlySet<string>) {
  const edges = data.edges.filter((e) => !hidden.has(e.type) && (!only || only.has(e.type)));
  const next = new Map<string, string[]>();
  for (const e of edges) {
    next.set(e.source, [...(next.get(e.source) ?? []), e.target]);
    next.set(e.target, [...(next.get(e.target) ?? []), e.source]);
  }
  const seen = new Set<string>([data.rootId]);
  const queue = [data.rootId];
  while (queue.length) {
    const id = queue.shift() as string;
    for (const other of next.get(id) ?? []) if (!seen.has(other)) { seen.add(other); queue.push(other); }
  }
  const root = data.rootId;
  return {
    root,
    nodes: data.nodes.filter((n) => seen.has(n.id)),
    edges: edges.filter((e) => seen.has(e.source) && seen.has(e.target)),
  };
}

export function buildExplorerElements(data: NeighborhoodOut, hidden: ReadonlySet<string> = new Set(), only?: ReadonlySet<string>): ExplorerElements {
  const v = visibleGraph(data, hidden, only);
  return {
    nodes: v.nodes.map((n) => ({
      data: { id: n.id, label: n.label, kind: n.kind, partyId: n.partyId ?? "", hops: n.hops, isRoot: n.id === v.root },
    })),
    edges: v.edges.map((e) => {
      const id = `${e.source}|${e.target}|${e.type}`;
      return { data: { id, source: e.source, target: e.target, label: LINK_NAMES[e.type] ?? e.type, type: e.type, red: e.onSanctionedPath } };
    }),
  };
}

/** One sentence for screen readers. */
export function describeNeighborhood(data: NeighborhoodOut, hidden: ReadonlySet<string> = new Set(), only?: ReadonlySet<string>): string {
  const v = visibleGraph(data, hidden, only);
  const red = v.edges.filter((e) => e.onSanctionedPath).length;
  const root = v.nodes.find((n) => n.id === v.root)?.label ?? "the party";
  return `Connections around ${root}: ${v.nodes.length} items, ${v.edges.length} links${red ? `, ${red} on a path to a sanctioned entity` : ""}`;
}
