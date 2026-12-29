import type { SessionContext } from "@/lib/auth/session";
import { cargarEfectivosDeUsuario } from "./efectivos";
import { permite } from "./politica";

/** Esta superficie nueva no hereda el acceso amplio de la política anterior. */
export async function permisosConsentimiento(sesion: SessionContext) {
  const efectivos = sesion.efectivos ?? await cargarEfectivosDeUsuario({
    organizationId: sesion.organizationId,
    userId: sesion.userId,
  });
  return {
    ver: permite({ efectivos }, "contactos.ver"),
    editar: permite({ efectivos }, "contactos.editar"),
  };
}
