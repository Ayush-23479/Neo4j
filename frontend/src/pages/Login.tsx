import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { api, setToken, MOCK_MODE } from "../api/client";
import AuthShell from "../components/AuthShell";
import { useSession } from "../session";

export default function Login() {
  const { signIn, notice, clearNotice } = useSession();
  const nav = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    clearNotice();
    try {
      const out = await api.login(username.trim(), password);
      setToken(out.token);
      signIn(out.role, out.expiresIn, username.trim().toLowerCase());
      nav("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Log in to GlassRail" subtitle="Review held payments and see why each one was held.">
      <form onSubmit={submit} aria-label="Sign in">
        <Stack spacing={2}>
          {notice && <Alert severity="warning">{notice}</Alert>}
          <TextField label="Username" value={username} onChange={(e) => setUsername(e.target.value)}
            autoComplete="username" required autoFocus fullWidth />
          <TextField label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password" required fullWidth />
          <div aria-live="polite">{error && <Alert severity="error">{error}</Alert>}</div>
          <Button type="submit" variant="contained" size="large" disabled={busy} sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}>
            {busy ? "Signing in..." : "Log in"}
          </Button>
          <Divider>or</Divider>
          <Button component={RouterLink} to="/register" variant="outlined" size="large" color="inherit">Sign up</Button>
          <Typography variant="caption" color="text.secondary" textAlign="center">
            New accounts are read-only. Only analysts can release or reject a held payment.
          </Typography>
          {MOCK_MODE && (
            <Typography variant="caption" color="text.secondary">
              Mock mode: analyst / analyst-demo, admin / admin-demo, or register a new viewer.
            </Typography>
          )}
        </Stack>
      </form>
    </AuthShell>
  );
}
