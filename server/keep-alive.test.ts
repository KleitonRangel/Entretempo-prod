import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
  process.env.VITE_SUPABASE_URL = "https://example.supabase.co";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
});

afterEach(() => {
  delete process.env.VITE_SUPABASE_URL;
  delete process.env.VITE_SUPABASE_ANON_KEY;
  vi.restoreAllMocks();
});

describe("keep-alive do Supabase", () => {
  it("faz uma leitura mínima na tabela items", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 } as Response);
    global.fetch = fetchMock as unknown as typeof fetch;

    const { pingSupabase } = await import("./keep-alive");
    const result = await pingSupabase();

    expect(result).toEqual({ ok: true, status: 200 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://example.supabase.co/rest/v1/items?select=id&limit=1");
    expect((init as RequestInit).headers).toMatchObject({ apikey: "anon-key" });
  });

  it("lança erro claro quando faltam as variáveis", async () => {
    delete process.env.VITE_SUPABASE_URL;

    const { pingSupabase } = await import("./keep-alive");

    await expect(pingSupabase()).rejects.toThrow(/não configuradas/i);
  });
});
