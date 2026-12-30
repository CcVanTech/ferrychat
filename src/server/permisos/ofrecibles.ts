import { definicionDeOperacion, type Operacion } from "@/lib/permisos/operaciones";
import { moduloAgenteActivado } from "@/server/agent/estado";
import { banderaAusente } from "./guardas";

/** 143 — Solo operaciones reales en esta instancia: sin módulos apagados. */
export async function operacionesOfrecibles(
  organizationId: string,
  operaciones: readonly Operacion[],
): Promise<Operacion[]> {
  const conAgente = await moduloAgenteActivado(organizationId);
  return operaciones.filter((op) => {
    const { rutas } = definicionDeOperacion(op);
    if (rutas.some(([, ruta]) => banderaAusente(`/api/${ruta}`))) return false;
    return conAgente || !rutas.some(([, ruta]) => /^v1\/(agent|ai|brain|knowledge)(\/|$)/.test(ruta));
  });
}
