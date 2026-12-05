import { FormEvent, useState } from "react";
import { api, setToken, MOCK_MODE } from "../api/client";
import type { Role } from "../types";

export default function Login({ onLogin }: { onLogin: (role: Role) => void }) {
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
    <form className="card login" onSubmit={submit} aria-labelledby="login-title">
      <h2 id="login-title">Sign in</h2>
      <p className="muted">Review held payments and see why each one was held.</p>
      <label>
        Username
        <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required autoFocus />
      </label>
      <label>
        Password
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
      </label>
      <div aria-live="polite">{error && <p role="alert" className="error">{error}</p>}</div>
      <button type="submit" disabled={busy}>{busy ? "Signing in..." : "Sign in"}</button>
      {MOCK_MODE && <p className="muted small">Mock mode: analyst / analyst-demo or admin / admin-demo. Try "hidden" or "clear" in search.</p>}
    </form>
  );
}