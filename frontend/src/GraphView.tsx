import cytoscape from "cytoscape";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import type { PartyView, PathView } from "./types";

const LINK_NAMES: Record<string, string> = {
  OWNS: "Ownership",
  DIRECTOR_OF: "Director",
  REGISTERED_AT: "Address",
  SHARES_PHONE: "Phone",
  SENT_FUNDS_TO: "Payments",
};

interface Selected { label: string; kind: string; partyId: string | null }

export default function GraphView({ paths }: { paths: PathView[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Selected | null>(null);
  const [party, setParty] = useState<PartyView | null>(null);
  const [partyError, setPartyError] = useState<string | null>(null);

  const linkTypes = useMemo(() => [...new Set(paths.flatMap((p) => p.links.map((l) => l.type)))], [paths]);

  // Cytoscape draws on a canvas, so labels are never parsed as HTML.
  useEffect(() => {
    if (!box.current) return;
    const nodes = new Map<string, { label: string; kind: string; partyId: string | null }>();
    const edges = new Map<string, { source: string; target: string; type: string }>();
    for (const path of paths) {
      for (const n of path.nodes) nodes.set(n.id, n);
      for (const l of path.links) {
        if (!hidden.has(l.type)) edges.set(`${l.source}|${l.target}|${l.type}`, l);
      }
    }
    const cy = cytoscape({
      container: box.current,
      elements: [
        ...[...nodes.entries()].map(([id, n]) => ({ data: { id, label: n.label, kind: n.kind, partyId: n.partyId ?? "" } })),
        ...[...edges.entries()].map(([id, e]) => ({ data: { id, source: e.source, target: e.target, label: LINK_NAMES[e.type] ?? e.type } })),
      ],
      style: [
        { selector: "node", style: { label: "data(label)", "font-size": 11, "text-wrap": "wrap", "text-max-width": "90px", "background-color": "#64748b", color: "#0f172a", "text-valign": "bottom", "text-margin-y": 4 } },
        { selector: 'node[kind = "SanctionedEntity"]', style: { "background-color": "#b91c1c" } },
        { selector: 'node[kind = "Person"]', style: { "background-color": "#2563eb" } },
        { selector: "edge", style: { width: 3, "line-color": "#dc2626", "curve-style": "bezier", label: "data(label)", "font-size": 9, color: "#7f1d1d" } },
        { selector: ":selected", style: { "border-width": 3, "border-color": "#111827" } },
      ],
      layout: { name: "breadthfirst", directed: false, padding: 20, spacingFactor: 1.2 },
      userZoomingEnabled: true,
    });
    cy.on("tap", "node", (evt) => {
      const d = evt.target.data() as { label: string; kind: string; partyId: string };
      setSelected({ label: d.label, kind: d.kind, partyId: d.partyId || null });
    });
    return () => cy.destroy();
  }, [paths, hidden]);

  useEffect(() => {
    setParty(null);
    setPartyError(null);
    if (!selected?.partyId) return;
    let live = true;
    api.party(selected.partyId)
      .then((p) => { if (live) setParty(p); })
      .catch((err: unknown) => { if (live) setPartyError(err instanceof Error ? err.message : "Could not load."); });
    return () => { live = false; };
  }, [selected]);

  function toggle(type: string) {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type); else next.add(type);
      return next;
    });
  }

  return (
    <section className="card" aria-labelledby="graph-title">
      <h3 id="graph-title">Evidence path</h3>
      <fieldset className="filters">
        <legend>Show link types</legend>
        {linkTypes.map((t) => (
          <label key={t} className="inline">
            <input type="checkbox" checked={!hidden.has(t)} onChange={() => toggle(t)} /> {LINK_NAMES[t] ?? t}
          </label>
        ))}
      </fieldset>
      <div ref={box} className="graph" role="img" aria-label="Graph of the evidence path from the payer to a sanctioned entity" />
      <details open>
        <summary>Path as a list</summary>
        {paths.map((p, i) => (
          <ol key={i} className="steps">
            {p.nodes.map((n, j) => (
              <li key={`${n.id}-${j}`}>
                <button type="button" className="link" onClick={() => setSelected({ label: n.label, kind: n.kind, partyId: n.partyId })}>
                  {n.label}
                </button>
                <span className="muted"> ({n.kind}){j < p.links.length ? ` via ${LINK_NAMES[p.links[j].type] ?? p.links[j].type}` : ""}</span>
              </li>
            ))}
          </ol>
        ))}
      </details>
      {selected && (
        <div className="details" role="region" aria-live="polite" aria-label="Selected node">
          <strong>{selected.label}</strong> <span className="muted">({selected.kind})</span>
          {selected.partyId && !party && !partyError && <p>Loading...</p>}
          {partyError && <p role="alert" className="error">{partyError}</p>}
          {party && (
            <dl>
              <dt>Birth year</dt><dd>{party.dobYear ?? "unknown"}</dd>
              <dt>Country</dt><dd>{party.country ?? "unknown"}</dd>
              <dt>City</dt><dd>{party.city ?? "unknown"}</dd>
              <dt>Trust score</dt><dd>{party.trustScore ?? "unknown"}</dd>
              <dt>Phones</dt><dd>{party.phones.length ? party.phones.join(", ") : "none"}</dd>
            </dl>
          )}
          {!selected.partyId && <p className="muted">Address and phone details are hidden on purpose.</p>}
        </div>
      )}
    </section>
  );
}
