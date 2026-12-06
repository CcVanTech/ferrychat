import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import { nombreArchivoConFecha } from "@/lib/inventario-csv";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { exportarMovimientosCsv } from "@/server/orders/inventario-csv";
import { respuestaCsv } from "@/server/orders/respuesta-csv";

export const dynamic = "force-dynamic";

const consulta = z.object({
  tipo: z.enum(["ajuste", "confirmacion", "cancelacion"]).optional(),
  itemId: z.string().min(1).max(64).optional(),
});

/** GET /api/inventory/movements/export.csv?tipo&itemId — mismos filtros que la lista. */
export const GET = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = consulta.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) {
    return apiError(400, "invalid_query", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  const { csv, truncado } = await exportarMovimientosCsv({
    organizationId: session.organizationId, kind: parsed.data.tipo, itemId: parsed.data.itemId,
  });
  return respuestaCsv(csv, nombreArchivoConFecha("movimientos-inventario"),
    truncado ? { "x-exportacion-truncada": "true" } : {});
});
