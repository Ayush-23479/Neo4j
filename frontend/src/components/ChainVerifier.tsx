import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import { useState } from "react";
import { formatTime } from "../lib/format";
import type { ChainOut } from "../types";

interface Props { title: string; text: string; run: () => Promise<ChainOut> }

/** One verify button and its result: green when the chain is intact, red with the broken id. */
export default function ChainVerifier({ title, text, run }: Props) {
  const [result, setResult] = useState<ChainOut | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function verify() {
    setBusy(true);
    setError(null);
    try {
      setResult(await run());
      setAt(new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby={`${title}-h`}>
      <h3 id={`${title}-h`}>{title}</h3>
      <p className="muted">{text}</p>
      <Button variant="contained" color="inherit" sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}
        onClick={() => void verify()} disabled={busy}>
        {busy ? "Verifying..." : "Verify now"}
      </Button>
      <div aria-live="polite" style={{ marginTop: 12 }}>
        {error && <Alert severity="error">{error}</Alert>}
        {result && result.ok && <Alert severity="success">Chain intact. {result.checked} records checked.</Alert>}
        {result && !result.ok && <Alert severity="error">Chain broken at <code>{result.brokenAtId ?? "unknown"}</code>. {result.checked} records checked before the break.</Alert>}
        {at && <p className="small muted">Last checked {formatTime(at)}</p>}
      </div>
    </section>
  );
}
