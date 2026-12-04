import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";
import DecisionCard from "../components/DecisionCard";
import ReviewActions from "../components/ReviewActions";
import StatusBadge from "../components/StatusBadge";
import Timeline from "../components/Timeline";
import PathGraph from "../graph/PathGraph";
import type { LineageOut, Role } from "../types";

export default function Payment({ uetr, role }: { uetr: string; role: Role }) {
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

  return (
    <div>
      <section className="card" aria-labelledby="pay-title">
        <div className="row spread">
          <h2 id="pay-title">Payment</h2>
          <StatusBadge status={payment.status} />
        </div>
        <p className="amount">{payment.amount} {payment.currency}</p>
        <p className="muted">
          From {payment.payerName ?? "unknown payer"}{payment.payerCity ? ` (${payment.payerCity})` : ""}
        </p>
        <p className="mono small muted">{payment.uetr}</p>
      </section>

      {decision ? <DecisionCard decision={decision} /> : <p className="muted">No decision yet.</p>}

      <ReviewActions role={role} status={payment.status} busy={busy} onReview={(a) => void review(a)} />
      <div aria-live="polite">{actionError && <p role="alert" className="error">{actionError}</p>}</div>

      {decision && <PathGraph path={decision.paths[0] ?? null} />}

      <section className="card" aria-labelledby="tl-title">
        <h3 id="tl-title">Timeline</h3>
        <Timeline events={timeline} />
      </section>

      <section className="card" aria-labelledby="fd-title">
        <h3 id="fd-title">Findings</h3>
        {findings.length === 0 ? <p className="muted">No findings. The records look consistent.</p> : (
          <ul className="list">{findings.map((f) => <li key={f.id}><strong>{f.kind}</strong>: {f.detail}</li>)}</ul>
        )}
      </section>
    </div>
  );
}