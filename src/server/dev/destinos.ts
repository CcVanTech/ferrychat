import { envAiProvider } from "@/lib/ai/provider";
import { getEnv } from "@/lib/env";
import { getAiCredentialPublic } from "@/server/ai/credentials";
import { resolveInstanceOrg } from "@/server/bot/auth";

/**
 * 137 — A dónde saldría de verdad el tráfico de Meta y de IA, comparado con los
 * mocks que se esperan en `base`. Mira lo mismo que usan los adaptadores: el
 * entorno ya resuelto y, para la IA, la credencial guardada del negocio, que
 * manda sobre el entorno. No llama a ningún destino.
 */
export async function destinosSimulados(base: string): Promise<{ meta: boolean; instagram: boolean; ia: boolean }> {
  const local = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(base);
  if (!local) return { meta: false, instagram: false, ia: false };
  const graph = `${base}/api/dev/wa-mock/graph`;
  const ia = `${base}/api/dev/ai-mock`;
  const org = await resolveInstanceOrg();
  const guardada = org ? await getAiCredentialPublic(org) : null;
  return {
    // El cliente Graph lee `getEnv()`; la imagen de anuncios, `process.env`.
    meta: getEnv().META_GRAPH_BASE_URL === graph && process.env.META_GRAPH_BASE_URL === graph,
    instagram: process.env.IG_GRAPH_BASE_URL === graph,
    ia: getEnv().OPENROUTER_BASE_URL === ia &&
      (envAiProvider()?.baseUrl ?? ia) === ia &&
      (guardada?.baseUrl ?? ia) === ia,
  };
}
