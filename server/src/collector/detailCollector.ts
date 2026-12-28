import type { Page } from "playwright";
import { sleep } from "../config.js";
import { BlockedError, detectBlock } from "../auth/authManager.js";
import type { RawScrape } from "../types.js";

/**
 * Extrae los campos crudos de la página de detalle de una oferta.
 *
 * Estrategia (LinkedIn 2026):
 * - Título y empresa/ubicación/modalidad: payload SDUI de rehidratación
 *   (`__como_rehydration__`, textProps con typeStyle titleS / supportiveS).
 * - Chips (modalidad, contrato, seniority), salario publicado, fecha y
 *   descripción: DOM renderizado (innerText), con heurísticos deterministas.
 * - Las clases del redesign están hasheadas, así que no se usan como contrato.
 */
export async function extractJobDetail(page: Page, linkedinId: string, clickForExternal = true): Promise<RawScrape> {
  const url = `https://www.linkedin.com/jobs/view/${linkedinId}/`;
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page
    .waitForFunction(() => (document.body?.innerText ?? "").length > 400, undefined, { timeout: 20000 })
    .catch(() => undefined);
  await sleep(1200);
  if (await detectBlock(page)) {
    throw new BlockedError(`LinkedIn bloqueó el detalle de la oferta ${linkedinId}.`);
  }

  // Nota: sin helpers interiores (funciones nombreadas): tsx/esbuild con
  // keepNames inyecta `__name` que no existe en el navegador.
  const raw = await page.evaluate((jobId: string) => {
    const out: {
      title: string | null;
      company: string | null;
      location: string | null;
      postedText: string | null;
      salaryText: string | null;
      criteria: Array<{ label: string; value: string }>;
      description: string | null;
      easyApply: boolean | null;
      externalUrl: string | null;
      closed: boolean;
    } = {
      title: null,
      company: null,
      location: null,
      postedText: null,
      salaryText: null,
      criteria: [],
      description: null,
      easyApply: null,
      externalUrl: null,
      closed: false,
    };

    const bodyText = document.body?.innerText ?? "";
    const lines = bodyText.split("\n");

    /* ---- 1. Payload SDUI: title + supportive (company • location (mode)) ---- */
    let payloadText: string | null = null;
    const scripts = document.querySelectorAll("script");
    for (let i = 0; i < scripts.length; i++) {
      const t = scripts[i].textContent ?? "";
      if (t.includes(jobId) && t.includes("titleS") && t.includes("__como_rehydration__")) {
        if (!payloadText || t.length > payloadText.length) payloadText = t;
      }
    }
    if (payloadText) {
      const m = payloadText.match(/__como_rehydration__\.push\('(\d+):([\s\S]*)'\)\s*;?\s*$/);
      const body = m ? m[2] : payloadText;
      const candidates: string[] = [body];
      let un1 = "";
      for (let i = 0; i < body.length; i++) {
        const ch = body[i];
        if (ch === "\\" && i + 1 < body.length) {
          const nx = body[i + 1];
          if (nx === "n") {
            un1 += "\n";
            i++;
            continue;
          }
          if (nx === "t") {
            un1 += "\t";
            i++;
            continue;
          }
          if (nx === "r") {
            un1 += "\r";
            i++;
            continue;
          }
          un1 += nx;
          i++;
          continue;
        }
        un1 += ch;
      }
      candidates.push(un1);
      let data: unknown = null;
      for (const c of candidates) {
        try {
          data = JSON.parse(c);
          break;
        } catch {
          /* siguiente candidato */
        }
      }
      if (data !== null) {
        const stack: unknown[] = [data];
        while (stack.length > 0) {
          const node = stack.pop();
          if (Array.isArray(node)) {
            for (let i = 0; i < node.length; i++) stack.push(node[i]);
            continue;
          }
          if (node && typeof node === "object") {
            const obj = node as Record<string, unknown>;
            const textProps = obj["textProps"] as Record<string, unknown> | undefined;
            if (textProps && Array.isArray(textProps["children"])) {
              const style = String(textProps["typeStyle"] ?? "");
              for (const c of textProps["children"] as unknown[]) {
                if (typeof c !== "string" || !c.trim()) continue;
                if (style === "titleS" && !out.title) out.title = c.trim();
                if (style === "supportiveS" && !out.company) out.company = c.trim();
              }
            }
            for (const k of Object.keys(obj)) stack.push(obj[k]);
          }
        }
      }
    }

    // supportiveS: "Empresa • Ubicación (Modalidad)"
    if (out.company) {
      const supportive = out.company;
      const dot = supportive.indexOf("•");
      if (dot > 0) {
        out.company = supportive.slice(0, dot).trim() || null;
        const rest = supportive.slice(dot + 1).trim();
        const paren = rest.match(/\(([^)]*)\)/);
        out.location = rest.replace(/\([^)]*\)/, "").trim() || null;
        if (paren && paren[1]) {
          out.criteria.push({ label: "Work mode", value: paren[1].trim() });
        }
      }
    }

    // Fallback de título: en el DOM renderizado el título es la línea útil
    // siguiente a la línea de empresa (el titleS del payload a veces viene
    // como referencia bindable sin literal).
    if (out.company && !out.title) {
      let compIdx = -1;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].trim() === out.company) {
          compIdx = i;
          break;
        }
      }
      if (compIdx >= 0) {
        for (let i = compIdx + 1; i < Math.min(compIdx + 4, lines.length); i++) {
          const t = lines[i].trim();
          if (!t) continue;
          if (t.includes("·") || /hace|personas|clic|compartido/i.test(t)) break;
          if (t.length > 90) break;
          out.title = t;
          break;
        }
      }
    }

    /* ---- 2. DOM renderizado: chips, salario, fecha, descripción ---- */
    const chipRe =
      /^(En remoto|Remoto|Remote|Híbrido|Hybrid|Presencial|On[- ]?site|Jornada completa|Full[- ]?time|Jornada parcial|Part[- ]?time|Contrato|Contract|Freelance|B2B|Prácticas|Internship|Mid-Senior level|Senior level|Entry level|Associate level|Director level|Executive level|Mid-Senior|Senior|Junior|Trainee|Associate)$/i;

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].trim();
      if (!l) continue;
      if (chipRe.test(l) && out.criteria.length < 6 && !out.criteria.some((c) => c.value === l)) {
        if (/remoto|remota|remote|híbrid|hybrid|presencial|on[- ]?site/i.test(l)) {
          const dup = out.criteria.some((c) => c.label === "Work mode");
          if (!dup) out.criteria.push({ label: "Work mode", value: l });
        } else if (/jornada|full-time|full time|part-time|part time|contract|contrato|freelance|b2b|prácticas|internship/i.test(l)) {
          out.criteria.push({ label: "Employment type", value: l });
        } else {
          out.criteria.push({ label: "Experience level", value: l });
        }
      }
      if (
        !out.salaryText &&
        l.length < 100 &&
        /[€$£]/.test(l) &&
        /^\s*[\d]/.test(l) &&
        /[-–]|(?:\ba\s|\bto\s)/.test(l) &&
        !/premium/i.test(l)
      ) {
        out.salaryText = l;
      }
      if (!out.postedText && /^Publicado[\s\u00a0]+hace/i.test(l) && l.length < 90) {
        out.postedText = l;
      }
    }
    // Salario de una sola línea (p. ej. "50K €/año").
    if (!out.salaryText) {
      const wholeMoneyRe =
        /^\s*(?:€|\$|£)\s*\d[\d.,]*\s?[kKmM]?\s*(?:\/\s?(?:año|mes|hora|día|year|month|hour|day))?\s*$|^\s*\d[\d.,]*\s?[kKmM]?\s?(?:€|\$|£)\s*(?:\/\s?(?:año|mes|hora|día|year|month|hour|day))?\s*$/;
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i].trim();
        if (l.length < 100 && wholeMoneyRe.test(l)) {
          out.salaryText = l;
          break;
        }
      }
    }
    if (!out.postedText) {
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i].trim();
        if (l.length < 90 && /hace \d+ (día|días|semana|semanas|mes|meses|hora|horas)/i.test(l)) {
          out.postedText = l;
          break;
        }
      }
    }

    /* ---- 3. Descripción: bloque más grande que NO incluye el título ---- */
    const divs = document.querySelectorAll("div");
    let best = 0;
    for (let i = 0; i < divs.length; i++) {
      const el = divs[i] as HTMLElement;
      const t = el.innerText ?? "";
      if (t.length <= 300) continue;
      if (t.length > bodyText.length - 80) continue;
      if (out.title && t.includes(out.title)) continue;
      if (t.length > best) {
        best = t.length;
        out.description = t.trim();
      }
    }
    if (out.description) {
      // Corta el bloque de promo/comparación de candidatos al inicio real.
      const dl = out.description.split("\n");
      for (let i = 0; i < dl.length; i++) {
        if (
          /^(Acerca del empleo|About the job|Sobre el empleo|Sobre este empleo|Descripción del puesto|About this job|Job description|El puesto)\b/i.test(
            dl[i].trim(),
          )
        ) {
          out.description = dl.slice(i).join("\n").trim();
          break;
        }
      }
      // Salario publicado dentro del texto (p. ej. "Retribución: entre 37.000€ y 41.000€").
      if (!out.salaryText) {
        for (const l of dl) {
          if (/retribución|salario|salary|compensation|remuneration|rango salarial/i.test(l) && l.length < 200) {
            out.salaryText = l.trim();
            break;
          }
        }
      }
    }

    /* ---- 4. Estado de aplicación ---- */
    out.closed = /no longer accepting applications|no longer accepting|application closed/i.test(
      bodyText.slice(0, 6000),
    );
    const externalHint = /gestionadas fuera de LinkedIn|managed outside LinkedIn|company website|sitio de la empresa/i.test(
      bodyText.slice(0, 8000),
    );
    const ctas = document.querySelectorAll<HTMLElement>(
      "button[class*='apply'], a[class*='apply'], button[class*='cta'], a[class*='cta']",
    );
    let applyText: string | null = null;
    for (let i = 0; i < ctas.length; i++) {
      const t = (ctas[i].textContent ?? "").trim();
      if (/solicitar|apply|aplicar/i.test(t)) {
        applyText = t;
        break;
      }
    }
    if (externalHint) out.easyApply = false;
    else if (applyText && !/easy\s*apply/i.test(applyText)) out.easyApply = null; // se resuelve con click
    else if (/easy\s*apply/i.test(applyText ?? "")) out.easyApply = true;

    return out;
  }, linkedinId);

  // Si el botón de aplicar es externo pero no expone href, se identifica el destino con Playwright.
  if (clickForExternal && !raw.externalUrl && raw.easyApply !== true) {
    const external = await clickPrimaryCta(page);
    if (external) raw.externalUrl = external;
  }
  if (raw.externalUrl && raw.easyApply === null) raw.easyApply = false;

  return { linkedinId, url, ...raw };
}

/** Hace clic en el CTA principal y devuelve la URL externa destino (popup o navegación). */
async function clickPrimaryCta(page: Page): Promise<string | null> {
  const initialUrl = page.url();
  const candidates = [
    "button:has-text('Solicitar')",
    "a:has-text('Solicitar')",
    "button:has-text('Apply')",
    "a:has-text('Apply')",
    "button:has-text('Aplicar')",
    "a:has-text('Aplicar')",
    ".top-card-layout__cta--primary",
    ".apply-button",
    "button[class*='apply']",
  ];
  for (const sel of candidates) {
    const el = page.locator(sel).first();
    if ((await el.count()) === 0) continue;
    const [popup] = await Promise.all([
      page.waitForEvent("popup", { timeout: 4000 }).catch(() => null),
      el.click({ timeout: 3000 }).catch(() => null),
    ]);
    if (popup) {
      await popup.waitForLoadState("domcontentloaded").catch(() => undefined);
      const u = popup.url();
      await popup.close().catch(() => undefined);
      if (u && !u.includes("linkedin.com")) return u;
      return null;
    }
    await sleep(1000);
    const current = page.url();
    if (current !== initialUrl && !current.includes("/jobs/view/")) return current;
    const modal = await page.locator(".jobs-easy-apply-modal, div[role='dialog']").count();
    if (modal > 0) {
      await page.keyboard.press("Escape").catch(() => undefined);
      await sleep(300);
      return null;
    }
  }
  return null;
}