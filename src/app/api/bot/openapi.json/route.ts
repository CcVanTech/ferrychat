import openapi from "../../../../../docs/openapi.json";
import { requireBotModule } from "@/server/bot/auth";

export const dynamic = "force-dynamic";

/**
 * 035 — El contrato del cerebro, servido por la instancia. Sin llave: es
 * documentación y no lleva secretos. El archivo es `docs/openapi.json` (se
 * importa para que viaje dentro del build: la imagen no copia `docs/`).
 * 2.2 — Con el módulo de agente de IA no activado, la superficie no existe:
 * también responde 404.
 */
export async function GET(): Promise<Response> {
  const moduleDenied = await requireBotModule();
  if (moduleDenied) return moduleDenied;
  return Response.json(openapi);
}
