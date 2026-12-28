import { parseSalary } from "./normalizer.js";
import type { ParsedSalary } from "../types.js";

export interface ExternalHints {
  title?: string;
  company?: string;
  salaryText?: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
  salaryPeriod?: ParsedSalary["period"] | null;
  descriptionExcerpt?: string;
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/**
 * Consulta la página pública de contratación (destino del botón externo)
 * para completar información que no aparece en LinkedIn. Solo lectura.
 */
export async function fetchExternalHints(url: string): Promise<ExternalHints | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" },
      signal: controller.signal,
      redirect: "follow",
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const ctype = res.headers.get("content-type") ?? "";
    if (!ctype.includes("html")) return null;
    const html = (await res.text()).slice(0, 500_000);

    const hints: ExternalHints = {};
    const metaTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{3,200})["']/i)?.[1] ??
      html.match(/<meta[^>]+content=["']([^"']{3,200})["'][^>]+property=["']og:title["']/i)?.[1] ??
      html.match(/<title[^>]*>([^<]{3,200})<\/title>/i)?.[1];
    const h1 = html.match(/<h1[^>]*>([^<]{3,200})<\/h1>/i)?.[1];
    hints.title = (h1 ?? metaTitle ?? "").replace(/\s+/g, " ").trim() || undefined;
    hints.company = (html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']{2,120})["']/i)?.[1] ??
      undefined) as string | undefined;

    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ");

    const salaryMatch = text.match(
      /((?:€|\$|£)\s?\d[\d.,]*\s?[kKmM]?)\s?(?:–|—|-|a|to)\s?((?:€|\$|£)\s?\d[\d.,]*\s?[kKmM]?)/,
    ) ?? text.match(/(?:€|\$|£)\s?\d[\d.,]*\s?[kKmM]?(?:\s?(?:por|\/)\s?(?:año|year|month|mes|hora|hour))?/);
    if (salaryMatch) {
      hints.salaryText = salaryMatch[0].trim();
      const parsed = parseSalary(hints.salaryText);
      hints.salaryMin = parsed.min;
      hints.salaryMax = parsed.max;
      hints.salaryCurrency = parsed.currency;
      hints.salaryPeriod = parsed.period;
    }
    const excerptMatch = text.match(
      /(?:about (?:the|this) (?:role|job|position)|role overview|job description|about us)[\s\S]{0,600}/i,
    );
    if (excerptMatch) hints.descriptionExcerpt = excerptMatch[0].slice(0, 600);

    return hints;
  } catch {
    return null;
  }
}