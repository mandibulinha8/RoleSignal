import { useEffect, useMemo, useState, type JSX } from "react";
import { NavLink, Route, Routes } from "react-router-dom";
import { api } from "./api";
import { LangContext, useI18n, translate, type Lang } from "./i18n";
import { JobFeed } from "./pages/JobFeed";
import { JobDetails } from "./pages/JobDetails";
import { Market } from "./pages/Market";
import { Tracker } from "./pages/Tracker";
import { SettingsPage } from "./pages/Settings";

function AuthBadge(): JSX.Element {
  const { t } = useI18n();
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
    return <span className="status-chip">{t("auth.active")}</span>;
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
      {status.waiting ? t("auth.waiting") : t("auth.login")}
    </button>
  );
}

function Shell(): JSX.Element {
  const { lang, t } = useI18n();
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-dot" /> RoleSignal
        </div>
        <nav className="main-nav">
          <NavLink to="/" end>
            {t("nav.jobs")}
          </NavLink>
          <NavLink to="/market">{t("nav.market")}</NavLink>
          <NavLink to="/tracker">{t("nav.tracker")}</NavLink>
          <NavLink to="/settings">{t("nav.settings")}</NavLink>
        </nav>
        <div className="header-actions">
          <span className="lang-chip" title={t("settings.languageHint")}>
            {lang === "en" ? "EN" : "ES"}
          </span>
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

export default function App(): JSX.Element {
  const [lang, setLang] = useState<Lang>("es");

  /* El idioma vive en Ajustes (`settings.language`); se carga al arrancar y
   * el selector de Ajustes lo cambia en caliente vía `setLang`. */
  useEffect(() => {
    void api
      .settings()
      .then((s) => setLang(s.language === "en" ? "en" : "es"))
      .catch(() => undefined);
  }, []);

  const value = useMemo(
    () => ({ lang, setLang, t: (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars) }),
    [lang],
  );

  return (
    <LangContext.Provider value={value}>
      <Shell />
    </LangContext.Provider>
  );
}
