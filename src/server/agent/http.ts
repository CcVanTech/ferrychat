import { apiError } from "@/lib/api";
import { politicaModuloAgente } from "./estado";

/**
 * 2.2 — Respuesta uniforme cuando el módulo de agente de IA no está activado:
 * 404 (no se revela su existencia) y ninguna acción de IA llega a ejecutarse.
 */
export function moduloNoDisponible(): Response {
  return apiError(
    404,
    "module_disabled",
    "El módulo de agente de IA no está habilitado en esta instancia"
  );
}

/** `null` si el módulo está activado; si no, el 404 para responder. */
export async function bloqueoModuloAgente(
  organizationId: string
): Promise<Response | null> {
  return (await politicaModuloAgente(organizationId)).estado === "activado"
    ? null
    : moduloNoDisponible();
}
