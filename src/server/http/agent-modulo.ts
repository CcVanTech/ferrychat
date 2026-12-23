import { apiError, withAuth } from "@/lib/api";
import { conSesion } from "@/server/http/compartido";
import { activarModuloPorResponsable, esResponsableDelNegocio } from "@/server/agent/modulo";
import { politicaModuloAgente } from "@/server/agent/estado";

/**
 * 2.2 — Parte compartida de la activación del módulo: estado para Ajustes y
 * activación por el responsable. La usan la ruta de pantalla y, si hace
 * falta, otra ruta con sesión.
 */
export const estado = withAuth(async (session) => {
  const politica = await politicaModuloAgente(session.organizationId);
  if (politica.estado === "deshabilitado") {
    return apiError(
      404,
      "module_disabled",
      "El módulo de agente de IA no está habilitado en esta instancia"
    );
  }
  return Response.json(
    {
      estado: politica.estado,
      puedeActivar:
        esResponsableDelNegocio(session.role) &&
        politica.estado === "habilitado_sin_activar",
    },
    { headers: { "Cache-Control": "no-store" } }
  );
});

export const activar = conSesion(async (session) => {
  const res = await activarModuloPorResponsable({
    organizationId: session.organizationId,
    userId: session.userId,
    role: session.role,
  });
  if (!res.ok) return apiError(res.status, res.code, res.message);
  return Response.json({
    ok: true,
    estado: res.estado.estado,
    yaActivado: res.yaActivado,
  });
});
