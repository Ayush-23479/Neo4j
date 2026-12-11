import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import AppShell from "./components/AppShell";
import ErrorBoundary from "./components/ErrorBoundary";
import { MOCK_MODE } from "./api/client";
import Activity from "./pages/Activity";
import GraphExplorer from "./pages/GraphExplorer";
import Help from "./pages/Help";
import Home from "./pages/Home";
import Ingest from "./pages/Ingest";
import Integrity from "./pages/Integrity";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";
import Parties from "./pages/Parties";
import PaymentPage from "./pages/PaymentPage";
import Queue from "./pages/Queue";
import Register from "./pages/Register";
import Scenarios from "./pages/Scenarios";
import { useSession } from "./session";
import type { Role } from "./types";

/** Signed-in pages only; everyone else goes to the sign-in page. */
export function RequireAuth() {
  const { role } = useSession();
  const where = useLocation();
  if (!role) return <Navigate to="/signin" replace state={{ from: where.pathname }} />;
  return <AppShell />;
}

export function RequireRole({ roles, children }: { roles: Role[]; children: JSX.Element }) {
  const { role } = useSession();
  if (!role || !roles.includes(role)) return <Navigate to="/app" replace />;
  return children;
}

export default function App() {
  const { role } = useSession();
  return (
    <ErrorBoundary>
      <a href="#main" className="skip">Skip to content</a>
      {MOCK_MODE && <p className="banner" role="status">Mock mode: built-in synthetic data, no backend.</p>}
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/signin" element={role ? <Navigate to="/app" replace /> : <Login />} />
        <Route path="/register" element={role ? <Navigate to="/app" replace /> : <Register />} />
        <Route path="/app" element={<RequireAuth />}>
          <Route index element={<Home />} />
          <Route path="queue" element={<Queue />} />
          <Route path="payments/:uetr" element={<PaymentPage />} />
          <Route path="activity" element={<Activity />} />
          <Route path="integrity" element={<Integrity />} />
          <Route path="scenarios" element={<Scenarios />} />
          <Route path="graph" element={<GraphExplorer />} />
          <Route path="parties" element={<Parties />} />
          <Route path="parties/:id" element={<Parties />} />
          <Route path="ingest" element={<RequireRole roles={["analyst", "admin"]}><Ingest /></RequireRole>} />
          <Route path="help" element={<Help />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
      <noscript>This app needs JavaScript.</noscript>
    </ErrorBoundary>
  );
}
