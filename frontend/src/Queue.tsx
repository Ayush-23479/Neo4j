import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import type { QueueItem } from "./types";

export default function Queue({ onOpen }: { onOpen: (uetr: string) => void }) {
  const [items, setItems] = useState<QueueItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setItems(null);
    setError(null);
    try {
      setItems(await api.queue());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the queue.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <section className="card" aria-labelledby="queue-title">
      <div className="row">
        <h2 id="queue-title">Review queue</h2>
        <button type="button" className="secondary" onClick={() => void load()}>Refresh</button>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {!error && items === null && <p role="status">Loading...</p>}
      {items && items.length === 0 && <p>No held payments. Screen a payment to see it here.</p>}
      {items && items.length > 0 && (
        <ul className="list">
          {items.map((item) => (
            <li key={item.uetr}>
              <button type="button" className="link" onClick={() => onOpen(item.uetr)}>{item.uetr}</button>
              <span className="muted"> {item.amount} {item.currency}</span>
              {item.explanation && <p>{item.explanation}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
