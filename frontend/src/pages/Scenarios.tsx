import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useToast } from "../toast";
import StatusBadge from "../components/StatusBadge";
import { SCENARIOS } from "../lib/scenarios";
import { useSession } from "../session";

export default function Scenarios() {
  const nav = useNavigate();
  const toast = useToast();
  const { role } = useSession();

  async function screen(uetr: string) {
    try {
      await api.screen(uetr);
      toast("Screened. The decision was written to the decision log.", "success");
      nav(`/app/payments/${encodeURIComponent(uetr)}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Screening failed.", "error");
    }
  }

  return (
    <div>
      <p className="muted">Planted cases from the synthetic data set. Each one shows a different thing the system can explain.</p>
      <div className="grid">
        {SCENARIOS.map((s) => (
          <section key={s.id} className="card" aria-labelledby={`sc-${s.id}`}>
            <div className="row spread">
              <h3 id={`sc-${s.id}`} style={{ margin: 0 }}>{s.title}</h3>
              <StatusBadge status={s.expected} />
            </div>
            <p>{s.story}</p>
            <div className="row" style={{ marginBottom: 8 }}>
              {s.hops !== null && <Chip size="small" label={`${s.hops} hops`} />}
              {s.findings.map((f) => <Chip key={f} size="small" color="warning" label={f} />)}
              {s.signal && <Chip size="small" color="warning" label={s.signal} />}
            </div>
            <div className="row">
              <Button variant="contained" size="small" sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}
                onClick={() => nav(`/app/payments/${encodeURIComponent(s.uetr)}`)}>Look up</Button>
              {role === "analyst" && <Button variant="outlined" color="inherit" size="small" onClick={() => void screen(s.uetr)}>Screen it</Button>}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
