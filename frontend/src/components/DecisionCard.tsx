import type { DecisionView } from "../types";

export default function DecisionCard({ decision }: { decision: DecisionView }) {
  const hold = decision.outcome === "HOLD";
  return (
    <section className={`card decision ${hold ? "hold" : "clear"}`} aria-labelledby="dec-title">
      <p className="eyebrow">Decision</p>
      <h3 id="dec-title">{hold ? "Hold for human review" : "Auto-clear"}</h3>
      <p className="explain">{decision.explanation}</p>
      <p className="muted small">
        Score {decision.score}. Reason codes: {decision.reasonCodes.length ? decision.reasonCodes.join(", ") : "none"}.
        {" "}A hold is a recommendation; an analyst decides.
      </p>
      <details className="proof">
        <summary>Proof (hash chain)</summary>
        <p className="mono small">decision {decision.id}</p>
        <p className="mono small">hash {decision.hash}</p>
        <p className="mono small">previous {decision.prevHash}</p>
      </details>
    </section>
  );
}