/**
 * Importación de perfil desde el CV del usuario.
 *
 * Cada instalación del repo es una persona: deposita su CV en `cv/`
 * (.pdf, .txt o .md) y el LLM local deriva de él el perfil, los puestos de
 * interés, las palabras clave, las ubicaciones y las queries de búsqueda.
 */
import fs from "node:fs";
import path from "node:path";
import { PDFParse } from "pdf-parse";
import { z } from "zod";
import { REPO_ROOT } from "../config.js";
import { chatJson } from "../llm/client.js";
import type { DB } from "../db/index.js";
import { loadSettings, saveSettings } from "../db/repos.js";
import type { JobQuery, Settings } from "../types.js";

export const CV_DIR = path.join(REPO_ROOT, "cv");

const CV_EXTENSIONS = [".pdf", ".txt", ".md"];

/* ------------------------------------------------------- selección de CV */

export interface CvCandidate {
  file: string;
  mtimeMs: number;
}

/** CVs disponibles en una carpeta (más reciente primero). Ignora otros ficheros y el README. */
export function listCvFiles(cvDir: string = CV_DIR): CvCandidate[] {
  if (!fs.existsSync(cvDir)) return [];
  return fs
    .readdirSync(cvDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(cvDir, entry.name))
    .filter((file) => {
      if (!CV_EXTENSIONS.includes(path.extname(file).toLowerCase())) return false;
      return path.basename(file).toLowerCase() !== "readme.md";
    })
    .map((file) => ({ file, mtimeMs: fs.statSync(file).mtimeMs }))
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
}

/** CV activo: el más reciente de `cv/`. Null si la carpeta no existe o está vacía. */
export function findCvFile(cvDir: string = CV_DIR): CvCandidate | null {
  return listCvFiles(cvDir)[0] ?? null;
}

/** Resuelve una ruta de CV relativa tanto al cwd como a la raíz del repo. */
export function resolveCvPath(candidate: string): string {
  if (path.isAbsolute(candidate)) return candidate;
  const fromCwd = path.resolve(process.cwd(), candidate);
  if (fs.existsSync(fromCwd)) return fromCwd;
  return path.resolve(REPO_ROOT, candidate);
}

/* ---------------------------------------------------------- extracción */

/** Texto plano del CV: .pdf vía pdf-parse v2, .txt/.md tal cual. */
export async function extractCvText(filePath: string): Promise<string> {
  const ext = path.extname(filePath).toLowerCase();
  const buffer = fs.readFileSync(filePath);
  if (ext === ".pdf") {
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      return result.text.trim();
    } finally {
      await parser.destroy();
    }
  }
  return buffer.toString("utf8").trim();
}

/* ------------------------------------------------------------- esquema */

const TPR_VALUES = ["r86400", "r604800", "r2592000"] as const;

/** Nivel de experiencia como entero; tolera el string numérico que a veces devuelve el LLM ("4"). */
const experienceLevel = z.preprocess(
  (v) => (typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v.trim()) : v),
  z.number().int().min(1).max(6),
);

const QuerySchema = z.object({
  name: z.string().optional(),
  keywords: z.string(),
  location: z.string(),
  remote: z.boolean(),
  tpr: z.enum(TPR_VALUES).nullable().optional(),
  experience: z.array(experienceLevel).optional(),
});

export const CvProfileSchema = z.object({
  profile: z.string().min(20),
  positions: z.array(z.string()).max(15),
  keywords: z.array(z.string()).max(10),
  locations: z.array(z.string()).max(6),
  queries: z.array(QuerySchema).max(6),
});

export type CvProfile = z.infer<typeof CvProfileSchema>;

/* --------------------------------------------------------------- prompt */

/** Prompt que deriva la configuración de búsqueda a partir del texto del CV. */
export function buildCvPrompt(cvText: string): { system: string; user: string } {
  const system = [
    "Eres el asistente de perfil de «RoleSignal».",
    "Recibes el CV en texto de un candidato y produces su configuración de búsqueda de empleo.",
    "",
    "REGLAS:",
    "1. Deriva TODO del CV: no inventes experiencia, tecnologías, formación ni ubicación.",
    "2. Responde solo JSON válido, sin markdown, con estas claves exactas:",
    "   - profile: resumen del candidato en español (4-7 frases densas y factuales): rol y seniority,",
    "     años de experiencia, stack y herramientas principales, formación si destaca, dónde reside y",
    "     preferencias de modalidad o contrato si el CV las indica. Lo usará un analista para puntuar",
    "     ofertas, así que debe ser completo y sin relleno.",
    "   - positions: 8-12 títulos de puesto que correspondan a su experiencia y hacia los que pueda",
    "     evolucionar. En el idioma en que sean más reconocibles en su mercado laboral.",
    "   - keywords: hasta 8 palabras clave de búsqueda (rol, tecnologías, dominios).",
    "   - locations: 2-5 ubicaciones prioritarias derivadas del CV (residencia, país de trabajo,",
    "     «Remoto desde X» si el CV o el perfil lo permiten).",
    "   - queries: 2-4 búsquedas de LinkedIn Jobs que cubran el perfil. Cada una con:",
    "     name (etiqueta corta legible), keywords (cadena de búsqueda; admite OR y \"comillas\"),",
    "     location, remote (boolean), tpr (null, \"r86400\" = 24h, \"r604800\" = semana o \"r2592000\" = mes)",
    "     y experience (subconjunto de [2,3,4,5,6] acorde a la seniority del CV; omite el campo si aplica a todos).",
    "3. Si el CV no está en español, el profile se escribe en español; los títulos de positions pueden",
    "   quedar en su idioma original si es lo habitual en el mercado.",
    "4. No incluyas nada que no pueda justificarse con el CV.",
  ].join("\n");

  const user = `CV DEL CANDIDATO:\n\n${cvText.slice(0, 20000)}`;
  return { system, user };
}

/* ------------------------------------------------------------- import */

const VALID_TPR = new Set<string>(TPR_VALUES);

/** Limpia las queries generadas por el LLM; si ninguna es usable, conserva las actuales. */
export function sanitizeQueries(queries: CvProfile["queries"], fallback: JobQuery[]): JobQuery[] {
  const valid = queries
    .filter((q) => q.keywords.trim() !== "" && q.location.trim() !== "")
    .map((q) => ({
      name: q.name?.trim() || q.keywords.trim(),
      keywords: q.keywords.trim(),
      location: q.location.trim(),
      remote: q.remote,
      tpr: q.tpr && VALID_TPR.has(q.tpr) ? q.tpr : null,
      experience: (q.experience ?? []).filter((n) => Number.isInteger(n) && n >= 1 && n <= 6),
    }));
  return valid.length ? valid : fallback;
}

export interface ImportCvDeps {
  db: DB;
  /** Ruta explícita al CV; si se omite, se auto-detecta en `cv/`. */
  cvFile?: string;
  /** Carpeta donde auto-detectar el CV (por defecto `<repo>/cv`). */
  cvDir?: string;
  /** Texto del CV ya extraído; si se omite, se lee del archivo. */
  cvText?: string;
  /** LLM inyectable para tests; por defecto el endpoint compatible OpenAI de Ajustes. */
  chat?: (opts: { system: string; user: string }) => Promise<CvProfile>;
}

export interface ImportCvResult {
  cvFile: string;
  profile: CvProfile;
  settings: Settings;
}

/** Lee el CV, consulta al LLM y guarda perfil/puestos/keywords/locations/queries en Ajustes. */
export async function importProfileFromCv(deps: ImportCvDeps): Promise<ImportCvResult> {
  let cvFile: string;
  if (deps.cvFile) {
    cvFile = resolveCvPath(deps.cvFile);
    if (!fs.existsSync(cvFile)) throw new Error(`No existe el archivo de CV: ${deps.cvFile}`);
  } else {
    const cvDir = deps.cvDir ?? CV_DIR;
    const found = findCvFile(cvDir);
    if (!found) {
      throw new Error(
        `No hay ningún CV (.pdf, .txt o .md) en ${cvDir}. Coloca uno y reintenta, o pasa la ruta explícita.`,
      );
    }
    cvFile = found.file;
  }

  const cvText = (deps.cvText ?? (await extractCvText(cvFile))).trim();
  if (cvText.length < 50) {
    throw new Error(`El CV parece vacío o ilegible (${path.basename(cvFile)}). Prueba con otro formato o pegando el texto.`);
  }

  const settings = loadSettings(deps.db);
  const chat =
    deps.chat ??
    ((opts: { system: string; user: string }) =>
      chatJson<CvProfile>(
        { baseUrl: settings.llmBaseUrl, model: settings.llmModel, system: opts.system, user: opts.user },
        (raw) => CvProfileSchema.parse(JSON.parse(raw)),
      ));

  const { system, user } = buildCvPrompt(cvText);
  const profile = CvProfileSchema.parse(await chat({ system, user }));

  const next = saveSettings(deps.db, {
    profile: profile.profile.trim(),
    positions: profile.positions.map((s) => s.trim()).filter(Boolean),
    keywords: profile.keywords.map((s) => s.trim()).filter(Boolean),
    locations: profile.locations.map((s) => s.trim()).filter(Boolean),
    queries: sanitizeQueries(profile.queries, settings.queries),
  });

  return { cvFile, profile, settings: next };
}
