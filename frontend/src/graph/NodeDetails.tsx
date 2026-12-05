import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { PartyView } from "../types";

export interface SelectedNode { label: string; kind: string; partyId: string | null }

export default function NodeDetails({ selected }: { selected: SelectedNode }) {
  const [party, setParty] = useState<PartyView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setParty(null);
    setError(null);
    if (!selected.partyId) return;
    let live = true;
    api.party(selected.partyId)
      .then((p) => { if (live) setParty(p); })
      .catch((err: unknown) => { if (live) setError(err instanceof Error ? err.message : "Could not load."); });
    return () => { live = false; };
  }, [selected]);

  return (
    <div className="details" role="region" aria-live="polite" aria-label="Selected node">
      <strong>{selected.label}</strong> <span className="muted">({selected.kind})</span>
      {selected.partyId && !party && !error && <p>Loading...</p>}
      {error && <p role="alert" className="error">{error}</p>}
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
  );
}