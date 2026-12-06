import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import { MOVIMIENTOS_LIMITE_MAXIMO, MOVIMIENTOS_POR_PAGINA } from "@/lib/movimientos-pagina";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { listarMovimientos } from "@/server/orders/movimientos";

export const dynamic = "force-dynamic";

const consulta = z.object({
  pagina: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(MOVIMIENTOS_LIMITE_MAXIMO).default(MOVIMIENTOS_POR_PAGINA),
  tipo: z.enum(["ajuste", "confirmacion", "cancelacion"]).optional(),
  itemId: z.string().min(1).max(64).optional(),
});

/**
 * GET /api/inventory/movements?pagina&limit&tipo&itemId
 * → `{ items, total, pagina, paginas }`. Una página pasada del final sirve la
 * última (la respuesta trae la que se sirvió); un valor ilegible es 400.
 */
export const GET = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = consulta.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) {
    return apiError(400, "invalid_query", parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  const { pagina, limit, tipo, itemId } = parsed.data;
  return Response.json(await listarMovimientos({
    organizationId: session.organizationId, limite: limit, pagina, kind: tipo, itemId,
  }));
});
