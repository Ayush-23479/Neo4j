import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";
import type { QueueItem } from "../types";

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
      <div className="row spread">
        <h2 id="queue-title">Review queue</h2>
        <button type="button" className="secondary" onClick={() => void load()}>Refresh</button>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {!error && items === null && <p role="status">Loading...</p>}
      {items && items.length === 0 && <p className="muted">No held payments. Search for a payment to screen it.</p>}
      {items && items.length > 0 && (
        <ul className="queue">
          {items.map((item) => (
            <li key={item.uetr}>
              <div className="row spread">
                <button type="button" className="link mono" onClick={() => onOpen(item.uetr)}>{item.uetr}</button>
                <strong>{item.amount} {item.currency}</strong>
              </div>
              {item.explanation && <p className="muted small">{item.explanation}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}