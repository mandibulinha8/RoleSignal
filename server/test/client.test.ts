import { afterEach, describe, expect, it, vi } from "vitest";
import { chatJson, stripFences } from "../src/llm/client.js";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const okContent = (content: string) => ({ choices: [{ message: { content } }] });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("chatJson — reintentos ante 5xx transitorios", () => {
  it("reintenta un «RAM low» del motor y termina con éxito", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("RAM low (1787 MiB free < 2048 MiB guard)", { status: 500 }))
      .mockResolvedValueOnce(jsonResponse(okContent('{"ok":true}')));
    vi.stubGlobal("fetch", fetchMock);

    const out = await chatJson(
      { model: "m", system: "s", user: "u", retryBaseMs: 1 },
      (raw) => JSON.parse(raw) as { ok: boolean },
    );
    expect(out).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("agota los 3 reintentos y lanza el último error", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async () => new Response("RAM low guard", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      chatJson({ model: "m", system: "s", user: "u", retryBaseMs: 1 }, (raw) => raw),
    ).rejects.toThrow(/LLM respondió 500/);
    expect(fetchMock).toHaveBeenCalledTimes(6); // 1 inicial + 5 reintentos
  });

  it("no reintenta un 4xx que no sea de response_format", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async () => new Response("not found", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(chatJson({ model: "m", system: "s", user: "u" }, (raw) => raw)).rejects.toThrow(/404/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("chatJson — reparación de JSON", () => {
  it("pide una ronda de reparación cuando el parse falla", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(okContent("{oops")))
      .mockResolvedValueOnce(jsonResponse(okContent('{"fixed":2}')));
    vi.stubGlobal("fetch", fetchMock);

    const out = await chatJson(
      { model: "m", system: "s", user: "u" },
      (raw) => JSON.parse(raw) as { fixed: number },
    );
    expect(out).toEqual({ fixed: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("stripFences", () => {
  it("quita cercas de markdown y deja el JSON pelado", () => {
    expect(stripFences("```json\n{\"a\":1}\n```")).toBe("{\"a\":1}");
    expect(stripFences("{\"a\":1}")).toBe("{\"a\":1}");
  });
});
