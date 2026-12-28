import { useEffect, useState, type JSX } from "react";
import { api, type JobQuery, type Settings } from "../api";
import { ErrorBanner, Panel } from "../components/ui";

export function SettingsPage(): JSX.Element {
  const [form, setForm] = useState<Settings | null>(null);
  const [positionsText, setPositionsText] = useState("");
  const [keywordsText, setKeywordsText] = useState("");
  const [excludedText, setExcludedText] = useState("");
  const [queriesText, setQueriesText] = useState("");
  const [locationsText, setLocationsText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);

  const applySettings = (s: Settings) => {
    setForm(s);
    setPositionsText(s.positions.join("\n"));
    setKeywordsText(s.keywords.join(", "));
    setExcludedText(s.excludedCompanies.join(", "));
    setLocationsText(s.locations.join(", "));
    setQueriesText(JSON.stringify(s.queries, null, 2));
  };

  useEffect(() => {
    void api
      .settings()
      .then(applySettings)
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  if (error) return <ErrorBanner message={error} />;
  if (!form) return <ErrorBanner message="Cargando ajustes…" />;

  const splitList = (text: string): string[] =>
    text
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      let queries: JobQuery[];
      try {
        queries = JSON.parse(queriesText) as JobQuery[];
        if (!Array.isArray(queries)) throw new Error("queries debe ser un array");
      } catch (e) {
        throw new Error(`Búsquedas no válidas: ${(e as Error).message}`);
      }
      const patch: Partial<Settings> = {
        profile: form.profile,
        positions: splitList(positionsText),
        locations: splitList(locationsText),
        keywords: splitList(keywordsText),
        excludedCompanies: splitList(excludedText),
        desiredSalary: form.desiredSalary,
        weights: form.weights,
        llmBaseUrl: form.llmBaseUrl,
        llmModel: form.llmModel,
        queries,
        runIntervalHours: form.runIntervalHours,
        schedulerEnabled: form.schedulerEnabled,
        maxJobsPerRun: form.maxJobsPerRun,
        headless: form.headless,
        throttleMsMin: form.throttleMsMin,
        throttleMsMax: form.throttleMsMax,
        staleDays: form.staleDays,
      };
      const next = await api.saveSettings(patch);
      setForm(next);
      setToast("Ajustes guardados.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const setWeight = (key: keyof Settings["weights"], value: number) =>
    setForm((f) => (f ? { ...f, weights: { ...f.weights, [key]: value } } : f));

  const importCv = async () => {
    setImporting(true);
    setError(null);
    try {
      const { cvFile, settings } = await api.importCv();
      applySettings(settings);
      const name = cvFile.split(/[\\/]/).pop() ?? cvFile;
      setToast(`Perfil importado desde ${name}. Revisa y guarda si quieres ajustar algo.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setImporting(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Ajustes</h1>
          <div className="hint">Perfil, búsquedas, pesos de compatibilidad y límites de la recopilación.</div>
        </div>
        <button className="btn btn-primary" disabled={saving} onClick={() => void save()}>
          {saving ? "Guardando…" : "Guardar cambios"}
        </button>
      </div>

      {error ? <ErrorBanner message={error} /> : null}

      <div className="settings-form">
        <Panel title="Perfil profesional">
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <button className="btn btn-ghost btn-sm" disabled={importing || saving} onClick={() => void importCv()}>
              {importing ? "Importando CV…" : "Importar CV"}
            </button>
            <span style={{ color: "var(--muted)", fontSize: 12.5 }}>
              Lee el CV más reciente de la carpeta <code>cv/</code> del repo y personaliza perfil, puestos,
              palabras clave, ubicaciones y búsquedas con el LLM local.
            </span>
          </div>
          <label className="field">
            <span>Descripción del perfil (la usa el LLM en cada análisis)</span>
            <textarea value={form.profile} onChange={(e) => setForm({ ...form, profile: e.target.value })} />
          </label>
          <div className="form-grid">
            <label className="field">
              <span>Puestos de interés (uno por línea)</span>
              <textarea value={positionsText} onChange={(e) => setPositionsText(e.target.value)} />
            </label>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <label className="field">
                <span>Ubicaciones prioritarias (separadas por coma)</span>
                <input value={locationsText} onChange={(e) => setLocationsText(e.target.value)} />
              </label>
              <label className="field">
                <span>Salario deseado</span>
                <input
                  value={form.desiredSalary ?? ""}
                  onChange={(e) => setForm({ ...form, desiredSalary: e.target.value || null })}
                  placeholder="p. ej. 75k–90k"
                />
              </label>
              <label className="field">
                <span>Empresas excluidas (separadas por coma)</span>
                <input value={excludedText} onChange={(e) => setExcludedText(e.target.value)} />
              </label>
            </div>
          </div>
        </Panel>

        <Panel title="Búsquedas (queries)">
          <label className="field">
            <span>
              JSON de búsquedas: keywords, location, remote, tpr (r86400 = 24h, r604800 = semana, r2592000 = mes),
              experience (f_E)
            </span>
            <textarea
              style={{ minHeight: 220, fontFamily: "Consolas, monospace", fontSize: 12.5 }}
              value={queriesText}
              onChange={(e) => setQueriesText(e.target.value)}
            />
          </label>
        </Panel>

        <Panel title="Pesos de compatibilidad">
          <p style={{ color: "var(--muted)", fontSize: 13, margin: "0 0 12px" }}>
            El LLM puntúa cada criterio 0-100 y el scorer pondera con estos pesos (suma ideal ≈ 100).
          </p>
          <div className="form-grid">
            {(
              [
                ["technical", "Compatibilidad técnica"],
                ["location", "Modalidad y ubicación"],
                ["salary", "Salario y condiciones"],
                ["experience", "Experiencia y seniority"],
                ["ai", "IA y agentes"],
              ] as Array<[keyof Settings["weights"], string]>
            ).map(([key, label]) => (
              <label className="field" key={key}>
                <span>
                  {label}: {form.weights[key]}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={60}
                  value={form.weights[key]}
                  onChange={(e) => setWeight(key, Number(e.target.value))}
                />
              </label>
            ))}
          </div>
        </Panel>

        <Panel title="LLM local">
          <div className="form-grid">
            <label className="field">
              <span>Endpoint (compatible OpenAI)</span>
              <input value={form.llmBaseUrl} onChange={(e) => setForm({ ...form, llmBaseUrl: e.target.value })} />
            </label>
            <label className="field">
              <span>Modelo</span>
              <input value={form.llmModel} onChange={(e) => setForm({ ...form, llmModel: e.target.value })} />
            </label>
          </div>
        </Panel>

        <Panel title="Recopilación y scheduler">
          <div className="form-grid">
            <label className="field">
              <span>Máximo de ofertas por ejecución</span>
              <input
                type="number"
                min={1}
                max={200}
                value={form.maxJobsPerRun}
                onChange={(e) => setForm({ ...form, maxJobsPerRun: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>Throttle mínimo (ms)</span>
              <input
                type="number"
                value={form.throttleMsMin}
                onChange={(e) => setForm({ ...form, throttleMsMin: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>Throttle máximo (ms)</span>
              <input
                type="number"
                value={form.throttleMsMax}
                onChange={(e) => setForm({ ...form, throttleMsMax: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>Días hasta marcar sin actualizar</span>
              <input
                type="number"
                value={form.staleDays}
                onChange={(e) => setForm({ ...form, staleDays: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>Frecuencia del scheduler (horas)</span>
              <input
                type="number"
                min={1}
                value={form.runIntervalHours}
                onChange={(e) => setForm({ ...form, runIntervalHours: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>Modo de navegador</span>
              <select
                value={form.headless}
                onChange={(e) => setForm({ ...form, headless: e.target.value as Settings["headless"] })}
              >
                <option value="auto">Auto (visible si hace falta login)</option>
                <option value="always">Siempre headless</option>
                <option value="never">Siempre visible</option>
              </select>
            </label>
          </div>
          <label className="field checkbox-field" style={{ marginTop: 12 }}>
            <input
              type="checkbox"
              checked={form.schedulerEnabled}
              onChange={(e) => setForm({ ...form, schedulerEnabled: e.target.checked })}
            />
            <span>Activar recopilación programada (tarea configurable)</span>
          </label>
        </Panel>
      </div>

      {toast ? <div className="toast ok">{toast}</div> : null}
    </>
  );
}