import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import TextField from "@mui/material/TextField";
import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { LOOKUP_RE, shortId } from "../lib/format";

const recent: { id: string; uetr: string }[] = []; // in memory only, gone on reload

/** Find a payment by UETR, end-to-end id, or a PayPal, bank or ledger record id. */
export default function LookupForm() {
  const nav = useNavigate();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!LOOKUP_RE.test(q)) {
      setError("Use letters, digits and . _ : - only (up to 128 characters).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { uetr } = await api.lookup(q);
      if (!recent.some((r) => r.uetr === uetr)) recent.unshift({ id: q, uetr });
      recent.splice(5);
      nav(`/app/payments/${encodeURIComponent(uetr)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} role="search" aria-label="Look up a payment">
      <div className="row">
        <TextField label="PayPal id, bank reference or UETR" value={query} onChange={(e) => setQuery(e.target.value)}
          size="small" sx={{ flex: 1, minWidth: 220 }} inputProps={{ maxLength: 128 }} required />
        <Button type="submit" variant="contained" disabled={busy} sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}>
          {busy ? "Searching..." : "Go"}
        </Button>
      </div>
      <div aria-live="polite" style={{ marginTop: 8 }}>{error && <Alert severity="error">{error}</Alert>}</div>
      {recent.length > 0 && (
        <div className="row" style={{ marginTop: 8 }} aria-label="Recent searches">
          {recent.map((r) => (
            <Chip key={r.uetr} size="small" label={shortId(r.id)} onClick={() => nav(`/app/payments/${encodeURIComponent(r.uetr)}`)} />
          ))}
        </div>
      )}
    </form>
  );
}
