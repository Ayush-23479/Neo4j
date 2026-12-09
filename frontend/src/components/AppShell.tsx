import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Drawer from "@mui/material/Drawer";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { GRADIENT_DARK, GRADIENT_INFO } from "../theme";
import type { Role } from "../types";

const WIDTH = 240;

interface Props {
  role: Role;
  active: "queue" | "payment";
  onQueue: () => void;
  onLogout: () => void;
  children: ReactNode;
}

/** Sidebar and content area, in the style of Material Dashboard. Shown after sign-in. */
export default function AppShell({ role, active, onQueue, onLogout, children }: Props) {
  return (
    <Box sx={{ display: "flex", flexDirection: { xs: "column", md: "row" }, minHeight: "calc(100vh - 80px)" }}>
      <Drawer
        variant="permanent"
        PaperProps={{ component: "nav", "aria-label": "Main" } as object}
        sx={{
          width: { md: WIDTH }, flexShrink: 0,
          "& .MuiDrawer-paper": {
            position: { xs: "static", md: "fixed" }, width: { xs: "100%", md: WIDTH }, boxSizing: "border-box",
            background: GRADIENT_DARK, color: "#fff", border: 0, m: { md: 1.5 }, height: { md: "calc(100vh - 24px)" },
            borderRadius: { md: 3 }, p: 1.5,
          },
        }}
      >
        <Typography component="p" variant="h6" fontWeight={700} sx={{ px: 1, py: 1.5 }}>GlassRail</Typography>
        <Typography variant="caption" sx={{ px: 1, opacity: 0.7, mb: 1 }}>Explainable Payment Holds</Typography>
        <List>
          <ListItemButton
            selected={active === "queue"}
            onClick={onQueue}
            sx={{ borderRadius: 2, "&.Mui-selected": { background: GRADIENT_INFO }, "&.Mui-selected:hover": { background: GRADIENT_INFO } }}
          >
            <ListItemText primary="Review queue" />
          </ListItemButton>
        </List>
        <Box sx={{ flexGrow: 1 }} />
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, px: 1, pb: 1 }}>
          <Chip size="small" label={role} sx={{ color: "#fff", borderColor: "#6b7280" }} variant="outlined" />
          <Button size="small" color="inherit" variant="outlined" onClick={onLogout} sx={{ borderColor: "#6b7280" }}>
            Sign out ({role})
          </Button>
        </Box>
      </Drawer>
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <div className="content">{children}</div>
      </Box>
    </Box>
  );
}