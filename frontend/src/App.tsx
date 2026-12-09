import { useEffect, useState } from "react";
import { MOCK_MODE, setToken, setUnauthorizedHandler } from "./api/client";
import AppShell from "./components/AppShell";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Payment from "./pages/Payment";
import Queue from "./pages/Queue";
import Search from "./pages/Search";
import type { Role } from "./types";

type View = { name: "queue" } | { name: "payment"; uetr: string };

export default function App() {
  const [role, setRole] = useState<Role | null>(null);
  const [view, setView] = useState<View>({ name: "queue" });
  const [authPage, setAuthPage] = useState<"login" | "register">("login");

  function logout() {
    setToken(null);
    setRole(null);
    setView({ name: "queue" });
  }

  useEffect(() => { setUnauthorizedHandler(logout); }, []);

  return (
    <>
      <a href="#main" className="skip">Skip to content</a>
      <header className="top">
        <h1><span className="logo" aria-hidden="true" />Explainable Payment Holds</h1>
      </header>
      {MOCK_MODE && <p className="banner" role="status">Mock mode: built-in synthetic data, no backend.</p>}
      <main id="main">
        {!role ? (
          authPage === "login" ? (
            <Login onLogin={setRole} onSwitch={() => setAuthPage("register")} />
          ) : (
            <Register onRegistered={setRole} onSwitch={() => setAuthPage("login")} />
          )
        ) : (
          <AppShell role={role} active={view.name} onQueue={() => setView({ name: "queue" })} onLogout={logout}>
            {role === "viewer" && (
              <p className="banner" role="status">Read-only account: you can search and read, but only analysts can release or reject.</p>
            )}
            <Search onFound={(uetr) => setView({ name: "payment", uetr })} />
            {view.name === "queue" ? (
              <Queue onOpen={(uetr) => setView({ name: "payment", uetr })} />
            ) : (
              <Payment key={view.uetr} uetr={view.uetr} role={role} />
            )}
          </AppShell>
        )}
      </main>
      <footer>All data is synthetic. PayPal is sandbox only.</footer>
    </>
  );
}