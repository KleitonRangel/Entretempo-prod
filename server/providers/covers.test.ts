import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const chrome = vi.hoisted(() => ({ chromeJson: vi.fn() }));
vi.mock("../https-chrome.js", () => chrome);

function jsonResponse(data: unknown): Response {
  return { ok: true, json: async () => data, text: async () => "" } as Response;
}

function stubHltb(gameName: string, image: string) {
  chrome.chromeJson.mockImplementation(async (input: string) => {
    const url = String(input);
    if (url.includes("/api/search/site/init")) return { token: "token-123" };
    return {
      count: 1,
      data: [{ game_id: 76454, game_name: gameName, game_image: image, comp_main: 100761 }],
    };
  });
}

function stubWikipedia(images: Record<string, { url: string; width: number; height: number }>) {
  global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);

    if (url.includes("en.wikipedia.org")) {
      if (url.includes("prop=imageinfo")) {
        const pages: Record<string, unknown> = {};
        let index = 0;
        for (const [name, info] of Object.entries(images)) {
          pages[String(index++)] = {
            title: name,
            imageinfo: [{ ...info, mime: "image/jpeg" }],
          };
        }
        return jsonResponse({ query: { pages } });
      }

      return jsonResponse({
        query: {
          pages: {
            "1": {
              title: "Sea of Stars",
              images: [
                ...Object.keys(images).map((title) => ({ title })),
                { title: "File:Commons-logo.svg" },
                { title: "File:Sea of Stars screenshot.png" },
              ],
            },
          },
        },
      });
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

describe("capas reais de jogos", () => {
  it("prioriza a box art oficial do HowLongToBeat (2:3)", async () => {
    stubHltb("Sea of Stars", "76454_Sea_of_Stars.jpg");
    // Sem Wikipedia/RAWG/Steam: a capa tem de vir do HLTB.
    global.fetch = vi.fn().mockRejectedValue(new Error("sem rede")) as unknown as typeof fetch;

    const { findGameCovers } = await import("./covers");
    const options = await findGameCovers("Sea of Stars");

    expect(options[0]).toMatchObject({
      url: "https://howlongtobeat.com/games/76454_Sea_of_Stars.jpg?width=400",
      source: "HowLongToBeat",
      portrait: true,
      label: "Capa oficial",
    });
  });

  it("traz a box art vertical da Wikipedia e ignora imagens quadradas", async () => {
    stubWikipedia({
      "File:Sea of Stars cover art.jpg": {
        url: "https://upload.wikimedia.org/sea-of-stars.jpg",
        width: 258,
        height: 387,
      },
      "File:Sea of Stars square.jpg": {
        url: "https://upload.wikimedia.org/sea-of-stars-square.jpg",
        width: 280,
        height: 280,
      },
    });

    const { findGameCovers } = await import("./covers");
    const options = await findGameCovers("Sea of Stars");

    expect(options).toHaveLength(1);
    expect(options[0]).toMatchObject({
      url: "https://upload.wikimedia.org/sea-of-stars.jpg",
      source: "Wikipedia",
      portrait: true,
    });
  });

  it("retorna [] sem crashar quando todas as fontes falham", async () => {
    global.fetch = vi
      .fn()
      .mockRejectedValue(new Error("network down")) as unknown as typeof fetch;

    const { findGameCovers } = await import("./covers");

    await expect(findGameCovers("Sea of Stars")).resolves.toEqual([]);
  });

  it("ignora capas da Steam que não existem (evita “Sem imagem”)", async () => {
    global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("storesearch")) {
        return jsonResponse({
          total: 1,
          items: [{ type: "app", id: 2483190, name: "Forza Horizon 5" }],
        });
      }
      if (url.includes("en.wikipedia.org")) {
        return jsonResponse({ query: { pages: {} } });
      }
      if (init?.method === "HEAD") {
        return { ok: false, headers: new Headers({ "content-type": "text/html" }) } as Response;
      }
      throw new Error(`fetch inesperado: ${url}`);
    }) as unknown as typeof fetch;

    const { findGameCovers } = await import("./covers");
    const options = await findGameCovers("Forza Horizon");

    // Título diferente e imagens 404: nada da Steam deve aparecer.
    expect(options.filter((option) => option.source === "Steam")).toEqual([]);
  });

  it("inclui a capa da Steam quando o título é exato e a imagem existe", async () => {
    global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("storesearch")) {
        return jsonResponse({
          total: 1,
          items: [{ type: "app", id: 1244090, name: "Sea of Stars" }],
        });
      }
      if (url.includes("en.wikipedia.org")) {
        return jsonResponse({ query: { pages: {} } });
      }
      if (init?.method === "HEAD") {
        return { ok: true, headers: new Headers({ "content-type": "image/jpeg" }) } as Response;
      }
      throw new Error(`fetch inesperado: ${url}`);
    }) as unknown as typeof fetch;

    const { findGameCovers } = await import("./covers");
    const options = await findGameCovers("Sea of Stars");

    expect(options).toContainEqual(
      expect.objectContaining({
        url: "https://cdn.cloudflare.steamstatic.com/steam/apps/1244090/library_600x900.jpg",
        source: "Steam",
        portrait: true,
      }),
    );
  });
});
