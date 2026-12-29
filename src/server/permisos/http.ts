import { apiError } from "@/lib/api";
import type { SessionContext } from "@/lib/auth/session";
import { ErrorAuditoria } from "@/lib/permisos/auditoria";
import type { ActorSesion } from "./acceso";
import { ErrorPermisos } from "./errores";

/** 098 — Traducción uniforme de los errores de gestión a la API interna. */
export function actorDeSesion(session: { organizationId: string; userId: string }): ActorSesion {
  return { organizationId: session.organizationId, userId: session.userId };
}

export function respuestaDeErrorPermisos(err: unknown): Response | null {
  if (err instanceof ErrorPermisos) {
    return apiError(err.status, err.code, err.message, err.detalles);
  }
  if (err instanceof ErrorAuditoria) {
    return apiError(409, "auditoria_rechazada", "No se pudo registrar la auditoría; no se aplicó el cambio");
  }
  return null;
}

export function conErroresDePermisos<Args extends unknown[]>(
  handler: (session: SessionContext, ...args: Args) => Promise<Response>
): (session: SessionContext, ...args: Args) => Promise<Response> {
  return async (session, ...args) => {
    try {
      return await handler(session, ...args);
    } catch (err) {
      const respuesta = respuestaDeErrorPermisos(err);
      if (respuesta) return respuesta;
      throw err;
    }
  };
}
