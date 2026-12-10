import Box from "@mui/material/Box";
import { Link as RouterLink } from "react-router-dom";

/** Our own mark: two rails and a glass lens in the middle. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="9" fill="#0B1220" />
      <path d="M5 11h22M5 21h22" stroke="#7DB3FF" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="16" cy="16" r="5.2" fill="#1A73E8" stroke="#fff" strokeWidth="1.8" />
    </svg>
  );
}

export default function Logo({ to = "/", light = false }: { to?: string; light?: boolean }) {
  return (
    <Box component={RouterLink} to={to} aria-label="GlassRail home"
      sx={{ display: "inline-flex", alignItems: "center", gap: 1, textDecoration: "none", color: light ? "#fff" : "text.primary", fontWeight: 800, fontSize: "1.2rem" }}>
      <LogoMark />
      GlassRail
    </Box>
  );
}
