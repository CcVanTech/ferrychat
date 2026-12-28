import { z } from "zod";
import { SecretoIlegibleError } from "@/lib/crypto";
import { registrarErrorSeguro, respuestaInterna } from "@/lib/log-seguro";
import { requireSession, UnauthorizedError, type SessionContext } from "@/lib/auth/session";
import { banderaAusente, moduloAgenteAusente, permiteRutaSesion } from "@/server/permisos/guardas";

/** Respuesta de error estándar de la API interna (contrato api.md). */
export function apiError(
  status: number,
  code: string,
  message: string,
  /** Llave aditiva opcional `error.details`; sin ella el cuerpo es idéntico al de siempre. */
  details?: Record<string, unknown>
): Response {
  return Response.json(
    { error: details ? { code, message, details } : { code, message } },
    { status }
  );
}

/**
 * Envuelve un route handler autenticado: resuelve la sesión (401 si no hay),
 * captura errores no controlados (500 sin stack) y deja pasar Response.
 */
export function withAuth<Args extends unknown[]>(
  handler: (session: SessionContext, ...args: Args) => Promise<Response>
): (...args: Args) => Promise<Response> {
  return async (...args: Args) => {
    const req = args[0];
    const ruta = req instanceof Request ? new URL(req.url).pathname.replace(/\/$/, "") : null;
    let session: SessionContext;
    try {
      session = await requireSession();
    } catch (err) {
      // Por nombre: las pruebas sustituyen el módulo de sesión.
      if (err instanceof Error && err.name === "CambioDeContrasenaPendiente") {
        return apiError(403, "password_change_required", err.message);
      }
      if (err instanceof UnauthorizedError) {
        return apiError(401, "unauthorized", "No autenticado");
      }
      const id = registrarErrorSeguro("[api] error al autenticar", err);
      return respuestaInterna(id, () => apiError(500, "internal", "Error interno"));
    }
    try {
      // Con la bandera apagada responde el 404 propio de cada ruta, nunca un 403
      // que delate el módulo.
      if (session.efectivos && !(ruta && banderaAusente(ruta))) {
        if (ruta && await moduloAgenteAusente(ruta, session.organizationId)) {
          return apiError(404, "module_disabled", "El módulo de agente de IA no está habilitado en esta instancia");
        }
        if (!(req instanceof Request) || !ruta || !permiteRutaSesion(session, ruta, req.method)) {
          return apiError(403, "forbidden", "No tienes permiso para esta operación");
        }
      }
      return await handler(session, ...args);
    } catch (err) {
      if (err instanceof SecretoIlegibleError) {
        registrarErrorSeguro("[api] secreto ilegible", err);
        return apiError(409, "encryption_key_mismatch", err.message);
      }
      // Sin mensaje ni parámetros: pueden traer datos personales (087).
      const id = registrarErrorSeguro("[api] error no controlado", err);
      return respuestaInterna(id, () => apiError(500, "internal", "Error interno"));
    }
  };
}

/** Parsea el body JSON con un esquema Zod; inválido → Response 422. */
export async function parseBody<T>(
  req: Request,
  schema: z.ZodType<T>
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return {
      ok: false,
      response: apiError(422, "invalid_body", "El body debe ser JSON válido"),
    };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((i) => `${i.path.join(".") || "body"}: ${i.message}`)
      .join("; ");
    return {
      ok: false,
      response: apiError(422, "invalid_body", detail),
    };
  }
  return { ok: true, data: parsed.data };
}
