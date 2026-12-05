import type { TimelineEvent } from "../types";

/** Oldest first, whatever order the API sends them in. */
export function sortEvents(events: TimelineEvent[]): TimelineEvent[] {
  return [...events].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
}

export default function Timeline({ events }: { events: TimelineEvent[] }) {
  if (events.length === 0) return <p className="muted">No records yet for this payment.</p>;
  return (
    <ol className="timeline">
      {sortEvents(events).map((e) => (
        <li key={`${e.source}-${e.recordId}`}>
          <span className="tl-dot" aria-hidden="true" />
          <div>
            <span className="mono tl-ts">{e.ts}</span>
            <span className="tl-source">{e.source}</span>
            <div>{e.label}{e.lowConfidence && <span className="muted"> (low-confidence match)</span>}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}