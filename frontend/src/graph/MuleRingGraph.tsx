import Chip from "@mui/material/Chip";
import Skeleton from "@mui/material/Skeleton";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import NeighborhoodGraph from "./NeighborhoodGraph";
import type { NeighborhoodOut } from "../types";

const ONLY = new Set(["SENT_FUNDS_TO"]);

/** The receiver in the middle and the different senders paying it (the mule-ring signal). */
export default function MuleRingGraph({ uetr }: { uetr: string }) {
  const [data, setData] = useState<NeighborhoodOut | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    api.neighborhood(uetr, 1, "payee")
      .then((d) => { if (live) setData(d); })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : "Could not load."); });
    return () => { live = false; };
  }, [uetr]);

  const senders = useMemo(() => (data ? data.edges.filter((e) => e.type === "SENT_FUNDS_TO").length : 0), [data]);

  return (
    <section className="card" aria-labelledby="mule-title">
      <p className="eyebrow">Mule-ring signal</p>
      <h3 id="mule-title">Senders paying the same receiver</h3>
      {error && <p role="alert" className="error">{error}</p>}
      {!data && !error && <Skeleton variant="rounded" height={220} />}
      {data && (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            Many different senders paying one receiver in a short time can point to a mule account.
            This adds points to the score but does not hold a payment by itself.{" "}
            <Chip size="small" color="warning" label={`${senders} senders`} />
          </p>
          <NeighborhoodGraph data={data} only={ONLY} layout="concentric" height={300} />
        </>
      )}
    </section>
  );
}
