import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const chrome = vi.hoisted(() => ({ chromeJson: vi.fn() }));
vi.mock("../https-chrome.js", () => chrome);

function stubHltbSuccess() {
  chrome.chromeJson.mockImplementation(async (input: string) => {
    const url = String(input);
    if (url.includes("/api/search/site/init")) return { token: "token-123" };
    if (url.includes("/api/search/site")) {
      return {
        count: 1,
        data: [{ game_id: 42, game_name: "Star Fox", comp_main: 3600 }],
      };
    }
    throw new Error(`chromeJson inesperado: ${url}`);
  });
}

function stubSteamOk() {
  global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("storesearch")) {
      return {
        ok: true,
        json: async () => ({
          total: 1,
          items: [
            { type: "app", id: 100, name: "Star Fox", tiny_image: "http://cdn.example/x.jpg" },
          ],
        }),
      } as Response;
    }
    throw new Error(`fetch inesperado: ${url}`);
  }) as unknown as typeof fetch;
}

function stubRawgOk() {
  global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("api.rawg.io")) {
      return {
        ok: true,
        json: async () => ({
          results: [
            {
              id: 7,
              slug: "star-fox",
              name: "Star Fox",
              released: "1993-02-21",
              background_image: "https://media.rawg.io/star-fox.jpg",
              playtime: 2,
              platforms: [{ platform: { name: "SNES" } }],
            },
          ],
        }),
      } as Response;
    }
    throw new Error(`fetch inesperado: ${url}`);
  }) as unknown as typeof fetch;
}

beforeEach(() => {
  delete process.env.RAWG_API_KEY;
  vi.resetModules();
  chrome.chromeJson.mockReset();
  chrome.chromeJson.mockRejectedValue(new Error("403 Blocked AI bot"));
});

afterEach(() => {
  delete process.env.RAWG_API_KEY;
  vi.restoreAllMocks();
});

describe("busca de jogos — regressão", () => {
  it("usa HowLongToBeat quando disponível", async () => {
    stubHltbSuccess();
    const { searchGamesWithFallback } = await import("./games");

    const results = await searchGamesWithFallback("star fox");

    expect(results).toHaveLength(1);
    expect(results[0].source).toBe("HowLongToBeat");
    expect(results[0].title).toBe("Star Fox");
    expect(results[0].times.main).toBe(60);
  });

  it("cai para a Steam quando o HLTB bloqueia", async () => {
    stubSteamOk();
    const { searchGamesWithFallback } = await import("./games");

    const results = await searchGamesWithFallback("star fox");

    expect(results).toHaveLength(1);
    expect(results[0].source).toBe("Steam");
    expect(results[0].coverUrl).toContain("/100/");
  });

  it("usa RAWG (cobre Nintendo) quando o HLTB bloqueia e há chave", async () => {
    process.env.RAWG_API_KEY = "test-key";
    stubRawgOk();
    const { searchGamesWithFallback } = await import("./games");

    const results = await searchGamesWithFallback("star fox");

    expect(results).toHaveLength(1);
    expect(results[0].source).toBe("RAWG");
    expect(results[0].title).toBe("Star Fox");
    expect(results[0].year).toBe(1993);
    expect(results[0].times.main).toBe(120);
  });

  it("usa a imagem secundária da RAWG quando a principal está vazia", async () => {
    process.env.RAWG_API_KEY = "test-key";
    global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("api.rawg.io")) {
        return {
          ok: true,
          json: async () => ({
            results: [
              {
                id: 9,
                slug: "star-fox-64",
                name: "Star Fox 64",
                released: "1997-06-30",
                background_image: null,
                background_image_additional: "https://media.rawg.io/star-fox-64.jpg",
                playtime: 3,
                platforms: [{ platform: { name: "Nintendo 64" } }],
              },
            ],
          }),
        } as Response;
      }
      throw new Error(`fetch inesperado: ${url}`);
    }) as unknown as typeof fetch;

    const { searchGamesWithFallback } = await import("./games");
    const results = await searchGamesWithFallback("star fox 64");

    expect(results).toHaveLength(1);
    expect(results[0].coverUrl).toBe("https://media.rawg.io/star-fox-64.jpg");
    expect(results[0].thumbUrl).toBe("https://media.rawg.io/star-fox-64.jpg");
  });

  it("retorna [] sem crashar quando todos os provedores falham", async () => {
    global.fetch = vi
      .fn()
      .mockRejectedValue(new Error("network down")) as unknown as typeof fetch;

    const { searchGamesWithFallback } = await import("./games");

    await expect(searchGamesWithFallback("star fox")).resolves.toEqual([]);
  });
});
