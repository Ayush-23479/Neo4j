import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Skeleton from "@mui/material/Skeleton";
import { useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { api } from "../api/client";
import Icon from "../components/Icon";
import { KpiCard, QuickTile } from "../components/KpiCard";
import { useHealth } from "../components/HealthDot";
import LookupForm from "../components/LookupForm";
import { useSession } from "../session";
import type { StatsOut } from "../types";

export default function Home() {
  const { role } = useSession();
  const [stats, setStats] = useState<StatsOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const health = useHealth();

  useEffect(() => {
    let live = true;
    api.stats().then((s) => { if (live) setStats(s); })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : "Could not load the numbers."); });
    return () => { live = false; };
  }, []);

  return (
    <div>
      <section className="card" aria-labelledby="held-title">
        <p className="eyebrow">Held payments</p>
        {error && <Alert severity="error">{error}</Alert>}
        {!error && stats === null && <Skeleton variant="text" width={120} height={64} />}
        {stats && <p id="held-title" className="bigstat">{stats.held}<span className="small muted"> waiting for review</span></p>}
        <Button component={RouterLink} to="/app/queue" variant="outlined" color="inherit">Open queue</Button>
      </section>

      <div className="row kpis" style={{ marginBottom: 16, alignItems: "stretch" }}>
        <KpiCard label="Held" value={stats?.held ?? "-"} tone="#B91C1C" to="/app/activity?status=HELD" />
        <KpiCard label="Auto-cleared" value={stats?.autoCleared ?? "-"} tone="#15803D" to="/app/activity?status=AUTO_CLEARED" />
        <KpiCard label="Released" value={stats?.released ?? "-"} to="/app/activity?status=RELEASED" />
        <KpiCard label="Rejected" value={stats?.rejected ?? "-"} to="/app/activity?status=REJECTED" />
      </div>

      <section className="card" aria-labelledby="qa-title">
        <h2 id="qa-title" className="h2s">Quick access</h2>
        <div className="row" style={{ gap: 12 }}>
          <QuickTile label="Review queue" to="/app/queue" icon={<Icon name="queue" size={24} />} />
          <QuickTile label="Activity" to="/app/activity" icon={<Icon name="activity" size={24} />} />
          <QuickTile label="Verify logs" to="/app/integrity" icon={<Icon name="shield" size={24} />} />
          <QuickTile label="Graph" to="/app/graph" icon={<Icon name="graph" size={24} />} />
          <QuickTile label="Parties" to="/app/parties" icon={<Icon name="users" size={24} />} />
          <QuickTile label="Demo scenarios" to="/app/scenarios" icon={<Icon name="flask" size={24} />} />
          {role !== "viewer" && <QuickTile label="Sandbox ingest" to="/app/ingest" icon={<Icon name="upload" size={24} />} />}
          <QuickTile label="Help" to="/app/help" icon={<Icon name="help" size={24} />} />
        </div>
      </section>

      <section className="card" aria-labelledby="look-title">
        <h2 id="look-title" className="h2s">Look up a payment</h2>
        <LookupForm />
      </section>

      <section className="card" aria-labelledby="health-title">
        <h2 id="health-title" className="h2s">System health</h2>
        <p className="muted" style={{ margin: 0 }}>
          API: <strong>{health.state === "up" ? "up" : health.state === "down" ? "not reachable" : "checking"}</strong>
          {" "}| Graph: <strong>{health.graph ?? "unknown"}</strong>. All data is synthetic. PayPal is sandbox only.
        </p>
      </section>
    </div>
  );
}
