import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const chrome = vi.hoisted(() => ({ chromeJson: vi.fn() }));
vi.mock("../https-chrome.js", () => chrome);

beforeEach(() => {
  vi.resetModules();
  chrome.chromeJson.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("HowLongToBeat — regressão do cliente TLS", () => {
  it("busca via chromeJson (o fetch do Node é bloqueado pelo Cloudflare)", async () => {
    chrome.chromeJson
      .mockResolvedValueOnce({ token: "token-123" })
      .mockResolvedValueOnce({
        count: 1,
        data: [
          {
            game_id: 76454,
            game_name: "Sea of Stars",
            game_image: "76454_Sea_of_Stars.jpg",
            comp_main: 100761,
            comp_plus: 127963,
            comp_100: 157516,
            release_world: 2023,
          },
        ],
      });

    const { searchGames } = await import("./hltb");
    const results = await searchGames("sea of stars");

    expect(chrome.chromeJson).toHaveBeenCalledTimes(2);

    const [initUrl, initOptions] = chrome.chromeJson.mock.calls[0] as [string, { headers: Record<string, string> }];
    expect(initUrl).toContain("/api/search/site/init");
    expect(initOptions.headers["sec-fetch-site"]).toBe("same-origin");

    const [searchUrl, searchOptions] = chrome.chromeJson.mock.calls[1] as [string, { headers: Record<string, string> }];
    expect(searchUrl).toContain("/api/search/site");
    expect(searchOptions.headers["x-auth-token"]).toBe("token-123");

    expect(results).toHaveLength(1);
    expect(results[0].title).toBe("Sea of Stars");
    // 100761 s ≈ 1679 min (a RAWG devolvia 420 min para o mesmo jogo).
    expect(results[0].times.main).toBe(1679);
    expect(results[0].coverUrl).toContain("howlongtobeat.com/games/76454_Sea_of_Stars.jpg");
  });

  it("propaga falha do HLTB para o fallback", async () => {
    chrome.chromeJson.mockRejectedValue(new Error("403 Blocked AI bot"));

    const { searchGames } = await import("./hltb");

    await expect(searchGames("star fox")).rejects.toThrow(/403/);
  });
});
