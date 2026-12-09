import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { GRADIENT_DARK, GRADIENT_INFO } from "../theme";

/** The shared frame of the Sign in and Register pages: dark backdrop, card with a gradient header. */
export default function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <Box
      sx={{
        minHeight: "calc(100vh - 80px)", display: "flex", alignItems: "center", justifyContent: "center",
        px: 2, py: 6, background: GRADIENT_DARK,
      }}
    >
      <Paper elevation={6} sx={{ width: "100%", maxWidth: 420, overflow: "visible", pb: 3 }}>
        <Box
          sx={{
            mx: 2, mt: -3, mb: 2, px: 2, py: 3, borderRadius: 3, textAlign: "center",
            color: "#fff", background: GRADIENT_INFO, boxShadow: 4,
          }}
        >
          <Typography component="h2" variant="h5" fontWeight={700}>{title}</Typography>
          <Typography variant="body2" sx={{ opacity: 0.9, mt: 0.5 }}>{subtitle}</Typography>
        </Box>
        <Box sx={{ px: 3 }}>{children}</Box>
      </Paper>
    </Box>
  );
}