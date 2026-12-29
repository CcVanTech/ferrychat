import { apiError } from "@/lib/api";
import { getEnv } from "@/lib/env";

/** 129 — Una petición de navegador desde otro origen no cambia cuentas. */
export function rechazoDeOtroOrigen(req: Request): Response | null {
  const origen = req.headers.get("origin");
  if (!origen) return null;
  const env = getEnv();
  const propios = [env.APP_BASE_URL, ...(env.AUTH_TRUSTED_ORIGINS ?? [])].map((u) => new URL(u).origin);
  return propios.includes(origen) ? null : apiError(403, "forbidden", "La solicitud debe proceder de este CRM");
}
