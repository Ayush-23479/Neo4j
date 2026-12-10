import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { api, setToken } from "../api/client";
import AuthShell from "../components/AuthShell";
import { useSession } from "../session";

export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;
export const MIN_PASSWORD = 10;

/** What is wrong with the form, or null. The backend checks the same rules again. */
export function checkForm(username: string, password: string, confirm: string): string | null {
  const name = username.trim().toLowerCase();
  if (!USERNAME_RE.test(name)) {
    return "Username must be 3 to 32 characters: lowercase letters, digits, dot, dash or underscore.";
  }
  if (password.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters.`;
  if (new TextEncoder().encode(password).length > 72) return "Password must be at most 72 characters.";
  if (password.toLowerCase() === name) return "Password must not be the same as the username.";
  if (password !== confirm) return "The two passwords do not match.";
  return null;
}

export default function Register() {
  const { signIn } = useSession();
  const nav = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = checkForm(username, password, confirm);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const out = await api.register(username.trim(), password);
      setToken(out.token);
      signIn(out.role, out.expiresIn, username.trim().toLowerCase());
      nav("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Create your account" subtitle="Create a read-only account. All data here is synthetic.">
      <form onSubmit={submit} aria-label="Register">
        <Stack spacing={2}>
          <TextField label="Username" value={username} onChange={(e) => setUsername(e.target.value)}
            autoComplete="username" required autoFocus fullWidth
            helperText="3 to 32 characters: letters, digits, dot, dash, underscore." />
          <TextField label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password" required fullWidth helperText={`At least ${MIN_PASSWORD} characters.`} />
          <TextField label="Confirm password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password" required fullWidth />
          <div aria-live="polite">{error && <Alert severity="error">{error}</Alert>}</div>
          <Button type="submit" variant="contained" size="large" disabled={busy}
            sx={{ bgcolor: "#0B1220", color: "#fff", "&:hover": { bgcolor: "#1f2a44" } }}>
            {busy ? "Creating account..." : "Create account"}
          </Button>
          <Button component={RouterLink} to="/signin" variant="outlined" size="large" color="inherit">
            I already have an account
          </Button>
          <Typography variant="caption" color="text.secondary" textAlign="center">
            Registered users can search and read. Only analysts can release or reject a held payment.
          </Typography>
        </Stack>
      </form>
    </AuthShell>
  );
}
