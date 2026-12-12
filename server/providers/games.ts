import { searchGames } from "./hltb.js";
import { searchRawgGames } from "./rawg.js";
import { searchSteamGames } from "./steam.js";
import type { TitleResult } from "./hltb.js";

/**
 * Busca de jogos com fallback em cascata:
 * 1. HowLongToBeat — melhores tempos (main/mainExtra/completionist).
 * 2. RAWG — cobre todas as plataformas (inclui Nintendo); precisa de RAWG_API_KEY.
 * 3. Steam Store — sem chave, porém só jogos de PC.
 */
export async function searchGamesWithFallback(query: string): Promise<TitleResult[]> {
  try {
    const results = await searchGames(query);
    if (results.length > 0) return results;
  } catch (error) {
    console.warn(
      "[games] HowLongToBeat indisponível:",
      error instanceof Error ? error.message : error,
    );
  }

  try {
    const results = await searchRawgGames(query);
    if (results.length > 0) return results;
  } catch (error) {
    console.warn(
      "[games] RAWG indisponível:",
      error instanceof Error ? error.message : error,
    );
  }

  try {
    return await searchSteamGames(query);
  } catch (error) {
    console.warn(
      "[games] Steam indisponível:",
      error instanceof Error ? error.message : error,
    );
    return [];
  }
}
