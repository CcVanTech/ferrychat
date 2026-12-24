import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { analisisPromoSchema } from "@/server/promos-http";
import { analizarPromocionParaCatalogo, puedeAnalizarPromociones } from "@/server/promos-analisis";

export const dynamic = "force-dynamic";

const consultaSchema = z.object({
  pagina: z.coerce.number().int().min(1).max(100_000).default(1),
  porPagina: z.coerce.number().int().min(1).max(200).default(100),
}).strict();

export const POST = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!puedeAnalizarPromociones(session, session.role)) {
    // Respuesta neutra: no revela costos, márgenes ni si hay artículos en pérdida.
    return apiError(403, "forbidden", "No tienes permiso para analizar costos de promociones");
  }
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const consulta = consultaSchema.safeParse(params);
  if (!consulta.success) return apiError(422, "invalid_query", "Parámetros de paginación inválidos");
  const parsed = await parseBody(request, analisisPromoSchema);
  if (!parsed.ok) return parsed.response;
  const config = {
    ...parsed.data,
    fixedScope: parsed.data.kind === "fixed" ? (parsed.data.fixedScope ?? "global") : null,
  };
  const resultado = await analizarPromocionParaCatalogo({
    organizationId: session.organizationId,
    config,
    pagina: consulta.data.pagina,
    porPagina: consulta.data.porPagina,
  });
  return Response.json(resultado);
});
