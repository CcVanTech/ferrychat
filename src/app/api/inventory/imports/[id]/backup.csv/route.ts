import { anotarExportacion } from "@/server/actividad/exportacion";
import { apiError, withAuth } from "@/lib/api";
import { nombreArchivoConFecha } from "@/lib/inventario-csv";
import { businessTimezone } from "@/server/analytics/period";
import { vePrecios } from "@/server/permisos/datos";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { respaldoComoCsv } from "@/server/orders/inventario-csv";
import { respuestaCsv } from "@/server/orders/respuesta-csv";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

/** GET /api/inventory/imports/[id]/backup.csv — 404 si no existe o es de otra organización. */
export const GET = withAuth(async (session, _request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!vePrecios(session)) return apiError(403, "forbidden", "Este archivo incluye precios y tu perfil no puede verlos.");
  const { id } = await context.params;
  const csv = await respaldoComoCsv(session.organizationId, id);
  if (csv === null) return apiError(404, "not_found", "No se encontró el respaldo");
  await anotarExportacion(session, "respaldo_inventario", csv);
  return respuestaCsv(csv, nombreArchivoConFecha("respaldo-inventario", new Date(), await businessTimezone(session.organizationId)));
});
