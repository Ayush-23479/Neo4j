import Chip from "@mui/material/Chip";
import { formatTime } from "../lib/format";
import type { FindingView, TimelineEvent } from "../types";

const LANES = [
  { source: "paypal", title: "PayPal sandbox", missing: "No PayPal event" },
  { source: "bank", title: "Bank messages", missing: "No bank reply" },
  { source: "ledger", title: "Ledger entries", missing: "Nothing booked" },
] as const;

// Which lane a detector finding belongs to.
const FINDING_LANE: Record<string, string> = {
  STUCK: "bank", MISSING_LEG: "ledger", DUPLICATE: "ledger", AMOUNT_MISMATCH: "ledger",
};

function Arrow({ dashed }: { dashed: boolean }) {
  return (
    <svg width="44" height="24" viewBox="0 0 44 24" aria-hidden="true" style={{ flex: "0 0 auto", alignSelf: "center" }}>
      <path d="M2 12h34M30 6l7 6-7 6" fill="none" stroke={dashed ? "#b91c1c" : "#94a3b8"} strokeWidth="2.5"
        strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dashed ? "4 4" : undefined} />
    </svg>
  );
}

/** PayPal, then bank, then ledger, as one left-to-right trail. A lane with nothing in it is a gap. */
export default function TrailGraph({ timeline, findings }: { timeline: TimelineEvent[]; findings: FindingView[] }) {
  return (
    <section className="card" aria-labelledby="trail-title">
      <p className="eyebrow">Where the money is</p>
      <h3 id="trail-title">Money trail</h3>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "stretch" }}>
        {LANES.map((lane, i) => {
          const events = timeline.filter((e) => e.source === lane.source);
          const flagged = findings.filter((f) => FINDING_LANE[f.kind] === lane.source);
          const missing = events.length === 0;
          return (
            <div key={lane.source} style={{ display: "contents" }}>
              {i > 0 && <Arrow dashed={missing} />}
              <div
                style={{
                  flex: "1 1 190px", minWidth: 170, padding: 12, borderRadius: 14,
                  border: `2px ${missing ? "dashed #94a3b8" : "solid #cbd5e1"}`,
                  background: missing ? "transparent" : "rgba(26,115,232,.06)",
                }}
              >
                <strong>{lane.title}</strong>
                {missing ? (
                  <p className="muted small" style={{ margin: "6px 0 0" }}>missing: {lane.missing}</p>
                ) : (
                  <ul className="list" style={{ margin: "6px 0 0", paddingLeft: 16 }}>
                    {events.map((e) => (
                      <li key={e.recordId} className="small">
                        {e.label}
                        <span className="muted"> {formatTime(e.ts)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {flagged.length > 0 && (
                  <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {flagged.map((f) => <Chip key={f.id} size="small" color="warning" label={f.kind} />)}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
