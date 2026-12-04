import { FormEvent, useState } from "react";
import { api } from "../api/client";

export default function Search({ onFound }: { onFound: (uetr: string) => void }) {
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { uetr } = await api.lookup(query.trim());
      onFound(uetr);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card search" onSubmit={submit} role="search">
      <label htmlFor="q">Find a payment by PayPal id, bank reference or UETR</label>
      <div className="row">
        <input id="q" value={query} onChange={(e) => setQuery(e.target.value)} required maxLength={128} />
        <button type="submit" disabled={busy}>{busy ? "Searching..." : "Search"}</button>
      </div>
      <div aria-live="polite">{error && <p role="alert" className="error">{error}</p>}</div>
    </form>
  );
}