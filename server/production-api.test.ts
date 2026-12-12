import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const chrome = vi.hoisted(() => ({ chromeJson: vi.fn() }));
vi.mock("../server/https-chrome.js", () => chrome);

function jsonResponse(data: unknown): Response {
  return { ok: true, json: async () => data } as Response;
}

function stubGameHltb() {
  chrome.chromeJson.mockImplementation(async (input: string) => {
    const url = String(input);
    if (url.includes("/api/search/site/init")) return { token: "token-123" };
    return {
      count: 1,
      data: [{ game_id: 42, game_name: "Star Fox", comp_main: 3600 }],
    };
  });
}

function stubGameRawg() {
  global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("howlongtobeat.com")) throw new Error("403 Blocked AI bot");
    if (url.includes("api.rawg.io")) {
      return jsonResponse({
        results: [
          {
            id: 7,
            slug: "star-fox",
            name: "Star Fox",
            released: "1993-02-21",
            background_image: "https://media.rawg.io/star-fox.jpg",
            playtime: 2,
            platforms: [{ platform: { name: "SNES" } }, { platform: { name: "Nintendo 64" } }],
          },
        ],
      });
    }
    throw new Error(`fetch inesperado: ${url}`);
  }) as unknown as typeof fetch;
}

function stubMovieCinemeta() {
  global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("v3-cinemeta.strem.io")) {
      return jsonResponse({
        metas: [
          {
            id: "tt1375666",
            type: "movie",
            name: "Inception",
            releaseInfo: "2010",
            poster: "https://images.metahub.space/poster/small/tt1375666/img",
          },
        ],
      });
    }
    throw new Error(`fetch inesperado: ${url}`);
  }) as unknown as typeof fetch;
}

function stubWikipediaCovers() {
  global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);

    if (url.includes("en.wikipedia.org")) {
      if (url.includes("prop=imageinfo")) {
        return jsonResponse({
          query: {
            pages: {
              "10": {
                title: "File:Sea of Stars cover art.jpg",
                imageinfo: [
                  {
                    url: "https://upload.wikimedia.org/sea-of-stars.jpg",
                    mime: "image/jpeg",
                    width: 258,
                    height: 387,
                  },
                ],
              },
            },
          },
        });
      }

      return jsonResponse({
        query: {
          pages: {
            "1": {
              title: "Sea of Stars",
              images: [{ title: "File:Sea of Stars cover art.jpg" }],
            },
          },
        },
      });
    }

    throw new Error(`fetch inesperado: ${url}`);
  }) as unknown as typeof fetch;
}

async function callSearch(query: string) {
  const { default: handler } = await import("../netlify/functions/api");
  const response = await handler(new Request(`http://localhost${query}`));
  return { response, body: (await response.json()) as { results: Array<Record<string, unknown>> } };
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

describe("handler de produção (netlify/functions/api) — regressão", () => {
  it("game search usa HLTB e NÃO retorna vazio", async () => {
    stubGameHltb();

    const { response, body } = await callSearch("/api/search?type=game&q=star%20fox");

    expect(response.status).toBe(200);
    expect(body.results.length).toBeGreaterThan(0);
    expect(body.results[0].title).toBe("Star Fox");
    expect(body.results[0].source).toBe("HowLongToBeat");
  });

  it("game search cai para RAWG (multiplataforma/Nintendo) quando o HLTB bloqueia", async () => {
    process.env.RAWG_API_KEY = "test-key";
    stubGameRawg();

    const { body } = await callSearch("/api/search?type=game&q=star%20fox");

    expect(body.results.length).toBeGreaterThan(0);
    expect(body.results[0].source).toBe("RAWG");
    expect(body.results[0].title).toBe("Star Fox");
    expect(body.results[0].platforms).toContain("SNES");
  });

  it("movie search continua funcionando (Cinemeta)", async () => {
    stubMovieCinemeta();

    const { response, body } = await callSearch("/api/search?type=movie&q=inception");

    expect(response.status).toBe(200);
    expect(body.results.length).toBeGreaterThan(0);
    expect(body.results[0].title).toBe("Inception");
    expect(body.results[0].source).toBe("Cinemeta");
  });

  it("covers devolve box art real para jogos", async () => {
    stubWikipediaCovers();

    const { default: handler } = await import("../netlify/functions/api");
    const response = await handler(
      new Request("http://localhost/api/covers?type=game&title=Sea%20of%20Stars"),
    );
    const body = (await response.json()) as {
      options: Array<{ url: string; source: string }>;
    };

    expect(response.status).toBe(200);
    // Respostas antigas de capas não podem ficar em cache no navegador.
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body.options[0]).toMatchObject({
      url: "https://upload.wikimedia.org/sea-of-stars.jpg",
      source: "Wikipedia",
    });
  });

  it("game search degrada para [] sem crashar quando tudo falha", async () => {
    global.fetch = vi
      .fn()
      .mockRejectedValue(new Error("network down")) as unknown as typeof fetch;

    const { response, body } = await callSearch("/api/search?type=game&q=star%20fox");

    expect(response.status).toBe(200);
    expect(body.results).toEqual([]);
  });
});
