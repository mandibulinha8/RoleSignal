import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase, type DB } from "../src/db/index.js";
import { DEFAULT_SETTINGS, loadSettings } from "../src/db/repos.js";
import {
  buildCvPrompt,
  CvProfileSchema,
  extractCvText,
  findCvFile,
  importProfileFromCv,
  listCvFiles,
  resolveCvPath,
  sanitizeQueries,
  type CvProfile,
} from "../src/profile/cvImporter.js";

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rolesignal-cv-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeDb(): DB {
  return openDatabase(":memory:");
}

const CV_TEXT = [
  "Jane Doe — QA Automation Engineer.",
  "6 años de experiencia en automatización de pruebas con Playwright, Selenium y Cypress.",
  "TypeScript, JavaScript, Java y Python. Jenkins, Docker, CI/CD.",
  "Reside en España. Interesado en remoto.",
].join("\n");

function fakeProfile(overrides: Partial<CvProfile> = {}): CvProfile {
  return {
    profile:
      "QA Automation Engineer senior con 6 años de experiencia en Playwright, Selenium y Cypress. Reside en España.",
    positions: ["Senior QA Automation Engineer", "SDET"],
    keywords: ["QA Automation", "Playwright"],
    locations: ["España", "Remoto desde España"],
    queries: [
      {
        name: "QA · España",
        keywords: "QA Automation",
        location: "España",
        remote: true,
        tpr: "r2592000",
        experience: [3, 4],
      },
    ],
    ...overrides,
  };
}

describe("listCvFiles / findCvFile", () => {
  it("incluye solo .pdf/.txt/.md (sin README) y ordena por fecha (más reciente primero)", () => {
    const dir = tempDir();
    fs.writeFileSync(path.join(dir, "a.txt"), "aa");
    fs.writeFileSync(path.join(dir, "b.md"), "bb");
    fs.writeFileSync(path.join(dir, "README.md"), "guía");
    fs.writeFileSync(path.join(dir, "foto.png"), "x");
    fs.writeFileSync(path.join(dir, "cv.docx"), "x");
    fs.mkdirSync(path.join(dir, "subdir"));

    const old = new Date("2026-01-01T10:00:00Z");
    const fresh = new Date("2026-06-01T10:00:00Z");
    fs.utimesSync(path.join(dir, "a.txt"), old, old);
    fs.utimesSync(path.join(dir, "b.md"), fresh, fresh);
    fs.utimesSync(path.join(dir, "README.md"), old, old);

    const files = listCvFiles(dir).map((c) => path.basename(c.file));
    expect(files).toEqual(["b.md", "a.txt"]);
    expect(findCvFile(dir)?.file).toBe(path.join(dir, "b.md"));
  });

  it("devuelve null si no hay CV o la carpeta no existe", () => {
    expect(findCvFile(tempDir())).toBeNull();
    expect(findCvFile(path.join(tempDir(), "no-existe"))).toBeNull();
  });
});

describe("extractCvText", () => {
  it("lee .txt y .md como texto plano", async () => {
    const dir = tempDir();
    const txt = path.join(dir, "cv.txt");
    const md = path.join(dir, "cv.md");
    fs.writeFileSync(txt, CV_TEXT, "utf8");
    fs.writeFileSync(md, `# CV\n\n${CV_TEXT}`, "utf8");
    expect(await extractCvText(txt)).toBe(CV_TEXT);
    expect(await extractCvText(md)).toContain(CV_TEXT);
  });
});

describe("resolveCvPath", () => {
  it("deja pasar rutas absolutas", () => {
    // Ruta absoluta válida en cualquier plataforma (Windows: `C:\...`, POSIX: `/...`).
    const abs = path.resolve(process.cwd(), "cv", "mi.pdf");
    expect(resolveCvPath(abs)).toBe(abs);
  });

  it("resuelve relativas contra la raíz del repo si no existen en el cwd", () => {
    const resolved = resolveCvPath("cv/no-existe.pdf");
    expect(path.isAbsolute(resolved)).toBe(true);
    expect(resolved.toLowerCase()).toContain(`${path.sep}cv${path.sep}`.toLowerCase());
  });
});

describe("CvProfileSchema", () => {
  it("normaliza experience devuelto como string numérico", () => {
    const parsed = CvProfileSchema.parse({
      profile: "x".repeat(30),
      positions: [],
      keywords: [],
      locations: [],
      queries: [{ keywords: "QA", location: "España", remote: true, experience: ["4", "5"] }],
    });
    expect(parsed.queries[0].experience).toEqual([4, 5]);
  });
});

describe("sanitizeQueries", () => {
  it("filtra queries sin keywords o ubicación y sanea tpr/experience", () => {
    const fallback = DEFAULT_SETTINGS.queries;
    const result = sanitizeQueries(
      [
        { keywords: "QA", location: "España", remote: true, tpr: "r9999999" as never, experience: [3, 99] },
        { keywords: "  ", location: "Madrid", remote: false },
        { keywords: "SDET", location: "   ", remote: false },
      ],
      fallback,
    );
    expect(result).toHaveLength(1);
    expect(result[0].tpr).toBeNull();
    expect(result[0].experience).toEqual([3]);
    expect(result[0].name).toBe("QA");
  });

  it("conserva las queries actuales si ninguna generada es usable", () => {
    const fallback = DEFAULT_SETTINGS.queries;
    expect(sanitizeQueries([], fallback)).toBe(fallback);
    expect(
      sanitizeQueries([{ keywords: "", location: "", remote: false }], fallback),
    ).toBe(fallback);
  });
});

describe("buildCvPrompt", () => {
  it("incluye el texto del CV y las reglas de salida", () => {
    const { system, user } = buildCvPrompt(CV_TEXT);
    expect(user).toContain(CV_TEXT);
    expect(system).toContain("profile");
    expect(system).toContain("queries");
    expect(system).toContain("no inventes");
  });
});

describe("importProfileFromCv", () => {
  it("guarda perfil, puestos, keywords, locations y queries generados por el LLM", async () => {
    const db = makeDb();
    const dir = tempDir();
    const cvFile = path.join(dir, "mi-cv.txt");
    fs.writeFileSync(cvFile, CV_TEXT, "utf8");

    const before = loadSettings(db);
    const result = await importProfileFromCv({
      db,
      cvFile,
      chat: async () => fakeProfile(),
    });

    expect(result.cvFile).toBe(cvFile);
    expect(result.settings.profile).toContain("QA Automation Engineer senior");
    expect(result.settings.positions).toEqual(["Senior QA Automation Engineer", "SDET"]);
    expect(result.settings.keywords).toEqual(["QA Automation", "Playwright"]);
    expect(result.settings.locations).toEqual(["España", "Remoto desde España"]);
    expect(result.settings.queries).toEqual([
      {
        name: "QA · España",
        keywords: "QA Automation",
        location: "España",
        remote: true,
        tpr: "r2592000",
        experience: [3, 4],
      },
    ]);
    // El resto de la configuración no se toca.
    expect(result.settings.weights).toEqual(before.weights);
    expect(loadSettings(db).profile).toBe(result.settings.profile);
  });

  it("auto-detecta el CV de la carpeta si no se pasa ruta", async () => {
    const db = makeDb();
    const dir = tempDir();
    fs.writeFileSync(path.join(dir, "unico-cv.txt"), CV_TEXT, "utf8");

    const result = await importProfileFromCv({
      db,
      cvDir: dir,
      chat: async () => fakeProfile(),
    });
    expect(result.cvFile).toBe(path.join(dir, "unico-cv.txt"));
  });

  it("falla con mensaje claro si no hay CV ni en la carpeta ni por ruta", async () => {
    const db = makeDb();
    await expect(importProfileFromCv({ db, cvDir: tempDir(), chat: async () => fakeProfile() })).rejects.toThrow(
      /No hay ningún CV/,
    );
    await expect(
      importProfileFromCv({ db, cvFile: path.join(tempDir(), "falta.pdf"), chat: async () => fakeProfile() }),
    ).rejects.toThrow(/No existe el archivo/);
  });

  it("falla si el CV extraído está vacío o es ilegible", async () => {
    const db = makeDb();
    const dir = tempDir();
    const cvFile = path.join(dir, "vacio.txt");
    fs.writeFileSync(cvFile, "  ", "utf8");
    await expect(importProfileFromCv({ db, cvFile, chat: async () => fakeProfile() })).rejects.toThrow(
      /vacío o ilegible/,
    );
  });

  it("mantiene las queries previas si el LLM no devuelve ninguna válida", async () => {
    const db = makeDb();
    const dir = tempDir();
    const cvFile = path.join(dir, "mi-cv.txt");
    fs.writeFileSync(cvFile, CV_TEXT, "utf8");

    const result = await importProfileFromCv({
      db,
      cvFile,
      chat: async () => fakeProfile({ queries: [] }),
    });
    expect(result.settings.queries).toEqual(DEFAULT_SETTINGS.queries);
  });
});
