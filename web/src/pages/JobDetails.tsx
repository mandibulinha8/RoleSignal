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
import { EmptyState, ErrorBanner, ScoreBar, TagRow } from "../components/ui";

const SUBSCORE_LABELS: Array<[keyof Analysis["subscores"], string]> = [
  ["technical", "Compatibilidad técnica"],
  ["location", "Modalidad y ubicación"],
  ["salary", "Salario y condiciones"],
  ["experience", "Experiencia y seniority"],
  ["ai", "IA y agentes"],
];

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
  if (!data) return <EmptyState>Cargando oferta…</EmptyState>;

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
            ← Volver al feed
          </Link>
          <h1 style={{ marginTop: 6 }}>{job.title}</h1>
          <div className="hint">
            {[job.companyName ?? "Empresa desconocida", workModeLabel(job.workMode), job.location]
              .filter(Boolean)
              .join(" · ")}
            {" · "}
            {relativeDays(job.postedDate ?? job.firstSeenAt)}
          </div>
        </div>
        <div className="detail-actions" style={{ margin: 0 }}>
          <a className="btn btn-sm" href={job.canonicalUrl} target="_blank" rel="noreferrer">
            Ver en LinkedIn ↗
          </a>
          <a className="btn btn-sm btn-primary" href={job.externalUrl ?? job.canonicalUrl} target="_blank" rel="noreferrer">
            {job.externalUrl ? "Aplicar en empresa ↗" : "Aplicar ↗"}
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
                  {s}
                </option>
              ),
            )}
          </select>
        </div>
      </div>

      <div className="details-grid">
        <section className="panel">
          <h2>Análisis del LLM</h2>
          {analysis ? (
            <>
              <div className="job-card-top">
                <div>
                  <div className={cls ? `score-badge ${cls}` : "score-badge"}>{analysis.score}/100</div>
                  <div className="meta" style={{ color: "var(--muted)" }}>{analysis.category}</div>
                </div>
                <span className="tag green">IA: {analysis.aiPresence}</span>
              </div>
              <ScoreBar score={analysis.score} />

              <div className="subscore-grid">
                {SUBSCORE_LABELS.map(([key, label]) => (
                  <div className="subscore" key={key}>
                    <div className="name">{label}</div>
                    <div className="val">{analysis.subscores[key]}</div>
                  </div>
                ))}
              </div>

              <h3>Resumen</h3>
              <p>{analysis.summary}</p>
              <h3>Qué busca la empresa</h3>
              <p>{analysis.whatTheySeek}</p>
              <h3>Qué ofrece la empresa</h3>
              <p>{analysis.whatTheyOffer}</p>
              <TagRow tags={analysis.technologies} greenFirst />

              <List title="Requisitos que cumplo" items={analysis.meets} />
              <List title="Requisitos que no cumplo" items={analysis.gaps} />
              <List title="Se desconoce" items={analysis.unknowns} />
              <List title="Posibles motivos de descarte" items={analysis.discardReasons} />

              {analysis.growth ? (
                <>
                  <h3>Crecimiento profesional</h3>
                  <p>{analysis.growth}</p>
                </>
              ) : null}

              <h3>Recomendación</h3>
              <p>
                <strong>{analysis.recommendation}</strong> — {analysis.justification}
              </p>
              <p className="footer-note">
                Modelo {analysis.model} · {new Date(analysis.createdAt).toLocaleString("es-ES")} · sub-puntuaciones del
                LLM, puntuación ponderada por tus pesos.
              </p>
            </>
          ) : (
            <EmptyState>Esta oferta todavía no ha sido analizada por el LLM.</EmptyState>
          )}
        </section>

        <section className="panel">
          <h2>Hechos de la oferta</h2>
          <div className="fact-list">
            <span className="k">Empresa</span>
            <span>{job.companyName ?? "—"}</span>
            <span className="k">Ubicación</span>
            <span>{job.location ?? "—"}</span>
            <span className="k">Modalidad</span>
            <span>{workModeLabel(job.workMode)}</span>
            <span className="k">Publicada</span>
            <span>{job.postedDate ?? job.postedText ?? "—"}</span>
            <span className="k">Contrato</span>
            <span>{job.contractType ?? "—"}</span>
            <span className="k">Experiencia</span>
            <span>{job.yearsExperience ?? "—"}</span>
            <span className="k">Idiomas</span>
            <span>{job.languages.length ? job.languages.join(", ") : "—"}</span>
            <span className="k">Salario</span>
            <span>{formatSalaryExact(job)}</span>
            <span className="k">Easy Apply</span>
            <span>{job.easyApply == null ? "—" : job.easyApply ? "sí" : "no"}</span>
            <span className="k">Origen</span>
            <span>{job.source === "manual" ? "importación manual" : "LinkedIn"}</span>
          </div>

          {job.geoConstraints.length ? (
            <>
              <h3>Restricciones geográficas</h3>
              <ul>
                {job.geoConstraints.map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ul>
            </>
          ) : null}

          <h3>Tecnologías detectadas</h3>
          <TagRow tags={job.technologies} />

          <List title="Responsabilidades" items={job.responsibilities} />
          <List title="Requisitos obligatorios" items={job.mustHave} />
          <List title="Requisitos deseables" items={job.niceToHave} />
          <List title="Beneficios" items={job.benefits} />

          {job.description ? (
            <>
              <h3>Descripción original</h3>
              <div className="description-box">{job.description}</div>
            </>
          ) : null}
        </section>
      </div>
    </>
  );
}