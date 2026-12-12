/**
 * Keep-alive do Supabase.
 *
 * O plano gratuito pausa projetos após ~7 dias sem atividade. Uma leitura
 * mínima diária (limit 1) mantém o projeto ativo com custo praticamente zero.
 */
export type KeepAliveResult = { ok: boolean; status: number };

export async function pingSupabase(): Promise<KeepAliveResult> {
  const url = (process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "").trim();
  const key = (
    process.env.VITE_SUPABASE_ANON_KEY ??
    process.env.SUPABASE_ANON_KEY ??
    ""
  ).trim();

  if (!url || !key) {
    throw new Error("VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY não configuradas.");
  }

  const response = await fetch(
    `${url.replace(/\/$/, "")}/rest/v1/items?select=id&limit=1`,
    {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        accept: "application/json",
      },
    },
  );

  return { ok: response.ok, status: response.status };
}
