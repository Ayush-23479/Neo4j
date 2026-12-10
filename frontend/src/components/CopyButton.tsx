import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import { useState } from "react";
import Icon from "./Icon";

export default function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      window.setTimeout(() => setDone(false), 1500);
    } catch { /* clipboard not available: nothing to do */ }
  }
  return (
    <Tooltip title={done ? "Copied" : label}>
      <IconButton size="small" onClick={() => void copy()} aria-label={`${label}: ${value}`}>
        <Icon name={done ? "check" : "copy"} size={16} />
      </IconButton>
    </Tooltip>
  );
}
