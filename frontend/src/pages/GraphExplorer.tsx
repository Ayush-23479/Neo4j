import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import LinearProgress from "@mui/material/LinearProgress";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { KpiCard } from "../components/KpiCard";
import NeighborhoodGraph from "../graph/NeighborhoodGraph";
import { LINK_NAMES } from "../graph/names";
import NodeDetails, { type SelectedNode } from "../graph/NodeDetails";
import { LEGEND } from "../graph/style";
import { visibleGraph } from "../graph/neighborhoodElements";
import { LOOKUP_RE } from "../lib/format";
import { SCENARIOS } from "../lib/scenarios";
import type { NeighborhoodOut } from "../types";

const PICKS = ["HIDDEN_ADDRESS", "HIDDEN_PHONE", "FALSE_ALARM", "MULE_RING"];

function parseHops(raw: string | null): 1 | 2 | 3 {
  return raw === "1" ? 1 : raw === "2" ? 2 : 3;
}

/** Explore who is connected to whom around one party or payment. Links to a sanctioned entity are red. */
export default function GraphExplorer() {
  const [params, setParams] = useSearchParams();
  const id = params.get("id") ?? "";
  const hops = parseHops(params.get("hops"));
  const [q, setQ] = useState(id);
  const [data, setData] = useState<NeighborhoodOut | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<SelectedNode | null>(null);

  useEffect(() => {
    setQ(id);
    setSelected(null);
    setHidden(new Set());
    setError(null);
    if (!id) { setData(null); return; }
    let live = true;
    setBusy(true);
    api.neighborhood(id, hops)
      .then((d) => { if (live) setData(d); })
      .catch((e: unknown) => { if (live) { setData(null); setError(e instanceof Error ? e.message : "Could not load."); } })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [id, hops]);

  function go(nextId: string, nextHops: number = hops) {
    setParams({ id: nextId, hops: String(nextHops) });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const value = q.trim();
    if (!LOOKUP_RE.test(value)) { setError("Use letters, digits and . _ : - only (up to 128 characters)."); return; }
    go(value);
  }

  const linkTypes = useMemo(() => [...new Set((data?.edges ?? []).map((e) => e.type))], [data]);
  const view = useMemo(() => (data ? visibleGraph(data, hidden) : null), [data, hidden]);
  const sanctioned = view?.nodes.filter((n) => n.kind === "SanctionedEntity").length ?? 0;
  const red = view?.edges.filter((e) => e.onSanctionedPath).length ?? 0;

  function toggle(type: string) {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type); else next.add(type);
      return next;
    });
  }

  return (
    <div>
      <section className="card" aria-labelledby="gx-title">
        <p className="eyebrow">Graph explorer</p>
        <h2 id="gx-title" className="h2s">See how parties are connected</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Search a party id or a payment id. Owners, directors, addresses, phones and payments within a few links are
          drawn as one graph. Links on a path to a sanctioned entity are red. Addresses and phones stay hidden on purpose.
        </p>
        <form onSubmit={submit} role="search" aria-label="Explore connections">
          <div className="row">
            <TextField label="Party id or payment id" value={q} onChange={(e) => setQ(e.target.value)} size="small"
              sx={{ flex: 1, minWidth: 220 }} inputProps={{ maxLength: 128 }} required />
            <ToggleButtonGroup exclusive size="small" value={hops} aria-label="How many links away"
              onChange={(_, v: number | null) => { if (v && id) go(id, v); else if (v) setParams({ id: "", hops: String(v) }); }}>
              {[1, 2, 3].map((h) => <ToggleButton key={h} value={h} aria-label={`${h} link${h > 1 ? "s" : ""} away`}>{h} hop{h > 1 ? "s" : ""}</ToggleButton>)}
            </ToggleButtonGroup>
            <Button type="submit" variant="contained" disabled={busy}
              sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}>{busy ? "Loading..." : "Explore"}</Button>
          </div>
        </form>
        <div className="row" style={{ marginTop: 10 }} aria-label="Try an example">
          <span className="small muted">Try:</span>
          {SCENARIOS.filter((s) => PICKS.includes(s.id)).map((s) => (
            <Chip key={s.id} size="small" label={s.title} onClick={() => go(s.uetr)} />
          ))}
        </div>
        <div aria-live="polite" style={{ marginTop: 8 }}>{error && <Alert severity="error">{error}</Alert>}</div>
        {busy && <LinearProgress sx={{ mt: 1, borderRadius: 1 }} />}
      </section>

      {!data && !busy && !error && (
        <section className="card" style={{ textAlign: "center", padding: "36px 20px" }}>
          <svg width="180" height="70" viewBox="0 0 180 70" aria-hidden="true">
            <line x1="25" y1="35" x2="155" y2="35" stroke="#dc2626" strokeWidth="3" strokeDasharray="6 5" />
            <circle cx="25" cy="35" r="11" fill="#4338ca" /><circle cx="65" cy="22" r="9" fill="#64748b" />
            <circle cx="105" cy="45" r="9" fill="#0f766e" /><circle cx="155" cy="35" r="13" fill="#b91c1c" />
          </svg>
          <p className="muted" style={{ marginBottom: 0 }}>Pick an example above, or search an id, to draw its connections.</p>
        </section>
      )}

      {data && view && (
        <div className="page-fade">
          <div className="row" style={{ marginBottom: 16, alignItems: "stretch" }}>
            <KpiCard label="Items" value={view.nodes.length} />
            <KpiCard label="Links" value={view.edges.length} />
            <KpiCard label="Sanctioned entities" value={sanctioned} tone={sanctioned ? "#B91C1C" : undefined} />
            <KpiCard label="Links on a red path" value={red} tone={red ? "#B91C1C" : undefined} />
          </div>
          <section className="card" aria-labelledby="gx-graph-title">
            <h3 id="gx-graph-title">Connections within {data.hops} hop{data.hops > 1 ? "s" : ""}</h3>
            <div className="row" style={{ marginBottom: 8 }} aria-label="Legend">
              {LEGEND.map((l) => (
                <span key={l.label} className="small" style={{ display: "inline-flex", alignItems: "center", gap: 6, marginRight: 8 }}>
                  <span style={{ width: 12, height: 12, borderRadius: "50%", background: l.color, display: "inline-block" }} />{l.label}
                </span>
              ))}
              <span className="small" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 22, height: 3, background: "#dc2626", display: "inline-block" }} />Path to a sanctioned entity
              </span>
            </div>
            <fieldset className="filters">
              <legend>Show link types</legend>
              {linkTypes.map((t) => (
                <label key={t} className="inline">
                  <input type="checkbox" checked={!hidden.has(t)} onChange={() => toggle(t)} /> {LINK_NAMES[t] ?? t}
                </label>
              ))}
            </fieldset>
            <NeighborhoodGraph data={data} hidden={hidden} onSelect={setSelected} />
            {data.truncated && <p className="small muted">Showing the first 60 items. Choose fewer hops to see less.</p>}
            {selected && <NodeDetails selected={selected} />}
            <p className="small muted" style={{ marginBottom: 0 }}>Click an item to dim everything not next to it. Click the empty background to reset.</p>
          </section>
        </div>
      )}
    </div>
  );
}
