import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { api } from "./api";
const GraphView = lazy(() => import("./GraphView"));
import type { DecisionView, LineageOut, Role } from "./types";

export default function PaymentPage({ uetr, role }: { uetr: string; role: Role }) {
  const [lineage, setLineage] = useState<LineageOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLineage(null);
    setError(null);
    try {
      await api.screen(uetr); // screening twice returns the first decision
      setLineage(await api.lineage(uetr));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the payment.");
    }
  }, [uetr]);

  useEffect(() => { void load(); }, [load]);

  async function review(action: "release" | "reject") {
    setBusy(true);
    setActionError(null);
    try {
      await api.review(uetr, action);
      setLineage(await api.lineage(uetr));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "The review failed.");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p role="alert" className="error">{error}</p>;
  if (!lineage) return <p role="status">Loading payment...</p>;

  const { payment, timeline, findings, decision } = lineage;
  const canReview = role === "analyst" && payment.status === "HELD";

  return (
    <div>
      <section className="card" aria-labelledby="pay-title">
        <h2 id="pay-title">Payment</h2>
        <p className="mono">{payment.uetr}</p>
        <p>
          {payment.amount} {payment.currency} from {payment.payerName ?? "unknown payer"}
          {payment.payerCity ? ` (${payment.payerCity})` : ""}
        </p>
        <p>Status: <span className={`badge ${payment.status ?? ""}`}>{statusText(payment.status)}</span></p>
      </section>

      {decision ? <DecisionCard decision={decision} /> : <p>No decision yet.</p>}

      {canReview && (
        <div className="row" role="group" aria-label="Review this held payment">
          <button type="button" disabled={busy} onClick={() => void review("release")}>Release</button>
          <button type="button" className="danger" disabled={busy} onClick={() => void review("reject")}>Reject</button>
        </div>
      )}
      {role === "admin" && payment.status === "HELD" && <p className="muted">Only analysts can release or reject.</p>}
      {actionError && <p role="alert" className="error">{actionError}</p>}

      <section className="card" aria-labelledby="tl-title">
        <h3 id="tl-title">Timeline</h3>
        {timeline.length === 0 ? <p>No records yet for this payment.</p> : (
          <ol className="timeline">
            {timeline.map((e) => (
              <li key={`${e.source}-${e.recordId}`}>
                <span className="mono">{e.ts}</span> {e.label}
                {e.lowConfidence && <span className="muted"> (low-confidence match)</span>}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="card" aria-labelledby="fd-title">
        <h3 id="fd-title">Findings</h3>
        {findings.length === 0 ? <p>No findings. The records look consistent.</p> : (
          <ul className="list">{findings.map((f) => <li key={f.id}><strong>{f.kind}</strong>: {f.detail}</li>)}</ul>
        )}
      </section>

      {decision && decision.paths.length > 0 && (
        <Suspense fallback={<p role="status">Loading graph...</p>}>
          <GraphView paths={decision.paths} />
        </Suspense>
      )}
      {decision && decision.paths.length === 0 && (
        <p className="muted">0 hops to a sanctioned entity, so there is no path to draw.</p>
      )}
    </div>
  );
}

function statusText(status: string | null): string {
  switch (status) {
    case "AUTO_CLEARED": return "Auto-cleared";
    case "HELD": return "Held";
    case "RELEASED": return "Released";
    case "REJECTED": return "Rejected";
    default: return status ?? "Unknown";
  }
}

function DecisionCard({ decision }: { decision: DecisionView }) {
  const hold = decision.outcome === "HOLD";
  return (
    <section className={`card decision ${hold ? "hold" : "clear"}`} aria-labelledby="dec-title">
      <h3 id="dec-title">{hold ? "HOLD FOR HUMAN REVIEW" : "AUTO-CLEAR"}</h3>
      <p>{decision.explanation}</p>
      <p className="muted">
        Score {decision.score}. Reason codes: {decision.reasonCodes.length ? decision.reasonCodes.join(", ") : "none"}.
        {" "}A hold is a recommendation; an analyst decides.
      </p>
    </section>
  );
}

