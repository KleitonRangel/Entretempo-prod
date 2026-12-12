import { cached, fetchJson } from "../http.js";
import type { TitleResult } from "./hltb.js";

/**
 * Busca de jogos na RAWG (https://rawg.io/apidocs).
 *
 * Cobre praticamente todas as plataformas (incluindo Nintendo), que a Steam
 * não tem. Precisa da variável de ambiente `RAWG_API_KEY` (chave gratuita).
 * A RAWG fornece `playtime` médio em horas, mapeado para o tempo "main".
 */
const RAWG_SEARCH = "https://api.rawg.io/api/games";
const SEARCH_TTL_MS = 15 * 60 * 1000;

type RawgGame = {
  id: number;
  slug: string;
  name: string;
  released?: string | null;
  background_image?: string | null;
  background_image_additional?: string | null;
  playtime?: number;
  platforms?: Array<{ platform?: { name?: string } }>;
};

type RawgResponse = {
  results?: RawgGame[];
};

export function isRawgConfigured(): boolean {
  return Boolean((process.env.RAWG_API_KEY ?? "").trim());
}

function releaseYear(released: string | null | undefined): number | null {
  const match = (released ?? "").match(/^(\d{4})/);
  return match ? Number(match[1]) : null;
}

export async function searchRawgGames(query: string): Promise<TitleResult[]> {
  const apiKey = (process.env.RAWG_API_KEY ?? "").trim();
  if (!apiKey) return [];

  const key = `rawg:${query.toLowerCase()}`;

  return cached(key, SEARCH_TTL_MS, async () => {
    const url =
      `${RAWG_SEARCH}?key=${encodeURIComponent(apiKey)}` +
      `&search=${encodeURIComponent(query)}&page_size=10&search_precise=true`;

    const data = await fetchJson<RawgResponse>(
      url,
      { headers: { accept: "application/json" } },
      15_000,
    );

    return (data.results ?? [])
      .filter((game) => game.name)
      .slice(0, 10)
      .map((game) => {
        const playtimeHours = Number(game.playtime);
        const mainMinutes =
          Number.isFinite(playtimeHours) && playtimeHours > 0
            ? Math.round(playtimeHours * 60)
            : null;
        const cover = game.background_image || game.background_image_additional || "";
        const coverCandidates = [
          game.background_image,
          game.background_image_additional,
        ].filter((url): url is string => Boolean(url));

        return {
          id: `rawg-${game.id}`,
          type: "game" as const,
          title: game.name,
          year: releaseYear(game.released),
          coverUrl: cover,
          thumbUrl: cover,
          coverCandidates: [...new Set(coverCandidates)],
          source: "RAWG",
          externalUrl: `https://rawg.io/games/${game.slug}`,
          platforms: (game.platforms ?? [])
            .map((entry) => entry.platform?.name ?? "")
            .filter(Boolean)
            .slice(0, 5),
          times: {
            main: mainMinutes,
            mainExtra: null,
            completionist: null,
          },
        };
      });
  });
}
