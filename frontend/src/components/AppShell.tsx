import Alert from "@mui/material/Alert";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useColorMode } from "../colorMode";
import { useSession } from "../session";
import type { Role } from "../types";
import HealthDot from "./HealthDot";
import Icon from "./Icon";
import Logo from "./Logo";

interface Item { to: string; label: string; icon: string; roles?: Role[] }

const ITEMS: Item[] = [
  { to: "/app", label: "Home", icon: "home" },
  { to: "/app/queue", label: "Review queue", icon: "queue" },
  { to: "/app/activity", label: "Activity", icon: "activity" },
  { to: "/app/integrity", label: "Integrity", icon: "shield" },
  { to: "/app/parties", label: "Parties", icon: "users" },
  { to: "/app/graph", label: "Graph", icon: "graph" },
  { to: "/app/scenarios", label: "Demo scenarios", icon: "flask" },
  { to: "/app/ingest", label: "Sandbox ingest", icon: "upload", roles: ["analyst", "admin"] },
  { to: "/app/help", label: "Help", icon: "help" },
];

const TITLES: Record<string, string> = {
  "/app": "Home", "/app/queue": "Review queue", "/app/activity": "Activity", "/app/integrity": "Integrity",
  "/app/parties": "Parties", "/app/scenarios": "Demo scenarios", "/app/ingest": "Sandbox ingest", "/app/help": "Help",
};

function mmss(s: number | null): string {
  if (s === null) return "";
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Sidebar and top bar around every signed-in page. On small screens the sidebar becomes a scrolling row. */
export default function AppShell() {
  const { role, username, secondsLeft, signOut } = useSession();
  const { mode, toggle } = useColorMode();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [create, setCreate] = useState<HTMLElement | null>(null);
  const title = TITLES[pathname] ?? (pathname.startsWith("/app/payments/") ? "Payment" : pathname.startsWith("/app/parties/") ? "Party" : "GlassRail");
  const items = ITEMS.filter((i) => !i.roles || (role && i.roles.includes(role)));

  return (
    <Box sx={{ display: "flex", flexDirection: { xs: "column", md: "row" }, minHeight: "100vh" }}>
      <Box component="nav" aria-label="Main"
        sx={{ width: { md: 248 }, flexShrink: 0, p: 2, bgcolor: "background.paper", borderRight: { md: 1 }, borderBottom: { xs: 1, md: 0 }, borderColor: "divider",
          display: "flex", flexDirection: { xs: "row", md: "column" }, alignItems: { xs: "center", md: "stretch" }, gap: 1, overflowX: { xs: "auto", md: "visible" } }}>
        <Box sx={{ mb: { md: 2 }, mr: { xs: 1, md: 0 } }}><Logo to="/app" /></Box>
        <Button variant="contained" startIcon={<Icon name="plus" size={18} />} onClick={(e) => setCreate(e.currentTarget)}
          sx={{ bgcolor: "#0B1220", color: "#fff", mb: { md: 2 }, whiteSpace: "nowrap", "&:hover": { bgcolor: "#1f2a44" } }}>
          Create
        </Button>
        <Menu anchorEl={create} open={Boolean(create)} onClose={() => setCreate(null)}>
          <MenuItem onClick={() => { setCreate(null); nav("/app"); }}>Look up a payment</MenuItem>
          {role !== "viewer" && <MenuItem onClick={() => { setCreate(null); nav("/app/ingest"); }}>Ingest a record</MenuItem>}
          <MenuItem onClick={() => { setCreate(null); nav("/app/scenarios"); }}>Open a demo scenario</MenuItem>
        </Menu>
        {items.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.to === "/app"} className={({ isActive }) => `navlink${isActive ? " active" : ""}`}>
            <Icon name={i.icon} size={20} /> <span>{i.label}</span>
          </NavLink>
        ))}
      </Box>

      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Box component="header" sx={{ display: "flex", alignItems: "center", gap: 1.5, px: { xs: 2, md: 4 }, py: 1.5, bgcolor: "background.paper", borderBottom: 1, borderColor: "divider", flexWrap: "wrap" }}>
          <Typography component="p" variant="h5" sx={{ fontWeight: 800, flexGrow: 1 }}>{title}</Typography>
          <HealthDot />
          <Tooltip title={mode === "light" ? "Dark mode" : "Light mode"}>
            <IconButton onClick={toggle} aria-label="Toggle dark mode"><Icon name={mode === "light" ? "moon" : "sun"} /></IconButton>
          </Tooltip>
          <Chip size="small" label={role} color={role === "analyst" ? "primary" : "default"} />
          {secondsLeft !== null && <span className="small muted" aria-label="Session time left">{mmss(secondsLeft)}</span>}
          <IconButton onClick={(e) => setMenu(e.currentTarget)} aria-label="Account menu" aria-haspopup="menu">
            <Avatar sx={{ width: 34, height: 34, bgcolor: "primary.main", fontSize: ".9rem" }}>{(username ?? "?").slice(0, 2).toUpperCase()}</Avatar>
          </IconButton>
          <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)}>
            <MenuItem disabled>{username} ({role})</MenuItem>
            <MenuItem onClick={() => { setMenu(null); signOut(); nav("/"); }}><Icon name="logout" size={18} />&nbsp;Sign out</MenuItem>
          </Menu>
        </Box>
        {role === "viewer" && (
          <Alert severity="info" icon={false} sx={{ borderRadius: 0 }} role="status">
            Read-only account: you can search and read. Only analysts can release or reject a payment.
          </Alert>
        )}
        <Box component="main" id="main" sx={{ px: { xs: 2, md: 4 }, py: 3, maxWidth: 1100 }}>
          <div key={pathname} className="page-fade"><Outlet /></div>
        </Box>
      </Box>
    </Box>
  );
}

export function Page({ children }: { children: ReactNode }) { return <div>{children}</div>; }
