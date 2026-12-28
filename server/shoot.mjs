import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] ?? "http://127.0.0.1:4321";
const routes = process.argv.slice(3);
const list = routes.length ? routes : ["/"];
// Shots land in <repo>/data/shots no matter where the script is invoked from.
const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data/shots");
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

for (const rawRoute of list) {
  const route = rawRoute.startsWith("http") || rawRoute.startsWith("/") ? rawRoute : `/${rawRoute}`;
  const url = route.startsWith("http") ? route : `${base}${route}`;
  const name = route.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "feed";
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(1800);
  const file = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  console.log("shot", file);
}
await browser.close();