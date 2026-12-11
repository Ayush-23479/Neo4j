import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import Logo from "../components/Logo";
import { useSession } from "../session";

const PILL = { bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } } as const;

const ROLES = {
  analyst: {
    title: "Analyst",
    text: "Review the queue, read the evidence path and release or reject a held payment. Every review goes to the audit trail.",
    can: ["Review queue", "Release or reject", "Re-run detectors", "Verify logs"],
  },
  viewer: {
    title: "Viewer",
    text: "Register in seconds. Search, read the explanation and verify the logs. Viewers cannot release or reject.",
    can: ["Search payments", "Read the evidence path", "Verify logs", "Try demo scenarios"],
  },
} as const;

/** A tiny original illustration of an evidence path (payee, phone, company, address, sanctioned entity). */
function PathArt() {
  const nodes = [["Payee", "#1A73E8"], ["Phone", "#64748B"], ["Company", "#0F766E"], ["Address", "#64748B"], ["Sanctioned", "#B91C1C"]];
  return (
    <svg viewBox="0 0 600 130" role="img" aria-label="Example path: payee, phone, company, address, sanctioned entity" style={{ width: "100%", height: "auto", display: "block" }}>
      <line x1="60" y1="46" x2="540" y2="46" stroke="#B91C1C" strokeWidth="3" strokeDasharray="7 6" strokeLinecap="round" opacity=".85" />
      {nodes.map(([label, color], i) => (
        <g key={label} transform={`translate(${60 + i * 120} 46)`}>
          <circle r="26" fill={color} opacity=".14" />
          <circle r="16" fill={color} stroke="#fff" strokeWidth="3" />
          <text y="54" textAnchor="middle" fontSize="15" fontWeight="600" fill="currentColor">{label}</text>
        </g>
      ))}
    </svg>
  );
}

export default function Landing() {
  const { role } = useSession();
  const [who, setWho] = useState<keyof typeof ROLES>("analyst");
  return (
    <div>
      <Box component="header" sx={{ display: "flex", alignItems: "center", gap: 2, px: { xs: 2, md: 8 }, py: 2, bgcolor: "background.paper", flexWrap: "wrap" }}>
        <Logo />
        <Box component="nav" aria-label="Sections" sx={{ display: "flex", gap: 3, ml: { md: 4 }, flexGrow: 1 }}>
          <a href="#features" className="toplink">Features</a>
          <a href="#how" className="toplink">How it works</a>
          <a href="#security" className="toplink">Security</a>
        </Box>
        {role ? (
          <Button component={RouterLink} to="/app" variant="contained" sx={PILL}>Open the app</Button>
        ) : (
          <>
            <Button component={RouterLink} to="/signin" variant="contained" color="inherit" sx={{ bgcolor: "action.hover", boxShadow: "none" }}>Log in</Button>
            <Button component={RouterLink} to="/register" variant="contained" sx={PILL}>Sign up</Button>
          </>
        )}
      </Box>

      <Box component="main" id="main">
        <Box sx={{ bgcolor: "#DCEBFB", color: "#0B1220", textAlign: "center", px: 2, py: { xs: 6, md: 10 } }}>
          <ToggleButtonGroup exclusive value={who} onChange={(_, v: keyof typeof ROLES | null) => v && setWho(v)} aria-label="Choose a role"
            sx={{ bgcolor: "rgba(255,255,255,.6)", borderRadius: 999, p: 0.5, "& .MuiToggleButton-root": { border: 0, borderRadius: 999, px: 3, fontWeight: 700 } }}>
            <ToggleButton value="analyst">Analyst</ToggleButton>
            <ToggleButton value="viewer">Viewer</ToggleButton>
          </ToggleButtonGroup>
          <Typography component="h1" sx={{ fontSize: { xs: "2.4rem", md: "4.2rem" }, fontWeight: 800, lineHeight: 1.05, mt: 4, mb: 2 }}>
            See why a payment<br />was held.
          </Typography>
          <Typography sx={{ maxWidth: 620, mx: "auto", mb: 3 }}>
            GlassRail turns a payment hold into a clear path you can read, check and prove. Synthetic data, PayPal sandbox only.
          </Typography>
          <Button component={RouterLink} to={role ? "/app" : "/register"} variant="contained" size="large" sx={PILL}>
            {role ? "Open the app" : "Get started"}
          </Button>
          <Box key={who} className="page-fade" sx={{ maxWidth: 720, mx: "auto", mt: 6, p: { xs: 2.5, md: 4 }, bgcolor: "background.paper", color: "text.primary", borderRadius: "24px", textAlign: "left", boxShadow: "0 8px 30px rgba(11,18,32,.10)" }}>
            <Typography variant="overline" sx={{ color: "primary.main", fontWeight: 800, letterSpacing: ".08em" }}>What this role can do</Typography>
            <Typography variant="h5" component="h2" sx={{ fontWeight: 800, mb: 1 }}>{ROLES[who].title}</Typography>
            <Typography color="text.secondary" sx={{ mb: 2 }}>{ROLES[who].text}</Typography>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 3 }}>
              {ROLES[who].can.map((c) => <Chip key={c} size="small" label={c} sx={{ bgcolor: "#E8F1FC", color: "#0B1220", fontWeight: 600 }} />)}
            </Box>
            <Box sx={{ bgcolor: "#F7F9FC", borderRadius: "16px", p: { xs: 1.5, md: 2.5 }, color: "#0B1220" }}>
              <PathArt />
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", textAlign: "center", mt: 1 }}>
                Example evidence path: a payee linked to a sanctioned entity in 4 hops.
              </Typography>
            </Box>
          </Box>
        </Box>

        <Box id="features" sx={{ px: { xs: 2, md: 8 }, py: 8 }}>
          <Typography component="h2" variant="h4" sx={{ mb: 3 }}>Explain, verify, review</Typography>
          <div className="grid">
            <section className="card"><h3>Explain</h3><p>Every hold comes with a plain sentence and the exact path of links to the sanctioned entity, drawn as a graph and as a list.</p></section>
            <section className="card"><h3>Verify</h3><p>Decisions and reviews sit in hash chains. One click re-computes them and shows if anything was changed.</p></section>
            <section className="card"><h3>Review</h3><p>Analysts release or reject from a queue. The action is confirmed, recorded and cannot be done by a read-only account.</p></section>
          </div>
        </Box>

        <Box id="how" sx={{ px: { xs: 2, md: 8 }, pb: 8 }}>
          <Typography component="h2" variant="h4" sx={{ mb: 3 }}>How a hold is decided</Typography>
          <div className="grid four">
            {[["1", "Collect", "PayPal, bank and ledger records are joined by their ids."], ["2", "Walk", "Look for a link of up to 3 hops to a sanctioned entity."], ["3", "Score", "Evidence adds points. 50 or more is a hold."], ["4", "Decide", "A person releases or rejects. The decision is signed into the chain."]].map(([n, t, d]) => (
              <section key={n} className="card"><p className="eyebrow">Step {n}</p><h3>{t}</h3><p style={{ marginBottom: 0 }}>{d}</p></section>
            ))}
          </div>
        </Box>

        <Box id="security" sx={{ px: { xs: 2, md: 8 }, pb: 8 }}>
          <section className="card">
            <h2 className="h2s">Built with safe defaults</h2>
            <p style={{ marginBottom: 0 }}>Sign-in tokens live in memory only. Personal data is masked (birth year, city, last phone digits). Only named queries touch the graph. Strict content security policy, rate limits and an audit trail.</p>
          </section>
        </Box>
      </Box>

      <Box component="footer" sx={{ bgcolor: "#0B1220", color: "#cbd5e1", px: { xs: 2, md: 8 }, py: 5 }}>
        <Logo light />
        <p style={{ marginBottom: 0 }}>All data is synthetic. PayPal is sandbox only. Built for the Relate by Neo4j Hackathon.</p>
      </Box>
    </div>
  );
}
