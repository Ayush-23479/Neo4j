import { FormEvent, useEffect, useState } from "react";
import { api, setToken, setUnauthorizedHandler } from "./api";
import Login from "./Login";
import PaymentPage from "./PaymentPage";
import Queue from "./Queue";
import type { Role } from "./types";

type View = { name: "queue" } | { name: "payment"; uetr: string };

export default function App() {
  const [role, setRole] = useState<Role | null>(null);
  const [view, setView] = useState<View>({ name: "queue" });
  const [query, setQuery] = useState("");
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  function logout() {
    setToken(null);
    setRole(null);
    setView({ name: "queue" });
  }

  useEffect(() => { setUnauthorizedHandler(logout); }, []);

  async function search(e: FormEvent) {
    e.preventDefault();
    setSearching(true);
    setSearchError(null);
    try {
      const { uetr } = await api.lookup(query.trim());
      setView({ name: "payment", uetr });
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setSearching(false);
    }
  }

  return (
    <>
      <a href="#main" className="skip">Skip to content</a>
      <header className="top">
        <h1>Explainable Payment Holds</h1>
        {role && (
          <nav aria-label="Main">
            <button type="button" className="secondary" onClick={() => setView({ name: "queue" })}>Review queue</button>
            <button type="button" className="secondary" onClick={logout}>Sign out ({role})</button>
          </nav>
        )}
      </header>
      <main id="main">
        {!role ? (
          <Login onLogin={setRole} />
        ) : (
          <>
            <form className="search" onSubmit={search} role="search">
              <label htmlFor="q">Payment id (PayPal id, bank reference or UETR)</label>
              <div className="row">
                <input id="q" value={query} onChange={(e) => setQuery(e.target.value)} required maxLength={128} />
                <button type="submit" disabled={searching}>{searching ? "Searching..." : "Search"}</button>
              </div>
              {searchError && <p role="alert" className="error">{searchError}</p>}
            </form>
            {view.name === "queue" ? (
              <Queue onOpen={(uetr) => setView({ name: "payment", uetr })} />
            ) : (
              <PaymentPage key={view.uetr} uetr={view.uetr} role={role} />
            )}
          </>
        )}
      </main>
      <footer>All data is synthetic. PayPal is sandbox only.</footer>
    </>
  );
}
