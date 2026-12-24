import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import { MOVIMIENTOS_LIMITE_MAXIMO, MOVIMIENTOS_POR_PAGINA } from "@/lib/movimientos-pagina";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { listarMovimientos } from "@/server/orders/movimientos";
import { errorDeRango, filtrosMovimientos } from "@/server/orders/movimientos-consulta";
import { corteDeConsulta } from "@/server/orders/listado";
import { crearReferencia, huellaDeConsulta, leerReferencia } from "@/lib/pedidos-paginacion";
import { permite } from "@/server/permisos/politica";

export const dynamic = "force-dynamic";

const consulta = z.object({
  pagina: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(MOVIMIENTOS_LIMITE_MAXIMO).default(MOVIMIENTOS_POR_PAGINA),
  ref: z.string().min(1).max(2000).optional(),
  ...filtrosMovimientos,
}).strict();

/**
 * GET /api/inventory/movements?pagina&limit&tipo&itemId&q&desde&hasta&ref
 * → `{ items, total, totalGeneral, pagina, paginas, desde, hasta, ref }`.
 * Conserva el contrato histórico (`items`, `total`, `pagina`, `paginas`, 20 por
 * página, 400 en query ilegible y página fuera de rango a la última) y añade
 * los totales/rango/`ref` de 102/108. `q` busca en motivo, artículo (nombre y
 * SKU) y pedido; `desde` es inclusivo y `hasta` exclusivo.
 */
export const GET = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = consulta.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) {
    return apiError(400, "invalid_query", parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  const { pagina, limit, ref, tipo, itemId, q, desde, hasta } = parsed.data;
  const conReferencias = permite(session, "pedidos.ver");
  if (q && !conReferencias) return apiError(403, "forbidden", "No puedes buscar por motivo o pedido");
  const errorRango = errorDeRango(desde, hasta);
  if (errorRango) return apiError(400, "invalid_query", errorRango);
  const consultaHuella = huellaDeConsulta([
    ["pantalla", "movimientos"],
    ["itemId", itemId],
    ["tipo", tipo],
    ["q", q],
    ["desde", desde?.toISOString()],
    ["hasta", hasta?.toISOString()],
    ["limit", limit],
  ]);
  let corte: string;
  let referencia: string;
  if (ref) {
    const leida = leerReferencia(ref, { consulta: consultaHuella });
    if (!leida.ok) {
      return leida.motivo === "expirada"
        ? apiError(410, "referencia_vencida", "La consulta quedó vencida. Vuelve a la página 1.")
        : apiError(422, "invalid_ref", "La referencia no corresponde a esta consulta. Vuelve a la página 1.");
    }
    corte = leida.corte;
    referencia = ref;
  } else {
    corte = await corteDeConsulta();
    referencia = crearReferencia({ consulta: consultaHuella, corte });
  }
  const resultado = await listarMovimientos({
    organizationId: session.organizationId, limite: limit, pagina, kind: tipo, itemId,
    q, desde, hasta, corte,
  });
  const items = conReferencias ? resultado.items : resultado.items.map((m) => ({
    id: m.id, inventoryItemId: m.inventoryItemId, itemName: m.itemName, itemSku: m.itemSku,
    kind: m.kind, quantityDelta: m.quantityDelta, stockAfter: m.stockAfter, createdAt: m.createdAt,
  }));
  return Response.json({ ...resultado, items, ref: referencia });
});
