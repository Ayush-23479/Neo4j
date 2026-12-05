import { useEffect, useState } from "react";
import { MOCK_MODE, setToken, setUnauthorizedHandler } from "./api/client";
import Login from "./pages/Login";
import Payment from "./pages/Payment";
import Queue from "./pages/Queue";
import Search from "./pages/Search";
import type { Role } from "./types";

type View = { name: "queue" } | { name: "payment"; uetr: string };

export default function App() {
  const [role, setRole] = useState<Role | null>(null);
  const [view, setView] = useState<View>({ name: "queue" });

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
        {role && (
          <nav aria-label="Main">
            <button type="button" className="ghost" onClick={() => setView({ name: "queue" })}>Review queue</button>
            <button type="button" className="ghost" onClick={logout}>Sign out ({role})</button>
          </nav>
        )}
      </header>
      {MOCK_MODE && <p className="banner" role="status">Mock mode: built-in synthetic data, no backend.</p>}
      <main id="main">
        {!role ? (
          <Login onLogin={setRole} />
        ) : (
          <>
            <Search onFound={(uetr) => setView({ name: "payment", uetr })} />
            {view.name === "queue" ? (
              <Queue onOpen={(uetr) => setView({ name: "payment", uetr })} />
            ) : (
              <Payment key={view.uetr} uetr={view.uetr} role={role} />
            )}
          </>
        )}
      </main>
      <footer>All data is synthetic. PayPal is sandbox only.</footer>
    </>
  );
}