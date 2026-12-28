import { useEffect, useState, type JSX } from "react";
import { NavLink, Route, Routes } from "react-router-dom";
import { api } from "./api";
import { JobFeed } from "./pages/JobFeed";
import { JobDetails } from "./pages/JobDetails";
import { Market } from "./pages/Market";
import { Tracker } from "./pages/Tracker";
import { SettingsPage } from "./pages/Settings";

function AuthBadge(): JSX.Element {
  const [status, setStatus] = useState<{ waiting: boolean; loggedIn: boolean | null; message: string }>({
    waiting: false,
    loggedIn: null,
    message: "",
  });

  useEffect(() => {
    let stopped = false;
    const poll = async () => {
      try {
        const s = await api.authStatus();
        if (!stopped) setStatus(s);
      } catch {
        /* servidor caído */
      }
    };
    poll();
    const timer = setInterval(poll, 8000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);

  if (status.loggedIn === true) {
    return <span className="status-chip">Sesión LinkedIn activa</span>;
  }
  return (
    <button
      className="btn btn-sm btn-primary"
      disabled={status.waiting}
      onClick={() => {
        void api
          .login()
          .then((s) => setStatus((prev) => ({ ...prev, waiting: s.waiting, message: s.message })))
          .catch(() => undefined);
      }}
    >
      {status.waiting ? "Esperando login…" : "Iniciar sesión en LinkedIn"}
    </button>
  );
}

export default function App(): JSX.Element {
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-dot" /> RoleSignal
        </div>
        <nav className="main-nav">
          <NavLink to="/" end>
            Ofertas
          </NavLink>
          <NavLink to="/market">Mercado</NavLink>
          <NavLink to="/tracker">Candidaturas</NavLink>
          <NavLink to="/settings">Ajustes</NavLink>
        </nav>
        <div className="header-actions">
          <AuthBadge />
        </div>
      </header>
      <main className="app-main">
        <Routes>
          <Route path="/" element={<JobFeed />} />
          <Route path="/jobs/:id" element={<JobDetails />} />
          <Route path="/market" element={<Market />} />
          <Route path="/tracker" element={<Tracker />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>
    </div>
  );
}