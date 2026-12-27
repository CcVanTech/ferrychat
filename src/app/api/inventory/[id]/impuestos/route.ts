import { actorDe } from "@/server/actividad/constancia";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { configurarArticuloFiscalSchema } from "@/lib/fiscal-pedido";
import { ErrorFiscal } from "@/lib/impuestos";
import { guardarConfiguracionFiscal, leerConfiguracionFiscal } from "@/server/orders/fiscal";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";

type Contexto = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

export const GET = withAuth(async (session, _request: Request, contexto: Contexto) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const { id } = await contexto.params;
  const config = await leerConfiguracionFiscal(session.organizationId, id);
  return config ? Response.json(config) : apiError(404, "not_found", "Artículo no encontrado");
});

export const PUT = withAuth(async (session, request: Request, contexto: Contexto) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!session.efectivos && !canConfigure(session.role)) return apiError(403, "forbidden", "Solo un administrador puede configurar impuestos");
  const parsed = await parseBody(request, configurarArticuloFiscalSchema);
  if (!parsed.ok) return parsed.response;
  const { id } = await contexto.params;
  try {
    const resultado = await guardarConfiguracionFiscal(session.organizationId, id, parsed.data, actorDe(session));
    switch (resultado.estado) {
      case "no_encontrado": return apiError(404, "not_found", "Artículo no encontrado");
      case "requiere_revision": return apiError(409, "configuracion_desactualizada", "La configuración cambió. Recarga antes de guardar.");
      case "zona_requerida": return apiError(422, "zona_invalida", "Indica una zona tributaria IANA para el negocio.");
      case "guardado": return Response.json(resultado.config);
    }
  } catch (error) {
    if (!(error instanceof ErrorFiscal)) throw error;
    return apiError(422, error.codigo, error.message);
  }
});
