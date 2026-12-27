import { anotarExportacion } from "@/server/actividad/exportacion";
import { apiError, withAuth } from "@/lib/api";
import { nombreArchivoConFecha } from "@/lib/inventario-csv";
import { businessTimezone } from "@/server/analytics/period";
import { vePrecios } from "@/server/permisos/datos";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { exportarCatalogoCsv } from "@/server/orders/inventario-csv";
import { respuestaCsv } from "@/server/orders/respuesta-csv";

export const dynamic = "force-dynamic";

/** GET /api/inventory/export.csv — el catálogo de la organización de la sesión. */
export const GET = withAuth(async (session) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!vePrecios(session)) return apiError(403, "forbidden", "Este archivo incluye precios y tu perfil no puede verlos.");
  const csv = await exportarCatalogoCsv(session.organizationId);
  await anotarExportacion(session, "inventario", csv);
  return respuestaCsv(csv, nombreArchivoConFecha("inventario", new Date(), await businessTimezone(session.organizationId)));
});
