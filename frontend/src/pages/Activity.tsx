import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Skeleton from "@mui/material/Skeleton";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import StatusBadge from "../components/StatusBadge";
import { formatTime, shortId } from "../lib/format";
import type { PaymentListItem } from "../types";

const STATUSES = ["HELD", "AUTO_CLEARED", "RELEASED", "REJECTED", "PENDING"];
const PAGE = 20;

export default function Activity() {
  const [params, setParams] = useSearchParams();
  const status = STATUSES.includes(params.get("status") ?? "") ? (params.get("status") as string) : "";
  const [items, setItems] = useState<PaymentListItem[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (offset: number) => {
    setBusy(true);
    setError(null);
    try {
      const page = await api.payments({ status: status || undefined, limit: PAGE, offset });
      setItems((cur) => (offset === 0 || !cur ? page.items : [...cur, ...page.items]));
      setNext(page.nextOffset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load payments.");
    } finally {
      setBusy(false);
    }
  }, [status]);

  useEffect(() => { setItems(null); void load(0); }, [load]);

  return (
    <section className="card" aria-labelledby="act-title">
      <div className="row spread">
        <h2 id="act-title" className="h2s">Recent payments</h2>
        <TextField size="small" select label="Status" value={status} sx={{ minWidth: 170 }}
          onChange={(e) => setParams(e.target.value ? { status: e.target.value } : {})}>
          <MenuItem value="">All statuses</MenuItem>
          {STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
        </TextField>
      </div>
      {error && <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => void load(0)}>Retry</Button>}>{error}</Alert>}
      {items === null && !error && <Skeleton variant="rounded" height={160} sx={{ mt: 2 }} />}
      {items && items.length === 0 && <p className="muted">No payments with this status.</p>}
      {items && items.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <Table size="small" aria-label="Payments, newest first">
            <TableHead><TableRow><TableCell>Payment</TableCell><TableCell>Amount</TableCell><TableCell>Created</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
            <TableBody>
              {items.map((p) => (
                <TableRow key={p.uetr} hover>
                  <TableCell><RouterLink className="mono" to={`/app/payments/${encodeURIComponent(p.uetr)}`}>{shortId(p.uetr)}</RouterLink></TableCell>
                  <TableCell>{p.amount} {p.currency}</TableCell>
                  <TableCell>{formatTime(p.createdAt)}</TableCell>
                  <TableCell><StatusBadge status={p.status} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {next !== null && <Button sx={{ mt: 2 }} variant="outlined" color="inherit" disabled={busy} onClick={() => void load(next)}>{busy ? "Loading..." : "Load more"}</Button>}
    </section>
  );
}
