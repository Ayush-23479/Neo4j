import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { LogoMark } from "./Logo";

/** The frame of the Sign in and Register pages: a centred bordered card. */
export default function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <Box component="main" id="main" sx={{ minHeight: "calc(100vh - 40px)", display: "grid", placeItems: "center", px: 2, py: 6 }}>
      <Paper variant="outlined" sx={{ width: "100%", maxWidth: 440, p: { xs: 3, sm: 5 }, borderRadius: 4 }}>
        <Box sx={{ display: "flex", justifyContent: "center", mb: 2 }}><LogoMark size={44} /></Box>
        <Typography component="h1" variant="h5" textAlign="center">{title}</Typography>
        <Typography variant="body2" color="text.secondary" textAlign="center" sx={{ mb: 3, mt: 0.5 }}>{subtitle}</Typography>
        {children}
      </Paper>
    </Box>
  );
}
