import { LLM_API_KEY, LLM_BASE_URL, LLM_TIMEOUT_MS, sleep } from "../config.js";

export interface ChatJsonOptions {
  baseUrl?: string;
  model: string;
  apiKey?: string;
  system: string;
  user: string;
  temperature?: number;
  timeoutMs?: number;
  reasoningEffort?: string | null;
  maxTokens?: number;
  /** Base del backoff entre reintentos ante 5xx transitorios, p. ej. «RAM low» del motor (ms). */
  retryBaseMs?: number;
}

interface PostResult {
  status: number;
  text: string;
  ok: boolean;
}

async function post(opts: ChatJsonOptions, body: Record<string, unknown>): Promise<PostResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? LLM_TIMEOUT_MS);
  try {
    const res = await fetch(`${opts.baseUrl ?? LLM_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.apiKey ?? LLM_API_KEY}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    return { status: res.status, text, ok: res.ok };
  } finally {
    clearTimeout(timer);
  }
}

/** Quita cercas de markdown alrededor de un JSON. */
export function stripFences(text: string): string {
  const m = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  return (m ? m[1] : text).trim();
}

/** 5xx del motor que merecen reintento con backoff (p. ej. guard de RAM de basalt). */
const TRANSIENT_5XX = /RAM low|overloaded|busy|try again/i;

/** Like `post`, pero reintenta hasta 5 veces los 5xx transitorios con backoff lineal. */
async function postWithRetry(opts: ChatJsonOptions, body: Record<string, unknown>): Promise<PostResult> {
  const base = opts.retryBaseMs ?? 8000;
  let res = await post(opts, body);
  for (let attempt = 1; attempt <= 5 && res.status >= 500 && TRANSIENT_5XX.test(res.text); attempt++) {
    const waitMs = base * attempt;
    console.warn(
      `[llm] ${res.status} transitorio (${res.text.slice(0, 90)}); reintento ${attempt}/5 en ${Math.round(waitMs / 1000)}s.`,
    );
    await sleep(waitMs);
    res = await post(opts, body);
  }
  return res;
}

/**
 * Llama al endpoint compatible con OpenAI y parsea la respuesta con `parse`.
 * Si el parse falla, hace una ronda de reparación con el propio modelo.
 */
export async function chatJson<T>(opts: ChatJsonOptions, parse: (raw: string) => T): Promise<T> {
  const body: Record<string, unknown> = {
    model: opts.model,
    messages: [
      { role: "system", content: opts.system },
      { role: "user", content: opts.user },
    ],
    temperature: opts.temperature ?? 0.2,
    response_format: { type: "json_object" },
  };
  if (opts.reasoningEffort) body.reasoning_effort = opts.reasoningEffort;
  if (opts.maxTokens) body.max_tokens = opts.maxTokens;

  let res = await postWithRetry(opts, body);
  if (res.status === 400 && /response_format|json_object/i.test(res.text)) {
    const { response_format: _dropped, ...rest } = body;
    res = await postWithRetry(opts, rest);
  }
  if (!res.ok) {
    throw new Error(`LLM respondió ${res.status}: ${res.text.slice(0, 300)}`);
  }
  const json = JSON.parse(res.text) as { choices?: Array<{ message?: { content?: string } }> };
  const content = json.choices?.[0]?.message?.content ?? "";
  try {
    return parse(stripFences(content));
  } catch (firstError) {
    const repairBody: Record<string, unknown> = {
      ...body,
      messages: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.user },
        { role: "assistant", content },
        {
          role: "user",
          content:
            "El texto anterior no es JSON válido según el esquema pedido. Responde AHORA solo con el JSON corregido, sin markdown ni comentarios.",
        },
      ],
    };
    const res2 = await postWithRetry(opts, repairBody);
    if (!res2.ok) throw firstError instanceof Error ? firstError : new Error(String(firstError));
    const json2 = JSON.parse(res2.text) as { choices?: Array<{ message?: { content?: string } }> };
    const content2 = json2.choices?.[0]?.message?.content ?? "";
    return parse(stripFences(content2));
  }
}