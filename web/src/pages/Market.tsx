import { useEffect, useState, type JSX } from "react";
import { api, formatSalaryExact, type MarketNarrative, type MarketStats } from "../api";
import { CATEGORY_KEYS, locale, useI18n } from "../i18n";
import { BarList, EmptyState, ErrorBanner, Panel, StatCard, TagRow } from "../components/ui";

export function Market(): JSX.Element {
  const { lang, t } = useI18n();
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
  if (!stats) return <EmptyState>{t("market.loading")}</EmptyState>;

  const maxEvolution = Math.max(1, ...stats.evolution.map((e) => e.jobs));
  const eur = (n: number | null): string => (n != null ? `€${n.toLocaleString(locale(lang))}` : "—");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Market Intelligence</h1>
          <div className="hint">{t("market.hint", { date: new Date(stats.generatedAt).toLocaleString(locale(lang)) })}</div>
        </div>
      </div>

      <div className="stats-row">
        <StatCard label={t("market.stat.sample")} value={String(stats.totals.jobs)} />
        <StatCard label={t("market.stat.analyzed")} value={String(stats.totals.analyzed)} />
        <StatCard label={t("market.stat.withSalary")} value={String(stats.totals.withSalary)} />
        <StatCard
          label={t("market.stat.median")}
          value={stats.salary.median != null ? `€${Math.round(stats.salary.median / 1000)}k` : "—"}
          green
        />
      </div>

      <div className="market-grid">
        <Panel title={t("market.panel.techs")}>
          {stats.topTechnologies.length ? (
            <BarList items={stats.topTechnologies} />
          ) : (
            <EmptyState>{t("market.empty.nodata")}</EmptyState>
          )}
        </Panel>

        <Panel title={t("market.panel.qa")}>
          <BarList items={stats.qaTools} />
        </Panel>

        <Panel title={t("market.panel.ai")}>
          <div className="bar-list">
            <div className="bar-row">
              <span className="name">MCP</span>
              <span className="track">
                <span style={{ width: `${(stats.aiSignals.mcp / Math.max(1, stats.totals.analyzed)) * 100}%` }} />
              </span>
              <span className="count">{stats.aiSignals.mcp}</span>
            </div>
            <div className="bar-row">
              <span className="name">{t("market.ai.agents")}</span>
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

        <Panel title={t("market.panel.salary")}>
          <p>
            {t("market.salary.range", { min: eur(stats.salary.min), max: eur(stats.salary.max), median: eur(stats.salary.median) })}
          </p>
          {stats.salary.top.length ? (
            <ul>
              {stats.salary.top.map((s, i) => (
                <li key={i}>
                  {s.title} — {s.company ?? ""}:{" "}
                  {formatSalaryExact(
                    {
                      salaryMin: s.min,
                      salaryMax: s.max,
                      salaryCurrency: s.currency,
                      salaryPeriod: s.period,
                    },
                    lang,
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState>{t("market.empty.nosalary")}</EmptyState>
          )}
        </Panel>

        <Panel title={t("market.panel.gaps")}>
          {stats.topGaps.length ? (
            <ul>
              {stats.topGaps.map((g, i) => (
                <li key={i}>
                  {g.text} <em style={{ color: "var(--muted)" }}>(×{g.count})</em>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState>{t("market.empty.nogaps")}</EmptyState>
          )}
        </Panel>

        <Panel title={t("market.panel.skills")}>
          {stats.suggestedSkills.length ? (
            <TagRow tags={stats.suggestedSkills} greenFirst />
          ) : (
            <EmptyState>{t("market.empty.noskills")}</EmptyState>
          )}
        </Panel>

        <Panel title={t("market.panel.evolution")}>
          {stats.evolution.length ? (
            <div className="evolution-chart">
              {stats.evolution.map((e) => (
                <div
                  className="evolution-col"
                  key={e.month}
                  title={t("market.evoTooltip", { month: e.month, n: e.jobs })}
                >
                  <div className="bar" style={{ height: `${(e.jobs / maxEvolution) * 90}px` }} />
                  <span className="lbl">{e.month}</span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState>{t("market.empty.noevo")}</EmptyState>
          )}
        </Panel>

        <Panel title={t("market.panel.dist")}>
          <ul>
            {Object.entries(stats.byWorkMode).map(([mode, count]) => (
              <li key={`w-${mode}`}>
                {mode === "on_site" ? t("workMode.onSite") : t(`workMode.${mode}`)}: {count}
              </li>
            ))}
          </ul>
          <h3>{t("market.dist.cats")}</h3>
          <ul>
            {Object.entries(stats.byCategory).map(([cat, count]) => (
              <li key={cat}>
                {CATEGORY_KEYS[cat] ? t(CATEGORY_KEYS[cat]) : cat}: {count}
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <div style={{ marginTop: 20 }}>
        <Panel title={t("market.panel.synth")}>
          <p className="hint" style={{ color: "var(--muted)", fontSize: 13 }}>
            {t("market.synthHint")}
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
              {synthesizing ? t("market.synthRunning") : t("market.synthBtn")}
            </button>
          </div>
          {narrative ? (
            <>
              {narrative.trends.length ? (
                <>
                  <h3>{t("market.trends")}</h3>
                  <ul>
                    {narrative.trends.map((tr, i) => (
                      <li key={i}>{tr}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              {narrative.skills.length ? (
                <>
                  <h3>{t("market.skills")}</h3>
                  <ul>
                    {narrative.skills.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              {narrative.notes.length ? (
                <>
                  <h3>{t("market.notes")}</h3>
                  <ul>
                    {narrative.notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </>
              ) : null}
            </>
          ) : (
            <EmptyState>{t("market.empty.nosynth")}</EmptyState>
          )}
        </Panel>
      </div>
    </>
  );
}
