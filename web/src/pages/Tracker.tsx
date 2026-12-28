import { useEffect, useState, type JSX } from "react";
import { Link } from "react-router-dom";
import { APPLICATION_STATUSES, api, type ApplicationStatus, type JobListItem } from "../api";
import { useI18n } from "../i18n";
import { EmptyState, ErrorBanner } from "../components/ui";

export function Tracker(): JSX.Element {
  const { t } = useI18n();
  const [jobs, setJobs] = useState<JobListItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const load = () => {
    const p = new URLSearchParams({ limit: "500", sort: "recent" });
    if (filter) p.set("q", filter);
    void api
      .jobs(p)
      .then((r) => setJobs(r.jobs))
      .catch((e) => setError(e.message));
  };

  useEffect(load, [filter]);

  const move = (job: JobListItem, status: ApplicationStatus) => {
    void api
      .patchJob(job.id, { applicationStatus: status })
      .then((r) =>
        setJobs((list) => list.map((j) => (j.id === r.job.id ? { ...j, applicationStatus: r.job.applicationStatus } : j))),
      )
      .catch((e) => setError(e.message));
  };

  const columns = APPLICATION_STATUSES.map((status) => ({
    status,
    jobs: jobs.filter((j) => j.applicationStatus === status),
  }));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Application Tracker</h1>
          <div className="hint">{t("tracker.hint")}</div>
        </div>
        <div className="field" style={{ minWidth: 220 }}>
          <span>{t("tracker.filter")}</span>
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("tracker.filterPh")} />
        </div>
      </div>

      {error ? <ErrorBanner message={error} /> : null}

      {!jobs.length && !error ? (
        <EmptyState>{t("tracker.empty")}</EmptyState>
      ) : (
        <div className="tracker-columns">
          {columns.map((col) => (
            <div className="tracker-col" key={col.status}>
              <h3>
                <span>{t(`status.${col.status}`)}</span>
                <span>{col.jobs.length}</span>
              </h3>
              {col.jobs.map((job) => (
                <div className="tracker-card" key={job.id}>
                  <div className="t">
                    <Link to={`/jobs/${job.id}`}>{job.title}</Link>
                  </div>
                  <div className="c">
                    {job.companyName ?? "—"}
                    {job.score != null ? ` · ${job.score}%` : ""}
                  </div>
                  <select
                    value={job.applicationStatus}
                    onChange={(e) => move(job, e.target.value as ApplicationStatus)}
                  >
                    {APPLICATION_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {t(`status.${s}`)}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </>
  );
}