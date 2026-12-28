import { useCallback, useEffect, useState, type JSX } from "react";
import { api, type ApplicationStatus, type JobListItem } from "../api";
import { useI18n } from "../i18n";
import { JobCard } from "../components/JobCard";
import { EmptyState, ErrorBanner, StatCard } from "../components/ui";

interface Filters {
  q: string;
  minScore: string;
  minSalary: string;
  tech: string;
  location: string;
  workMode: string;
  maxAgeDays: string;
  sort: string;
  hideProcessed: boolean;
}

/** Estados que ya no representan "trabajo pendiente" en el feed. */
const PROCESSED_STATUSES: ApplicationStatus[] = ["descartada", "rechazada", "aplicada"];

const DEFAULT_FILTERS: Filters = {
  q: "",
  minScore: "",
  minSalary: "",
  tech: "",
  location: "",
  workMode: "",
  maxAgeDays: "",
  sort: "score",
  hideProcessed: true,
};

function useActiveRun() {
  const [state, setState] = useState<{ active: boolean; runId: number | null; log: string[] }>({
    active: false,
    runId: null,
    log: [],
  });
  useEffect(() => {
    const tick = () => {
      void api.activeRun().then(setState).catch(() => undefined);
    };
    tick();
    const timer = setInterval(tick, 2500);
    return () => clearInterval(timer);
  }, []);
  return state;
}

export function JobFeed(): JSX.Element {
  const { t } = useI18n();
  const [jobs, setJobs] = useState<JobListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [stats, setStats] = useState<{ total: number; high: number; maxSalary: number | null }>({
    total: 0,
    high: 0,
    maxSalary: null,
  });
  const [importOpen, setImportOpen] = useState(false);
  const [importUrls, setImportUrls] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const run = useActiveRun();

  const params = useCallback(() => {
    const p = new URLSearchParams();
    if (filters.q) p.set("q", filters.q);
    if (filters.minScore) p.set("minScore", filters.minScore);
    if (filters.minSalary) p.set("minSalary", filters.minSalary);
    if (filters.tech) p.set("tech", filters.tech);
    if (filters.location) p.set("location", filters.location);
    if (filters.workMode) p.set("workMode", filters.workMode);
    if (filters.maxAgeDays) p.set("maxAgeDays", filters.maxAgeDays);
    if (filters.hideProcessed) p.set("excludeStatus", PROCESSED_STATUSES.join(","));
    p.set("sort", filters.sort);
    p.set("limit", "100");
    return p;
  }, [filters]);

  useEffect(() => {
    api
      .jobs(params())
      .then((r) => {
        setJobs(r.jobs);
        setTotal(r.total);
        setError(null);
      })
      .catch((e) => setError(e.message));
  }, [params, run.active]);

  const refreshStats = useCallback(() => {
    const p = new URLSearchParams({ sort: "salary", limit: "500" });
    void api
      .jobs(p)
      .then((r) => {
        const salaries = r.jobs
          .map((j) => j.salaryMax ?? j.salaryMin)
          .filter((n): n is number => n != null);
        setStats({
          total: r.total,
          high: r.jobs.filter((j) => (j.score ?? 0) >= 75).length,
          maxSalary: salaries.length ? Math.max(...salaries) : null,
        });
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refreshStats();
  }, [refreshStats, run.active]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const set = (key: keyof Filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setFilters((f) => ({ ...f, [key]: e.target.value }));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Job Feed</h1>
          <div className="hint">{t("feed.hint", { n: total })}</div>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button className="btn" onClick={() => setImportOpen(true)}>
            {t("feed.importUrl")}
          </button>
          <button
            className="btn btn-primary"
            disabled={run.active}
            onClick={() => {
              void api
                .triggerRun({})
                .then(() => setToast(t("feed.runStarted")))
                .catch((e) => setError(e.message));
            }}
          >
            {run.active ? t("feed.running") : t("feed.run")}
          </button>
        </div>
      </div>

      <div className="stats-row">
        <StatCard label={t("feed.stat.new")} value={String(stats.total)} />
        <StatCard label={t("feed.stat.high")} value={String(stats.high)} green />
        <StatCard
          label={t("feed.stat.salary")}
          value={stats.maxSalary ? `€${Math.round(stats.maxSalary / 1000)}k` : "—"}
        />
      </div>

      {run.active || run.log.length ? (
        <div className="run-panel">
          <div className="run-title">
            <span>
              {run.active ? (
                <>
                  <span className="pulse" />
                  {t("feed.runActive", { id: run.runId ?? "" })}
                </>
              ) : (
                <>{t("feed.runLast", { id: run.runId ?? "" })}</>
              )}
            </span>
          </div>
          {run.log.slice(-14).map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
      ) : null}

      {error ? <ErrorBanner message={error} /> : null}

      <div className="filters">
        <label className="field">
          <span>{t("feed.filter.search")}</span>
          <input value={filters.q} onChange={set("q")} placeholder={t("feed.filter.searchPh")} />
        </label>
        <label className="field">
          <span>{t("feed.filter.minScore")}</span>
          <input type="number" min={0} max={100} value={filters.minScore} onChange={set("minScore")} placeholder="0" />
        </label>
        <label className="field">
          <span>{t("feed.filter.minSalary")}</span>
          <input type="number" value={filters.minSalary} onChange={set("minSalary")} placeholder="€" />
        </label>
        <label className="field">
          <span>{t("feed.filter.tech")}</span>
          <input value={filters.tech} onChange={set("tech")} placeholder={t("feed.filter.techPh")} />
        </label>
        <label className="field">
          <span>{t("feed.filter.location")}</span>
          <input value={filters.location} onChange={set("location")} placeholder={t("feed.filter.locationPh")} />
        </label>
        <label className="field">
          <span>{t("feed.filter.mode")}</span>
          <select value={filters.workMode} onChange={set("workMode")}>
            <option value="">{t("feed.filter.modeAll")}</option>
            <option value="remote">{t("workMode.remote")}</option>
            <option value="hybrid">{t("workMode.hybrid")}</option>
            <option value="on_site">{t("workMode.onSite")}</option>
          </select>
        </label>
        <label className="field">
          <span>{t("feed.filter.age")}</span>
          <select value={filters.maxAgeDays} onChange={set("maxAgeDays")}>
            <option value="">{t("feed.filter.ageAny")}</option>
            <option value="1">{t("feed.filter.age1")}</option>
            <option value="7">{t("feed.filter.age7")}</option>
            <option value="30">{t("feed.filter.age30")}</option>
          </select>
        </label>
        <label className="field">
          <span>{t("feed.filter.sort")}</span>
          <select value={filters.sort} onChange={set("sort")}>
            <option value="score">{t("feed.filter.sortScore")}</option>
            <option value="recent">{t("feed.filter.sortRecent")}</option>
            <option value="salary">{t("feed.filter.sortSalary")}</option>
            <option value="oldest">{t("feed.filter.sortOldest")}</option>
          </select>
        </label>
        <label className="field field-check" title={t("feed.filter.hideProcessedTitle")}>
          <input
            type="checkbox"
            checked={filters.hideProcessed}
            onChange={(e) => setFilters((f) => ({ ...f, hideProcessed: e.target.checked }))}
          />
          <span>{t("feed.filter.hideProcessed")}</span>
        </label>
      </div>

      <div className="job-list">
        {jobs.map((job) => (
          <JobCard
            key={job.id}
            job={job}
            onProcessed={(id, status) => {
              if (filters.hideProcessed && PROCESSED_STATUSES.includes(status)) {
                setJobs((list) => list.filter((j) => j.id !== id));
                setTotal((t) => Math.max(0, t - 1));
              } else {
                setJobs((list) => list.map((j) => (j.id === id ? { ...j, applicationStatus: status } : j)));
              }
            }}
          />
        ))}
        {!jobs.length && !error ? (
          <EmptyState>
            {t("feed.empty")}
          </EmptyState>
        ) : null}
      </div>

      {importOpen ? (
        <div className="modal-backdrop" onClick={() => setImportOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{t("feed.importTitle")}</h2>
            <p>{t("feed.importHint")}</p>
            <textarea
              value={importUrls}
              onChange={(e) => setImportUrls(e.target.value)}
              placeholder={"https://www.linkedin.com/jobs/view/4123456789/\nhttps://es.linkedin.com/jobs/view/9876543210/"}
            />
            <div className="modal-foot">
              <button className="btn" onClick={() => setImportOpen(false)}>
                {t("feed.importCancel")}
              </button>
              <button
                className="btn btn-primary"
                disabled={!importUrls.trim()}
                onClick={() => {
                  const urls = importUrls
                    .split("\n")
                    .map((s) => s.trim())
                    .filter(Boolean);
                  void api
                    .triggerRun({ urls })
                    .then(() => {
                      setImportOpen(false);
                      setImportUrls("");
                      setToast(t("feed.importToast", { n: urls.length }));
                    })
                    .catch((e) => {
                      setError(e.message);
                      setImportOpen(false);
                    });
                }}
              >
                {t("feed.importBtn")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? <div className="toast ok">{toast}</div> : null}
    </>
  );
}