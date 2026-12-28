import { useState, type JSX, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { api, formatSalary, relativeDays, scoreClass, workModeLabel, type ApplicationStatus, type JobListItem } from "../api";
import { useI18n } from "../i18n";
import { ScoreBar, TagRow } from "./ui";

export function JobCard({
  job,
  onProcessed,
}: {
  job: JobListItem;
  onProcessed?: (id: number, status: ApplicationStatus) => void;
}): JSX.Element {
  const { lang, t } = useI18n();
  const [busy, setBusy] = useState<"aplique" | "descartar" | null>(null);
  const meta = [job.companyName ?? t("company.unknown"), workModeLabel(job.workMode, lang)].filter(Boolean).join(" · ");
  const cls = scoreClass(job.score);
  const salary = formatSalary(job, lang);
  const notPublished = t("salary.notPublished");

  const mark = (e: MouseEvent, status: ApplicationStatus, kind: "aplique" | "descartar"): void => {
    e.stopPropagation();
    if (busy) return;
    setBusy(kind);
    api
      .patchJob(job.id, { applicationStatus: status })
      .then(() => onProcessed?.(job.id, status))
      .catch(() => setBusy(null));
  };

  const pending = job.applicationStatus === "nueva" || job.applicationStatus === "guardada" || job.applicationStatus === "pendiente_aplicar";

  return (
    <article className="job-card" onClick={() => window.location.assign(`/jobs/${job.id}`)}>
      <div className="job-card-top">
        <div>
          <h3>{job.title}</h3>
          <div className="meta">
            {meta}
            {job.location ? ` · ${job.location}` : ""}
          </div>
        </div>
        {job.score != null ? <div className={cls ? `score-badge ${cls}` : "score-badge"}>{job.score}%</div> : null}
      </div>

      <div className={salary === notPublished ? "salary-line unknown" : "salary-line"}>{salary}</div>

      <p className="summary">
        {job.analysisSummary?.trim()
          ? job.analysisSummary
          : job.technologies.length
            ? t("card.fallbackSummary", { title: job.title, stack: job.technologies.slice(0, 4).join(", ") })
            : job.title}
      </p>
      <TagRow tags={job.technologies} />
      <ScoreBar score={job.score} />

      <div className="job-card-foot">
        <span>{relativeDays(job.postedDate ?? job.firstSeenAt, lang)}</span>
        <div className="actions">
          {job.applicationStatus !== "nueva" ? (
            <span className={`status-chip ${job.applicationStatus}`}>{t(`status.${job.applicationStatus}`)}</span>
          ) : null}
          {pending ? (
            <button type="button" className="btn-aplique" disabled={busy !== null} onClick={(e) => mark(e, "aplicada", "aplique")}>
              {busy === "aplique" ? "…" : t("card.applied")}
            </button>
          ) : null}
          {job.applicationStatus !== "descartada" ? (
            <button type="button" className="btn-discard" disabled={busy !== null} onClick={(e) => mark(e, "descartada", "descartar")}>
              {busy === "descartar" ? "…" : t("card.discard")}
            </button>
          ) : null}
          <Link to={`/jobs/${job.id}`} onClick={(e) => e.stopPropagation()}>
            {t("card.viewAnalysis")}
          </Link>
          <a href={job.externalUrl ?? job.canonicalUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
            {t("card.apply")}
          </a>
        </div>
      </div>
    </article>
  );
}
