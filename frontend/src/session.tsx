import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { setToken, setUnauthorizedHandler } from "./api/client";
import type { Role } from "./types";

interface SessionValue {
  role: Role | null;
  username: string | null;
  secondsLeft: number | null;
  notice: string | null;
  signIn: (role: Role, expiresIn: number, username: string) => void;
  signOut: (reason?: string) => void;
  clearNotice: () => void;
}

const Ctx = createContext<SessionValue | null>(null);

/** The signed-in user lives in memory only: a page reload signs you out on purpose. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<Role | null>(null);
  const [username, setUsername] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const signOut = useCallback((reason?: string) => {
    setToken(null);
    setRole(null);
    setUsername(null);
    setExpiresAt(null);
    setSecondsLeft(null);
    if (reason) setNotice(reason);
  }, []);

  const signIn = useCallback((r: Role, expiresIn: number, name: string) => {
    setRole(r);
    setUsername(name);
    setNotice(null);
    setExpiresAt(Date.now() + expiresIn * 1000);
    setSecondsLeft(expiresIn);
  }, []);

  useEffect(() => { setUnauthorizedHandler(() => signOut("Your session expired. Please sign in again.")); }, [signOut]);

  useEffect(() => {
    if (expiresAt === null) return;
    const tick = () => {
      const left = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) signOut("Your session expired. Please sign in again.");
    };
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [expiresAt, signOut]);

  const value = useMemo<SessionValue>(
    () => ({ role, username, secondsLeft, notice, signIn, signOut, clearNotice: () => setNotice(null) }),
    [role, username, secondsLeft, notice, signIn, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession must be used inside SessionProvider");
  return v;
}
