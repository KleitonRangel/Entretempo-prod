import { cached, fetchJson } from "../http.js";
import { searchGames as searchHltbGames } from "./hltb.js";
import { searchRawgGames } from "./rawg.js";
import { searchSteamGames } from "./steam.js";

/**
 * Resolve várias capas reais para um jogo.
 *
 * A busca de títulos devolve a arte promocional da RAWG, que é uma imagem
 * horizontal e muitas vezes não parece uma capa. Aqui juntamos:
 *   1. a capa oficial do HowLongToBeat (box art 2:3, cobre consoles);
 *   2. a capa vertical e o cabeçalho da Steam;
 *   3. a box art vertical da Wikipedia;
 *   4. as artes oficiais da RAWG (horizontais, último recurso).
 */
export type CoverOption = {
  url: string;
  source: string;
  label: string;
  /** Capa vertical (2:3) — combina com o card. Artes horizontais ficam por último. */
  portrait: boolean;
};

const WIKI_API = "https://en.wikipedia.org/w/api.php";
const WIKI_HEADERS = {
  // A Wikimedia exige um User-Agent identificável; UA de navegador genérico
  // recebe 429 nas chamadas da API.
  "user-agent": "Entretempo/1.0 (https://entretempo-app.netlify.app)",
  accept: "application/json",
};
const TTL_MS = 6 * 60 * 60 * 1000;
const BOX_ART = /(box[\s_-]?art|cover(?:\s|-)?art|cover|poster)/i;
const IGNORED = /(logo|icon|symbol|screenshot|render|banner|font|commons|question|map|flag)/i;

type WikiImageInfo = {
  url?: string;
  mime?: string;
  width?: number;
  height?: number;
};

type WikiPage = {
  title?: string;
  missing?: string;
  images?: Array<{ title?: string }>;
  imageinfo?: WikiImageInfo[];
};

type WikiResponse = {
  query?: { pages?: Record<string, WikiPage> };
};

function wikiRequest(params: Record<string, string>): string {
  const search = new URLSearchParams({ format: "json", origin: "*", ...params });
  return `${WIKI_API}?${search.toString()}`;
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Evita puxar a capa de um jogo diferente do pesquisado. */
function looselyMatches(candidate: string, query: string): boolean {
  const a = normalize(candidate);
  const b = normalize(query);
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  return a.replace(/ /g, "") === b.replace(/ /g, "");
}

function cleanFileLabel(title: string): string {
  return title
    .replace(/^File:/i, "")
    .replace(/\.(jpe?g|png|webp)$/i, "")
    .replace(/[_-]+/g, " ")
    .trim()
    .slice(0, 48);
}

async function loadWikiPages(title: string, useSearch: boolean): Promise<WikiPage[]> {
  const params: Record<string, string> = {
    action: "query",
    prop: "images",
    imlimit: "60",
  };

  if (useSearch) {
    params.generator = "search";
    params.gsrsearch = title;
    params.gsrlimit = "3";
  } else {
    params.titles = title;
    params.redirects = "1";
  }

  const data = await fetchJson<WikiResponse>(wikiRequest(params), { headers: WIKI_HEADERS }, 10_000);
  return Object.values(data.query?.pages ?? {}).filter((page) => !page.missing);
}

function boxArtFiles(pages: WikiPage[]): string[] {
  const files = new Set<string>();

  for (const page of pages) {
    for (const image of page.images ?? []) {
      const name = image.title ?? "";
      if (!/\.(jpe?g|png|webp)$/i.test(name)) continue;
      if (!BOX_ART.test(name) || IGNORED.test(name)) continue;
      files.add(name);
    }
  }

  return [...files];
}

async function resolveFiles(
  files: string[],
): Promise<Array<{ url: string; title: string; portrait: boolean }>> {
  const resolved: Array<{ url: string; title: string; portrait: boolean }> = [];

  for (let index = 0; index < files.length; index += 10) {
    const chunk = files.slice(index, index + 10);
    const data = await fetchJson<WikiResponse>(
      wikiRequest({
        action: "query",
        titles: chunk.join("|"),
        prop: "imageinfo",
        iiprop: "url|mime|size",
        iiurlwidth: "600",
      }),
      { headers: WIKI_HEADERS },
      10_000,
    );

    for (const page of Object.values(data.query?.pages ?? {})) {
      const info = page.imageinfo?.[0];
      const mime = info?.mime ?? "";
      if (!info?.url || !/^image\//.test(mime) || mime.includes("svg")) continue;
      // Só aceitamos imagens verticais: quadradas/horizontais parecem banner,
      // não capa de jogo, e ficam ruins no card.
      const portrait = Number(info.height ?? 0) > Number(info.width ?? 0);
      if (!portrait) continue;
      resolved.push({
        url: info.url,
        title: page.title ?? "",
        portrait: true,
      });
    }
  }

  return resolved;
}

async function wikipediaCovers(query: string): Promise<CoverOption[]> {
  for (const useSearch of [false, true]) {
    try {
      const pages = await loadWikiPages(query, useSearch);
      const files = boxArtFiles(pages).slice(0, 10);
      if (files.length === 0) continue;

      const resolved = await resolveFiles(files);
      if (resolved.length === 0) continue;

      return resolved.slice(0, 5).map((entry) => ({
        url: entry.url,
        source: "Wikipedia",
        label: cleanFileLabel(entry.title) || "Box art",
        portrait: entry.portrait,
      }));
    } catch {
      // Tenta o próximo formato (busca) antes de desistir.
    }
  }

  return [];
}

async function hltbCovers(query: string): Promise<CoverOption[]> {
  const results = await searchHltbGames(query);
  const match =
    results.find((result) => looselyMatches(result.title, query)) ?? results[0];
  if (!match?.coverUrl) return [];

  // A imagem do HLTB é a box art do jogo (proporção 2:3), ideal para o card.
  return [
    {
      url: match.coverUrl,
      source: "HowLongToBeat",
      label: "Capa oficial",
      portrait: true,
    },
  ];
}

async function rawgCovers(query: string): Promise<CoverOption[]> {
  const results = await searchRawgGames(query);
  const match = results.find((result) => looselyMatches(result.title, query));
  if (!match) return [];

  const urls = [...new Set([...(match.coverCandidates ?? []), match.coverUrl].filter(Boolean))];
  return urls.slice(0, 3).map((url, index) => ({
    url,
    source: "RAWG",
    label: index === 0 ? "Arte oficial" : "Arte alternativa",
    // A RAWG só fornece artes horizontais (16:9).
    portrait: false,
  }));
}

async function imageExists(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: AbortSignal.timeout(6_000),
    });
    return response.ok && (response.headers.get("content-type") ?? "").startsWith("image/");
  } catch {
    return false;
  }
}

async function steamCovers(query: string): Promise<CoverOption[]> {
  const results = await searchSteamGames(query);
  const target = normalize(query);
  // A Steam aceita buscas parecidas e devolve jogos errados (ex.: "Forza
  // Horizon" → "Forza Horizon 5", cuja capa nem existe nesse app id).
  // Só usamos o resultado com o título exatamente igual.
  const match = results.find((result) => normalize(result.title) === target);
  if (!match) return [];

  const appId = match.id.replace(/^steam-/, "");
  const base = `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}`;
  const candidates = [
    { url: `${base}/library_600x900.jpg`, label: "Capa vertical", portrait: true },
    { url: `${base}/header.jpg`, label: "Cabeçalho", portrait: false },
  ];

  const checked = await Promise.all(
    candidates.map(async (candidate) => ({
      ...candidate,
      ok: await imageExists(candidate.url),
    })),
  );

  return checked
    .filter((candidate) => candidate.ok)
    .map((candidate) => ({
      url: candidate.url,
      source: "Steam",
      label: candidate.label,
      portrait: candidate.portrait,
    }));
}

export async function findGameCovers(query: string): Promise<CoverOption[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const key = `covers:${trimmed.toLowerCase()}`;

  return cached(key, TTL_MS, async () => {
    const settled = await Promise.allSettled([
      hltbCovers(trimmed),
      steamCovers(trimmed),
      wikipediaCovers(trimmed),
      rawgCovers(trimmed),
    ]);

    const options: CoverOption[] = [];
    const seen = new Set<string>();

    for (const result of settled) {
      if (result.status !== "fulfilled") continue;
      for (const option of result.value) {
        if (seen.has(option.url)) continue;
        seen.add(option.url);
        options.push(option);
      }
    }

    return options.slice(0, 8);
  });
}
