import {
  definicionDeOperacion, esPaquete, expandirAlcances, operacionesDelPaquete, type Alcance, type Operacion,
} from "@/lib/permisos/operaciones";
import { moduloAgenteActivado } from "@/server/agent/estado";
import { banderaAusente } from "./guardas";

/**
 * 143 — Solo operaciones reales en esta instancia: sin módulos apagados. Lo usan
 * el consentimiento y su POST, la creación de llaves, el MCP y `whoami`.
 */
export function ofrecible(op: Operacion, conAgente: boolean): boolean {
  const { rutas } = definicionDeOperacion(op);
  if (rutas.some(([, ruta]) => banderaAusente(`/api/${ruta}`))) return false;
  return conAgente || !rutas.some(([, ruta]) => /^v1\/(agent|ai|brain|knowledge)(\/|$)/.test(ruta));
}

export async function operacionesOfrecibles(
  organizationId: string,
  operaciones: readonly Operacion[],
): Promise<Operacion[]> {
  const conAgente = await moduloAgenteActivado(organizationId);
  return operaciones.filter((op) => ofrecible(op, conAgente));
}

/**
 * Lo que se guarda al conceder: un paquete se conserva si todo lo suyo existe
 * hoy; si no, se guarda solo lo que existe. Así no queda un permiso latente que
 * aparezca al encender un módulo.
 */
export async function alcancesConcedibles(
  organizationId: string,
  alcances: readonly Alcance[],
): Promise<Alcance[]> {
  const conAgente = await moduloAgenteActivado(organizationId);
  return [...new Set(alcances.flatMap((a): Alcance[] => {
    const operaciones = esPaquete(a) ? operacionesDelPaquete(a) : expandirAlcances([a]);
    const vivas = operaciones.filter((op) => ofrecible(op, conAgente));
    return esPaquete(a) && vivas.length === operaciones.length ? [a] : vivas;
  }))];
}
