import crypto from "node:crypto";
import type { ParsedSalary, RawScrape, WorkMode } from "../types.js";

/* ------------------------------------------------------------- tecnologías */

const TECH_TERMS: Array<{ name: string; re: RegExp }> = [
  { name: "Playwright", re: /\bplaywright\b/i },
  { name: "Selenium", re: /\bselenium\b/i },
  { name: "Cypress", re: /\bcypress\b/i },
  { name: "Appium", re: /\bappium\b/i },
  { name: "TestNG", re: /\btestng\b/i },
  { name: "JUnit", re: /\bjunit\b/i },
  { name: "pytest", re: /\bpytest\b/i },
  { name: "Robot Framework", re: /\brobot\s*framework\b/i },
  { name: "Allure", re: /\ballure\b/i },
  { name: "Jest", re: /\bjest\b/i },
  { name: "Vitest", re: /\bvitest\b/i },
  { name: "TypeScript", re: /\btypescript\b/i },
  { name: "JavaScript", re: /\bjavascript\b/i },
  { name: "Java", re: /\bjava\b/i },
  { name: "Python", re: /\bpython\b/i },
  { name: "Kotlin", re: /\bkotlin\b/i },
  { name: "Golang", re: /\bgolang\b/i },
  { name: "C#", re: /\bc#|\bcsharp\b/i },
  { name: "SQL", re: /\bsql\b/i },
  { name: "PostgreSQL", re: /\bpostgresql\b|\bpostgres\b/i },
  { name: "MySQL", re: /\bmysql\b/i },
  { name: "MongoDB", re: /\bmongodb\b/i },
  { name: "Docker", re: /\bdocker\b/i },
  { name: "Kubernetes", re: /\bkubernetes\b|\bk8s\b/i },
  { name: "Jenkins", re: /\bjenkins\b/i },
  { name: "GitHub Actions", re: /\bgithub\s*actions\b/i },
  { name: "GitLab CI", re: /\bgitlab\s*ci\b/i },
  { name: "CI/CD", re: /\bci\s*\/?\s*cd\b/i },
  { name: "AWS", re: /\baws\b/i },
  { name: "Azure", re: /\bazure\b/i },
  { name: "GCP", re: /\bgcp\b|\bgoogle\s*cloud\b/i },
  { name: "Terraform", re: /\bterraform\b/i },
  { name: "REST APIs", re: /\brest\b|\brestful\b/i },
  { name: "GraphQL", re: /\bgraphql\b/i },
  { name: "Kafka", re: /\bkafka\b/i },
  { name: "React", re: /\breact\b/i },
  { name: "Node.js", re: /\bnode(?:\.js)?\b/i },
  { name: "LLMs", re: /\bllms?\b/i },
  { name: "AI Testing", re: /\bai[-\s]?(?:powered|driven|testing|quality|based)\b/i },
  { name: "AI Agents", re: /\bagents?\b|\bagentes?\b|\bagentic\b/i },
  { name: "MCP", re: /\bmcp\b|\bmodel context protocol\b/i },
  { name: "RAG", re: /\brag\b|\bretrieval[-\s]augmented\b/i },
  { name: "Prompt Engineering", re: /\bprompt(?:s|ing)?\b/i },
  { name: "OpenAI", re: /\bopenai\b/i },
  { name: "LangChain", re: /\blangchain\b/i },
];

export function extractTechnologies(text: string): string[] {
  const found: string[] = [];
  for (const term of TECH_TERMS) {
    if (term.re.test(text)) found.push(term.name);
  }
  return found;
}

/* ----------------------------------------------------------------- salario */

function toSalaryNumber(raw: string, suffix?: string): number {
  let value: number;
  const isDecimal = /\d[.,]\d{1,2}(?!\d)/.test(raw);
  const thousands = /^\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?$/.test(raw);
  if (thousands) {
    value = Number(raw.replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", "."));
  } else if (isDecimal) {
    value = Number(raw.replace(",", "."));
  } else {
    value = Number(raw.replace(/[.,]/g, ""));
  }
  if (suffix === "k" || suffix === "K") value *= 1000;
  if (suffix === "m" || suffix === "M") value *= 1_000_000;
  return Math.round(value);
}

/** Interpreta cadenas de salario tipo "€70.000 - €90.000 al año", "$120k/yr", "25-35 €/h". */
export function parseSalary(text: string | null): ParsedSalary {
  const empty: ParsedSalary = { min: null, max: null, currency: null, period: "unknown" };
  if (!text) return empty;
  const t = text.toLowerCase();

  let currency: string | null = null;
  if (/€|eur|euro/.test(t)) currency = "EUR";
  else if (/\$|usd|dollar/.test(t)) currency = "USD";
  else if (/£|gbp|pound/.test(t)) currency = "GBP";

  let period: ParsedSalary["period"] = "unknown";
  if (/\bmes|month|mensual|monthly/.test(t)) period = "month";
  else if (/año|year|anual|annual|\byr\b/.test(t)) period = "year";
  else if (/hora|hour|hourly/.test(t)) period = "hour";
  else if (/día|day|daily/.test(t)) period = "day";

  const matches = [...t.matchAll(/(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*([km])?\b/g)];
  const values: number[] = [];
  for (const m of matches) {
    const v = toSalaryNumber(m[1], m[2]);
    if (v >= 5 && v <= 2_000_000) values.push(v);
  }
  if (values.length === 0) return { min: null, max: null, currency, period };
  const min = Math.min(...values.slice(0, 2));
  const max = Math.max(...values.slice(0, 2));
  return { min, max, currency, period };
}

/* ------------------------------------------------------- modalidad y geo */

export function detectWorkMode(location: string | null, description: string | null, criteria: string): WorkMode {
  // La ubicación de LinkedIn manda cuando la explicita.
  const loc = (location ?? "").toLowerCase();
  if (/\bhybrid|híbrid|mixto/.test(loc)) return "hybrid";
  if (/\bremote|remot/.test(loc)) return "remote";
  if (/on[-\s]?site|onsite|presencial|in[-\s]?office|oficina/.test(loc)) return "on_site";
  const hay = `${criteria} ${(description ?? "").slice(0, 3000)}`.toLowerCase();
  if (/\bhybrid|híbrid|blended|mixto/.test(hay)) return "hybrid";
  if (/\bremote\b|remoto|remota|work from home|teletrabajo|home office|full remote/.test(hay)) return "remote";
  if (/on[-\s]?site|onsite|presencial|in office|in-office/.test(hay)) return "on_site";
  return "unknown";
}

export function detectGeoConstraints(text: string): string[] {
  if (!text) return [];
  const lines = text
    .split(/\n|(?<=\.)\s+(?=[A-ZÁÉÍÓÚÑÜ])/)
    .map((l) => l.trim())
    .filter((l) => l.length > 3 && l.length < 220);
  const re =
    /residen|residir|live[sd]?\s+in|based\s+in|from\s+home|time\s*zone|timezone|work\s+authori|right\s+to\s+work|debes?\s+(?:vivir|residir)|candidates?\s+(?:in|based|located)|located\s+in|must\s+be\s+(?:in|based)|relocation/i;
  const hits = lines.filter((l) => re.test(l));
  return hits.slice(0, 6);
}

/* ------------------------------------------------- experiencia e idiomas */

export function extractYearsExperience(criteria: Array<{ label: string; value: string }>, text: string): string | null {
  for (const c of criteria) {
    if (/experience|años|years/i.test(c.label)) {
      const m = c.value.match(/(\d+)\s*\+?/);
      if (m) return `${m[1]}+`;
      if (/mid|senior|seniority/i.test(c.value)) return null;
    }
  }
  const m = (text ?? "").match(/(\d{1,2})\s*\+?\s*(?:años|years)\s*(?:of\s*)?(?:experience|de\s+experiencia|experiencia)/i);
  if (m) return `${m[1]}+`;
  const m2 = (text ?? "").match(/(?:minimum|at least|mínimo(?:s)?|al menos)\s+(\d{1,2})\s*(?:años|years)/i);
  if (m2) return `${m2[1]}+`;
  return null;
}

export function extractLanguages(criteria: Array<{ label: string; value: string }>): string[] {
  for (const c of criteria) {
    if (/language|idioma/i.test(c.label)) {
      return c.value
        .split(/[,;•]/)
        .map((s) => s.trim())
        .filter((s) => s.length > 1 && s.length < 40)
        .slice(0, 8);
    }
  }
  return [];
}

export function extractContractType(
  criteria: Array<{ label: string; value: string }>,
  text: string,
): string | null {
  for (const c of criteria) {
    if (/employment type|contract type|tipo (de )?contrato|contract/i.test(c.label)) {
      const v = c.value.toLowerCase();
      if (/jornada completa|full[-\s]?time/.test(v)) return "full_time";
      if (/jornada parcial|part[-\s]?time/.test(v)) return "part_time";
      if (/contract|contractor|b2b|freelance/.test(v)) return "contract";
      if (/intern|práctic/.test(v)) return "internship";
      return c.value.toLowerCase();
    }
  }
  const t = (text ?? "").toLowerCase();
  if (/jornada completa|full[-\s]?time/.test(t)) return "full_time";
  if (/jornada parcial|part[-\s]?time/.test(t)) return "part_time";
  if (/\bcontract\b|contractor|\bb2b\b|freelance/.test(t)) return "contract";
  if (/\binternship\b|prácticas|intern\b/.test(t)) return "internship";
  return null;
}

/* ------------------------------------------------------- secciones texto */

const SECTION_PATTERNS = {
  responsibilities:
    /responsibilities|what you (?:'ll|will|ll)? ?do|about the (?:role|position|job)|funciones|tu (?:día|dia) (?:a|en)|lo que (?:harás|haces)|what you will be doing|key responsibilities/i,
  mustHave:
    /requirements|requisitos|what you (?:'ll|will) ?need|perfil|required|qualifications|must have|about you|que buscas|experiencia (?:mínima|requerida)/i,
  niceToHave: /nice[-\s]?to[-\s]?have|deseable|nice to have|preferable|bonus points|nos (?:encantaría|gustaría)/i,
  benefits:
    /benefits|beneficios|perks|what we offer|lo que ofrecemos|ofrecemos|compensation and benefits|retribución y beneficios|que ofrecemos/i,
};

function isBulletLine(line: string): boolean {
  const l = line.trim();
  if (!l || l.length > 160) return false;
  if (/^[•▪●·‣⁃*–-]\s/.test(l)) return true;
  return l.length < 140 && !/[.:]$/.test(l) ? true : /^[A-ZÁÉÍÓÚÑ0-9]/.test(l) && l.length < 100;
}

/** Extrae las líneas de una sección (lista de viñetas) tras un encabezado. */
function extractSection(description: string, re: RegExp, max = 12): string[] {
  const lines = description.split("\n").map((l) => l.trim());
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].length < 90 && re.test(lines[i])) {
      start = i;
      break;
    }
  }
  if (start === -1) return [];
  const out: string[] = [];
  let blanks = 0;
  for (let i = start + 1; i < lines.length && out.length < max; i++) {
    const l = lines[i];
    if (!l) {
      blanks++;
      if (blanks >= 2) break;
      continue;
    }
    blanks = 0;
    if (l.length < 90 && Object.values(SECTION_PATTERNS).some((r) => r !== re && r.test(l) && l.length < 60)) {
      // encabezado de otra sección
      if (/^[A-ZÁÉÍÓÚÑ\s&,'()–-]{4,60}$/.test(l)) break;
    }
    if (isBulletLine(l)) out.push(l.replace(/^[•▪●·‣⁃*-]\s*/, ""));
  }
  return out;
}

/* ------------------------------------------------------------ fecha posta */

/** Convierte "Hace 3 días" / "3 weeks ago" / "Just posted" a fecha ISO. */
export function parsePostedDate(text: string | null): string | null {
  if (!text) return null;
  const t = text.toLowerCase();
  const now = Date.now();
  if (/just posted|acaba de publicarse|hace \d+ (minuto|minute)|hora|hour/.test(t)) {
    const h = t.match(/(\d+)\s*(?:horas?|hours?)/);
    const mins = t.match(/(\d+)\s*(?:minutos?|minutes?)/);
    if (h) return new Date(now - Number(h[1]) * 3600_000).toISOString().slice(0, 10);
    if (mins) return new Date(now - Number(mins[1]) * 60_000).toISOString().slice(0, 10);
    return new Date(now).toISOString().slice(0, 10);
  }
  const m = t.match(/(\d+)\s*(d[ií]as?|days?|semanas?|weeks?|meses?|months?)/);
  if (m) {
    const n = Number(m[1]);
    const unit = m[2];
    let ms = 0;
    if (/d[ií]a|day/.test(unit)) ms = n * 86_400_000;
    else if (/semana|week/.test(unit)) ms = n * 7 * 86_400_000;
    else ms = n * 30 * 86_400_000;
    return new Date(now - ms).toISOString().slice(0, 10);
  }
  const iso = t.match(/(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  return null;
}

/* --------------------------------------------------------------- normalizer */

export interface NormalizedJob {
  linkedinId: string;
  canonicalUrl: string;
  externalUrl: string | null;
  title: string;
  companyName: string | null;
  location: string | null;
  workMode: WorkMode;
  postedDate: string | null;
  postedText: string | null;
  description: string | null;
  responsibilities: string[];
  mustHave: string[];
  niceToHave: string[];
  technologies: string[];
  yearsExperience: string | null;
  languages: string[];
  contractType: string | null;
  salary: ParsedSalary;
  benefits: string[];
  geoConstraints: string[];
  easyApply: boolean | null;
  closed: boolean;
  contentHash: string;
}

/** Convierte el scrape crudo en una oferta normalizada y determinista. */
export function normalizeJob(raw: RawScrape): NormalizedJob {
  const description = raw.description ?? "";
  const criteriaValues = raw.criteria.map((c) => `${c.label}: ${c.value}`).join("\n");
  const fullText = `${raw.title ?? ""}\n${criteriaValues}\n${description}`;

  const salary = parseSalary(raw.salaryText);
  const technologies = extractTechnologies(fullText);

  return {
    linkedinId: raw.linkedinId,
    canonicalUrl: raw.url,
    externalUrl: raw.externalUrl,
    title: raw.title?.trim() || `Oferta ${raw.linkedinId}`,
    companyName: raw.company?.trim() || null,
    location: raw.location?.trim() || null,
    workMode: detectWorkMode(raw.location, description, criteriaValues),
    postedDate: parsePostedDate(raw.postedText),
    postedText: raw.postedText,
    description: description || null,
    responsibilities: extractSection(description, SECTION_PATTERNS.responsibilities),
    mustHave: extractSection(description, SECTION_PATTERNS.mustHave),
    niceToHave: extractSection(description, SECTION_PATTERNS.niceToHave),
    technologies,
    yearsExperience: extractYearsExperience(raw.criteria, description),
    languages: extractLanguages(raw.criteria),
    contractType: extractContractType(raw.criteria, description),
    salary,
    benefits: extractSection(description, SECTION_PATTERNS.benefits, 10),
    geoConstraints: detectGeoConstraints(`${description}\n${criteriaValues}`),
    easyApply: raw.easyApply,
    closed: raw.closed,
    contentHash: sha256(
      [
        raw.title ?? "",
        raw.company ?? "",
        raw.location ?? "",
        raw.salaryText ?? "",
        description.slice(0, 20000),
      ].join("|"),
    ),
  };
}

export function sha256(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex").slice(0, 32);
}