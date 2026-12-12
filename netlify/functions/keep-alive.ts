import { pingSupabase } from "../../server/keep-alive.js";

/**
 * Função agendada (@daily) definida em netlify.toml.
 * Mantém o projeto Supabase ativo sem depender de acesso manual.
 */
export default async function keepAlive(): Promise<Response> {
  try {
    const result = await pingSupabase();
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro desconhecido.";
    return new Response(JSON.stringify({ ok: false, error: message }), {
      status: 500,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  }
}
