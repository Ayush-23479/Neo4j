import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Skeleton from "@mui/material/Skeleton";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TableSortLabel from "@mui/material/TableSortLabel";
import TextField from "@mui/material/TextField";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import CopyButton from "../components/CopyButton";
import StatusBadge from "../components/StatusBadge";
import { formatTime, shortId } from "../lib/format";
import type { QueueItem } from "../types";

type SortKey = "createdAt" | "amount";

/** Pure helper (tested): filter by currency and text, then sort. */
export function viewItems(items: QueueItem[], currency: string, text: string, key: SortKey, dir: "asc" | "desc"): QueueItem[] {
  const t = text.trim().toLowerCase();
  const rows = items.filter((i) =>
    (!currency || i.currency === currency) &&
    (!t || i.uetr.toLowerCase().includes(t) || (i.explanation ?? "").toLowerCase().includes(t)));
  const val = (i: QueueItem) => (key === "amount" ? Number(i.amount ?? 0) : Date.parse(i.createdAt ?? "") || 0);
  return rows.sort((a, b) => (dir === "asc" ? val(a) - val(b) : val(b) - val(a)));
}

export default function Queue() {
  const nav = useNavigate();
  const [items, setItems] = useState<QueueItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currency, setCurrency] = useState("");
  const [text, setText] = useState("");
  const [key, setKey] = useState<SortKey>("createdAt");
  const [dir, setDir] = useState<"asc" | "desc">("desc");

  const load = useCallback(async () => {
    setItems(null);
    setError(null);
    try { setItems(await api.queue()); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not load the queue."); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const currencies = useMemo(() => [...new Set((items ?? []).map((i) => i.currency).filter(Boolean))] as string[], [items]);
  const rows = useMemo(() => (items ? viewItems(items, currency, text, key, dir) : []), [items, currency, text, key, dir]);

  function sortBy(k: SortKey) {
    if (k === key) setDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setKey(k); setDir("desc"); }
  }

  return (
    <section className="card" aria-labelledby="queue-title">
      <div className="row spread">
        <h2 id="queue-title" className="h2s">Held payments</h2>
        <Button variant="outlined" color="inherit" onClick={() => void load()}>Refresh</Button>
      </div>
      <div className="row" style={{ margin: "12px 0" }}>
        <TextField size="small" label="Filter by id or explanation" value={text} onChange={(e) => setText(e.target.value)} sx={{ minWidth: 240 }} />
        <TextField size="small" select label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)} sx={{ minWidth: 130 }}>
          <MenuItem value="">All</MenuItem>
          {currencies.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
        </TextField>
      </div>
      {error && <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => void load()}>Retry</Button>}>{error}</Alert>}
      {!error && items === null && <Skeleton variant="rounded" height={120} />}
      {items && items.length === 0 && <p className="muted">No held payments. Open a demo scenario to screen one.{" "}<RouterLink to="/app/scenarios">Demo scenarios</RouterLink></p>}
      {items && items.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <Table size="small" aria-label="Held payments">
            <TableHead>
              <TableRow>
                <TableCell>Payment</TableCell>
                <TableCell sortDirection={key === "amount" ? dir : false}>
                  <TableSortLabel active={key === "amount"} direction={dir} onClick={() => sortBy("amount")}>Amount</TableSortLabel>
                </TableCell>
                <TableCell sortDirection={key === "createdAt" ? dir : false}>
                  <TableSortLabel active={key === "createdAt"} direction={dir} onClick={() => sortBy("createdAt")}>Created</TableSortLabel>
                </TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Why</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((i) => (
                <TableRow key={i.uetr} hover tabIndex={0} sx={{ cursor: "pointer" }}
                  onClick={() => nav(`/app/payments/${encodeURIComponent(i.uetr)}`)}
                  onKeyDown={(e) => { if (e.key === "Enter") nav(`/app/payments/${encodeURIComponent(i.uetr)}`); }}>
                  <TableCell>
                    <RouterLink to={`/app/payments/${encodeURIComponent(i.uetr)}`} className="mono" onClick={(e) => e.stopPropagation()}>{shortId(i.uetr)}</RouterLink>
                    <span onClick={(e) => e.stopPropagation()}><CopyButton value={i.uetr} label="Copy UETR" /></span>
                  </TableCell>
                  <TableCell><strong>{i.amount} {i.currency}</strong></TableCell>
                  <TableCell>{formatTime(i.createdAt)}</TableCell>
                  <TableCell><StatusBadge status="HELD" /></TableCell>
                  <TableCell sx={{ maxWidth: 360 }}><span className="small muted">{i.explanation}</span></TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && <TableRow><TableCell colSpan={5}>No payments match the filters.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
