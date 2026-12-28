import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
/** Raíz del repositorio (funciona igual desde src/ con tsx que desde dist/ con node). */
export const REPO_ROOT = path.resolve(here, "..", "..");

function envStr(name: string, fallback: string): string {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : fallback;
}

function envNum(name: string, fallback: number): number {
  const v = process.env[name];
  if (!v) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export const DATA_DIR = path.resolve(envStr("DATA_DIR", path.join(REPO_ROOT, "data")));
export const DB_PATH = path.join(DATA_DIR, "rolesignal.sqlite");
export const PROFILE_DIR = path.join(DATA_DIR, "profile");
export const EXPORTS_DIR = path.join(DATA_DIR, "exports");
export const BLOCKED_SHOTS_DIR = path.join(DATA_DIR, "blocked");

export const PORT = envNum("PORT", 4321);

export const LLM_BASE_URL = envStr("LLM_BASE_URL", "http://127.0.0.1:8080/v1").replace(/\/+$/, "");
export const LLM_MODEL = envStr("LLM_MODEL", "qwen4-35b-a3b");
export const LLM_API_KEY = envStr("LLM_API_KEY", "local");
export const LLM_TIMEOUT_MS = envNum("LLM_TIMEOUT_MS", 240000);
export const LLM_REASONING_EFFORT = process.env.LLM_REASONING_EFFORT?.trim() || null;

/** Pacing conservador entre navegaciones (ms). */
export const THROTTLE_MS_MIN = envNum("THROTTLE_MS_MIN", 1500);
export const THROTTLE_MS_MAX = envNum("THROTTLE_MS_MAX", 3500);

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function randomThrottle(min = THROTTLE_MS_MIN, max = THROTTLE_MS_MAX): number {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return Math.round(lo + Math.random() * (hi - lo));
}