import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { datosParaEtiquetas } from "@/server/orders/etiquetas";

export const dynamic = "force-dynamic";

const TOPE_DE_ETIQUETAS = 200;
const consultaSchema = z.strictObject({
  ids: z.string().min(1).max(20_000).transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean))
    .pipe(z.array(z.string().min(1).max(100)).min(1).max(TOPE_DE_ETIQUETAS)),
});

/**
 * 092 — Datos de las etiquetas de varios pedidos. Las que no pueden generarse
 * llegan con sus problemas (cómo corregirlos), nunca como etiqueta a medias.
 * Sin importes ni instrucción de cobro (PROVISIONAL PROV-03).
 */
export const GET = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = consultaSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return apiError(422, "invalid_query", `Indica de 1 a ${TOPE_DE_ETIQUETAS} pedidos en «ids».`);
  return Response.json(await datosParaEtiquetas(session.organizationId, parsed.data.ids), {
    headers: { "Cache-Control": "private, no-store" },
  });
});
