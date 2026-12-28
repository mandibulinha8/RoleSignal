import { useEffect, useState, type JSX } from "react";
import { Link, useParams } from "react-router-dom";
import {
  api,
  formatSalaryExact,
  relativeDays,
  scoreClass,
  workModeLabel,
  type Analysis,
  type Job,
} from "../api";
import { AI_PRESENCE_KEYS, CATEGORY_KEYS, locale, RECOMMENDATION_KEYS, useI18n } from "../i18n";
import { EmptyState, ErrorBanner, ScoreBar, TagRow } from "../components/ui";

const SUBSCORE_KEYS: Array<keyof Analysis["subscores"]> = ["technical", "location", "salary", "experience", "ai"];

function List({ title, items }: { title: string; items: string[] }): JSX.Element | null {
  if (!items.length) return null;
  return (
    <>
      <h3>{title}</h3>
      <ul>
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </>
  );
}

export function JobDetails(): JSX.Element {
  const { lang, t } = useI18n();
  const { id } = useParams();
  const jobId = Number(id);
  const [data, setData] = useState<{ job: Job; analysis: Analysis | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!Number.isFinite(jobId)) return;
    setData(null);
    setError(null);
    api
      .job(jobId)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [jobId]);

  if (error) return <ErrorBanner message={error} />;
  if (!data) return <EmptyState>{t("details.loading")}</EmptyState>;

  const { job, analysis } = data;
  const cls = scoreClass(analysis?.score ?? null);

  const changeStatus = (status: Job["applicationStatus"]) => {
    setSaving(true);
    void api
      .patchJob(job.id, { applicationStatus: status })
      .then((r) => setData((d) => (d ? { ...d, job: r.job } : d)))
      .catch((e) => setError(e.message))
      .finally(() => setSaving(false));
  };

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/" className="hint">
            {t("details.back")}
          </Link>
          <h1 style={{ marginTop: 6 }}>{job.title}</h1>
          <div className="hint">
            {[job.companyName ?? t("company.unknown"), workModeLabel(job.workMode, lang), job.location]
              .filter(Boolean)
              .join(" · ")}
            {" · "}
            {relativeDays(job.postedDate ?? job.firstSeenAt, lang)}
          </div>
        </div>
        <div className="detail-actions" style={{ margin: 0 }}>
          <a className="btn btn-sm" href={job.canonicalUrl} target="_blank" rel="noreferrer">
            {t("details.viewLinkedin")}
          </a>
          <a className="btn btn-sm btn-primary" href={job.externalUrl ?? job.canonicalUrl} target="_blank" rel="noreferrer">
            {job.externalUrl ? t("details.applyCompany") : t("card.apply")}
          </a>
          <select
            className="btn btn-sm"
            value={job.applicationStatus}
            disabled={saving}
            onChange={(e) => changeStatus(e.target.value as Job["applicationStatus"])}
          >
            {["nueva", "guardada", "pendiente_aplicar", "aplicada", "entrevista", "rechazada", "descartada", "oferta_recibida"].map(
              (s) => (
                <option key={s} value={s}>
                  {t(`status.${s}`)}
                </option>
              ),
            )}
          </select>
        </div>
      </div>

      <div className="details-grid">
        <section className="panel">
          <h2>{t("details.llmAnalysis")}</h2>
          {analysis ? (
            <>
              <div className="job-card-top">
                <div>
                  <div className={cls ? `score-badge ${cls}` : "score-badge"}>{analysis.score}/100</div>
                  <div className="meta" style={{ color: "var(--muted)" }}>
                    {CATEGORY_KEYS[analysis.category] ? t(CATEGORY_KEYS[analysis.category]) : analysis.category}
                  </div>
                </div>
                <span className="tag green">
                  {t("details.ai")}: {AI_PRESENCE_KEYS[analysis.aiPresence] ? t(AI_PRESENCE_KEYS[analysis.aiPresence]) : analysis.aiPresence}
                </span>
              </div>
              <ScoreBar score={analysis.score} />

              <div className="subscore-grid">
                {SUBSCORE_KEYS.map((key) => (
                  <div className="subscore" key={key}>
                    <div className="name">{t(`details.sub.${key}`)}</div>
                    <div className="val">{analysis.subscores[key]}</div>
                  </div>
                ))}
              </div>

              <h3>{t("details.summary")}</h3>
              <p>{analysis.summary}</p>
              <h3>{t("details.seek")}</h3>
              <p>{analysis.whatTheySeek}</p>
              <h3>{t("details.offer")}</h3>
              <p>{analysis.whatTheyOffer}</p>
              <TagRow tags={analysis.technologies} greenFirst />

              <List title={t("details.meets")} items={analysis.meets} />
              <List title={t("details.gaps")} items={analysis.gaps} />
              <List title={t("details.unknowns")} items={analysis.unknowns} />
              <List title={t("details.discardReasons")} items={analysis.discardReasons} />

              {analysis.growth ? (
                <>
                  <h3>{t("details.growth")}</h3>
                  <p>{analysis.growth}</p>
                </>
              ) : null}

              <h3>{t("details.recommendation")}</h3>
              <p>
                <strong>
                  {RECOMMENDATION_KEYS[analysis.recommendation]
                    ? t(RECOMMENDATION_KEYS[analysis.recommendation])
                    : analysis.recommendation}
                </strong>{" "}
                — {analysis.justification}
              </p>
              <p className="footer-note">
                {t("details.footerNote", {
                  model: analysis.model,
                  date: new Date(analysis.createdAt).toLocaleString(locale(lang)),
                })}
              </p>
            </>
          ) : (
            <EmptyState>{t("details.notAnalyzed")}</EmptyState>
          )}
        </section>

        <section className="panel">
          <h2>{t("details.facts")}</h2>
          <div className="fact-list">
            <span className="k">{t("details.f.company")}</span>
            <span>{job.companyName ?? "—"}</span>
            <span className="k">{t("details.f.location")}</span>
            <span>{job.location ?? "—"}</span>
            <span className="k">{t("details.f.mode")}</span>
            <span>{workModeLabel(job.workMode, lang)}</span>
            <span className="k">{t("details.f.posted")}</span>
            <span>{job.postedDate ?? job.postedText ?? "—"}</span>
            <span className="k">{t("details.f.contract")}</span>
            <span>{job.contractType ?? "—"}</span>
            <span className="k">{t("details.f.experience")}</span>
            <span>{job.yearsExperience ?? "—"}</span>
            <span className="k">{t("details.f.languages")}</span>
            <span>{job.languages.length ? job.languages.join(", ") : "—"}</span>
            <span className="k">{t("details.f.salary")}</span>
            <span>{formatSalaryExact(job, lang)}</span>
            <span className="k">{t("details.f.easyApply")}</span>
            <span>{job.easyApply == null ? "—" : job.easyApply ? t("details.yes") : t("details.no")}</span>
            <span className="k">{t("details.f.source")}</span>
            <span>{job.source === "manual" ? t("details.f.sourceManual") : "LinkedIn"}</span>
          </div>

          {job.geoConstraints.length ? (
            <>
              <h3>{t("details.geo")}</h3>
              <ul>
                {job.geoConstraints.map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ul>
            </>
          ) : null}

          <h3>{t("details.techs")}</h3>
          <TagRow tags={job.technologies} />

          <List title={t("details.resp")} items={job.responsibilities} />
          <List title={t("details.must")} items={job.mustHave} />
          <List title={t("details.nice")} items={job.niceToHave} />
          <List title={t("details.benefits")} items={job.benefits} />

          {job.description ? (
            <>
              <h3>{t("details.desc")}</h3>
              <div className="description-box">{job.description}</div>
            </>
          ) : null}
        </section>
      </div>
    </>
  );
}
