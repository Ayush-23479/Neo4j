import Tooltip from "@mui/material/Tooltip";
import { useEffect, useState } from "react";
import { api } from "../api/client";

type State = "up" | "down" | "unknown";

/** Polls /health every 30 s, and pauses while the tab is hidden. */
export function useHealth(): { state: State; graph: string | null } {
  const [state, setState] = useState<State>("unknown");
  const [graph, setGraph] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    async function check() {
      if (document.hidden) return;
      try {
        const h = await api.health();
        if (live) { setState(h.status === "ok" ? "up" : "down"); setGraph(h.graph); }
      } catch {
        if (live) setState("down");
      }
    }
    void check();
    const id = window.setInterval(() => void check(), 30000);
    return () => { live = false; window.clearInterval(id); };
  }, []);
  return { state, graph };
}

export default function HealthDot() {
  const { state } = useHealth();
  const color = state === "up" ? "#15803D" : state === "down" ? "#B91C1C" : "#94A3B8";
  const text = state === "up" ? "Backend is up" : state === "down" ? "Backend is not reachable" : "Checking backend";
  return (
    <Tooltip title={text}>
      <span role="status" aria-label={text} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: ".85rem" }}>
        <span style={{ width: 10, height: 10, borderRadius: "50%", background: color }} />
        <span className="hide-xs">{state === "up" ? "Online" : state === "down" ? "Offline" : "..."}</span>
      </span>
    </Tooltip>
  );
}
