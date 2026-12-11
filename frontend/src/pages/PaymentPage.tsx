import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Skeleton from "@mui/material/Skeleton";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Tooltip from "@mui/material/Tooltip";
import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import { api } from "../api/client";
import ConfirmDialog from "../components/ConfirmDialog";
import CopyButton from "../components/CopyButton";
import DecisionCard from "../components/DecisionCard";
import ChainVerifier from "../components/ChainVerifier";
import ReviewActions from "../components/ReviewActions";
import ScoreBreakdown from "../components/ScoreBreakdown";
import StatusBadge from "../components/StatusBadge";
import Timeline from "../components/Timeline";
import MuleRingGraph from "../graph/MuleRingGraph";
import PathGraph from "../graph/PathGraph";
import TrailGraph from "../graph/TrailGraph";
import { DETECTORS } from "../lib/scenarios";
import { POINTS } from "../lib/scoring";
import { formatTime, money } from "../lib/format";
import { useSession } from "../session";
import { useToast } from "../toast";
import type { FindingView, LineageOut } from "../types";

const TABS = ["Overview", "Why held", "Timeline", "Findings", "Raw ids"] as const;

export default function PaymentPage() {
  const { uetr = "" } = useParams();
  const { role } = useSession();
  const toast = useToast();
  const [tab, setTab] = useState(0);
  const [lineage, setLineage] = useState<LineageOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"release" | "reject" | null>(null);
  const [screened, setScreened] = useState(false);

  const load = useCallback(async () => {
    setLineage(null);
    setError(null);
    try { setLineage(await api.lineage(uetr)); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not load the payment."); }
  }, [uetr]);
  useEffect(() => { setTab(0); void load(); }, [load]);

  async function screen() {
    setBusy(true);
    try {
      await api.screen(uetr);
      setScreened(true);
      toast("Screened. Repeating this returns the same decision.", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Screening failed.", "error");
    } finally { setBusy(false); }
  }

  async function review(action: "release" | "reject") {
    if (!lineage) return;
    const before = lineage;
    const status = action === "release" ? "RELEASED" : "REJECTED";
    setBusy(true);
    setLineage({ ...before, payment: { ...before.payment, status } }); // optimistic
    try {
      await api.review(uetr, action);
      toast("Recorded in the audit trail.", "success");
      setLineage(await api.lineage(uetr));
    } catch (err) {
      setLineage(before); // roll back
      toast(err instanceof Error ? err.message : "The review failed.", "error");
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  async function rerun() {
    setBusy(true);
    try {
      const findings: FindingView[] = await api.detect(uetr);
      setLineage((cur) => (cur ? { ...cur, findings } : cur));
      toast(`Detectors ran. ${findings.length} finding${findings.length === 1 ? "" : "s"}.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "The detectors failed.", "error");
    } finally { setBusy(false); }
  }

  if (error) return <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => void load()}>Retry</Button>}>{error}</Alert>;
  if (!lineage) return <Skeleton variant="rounded" height={260} />;

  const { payment, timeline, findings, decision } = lineage;

  return (
    <div>
      <p><RouterLink to="/app/queue">Back to the queue</RouterLink></p>
      <section className="card" aria-labelledby="pay-title">
        <div className="row spread">
          <h2 id="pay-title" className="h2s">Payment</h2>
          <StatusBadge status={payment.status} />
        </div>
        <p className="amount">{money(payment.amount, payment.currency)}</p>
        <p className="muted" style={{ margin: "4px 0" }}>
          From {payment.payerName ?? "unknown payer"}{payment.payerCity ? ` (${payment.payerCity})` : ""} | created {formatTime(payment.createdAt)}
        </p>
        <p className="mono small muted" style={{ margin: 0 }}>{payment.uetr}<CopyButton value={payment.uetr} label="Copy UETR" /></p>
        {!decision && (
          <div style={{ marginTop: 12 }}>
            <Button variant="contained" disabled={busy} onClick={() => void screen()}
              sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}>Screen this payment</Button>
            <span className="small muted"> Screening is safe to repeat: it returns the first decision.</span>
          </div>
        )}
        {decision && screened && <Chip size="small" color="success" label="Already screened" sx={{ mt: 1 }} />}
      </section>

      <Tabs value={tab} onChange={(_, v: number) => setTab(v)} variant="scrollable" scrollButtons="auto" aria-label="Payment sections" sx={{ mb: 2 }}>
        {TABS.map((t) => <Tab key={t} label={t === "Findings" ? `Findings (${findings.length})` : t} />)}
      </Tabs>

      {tab === 0 && (
        <div>
          {decision ? <DecisionCard decision={decision} /> : <p className="muted">No decision yet.</p>}
          <ReviewActions role={role ?? "viewer"} status={payment.status} busy={busy}
            onReview={(a) => setConfirm(a)} />
          {decision && (
            <section className="card" aria-labelledby="integ-title">
              <h3 id="integ-title">Decision integrity</h3>
              <p className="mono small" style={{ margin: 0 }}>decision {decision.id}<CopyButton value={decision.id} label="Copy decision id" /></p>
              <p className="mono small" style={{ margin: 0 }}>hash {decision.hash.slice(0, 16)}...<CopyButton value={decision.hash} label="Copy hash" /></p>
              <p className="mono small" style={{ margin: 0 }}>previous {decision.prevHash.slice(0, 16)}...</p>
              <ChainVerifier title="Verify the decision log" text="Re-computes the whole chain, so one changed record shows up here." run={() => api.verify()} />
            </section>
          )}
        </div>
      )}

      {tab === 1 && (
        decision ? (
          <div>
            <DecisionCard decision={decision} />
            <section className="card" aria-labelledby="why-title">
              <h3 id="why-title">Reason codes</h3>
              <div className="row">
                {decision.reasonCodes.length === 0 && <span className="muted">None</span>}
                {decision.reasonCodes.map((c) => (
                  <Tooltip key={c} title={POINTS[c]?.label ?? c}><Chip label={`${c} (+${POINTS[c]?.points ?? 0})`} /></Tooltip>
                ))}
              </div>
              <p style={{ marginBottom: 0 }}>
                <strong>Hops to a sanctioned entity:</strong>{" "}
                {decision.hopsToSanctioned === null ? "no link within 3 hops" : decision.hopsToSanctioned}
              </p>
            </section>
            <ScoreBreakdown codes={decision.reasonCodes} score={decision.score} />
            <PathGraph path={decision.paths[0] ?? null} />
            {decision.reasonCodes.includes("MULE_RING") && <MuleRingGraph uetr={payment.uetr} />}
            <p>
              <Button component={RouterLink} to={`/app/graph?id=${encodeURIComponent(payment.uetr)}&hops=3`} variant="outlined" color="inherit">
                Explore all connections
              </Button>
            </p>
          </div>
        ) : <p className="muted">This payment has not been screened yet. Use "Screen this payment" above.</p>
      )}

      {tab === 2 && (
        <div>
        <TrailGraph timeline={timeline} findings={findings} />
        <section className="card" aria-labelledby="tl-title">
          <h3 id="tl-title">Timeline</h3>
          <Timeline events={timeline} />
        </section>
        </div>
      )}

      {tab === 3 && (
        <section className="card" aria-labelledby="fd-title">
          <div className="row spread">
            <h3 id="fd-title" style={{ margin: 0 }}>Findings</h3>
            {role === "analyst" && <Button variant="outlined" color="inherit" disabled={busy} onClick={() => void rerun()}>Re-run detectors</Button>}
          </div>
          {findings.length === 0 ? <p className="muted">No findings. The records look consistent.</p> : (
            <ul className="list" style={{ marginTop: 8 }}>{findings.map((f) => <li key={f.id}><strong>{f.kind}</strong>: {f.detail}</li>)}</ul>
          )}
          <details style={{ marginTop: 12 }}>
            <summary>What the detectors check</summary>
            <ul className="list">{DETECTORS.map((d) => <li key={d.kind}><strong>{d.kind}</strong>: {d.text}</li>)}</ul>
          </details>
        </section>
      )}

      {tab === 4 && (
        <section className="card" aria-labelledby="raw-title">
          <h3 id="raw-title">Raw ids</h3>
          <p className="muted small">Record ids from each source system. Use them to search for this payment.</p>
          <ul className="list">
            <li>UETR: <span className="mono">{payment.uetr}</span><CopyButton value={payment.uetr} /></li>
            {timeline.map((e) => <li key={`${e.source}-${e.recordId}`}>{e.source}: <span className="mono">{e.recordId}</span><CopyButton value={e.recordId} /></li>)}
          </ul>
        </section>
      )}

      <ConfirmDialog
        open={confirm !== null}
        title={confirm === "release" ? "Release this payment?" : "Reject this payment?"}
        text={`This is written to the audit trail with your name and cannot be undone. ${money(payment.amount, payment.currency)}.`}
        confirmLabel={confirm === "release" ? "Release" : "Reject"}
        danger={confirm === "reject"}
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => confirm && void review(confirm)}
      />
    </div>
  );
}
