import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import { FormEvent, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api/client";
import { LOOKUP_RE } from "../lib/format";
import type { PartyView } from "../types";

export default function Parties() {
  const { id } = useParams();
  const nav = useNavigate();
  const [q, setQ] = useState(id ?? "");
  const [party, setParty] = useState<PartyView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setParty(null);
    setError(null);
    if (!id) return;
    if (!LOOKUP_RE.test(id)) { setError("That is not a valid party id."); return; }
    let live = true;
    api.party(id).then((p) => { if (live) setParty(p); })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : "Could not load the party."); });
    return () => { live = false; };
  }, [id]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const v = q.trim();
    if (v) nav(`/app/parties/${encodeURIComponent(v)}`);
  }

  return (
    <div>
      <form className="card" onSubmit={submit} role="search" aria-label="Find a party">
        <div className="row">
          <TextField size="small" label="Party id (for example P-FA-001)" value={q} onChange={(e) => setQ(e.target.value)} sx={{ flex: 1, minWidth: 220 }} />
          <Button type="submit" variant="contained" sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}>Find</Button>
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>Profiles are masked on purpose: birth year, city and the last digits of a phone only.</p>
      </form>
      <div aria-live="polite">{error && <Alert severity="error">{error}</Alert>}</div>
      {party && (
        <section className="card" aria-labelledby="party-title">
          <p className="eyebrow">{party.kind}</p>
          <h2 id="party-title" className="h2s">{party.name}</h2>
          <dl>
            <dt>Birth year</dt><dd>{party.dobYear ?? "unknown"}</dd>
            <dt>Country</dt><dd>{party.country ?? "unknown"}</dd>
            <dt>City</dt><dd>{party.city ?? "unknown"}</dd>
            <dt>Trust score</dt><dd>{party.trustScore ?? "unknown"}</dd>
            <dt>Phones</dt><dd>{party.phones.length ? party.phones.join(", ") : "none"}</dd>
          </dl>
        </section>
      )}
    </div>
  );
}
