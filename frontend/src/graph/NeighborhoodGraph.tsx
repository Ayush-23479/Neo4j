import Button from "@mui/material/Button";
import type { Core } from "cytoscape";
import { useEffect, useMemo, useRef, useState } from "react";
import { buildExplorerElements, describeNeighborhood, visibleGraph } from "./neighborhoodElements";
import { LINK_NAMES } from "./names";
import type { SelectedNode } from "./NodeDetails";
import { EXPLORER_STYLE } from "./style";
import type { NeighborhoodOut } from "../types";

interface Props {
  data: NeighborhoodOut;
  hidden?: ReadonlySet<string>;
  only?: ReadonlySet<string>;
  layout?: "cose" | "concentric";
  height?: number;
  onSelect?: (n: SelectedNode) => void;
}

const LIST_ONLY = import.meta.env.VITE_GRAPH_VIEW === "list";

/** The connections around one party, drawn on a canvas, with the same facts as a list below it. */
export default function NeighborhoodGraph({ data, hidden = new Set(), only, layout = "cose", height = 440, onSelect }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const [failed, setFailed] = useState(false);
  const listOnly = LIST_ONLY || failed;
  const select = useRef(onSelect);
  select.current = onSelect;

  const view = useMemo(() => visibleGraph(data, hidden, only), [data, hidden, only]);
  const byId = useMemo(() => new Map(view.nodes.map((n) => [n.id, n])), [view]);

  useEffect(() => {
    if (listOnly || !box.current) return;
    let live = true;
    // Cytoscape draws on a canvas, so labels are never parsed as HTML. Loaded on demand.
    import("cytoscape")
      .then(({ default: cytoscape }) => {
        if (!live || !box.current) return;
        const { nodes, edges } = buildExplorerElements(data, hidden, only);
        const cy = cytoscape({
          container: box.current,
          elements: [...nodes, ...edges],
          style: EXPLORER_STYLE,
          minZoom: 0.3,
          wheelSensitivity: 0.3,
          maxZoom: 1.1,
          layout: layout === "concentric"
            ? { name: "concentric", animate: true, animationDuration: 500, padding: 36, minNodeSpacing: 46,
                concentric: (n) => (n.data("isRoot") ? 2 : 1), levelWidth: () => 1 }
            : { name: "cose", animate: true, animationDuration: 600, padding: 40, randomize: true,
                nodeRepulsion: () => 14000, idealEdgeLength: () => 150, nodeOverlap: 30, componentSpacing: 80 },
        });
        cyRef.current = cy;
        cy.on("tap", "node", (evt) => {
          const node = evt.target;
          const d = node.data() as { label: string; kind: string; partyId: string };
          select.current?.({ label: d.label, kind: d.kind, partyId: d.partyId || null });
          // Dim everything that is not next to the clicked item.
          cy.elements().addClass("faded");
          node.closedNeighborhood().removeClass("faded");
        });
        cy.on("tap", (evt) => { if (evt.target === cy) cy.elements().removeClass("faded"); });
      })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; cyRef.current?.destroy(); cyRef.current = null; };
  }, [data, hidden, only, layout, listOnly]);

  const zoom = (factor: number) => {
    const cy = cyRef.current;
    if (cy) cy.zoom({ level: cy.zoom() * factor, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
  };

  return (
    <div>
      {!listOnly && (
        <div style={{ position: "relative" }}>
          <div ref={box} className="graph" role="img" aria-label={describeNeighborhood(data, hidden, only)} style={{ height }} />
          <div role="group" aria-label="Graph controls" style={{ position: "absolute", right: 10, top: 10, display: "flex", gap: 6 }}>
            <Button size="small" variant="outlined" color="inherit" onClick={() => zoom(1.25)} aria-label="Zoom in" sx={{ minWidth: 34, bgcolor: "background.paper" }}>+</Button>
            <Button size="small" variant="outlined" color="inherit" onClick={() => zoom(0.8)} aria-label="Zoom out" sx={{ minWidth: 34, bgcolor: "background.paper" }}>-</Button>
            <Button size="small" variant="outlined" color="inherit" onClick={() => { cyRef.current?.elements().removeClass("faded"); cyRef.current?.fit(undefined, 36); }}
              sx={{ bgcolor: "background.paper" }}>Fit</Button>
          </div>
        </div>
      )}
      {failed && <p className="muted small">The graph could not be drawn, so the list is shown.</p>}
      <details open={listOnly} style={{ marginTop: 8 }}>
        <summary>Connections as a list (accessible version)</summary>
        <ul className="list" aria-label="Connections">
          {view.edges.map((e) => {
            const a = byId.get(e.source);
            const b = byId.get(e.target);
            if (!a || !b) return null;
            return (
              <li key={`${e.source}|${e.target}|${e.type}`}>
                {a.label} <span className="muted">({LINK_NAMES[e.type] ?? e.type})</span> {b.label}
                {e.onSanctionedPath && <strong className="via"> on a path to a sanctioned entity</strong>}
              </li>
            );
          })}
          {view.edges.length === 0 && <li className="muted">{view.nodes[0]?.label ?? "This party"} has no links.</li>}
        </ul>
      </details>
    </div>
  );
}
