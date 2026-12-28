import fs from "node:fs";
import path from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright";
import { BLOCKED_SHOTS_DIR, DATA_DIR, PROFILE_DIR, sleep } from "../config.js";

export interface AuthSession {
  context: BrowserContext;
  page: Page;
  headless: boolean;
}

/** LinkedIn presentó un mecanismo de protección (CAPTCHA / antibot / authwall). */
export class BlockedError extends Error {
  constructor(message = "LinkedIn presentó un mecanismo de protección (CAPTCHA/antibot).") {
    super(message);
    this.name = "BlockedError";
  }
}

/** El usuario no completó el login manual en el tiempo esperado. */
export class NeedLoginError extends Error {
  constructor(message = "Se esperaba inicio de sesión manual en LinkedIn.") {
    super(message);
    this.name = "NeedLoginError";
  }
}

export async function launchContext(headless: boolean): Promise<BrowserContext> {
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
  return chromium.launchPersistentContext(PROFILE_DIR, {
    headless,
    viewport: { width: 1440, height: 900 },
    args: ["--lang=es-ES"],
  });
}

/**
 * ¿Hay sesión iniciada? La cookie `li_at` es la señal fiable; el DOM de la
 * nav ha cambiado entre versiones de LinkedIn, así que sirve de respaldo.
 */
export async function isLoggedIn(page: Page): Promise<boolean> {
  try {
    const cookies = await page.context().cookies("https://www.linkedin.com");
    if (cookies.some((c) => c.name === "li_at")) return true;
    const me = await page
      .locator(".global-nav__me, .global-nav__me-content, div.global-nav__me-icon, img.global-nav__me-photo")
      .count();
    return me > 0;
  } catch {
    return false;
  }
}

/**
 * Mecanismos de protección "duros": desafío visible o texto de seguridad.
 * El reCAPTCHA embebido de LinkedIn está oculto en casi todas las páginas,
 * por eso solo cuenta si es visible.
 */
export async function detectAntibot(page: Page): Promise<boolean> {
  try {
    const captcha = await page.locator(".captcha-frame, #captcha, form.captcha").count();
    if (captcha > 0) return true;
    const captchaFrame = page.locator("iframe[src*='captcha']").first();
    if ((await captchaFrame.count()) > 0 && (await captchaFrame.isVisible().catch(() => false))) return true;
    const text = (await page.evaluate(() => (document.body?.innerText ?? "").slice(0, 1500))) ?? "";
    if (/security check|are you a robot|verificación de seguridad|security verification/i.test(text)) return true;
    return false;
  } catch {
    return false;
  }
}

/**
 * Bloqueo para la fase de recopilación: antibot visible o URL de muro
 * (authwall / checkpoint / challenge). Durante el login manual el
 * checkpoint del código por email NO cuenta como bloqueo.
 */
export async function detectBlock(page: Page): Promise<boolean> {
  if (await detectAntibot(page)) return true;
  const url = page.url();
  return /\/(authwall|checkpoint|challenge)/.test(url);
}

export async function captureBlocked(page: Page, tag: string): Promise<string | null> {
  try {
    fs.mkdirSync(BLOCKED_SHOTS_DIR, { recursive: true });
    const file = path.join(BLOCKED_SHOTS_DIR, `${tag}-${Date.now()}.png`);
    await page.screenshot({ path: file, fullPage: false });
    return file;
  } catch {
    return null;
  }
}

export interface EnsureAuthOptions {
  headless: "auto" | "always" | "never";
  loginTimeoutMs?: number;
  onWaiting?: (message: string) => void;
}

/** Margen amplio: el login manual puede tardar lo que haga falta. */
const DEFAULT_LOGIN_TIMEOUT_MS = 15 * 60 * 1000;

/**
 * Abre el contexto persistente y garantiza sesión.
 * - "auto": intenta headless; si hay antibot o login pendiente, relanza visible y espera al usuario.
 * - "always"/"never": fuerza el modo.
 */
export async function ensureAuth(opts: EnsureAuthOptions): Promise<AuthSession> {
  const timeout = opts.loginTimeoutMs ?? DEFAULT_LOGIN_TIMEOUT_MS;
  let headless = opts.headless === "always" ? true : opts.headless === "never" ? false : true;

  let context = await launchContext(headless);
  let page = context.pages()[0] ?? (await context.newPage());

  try {
    await gotoFeed(page);
    if (await detectBlock(page)) {
      await captureBlocked(page, "auth");
      if (headless) {
        await context.close();
        headless = false;
        context = await launchContext(headless);
        page = context.pages()[0] ?? (await context.newPage());
        await gotoFeed(page);
      }
    }

    if (!(await isLoggedIn(page))) {
      if (headless) {
        await context.close();
        headless = false;
        context = await launchContext(headless);
        page = context.pages()[0] ?? (await context.newPage());
        await gotoFeed(page);
      }
      if (!(await isLoggedIn(page))) {
        await waitForManualLogin(page, timeout, opts.onWaiting);
        if (!(await isLoggedIn(page))) throw new NeedLoginError();
      }
    }

    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(path.join(DATA_DIR, "session.ok"), new Date().toISOString());
    return { context, page, headless };
  } catch (error) {
    await captureBlocked(page, "auth").catch(() => null);
    await context.close().catch(() => undefined);
    throw error;
  }
}

/** ¿Hay sesión conservada recientemente? (marcador escrito por ensureAuth). */
export function sessionFileValid(maxAgeMs = 24 * 3600_000): boolean {
  try {
    const file = path.join(DATA_DIR, "session.ok");
    const stat = fs.statSync(file);
    return Date.now() - stat.mtimeMs < maxAgeMs;
  } catch {
    return false;
  }
}

async function gotoFeed(page: Page): Promise<void> {
  await page
    .goto("https://www.linkedin.com/feed/", { waitUntil: "domcontentloaded", timeout: 60000 })
    .catch(() => undefined);
  await page.waitForLoadState("domcontentloaded").catch(() => undefined);
}

async function waitForManualLogin(page: Page, timeoutMs: number, onWaiting?: (m: string) => void): Promise<void> {
  onWaiting?.("Inicia sesión en LinkedIn en el navegador abierto…");
  const deadline = Date.now() + timeoutMs;
  let blockedSince: number | null = null;
  while (Date.now() < deadline) {
    if (await isLoggedIn(page)) return;
    if (await detectAntibot(page)) {
      // El intersticio de "security check" suele pasarse solo: damos margen antes de parar.
      blockedSince ??= Date.now();
      if (Date.now() - blockedSince > 60_000) {
        throw new BlockedError("LinkedIn pidió verificación durante el login.");
      }
      onWaiting?.("LinkedIn muestra una verificación de seguridad; esperando…");
    } else {
      blockedSince = null;
    }
    await sleep(2000);
  }
  throw new NeedLoginError("Tiempo de espera agotado para el login manual.");
}

export async function closeAuth(session: AuthSession): Promise<void> {
  await session.context.close().catch(() => undefined);
}