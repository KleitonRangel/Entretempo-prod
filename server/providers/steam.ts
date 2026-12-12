import { cached, fetchJson } from "../http.js";
import type { TitleResult } from "./hltb.js";

/**
 * Busca de jogos na Steam Store.
 *
 * Usada como fallback quando o HowLongToBeat está indisponível (por exemplo,
 * bloqueando IPs de datacenter em serverless). A Steam não fornece tempos de
 * jogo, então `times` retorna `null` — o usuário ainda pode ajustar depois.
 */
const STEAM_SEARCH = "https://store.steampowered.com/api/storesearch/";
const SEARCH_TTL_MS = 15 * 60 * 1000;

type SteamItem = {
  type: string;
  id: number;
  name: string;
  tiny_image?: string;
};

type SteamResponse = {
  total: number;
  items?: SteamItem[];
};

function headerImage(id: number): string {
  return `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/header.jpg`;
}

function thumbImage(item: SteamItem): string {
  if (item.tiny_image) return item.tiny_image.replace(/^http:/, "https:");
  return `https://cdn.cloudflare.steamstatic.com/steam/apps/${item.id}/capsule_231x87.jpg`;
}

export async function searchSteamGames(query: string): Promise<TitleResult[]> {
  const key = `steam:${query.toLowerCase()}`;

  return cached(key, SEARCH_TTL_MS, async () => {
    const url = `${STEAM_SEARCH}?term=${encodeURIComponent(query)}&l=en&cc=US`;
    const data = await fetchJson<SteamResponse>(
      url,
      { headers: { accept: "application/json, text/plain, */*" } },
      12_000,
    );

    return (data.items ?? [])
      .filter((item) => item.type === "app" && item.name)
      .slice(0, 10)
      .map((item) => ({
        id: `steam-${item.id}`,
        type: "game" as const,
        title: item.name,
        year: null,
        coverUrl: headerImage(item.id),
        thumbUrl: thumbImage(item),
        source: "Steam",
        externalUrl: `https://store.steampowered.com/app/${item.id}`,
        platforms: [],
        coverCandidates: [
          headerImage(item.id),
          `https://cdn.cloudflare.steamstatic.com/steam/apps/${item.id}/library_600x900.jpg`,
        ],
        times: {
          main: null,
          mainExtra: null,
          completionist: null,
        },
      }));
  });
}
