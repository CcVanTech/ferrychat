import { organizacionUnica } from "@/server/auth/organizacion-instancia";
import { moduloAgenteActivado, parseNivelAgenteIa } from "./estado";

/**
 * ¿Pueden las pantallas sin sesión (entrada, metadatos, manifest) hablar del
 * agente? `AGENTE_IA` manda; ausente, solo si la instancia ya lo tiene activo.
 */
export async function agenteAnunciable(): Promise<boolean> {
  const nivel = parseNivelAgenteIa(process.env.AGENTE_IA);
  if (nivel !== "ausente") return nivel === "on";
  try {
    const organizationId = await organizacionUnica.deLaInstancia();
    return organizationId !== null && (await moduloAgenteActivado(organizationId));
  } catch {
    return false;
  }
}
