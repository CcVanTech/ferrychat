import { anotarExportacion } from "@/server/actividad/exportacion";
import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import { nombreArchivoConFecha } from "@/lib/inventario-csv";
import { businessTimezone } from "@/server/analytics/period";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { exportarMovimientosCsv } from "@/server/orders/inventario-csv";
import { respuestaCsv } from "@/server/orders/respuesta-csv";
import { errorDeRango, filtrosMovimientos } from "@/server/orders/movimientos-consulta";

export const dynamic = "force-dynamic";

const consulta = z.object({ ...filtrosMovimientos });

/** GET /api/inventory/movements/export.csv?tipo&itemId&q&desde&hasta — mismos filtros que la lista. */
export const GET = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = consulta.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) {
    return apiError(400, "invalid_query", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  const { tipo, itemId, q, desde, hasta } = parsed.data;
  const errorRango = errorDeRango(desde, hasta);
  if (errorRango) return apiError(400, "invalid_query", errorRango);
  const { csv, truncado } = await exportarMovimientosCsv({
    organizationId: session.organizationId, kind: tipo, itemId, q, desde, hasta,
  });
  await anotarExportacion(session, "movimientos", csv);
  return respuestaCsv(csv, nombreArchivoConFecha("movimientos-inventario", new Date(), await businessTimezone(session.organizationId)),
    truncado ? { "x-exportacion-truncada": "true" } : {});
});
