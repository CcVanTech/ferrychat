import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { datosParaEtiquetas } from "@/server/orders/etiquetas";
import { inArray, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { ESTADOS_DE_DESPACHO } from "@/lib/envios";
import { permite } from "@/server/permisos/politica";

export const dynamic = "force-dynamic";

const TOPE_DE_ETIQUETAS = 200;
const SIN_CACHE = { "Cache-Control": "private, no-store" };
const consultaSchema = z.strictObject({
  ids: z.string().min(1).max(20_000).transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean))
    .pipe(z.array(z.string().min(1).max(100)).min(1).max(TOPE_DE_ETIQUETAS)),
  cobro: z.literal("1").optional(),
});

/**
 * 092 — Datos de las etiquetas de varios pedidos. Las que no pueden generarse
 * llegan con sus problemas (cómo corregirlos), nunca como etiqueta a medias.
 * 128 — `cobro=1` añade la instrucción de contraentrega; el importe solo viaja
 * con «Ver saldo en etiquetas de contraentrega» (sin perfiles aplicados, como
 * los precios: todo miembro ya lo ve en Pedidos).
 */
export const GET = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = consultaSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return apiError(422, "invalid_query", `Indica de 1 a ${TOPE_DE_ETIQUETAS} pedidos en «ids».`);
  const ids = parsed.data.ids;
  const cobro = parsed.data.cobro ? { verSaldo: permite(session, "etiquetas.ver_saldo") } : undefined;
  if (permite(session, "pedidos.ver")) return Response.json(await datosParaEtiquetas(session.organizationId, ids, cobro), { headers: SIN_CACHE });
  const p = schema.customerOrder;
  const elegibles = new Set((await getDb().select({ id: p.id }).from(p).where(scoped(
    p.organizationId, session.organizationId, inArray(p.id, ids),
    eq(p.deliveryType, "domicilio"), inArray(p.status, ESTADOS_DE_DESPACHO),
  ))).map((fila) => fila.id));
  const datos = await datosParaEtiquetas(session.organizationId, ids.filter((id) => elegibles.has(id)), cobro);
  const invisibles = new Set([...datos.noEncontrados, ...ids.filter((id) => !elegibles.has(id))]);
  // Si cambió el estado entre las lecturas, no devolver el folio ni el motivo.
  const etiquetas = datos.etiquetas.filter((e) => {
    if (e.ok || e.problemas.every((p) => p.codigo !== "no_elegible")) return true;
    invisibles.add(e.orderId);
    return false;
  });
  return Response.json({ ...datos, etiquetas, noEncontrados: [...invisibles] }, { headers: SIN_CACHE });
});
