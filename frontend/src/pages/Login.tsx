import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useState } from "react";
import { api, setToken, MOCK_MODE } from "../api/client";
import AuthShell from "../components/AuthShell";
import { GRADIENT_INFO } from "../theme";
import type { Role } from "../types";

interface Props { onLogin: (role: Role) => void; onSwitch: () => void }

export default function Login({ onLogin, onSwitch }: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const out = await api.login(username.trim(), password);
      setToken(out.token);
      onLogin(out.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Sign in" subtitle="Review held payments and see why each one was held.">
      <form onSubmit={submit} aria-label="Sign in">
        <Stack spacing={2}>
          <TextField label="Username" value={username} onChange={(e) => setUsername(e.target.value)}
            autoComplete="username" required autoFocus fullWidth />
          <TextField label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password" required fullWidth />
          <div aria-live="polite">{error && <Alert severity="error">{error}</Alert>}</div>
          <Button type="submit" variant="contained" size="large" disabled={busy}
            sx={{ background: GRADIENT_INFO, color: "#fff" }}>
            {busy ? "Signing in..." : "Sign in"}
          </Button>
          <Typography variant="body2" textAlign="center">
            No account?{" "}
            <Link component="button" type="button" onClick={onSwitch} underline="always">Register</Link>
          </Typography>
          <Typography variant="caption" color="text.secondary" textAlign="center">
            New accounts are read-only. Only analysts can release or reject a held payment.
          </Typography>
          {MOCK_MODE && (
            <Typography variant="caption" color="text.secondary">
              Mock mode: analyst / analyst-demo or admin / admin-demo. Try "hidden" or "clear" in search.
            </Typography>
          )}
        </Stack>
      </form>
    </AuthShell>
  );
}