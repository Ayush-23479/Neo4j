import type { Role } from "../types";

interface Props {
  role: Role;
  status: string | null;
  busy: boolean;
  onReview: (action: "release" | "reject") => void;
}

/** Only an analyst can release or reject, and only while the payment is held. */
export default function ReviewActions({ role, status, busy, onReview }: Props) {
  if (status !== "HELD") return null;
  if (role !== "analyst") return <p className="muted">Only analysts can release or reject.</p>;
  return (
    <div className="row actions" role="group" aria-label="Review this held payment">
      <button type="button" disabled={busy} onClick={() => onReview("release")}>Release</button>
      <button type="button" className="danger" disabled={busy} onClick={() => onReview("reject")}>Reject</button>
    </div>
  );
}