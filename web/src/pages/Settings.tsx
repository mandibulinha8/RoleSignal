import { useEffect, useState, type JSX } from "react";
import { api, type JobQuery, type Settings } from "../api";
import { useI18n, type Lang } from "../i18n";
import { ErrorBanner, Panel } from "../components/ui";

const WEIGHT_KEYS: Array<[keyof Settings["weights"], string]> = [
  ["technical", "details.sub.technical"],
  ["location", "details.sub.location"],
  ["salary", "details.sub.salary"],
  ["experience", "details.sub.experience"],
  ["ai", "details.sub.ai"],
];

export function SettingsPage(): JSX.Element {
  const { setLang, t } = useI18n();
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
  if (!form) return <ErrorBanner message={t("settings.loading")} />;

  const splitList = (text: string): string[] =>
    text
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);

  const changeLanguage = (next: Lang) => {
    setLang(next);
    setForm((f) => (f ? { ...f, language: next } : f));
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      let queries: JobQuery[];
      try {
        queries = JSON.parse(queriesText) as JobQuery[];
        if (!Array.isArray(queries)) throw new Error(t("settings.errQueriesArray"));
      } catch (e) {
        throw new Error(t("settings.errQueries", { msg: (e as Error).message }));
      }
      const patch: Partial<Settings> = {
        language: form.language,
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
      setToast(t("settings.saved"));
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
      setToast(t("settings.importToast", { name }));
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
          <h1>{t("nav.settings")}</h1>
          <div className="hint">{t("settings.hint")}</div>
        </div>
        <button className="btn btn-primary" disabled={saving} onClick={() => void save()}>
          {saving ? t("settings.saving") : t("settings.save")}
        </button>
      </div>

      {error ? <ErrorBanner message={error} /> : null}

      <div className="settings-form">
        <Panel title={t("settings.panel.language")}>
          <p style={{ color: "var(--muted)", fontSize: 13, margin: "0 0 12px" }}>{t("settings.languageHint")}</p>
          <label className="field">
            <span>{t("settings.panel.language")}</span>
            <select
              value={form.language}
              onChange={(e) => changeLanguage(e.target.value as Lang)}
              style={{ maxWidth: 260 }}
            >
              <option value="es">{t("settings.languageEs")}</option>
              <option value="en">{t("settings.languageEn")}</option>
            </select>
          </label>
        </Panel>

        <Panel title={t("settings.panel.profile")}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <button className="btn btn-ghost btn-sm" disabled={importing || saving} onClick={() => void importCv()}>
              {importing ? t("settings.importing") : t("settings.importCv")}
            </button>
            <span style={{ color: "var(--muted)", fontSize: 12.5 }}>{t("settings.importHint")}</span>
          </div>
          <label className="field">
            <span>{t("settings.profileDesc")}</span>
            <textarea value={form.profile} onChange={(e) => setForm({ ...form, profile: e.target.value })} />
          </label>
          <div className="form-grid">
            <label className="field">
              <span>{t("settings.positions")}</span>
              <textarea value={positionsText} onChange={(e) => setPositionsText(e.target.value)} />
            </label>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <label className="field">
                <span>{t("settings.locations")}</span>
                <input value={locationsText} onChange={(e) => setLocationsText(e.target.value)} />
              </label>
              <label className="field">
                <span>{t("settings.desiredSalary")}</span>
                <input
                  value={form.desiredSalary ?? ""}
                  onChange={(e) => setForm({ ...form, desiredSalary: e.target.value || null })}
                  placeholder={t("settings.desiredSalaryPh")}
                />
              </label>
              <label className="field">
                <span>{t("settings.excluded")}</span>
                <input value={excludedText} onChange={(e) => setExcludedText(e.target.value)} />
              </label>
            </div>
          </div>
        </Panel>

        <Panel title={t("settings.panel.queries")}>
          <label className="field">
            <span>{t("settings.queriesHint")}</span>
            <textarea
              style={{ minHeight: 220, fontFamily: "Consolas, monospace", fontSize: 12.5 }}
              value={queriesText}
              onChange={(e) => setQueriesText(e.target.value)}
            />
          </label>
        </Panel>

        <Panel title={t("settings.panel.weights")}>
          <p style={{ color: "var(--muted)", fontSize: 13, margin: "0 0 12px" }}>{t("settings.weightsHint")}</p>
          <div className="form-grid">
            {WEIGHT_KEYS.map(([key, labelKey]) => (
              <label className="field" key={key}>
                <span>
                  {t(labelKey)}: {form.weights[key]}%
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

        <Panel title={t("settings.panel.llm")}>
          <div className="form-grid">
            <label className="field">
              <span>{t("settings.llmEndpoint")}</span>
              <input value={form.llmBaseUrl} onChange={(e) => setForm({ ...form, llmBaseUrl: e.target.value })} />
            </label>
            <label className="field">
              <span>{t("settings.llmModel")}</span>
              <input value={form.llmModel} onChange={(e) => setForm({ ...form, llmModel: e.target.value })} />
            </label>
          </div>
        </Panel>

        <Panel title={t("settings.panel.collection")}>
          <div className="form-grid">
            <label className="field">
              <span>{t("settings.maxJobs")}</span>
              <input
                type="number"
                min={1}
                max={200}
                value={form.maxJobsPerRun}
                onChange={(e) => setForm({ ...form, maxJobsPerRun: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>{t("settings.throttleMin")}</span>
              <input
                type="number"
                value={form.throttleMsMin}
                onChange={(e) => setForm({ ...form, throttleMsMin: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>{t("settings.throttleMax")}</span>
              <input
                type="number"
                value={form.throttleMsMax}
                onChange={(e) => setForm({ ...form, throttleMsMax: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>{t("settings.stale")}</span>
              <input
                type="number"
                value={form.staleDays}
                onChange={(e) => setForm({ ...form, staleDays: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>{t("settings.interval")}</span>
              <input
                type="number"
                min={1}
                value={form.runIntervalHours}
                onChange={(e) => setForm({ ...form, runIntervalHours: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span>{t("settings.headless")}</span>
              <select
                value={form.headless}
                onChange={(e) => setForm({ ...form, headless: e.target.value as Settings["headless"] })}
              >
                <option value="auto">{t("settings.headlessAuto")}</option>
                <option value="always">{t("settings.headlessAlways")}</option>
                <option value="never">{t("settings.headlessNever")}</option>
              </select>
            </label>
          </div>
          <label className="field checkbox-field" style={{ marginTop: 12 }}>
            <input
              type="checkbox"
              checked={form.schedulerEnabled}
              onChange={(e) => setForm({ ...form, schedulerEnabled: e.target.checked })}
            />
            <span>{t("settings.schedulerOn")}</span>
          </label>
        </Panel>
      </div>

      {toast ? <div className="toast ok">{toast}</div> : null}
    </>
  );
}
