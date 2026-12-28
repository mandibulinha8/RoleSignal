import { useEffect, useState, type JSX } from "react";
import { api, formatSalaryExact, type MarketNarrative, type MarketStats } from "../api";
import { BarList, EmptyState, ErrorBanner, Panel, StatCard, TagRow } from "../components/ui";

export function Market(): JSX.Element {
  const [stats, setStats] = useState<MarketStats | null>(null);
  const [narrative, setNarrative] = useState<MarketNarrative | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [synthesizing, setSynthesizing] = useState(false);

  useEffect(() => {
    api
      .market()
      .then((r) => {
        setStats(r.stats);
        setNarrative(r.snapshot?.narrative ?? null);
      })
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <ErrorBanner message={error} />;
  if (!stats) return <EmptyState>Calculando estadísticas…</EmptyState>;

  const maxEvolution = Math.max(1, ...stats.evolution.map((e) => e.jobs));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Market Intelligence</h1>
          <div className="hint">
            Estadísticas de tu muestra de ofertas (no del mercado general). Generadas el{" "}
            {new Date(stats.generatedAt).toLocaleString("es-ES")}.
          </div>
        </div>
      </div>

      <div className="stats-row">
        <StatCard label="Ofertas en la muestra" value={String(stats.totals.jobs)} />
        <StatCard label="Analizadas" value={String(stats.totals.analyzed)} />
        <StatCard label="Con salario publicado" value={String(stats.totals.withSalary)} />
        <StatCard
          label="Salario mediano publicado"
          value={stats.salary.median != null ? `€${Math.round(stats.salary.median / 1000)}k` : "—"}
          green
        />
      </div>

      <div className="market-grid">
        <Panel title="Tecnologías más demandadas">
          {stats.topTechnologies.length ? (
            <BarList items={stats.topTechnologies} />
          ) : (
            <EmptyState>Sin datos todavía.</EmptyState>
          )}
        </Panel>

        <Panel title="Herramientas de QA (frecuencia)">
          <BarList items={stats.qaTools} />
        </Panel>

        <Panel title="Demanda de IA, agentes y LLMs">
          <div className="bar-list">
            <div className="bar-row">
              <span className="name">MCP</span>
              <span className="track">
                <span style={{ width: `${(stats.aiSignals.mcp / Math.max(1, stats.totals.analyzed)) * 100}%` }} />
              </span>
              <span className="count">{stats.aiSignals.mcp}</span>
            </div>
            <div className="bar-row">
              <span className="name">Agentes</span>
              <span className="track">
                <span style={{ width: `${(stats.aiSignals.agents / Math.max(1, stats.totals.analyzed)) * 100}%` }} />
              </span>
              <span className="count">{stats.aiSignals.agents}</span>
            </div>
            <div className="bar-row">
              <span className="name">LLMs</span>
              <span className="track">
                <span style={{ width: `${(stats.aiSignals.llm / Math.max(1, stats.totals.analyzed)) * 100}%` }} />
              </span>
              <span className="count">{stats.aiSignals.llm}</span>
            </div>
            <div className="bar-row">
              <span className="name">AI Testing</span>
              <span className="track">
                <span style={{ width: `${(stats.aiSignals.aiTesting / Math.max(1, stats.totals.analyzed)) * 100}%` }} />
              </span>
              <span className="count">{stats.aiSignals.aiTesting}</span>
            </div>
          </div>
        </Panel>

        <Panel title="Salarios publicados">
          <p>
            Rango: {stats.salary.min != null ? `€${stats.salary.min.toLocaleString("es-ES")}` : "—"} –{" "}
            {stats.salary.max != null ? `€${stats.salary.max.toLocaleString("es-ES")}` : "—"} · mediana{" "}
            {stats.salary.median != null ? `€${stats.salary.median.toLocaleString("es-ES")}` : "—"}
          </p>
          {stats.salary.top.length ? (
            <ul>
              {stats.salary.top.map((s, i) => (
                <li key={i}>
                  {s.title} — {s.company ?? ""}:{" "}
                  {formatSalaryExact({
                    salaryMin: s.min,
                    salaryMax: s.max,
                    salaryCurrency: s.currency,
                    salaryPeriod: s.period,
                  })}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState>Ninguna oferta publica salario.</EmptyState>
          )}
        </Panel>

        <Panel title="Requisitos repetidos que aún no cumplo">
          {stats.topGaps.length ? (
            <ul>
              {stats.topGaps.map((g, i) => (
                <li key={i}>
                  {g.text} <em style={{ color: "var(--muted)" }}>(×{g.count})</em>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState>Sin carencias repetidas en la muestra.</EmptyState>
          )}
        </Panel>

        <Panel title="Habilidades para mejorar empleabilidad">
          {stats.suggestedSkills.length ? (
            <TagRow tags={stats.suggestedSkills} greenFirst />
          ) : (
            <EmptyState>Tu perfil ya cubre las tecnologías dominantes de la muestra.</EmptyState>
          )}
        </Panel>

        <Panel title="Evolución de la demanda (por mes de aparición)">
          {stats.evolution.length ? (
            <div className="evolution-chart">
              {stats.evolution.map((e) => (
                <div className="evolution-col" key={e.month} title={`${e.month}: ${e.jobs} ofertas`}>
                  <div className="bar" style={{ height: `${(e.jobs / maxEvolution) * 90}px` }} />
                  <span className="lbl">{e.month}</span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState>Sin histórico todavía.</EmptyState>
          )}
        </Panel>

        <Panel title="Distribución por modalidad y categoría">
          <ul>
            {Object.entries(stats.byWorkMode).map(([mode, count]) => (
              <li key={`w-${mode}`}>
                {mode}: {count}
              </li>
            ))}
          </ul>
          <h3>Categorías de compatibilidad</h3>
          <ul>
            {Object.entries(stats.byCategory).map(([cat, count]) => (
              <li key={cat}>
                {cat}: {count}
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <div style={{ marginTop: 20 }}>
        <Panel title="Síntesis del LLM (tendencias y habilidades)">
          <p className="hint" style={{ color: "var(--muted)", fontSize: 13 }}>
            La síntesis diferencia lo observado en tu muestra de posibles conclusiones generales del mercado.
          </p>
          <div className="detail-actions">
            <button
              className="btn btn-primary btn-sm"
              disabled={synthesizing}
              onClick={() => {
                setSynthesizing(true);
                void api
                  .synthesize()
                  .then((r) => setNarrative(r.narrative))
                  .catch((e) => setError(e.message))
                  .finally(() => setSynthesizing(false));
              }}
            >
              {synthesizing ? "Generando…" : "Generar síntesis con LLM"}
            </button>
          </div>
          {narrative ? (
            <>
              {narrative.trends.length ? (
                <>
                  <h3>Tendencias</h3>
                  <ul>
                    {narrative.trends.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              {narrative.skills.length ? (
                <>
                  <h3>Habilidades recomendadas</h3>
                  <ul>
                    {narrative.skills.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              {narrative.notes.length ? (
                <>
                  <h3>Notas</h3>
                  <ul>
                    {narrative.notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </>
              ) : null}
            </>
          ) : (
            <EmptyState>Sin síntesis generada todavía.</EmptyState>
          )}
        </Panel>
      </div>
    </>
  );
}