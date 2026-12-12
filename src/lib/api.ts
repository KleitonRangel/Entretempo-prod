import type { MediaType, SearchResult, TitleDetails } from "../types";

export class ApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, signal?: AbortSignal, init?: RequestInit): Promise<T> {
  let response: Response;

  try {
    response = await fetch(path, { signal, ...init });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError("Não foi possível falar com o servidor local. Ele está rodando?");
  }

  let data: (T & { error?: string }) | null = null;

  try {
    data = await response.json();
  } catch {
    // JSON parse failed — treat as server error
    if (!response.ok) {
      throw new ApiError("A busca não respondeu agora. Tente novamente.");
    }
    throw new ApiError("Formato de resposta inesperado do servidor.");
  }

  if (!response.ok) {
    throw new ApiError(data?.error || "A busca não respondeu agora. Tente novamente.");
  }

  return data as T;
}

export async function searchTitles(
  type: MediaType,
  query: string,
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  const params = new URLSearchParams({ type, q: query });
  const data = await request<{ results?: SearchResult[] }>(`/api/search?${params}`, signal);
  return Array.isArray(data?.results) ? data.results : [];
}

export async function getTitleDetails(
  type: "movie" | "series",
  id: string,
  signal?: AbortSignal,
): Promise<TitleDetails> {  const params = new URLSearchParams({ type, id });
  const data = await request<{ details?: TitleDetails }>(`/api/details?${params}`, signal);
  return (
    data?.details ??
    ({
      id: "",
      type,
      runtime: null,
      episodeMinutes: null,
      episodes: null,
      seasons: null,
      seasonEpisodes: [],
      description: "",
      genres: [],
      rating: null,
    } as TitleDetails)
  );
}

export type CoverOption = {
  url: string;
  source: string;
  label: string;
  portrait?: boolean;
};

/** Capas reais de um jogo (box art da Wikipedia, arte da RAWG, capa da Steam). */
export async function getCoverOptions(
  title: string,
  signal?: AbortSignal,
): Promise<CoverOption[]> {
  const params = new URLSearchParams({ type: "game", title });
  // Sem cache do navegador: uma resposta antiga escondia as capas novas.
  const data = await request<{ options?: CoverOption[] }>(`/api/covers?${params}`, signal, {
    cache: "no-store",
  });
  return Array.isArray(data?.options) ? data.options : [];
}
