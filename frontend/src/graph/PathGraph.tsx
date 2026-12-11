import { useEffect, useMemo, useRef, useState } from "react";
import PathList from "../components/PathList";
import { buildElements, describePath } from "./elements";
import { LINK_NAMES } from "./names";
import { PATH_STYLE } from "./style";
import NodeDetails, { type SelectedNode } from "./NodeDetails";
import type { PathView } from "../types";

interface Props { path: PathView | null }

const LIST_ONLY = import.meta.env.VITE_GRAPH_VIEW === "list";

export default function PathGraph({ path }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<SelectedNode | null>(null);
  const [failed, setFailed] = useState(false);
  const listOnly = LIST_ONLY || failed;

  const linkTypes = useMemo(() => [...new Set((path?.links ?? []).map((l) => l.type))], [path]);

  useEffect(() => {
    if (!path || listOnly || !box.current) return;
    let live = true;
    let destroy: (() => void) | null = null;
    // Cytoscape draws on a canvas, so labels are never parsed as HTML. Loaded on demand;
    // if it cannot load or draw, the list below is shown instead.
    import("cytoscape")
      .then(({ default: cytoscape }) => {
        if (!live || !box.current) return;
        const { nodes, edges } = buildElements(path, hidden);
        const cy = cytoscape({
          container: box.current,
          elements: [...nodes, ...edges],
          style: PATH_STYLE,
          layout: { name: "preset", fit: true, padding: 40 },
        });
        cy.on("tap", "node", (evt) => {
          const d = evt.target.data() as { label: string; kind: string; partyId: string };
          setSelected({ label: d.label, kind: d.kind, partyId: d.partyId || null });
        });
        destroy = () => cy.destroy();
      })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; destroy?.(); };
  }, [path, hidden, listOnly]);

  if (!path) {
    return (
      <section className="card" aria-labelledby="graph-title">
        <h3 id="graph-title">Evidence path</h3>
        <p className="muted">No path to a sanctioned entity (0 hops), so there is nothing to draw.</p>
      </section>
    );
  }

  function toggle(type: string) {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type); else next.add(type);
      return next;
    });
  }

  return (
    <section className="card" aria-labelledby="graph-title">
      <p className="eyebrow">Why it was held</p>
      <h3 id="graph-title">Evidence path</h3>
      {!listOnly && (
        <>
          <fieldset className="filters">
            <legend>Show link types</legend>
            {linkTypes.map((t) => (
              <label key={t} className="inline">
                <input type="checkbox" checked={!hidden.has(t)} onChange={() => toggle(t)} /> {LINK_NAMES[t] ?? t}
              </label>
            ))}
          </fieldset>
          <div ref={box} className="graph" role="img" aria-label={describePath(path)} />
        </>
      )}
      {failed && <p className="muted small">The graph could not be drawn, so the list is shown.</p>}
      <details open={listOnly}>
        <summary>Path as a list (accessible version)</summary>
        <PathList path={path} onSelect={(n) => setSelected({ label: n.label, kind: n.kind, partyId: n.partyId })} />
      </details>
      {selected && <NodeDetails selected={selected} />}
    </section>
  );
}
