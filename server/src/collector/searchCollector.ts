import type { Page } from "playwright";
import type { JobQuery, Listing } from "../types.js";
import { randomThrottle, sleep } from "../config.js";
import { BlockedError, detectBlock } from "../auth/authManager.js";

/** Construye la URL de búsqueda de LinkedIn Jobs para una query configurable. */
export function searchUrl(query: JobQuery, start: number): string {
  const params = new URLSearchParams();
  if (query.keywords) params.set("keywords", query.keywords);
  if (query.location) params.set("location", query.location);
  if (query.remote) params.set("f_WT", "2");
  if (query.tpr) params.set("f_TPR", query.tpr);
  if (query.experience?.length) params.set("f_E", query.experience.join(","));
  params.set("position", "1");
  params.set("start", String(start));
  return `https://www.linkedin.com/jobs/search/?${params.toString()}`;
}

interface RawCard {
  id: string;
  url: string;
  title: string | null;
  company: string | null;
  location: string | null;
  easyApply: boolean;
}

/**
 * Extrae las tarjetas de la página de resultados.
 * LinkedIn 2026: cada tarjeta es un div[componentkey="job-card-component-ref-<id>"]
 * (sin href); el id sale del atributo. Se combinan con anclas /jobs/view/ del
 * layout antiguo por compatibilidad.
 */
async function readCards(page: Page): Promise<RawCard[]> {
  return page.evaluate(() => {
    const out: Array<{
      id: string;
      url: string;
      title: string | null;
      company: string | null;
      location: string | null;
      easyApply: boolean;
    }> = [];
    const seenIds = new Set<string>();
    const cards = document.querySelectorAll('[componentkey^="job-card-component-ref-"]');
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i] as HTMLElement;
      const key = card.getAttribute("componentkey") ?? "";
      const m = key.match(/job-card-component-ref-(\d+)/);
      if (!m || seenIds.has(m[1])) continue;
      seenIds.add(m[1]);
      const lines: string[] = [];
      for (const l of (card.innerText ?? "").split("\n")) {
        const t = l.trim();
        if (t) lines.push(t);
      }
      const title = (lines[0] ?? "").replace(/\s*\(Empleo verificado\)\s*$/i, "").trim() || null;
      out.push({
        id: m[1],
        url: `https://www.linkedin.com/jobs/view/${m[1]}/`,
        title,
        company: lines[1] ?? null,
        location: lines[2] ?? null,
        easyApply: /easy\s*apply/i.test(card.textContent ?? ""),
      });
    }
    // Layout antiguo: anclas directas a la oferta.
    const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href*="/jobs/view/"]'));
    for (const a of anchors) {
      const m = a.href.match(/\/jobs\/view\/(\d+)/);
      if (!m || seenIds.has(m[1])) continue;
      seenIds.add(m[1]);
      out.push({
        id: m[1],
        url: a.href.split("?")[0],
        title: (a.textContent ?? "").trim() || null,
        company: null,
        location: null,
        easyApply: /easy\s*apply/i.test(a.closest("div")?.textContent ?? ""),
      });
    }
    return out;
  });
}

async function waitForResults(page: Page): Promise<void> {
  await page
    .waitForSelector('[componentkey^="job-card-component-ref-"], a[href*="/jobs/view/"], .jobs-search-results__list', {
      timeout: 15000,
    })
    .catch(() => undefined);
  await sleep(600);
}

/**
 * La lista de resultados virtualiza: solo hay tarjetas renderizadas cerca del
 * viewport. Se hace scroll del contenedor de resultados (o de la página) para
 * forzar el render completo hasta `maxItems` o estabilización.
 */
async function scrollAndReadCards(page: Page, maxItems: number): Promise<RawCard[]> {
  let best: RawCard[] = [];
  for (let i = 0; i < 12; i++) {
    const cards = await readCards(page);
    if (cards.length > best.length) best = cards;
    if (best.length >= maxItems) break;
    const moved = await page.evaluate(() => {
      const card = document.querySelector('[componentkey^="job-card-component-ref-"]');
      if (!card) return 0;
      let el: HTMLElement | null = card as HTMLElement;
      let hops = 0;
      let movedCount = 0;
      while (el && hops < 14) {
        if (el.scrollHeight > el.clientHeight + 100 && el.clientHeight > 200) {
          el.scrollTop += 900;
          movedCount++;
        }
        el = el.parentElement;
        hops++;
      }
      return movedCount;
    });
    if (moved === 0) {
      await page.mouse.move(300, 450).catch(() => undefined);
      await page.mouse.wheel(0, 1200).catch(() => undefined);
    }
    await sleep(500);
  }
  const cards = await readCards(page);
  if (cards.length > best.length) best = cards;
  return best;
}

export interface SearchOptions {
  maxTotal: number;
  throttleMin?: number;
  throttleMax?: number;
  onQuery?: (name: string) => void;
}

export interface SearchResult {
  listings: Listing[];
  errors: string[];
}

/**
 * Recorre las queries de búsqueda y acumula ofertas visibles sin duplicados.
 * Respeta el límite total y hace pacing conservador entre páginas.
 */
export async function collectListings(page: Page, queries: JobQuery[], opts: SearchOptions): Promise<SearchResult> {
  const seen = new Map<string, Listing>();
  const errors: string[] = [];
  const pagesPerQuery = 4; // 4 × 25 = 100 máximo por query; el límite global manda.

  for (const query of queries) {
    if (seen.size >= opts.maxTotal) break;
    opts.onQuery?.(query.name ?? query.keywords);
    let addedThisQuery = 0;
    for (let pageIndex = 0; pageIndex < pagesPerQuery; pageIndex++) {
      if (seen.size >= opts.maxTotal) break;
      const start = pageIndex * 25;
      const url = searchUrl(query, start);
      try {
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
      } catch (e) {
        errors.push(`Navegación falló (${query.name ?? query.keywords}, start=${start}): ${(e as Error).message}`);
        break;
      }
      await waitForResults(page);
      if (await detectBlock(page)) {
        throw new BlockedError(`LinkedIn bloqueó la búsqueda "${query.name ?? query.keywords}".`);
      }
      const remaining = Math.min(25, opts.maxTotal - seen.size);
      const cards = await scrollAndReadCards(page, Math.max(1, remaining));
      let added = 0;
      for (const card of cards) {
        if (seen.has(card.id)) continue;
        if (seen.size >= opts.maxTotal) break;
        seen.set(card.id, {
          linkedinId: card.id,
          url: card.url,
          title: card.title ?? undefined,
          company: card.company ?? undefined,
          location: card.location ?? undefined,
          easyApply: card.easyApply,
        });
        added++;
      }
      addedThisQuery += added;
      if (added === 0 && pageIndex > 0) break; // sin resultados nuevos: última página
      if (cards.length === 0) break;
      if (seen.size >= opts.maxTotal) break;
      await sleep(randomThrottle(opts.throttleMin, opts.throttleMax));
    }
    if (addedThisQuery === 0) {
      errors.push(`Query "${query.name ?? query.keywords}" no devolvió ofertas.`);
    }
  }

  return { listings: [...seen.values()], errors };
}

/** Extrae el id de LinkedIn de una URL de oferta (para importación manual). */
export function linkedinIdFromUrl(url: string): string | null {
  const m = url.match(/\/jobs\/view\/(\d+)/);
  return m ? m[1] : null;
}