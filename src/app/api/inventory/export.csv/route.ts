import { anotarExportacion } from "@/server/actividad/exportacion";
import { withAuth } from "@/lib/api";
import { nombreArchivoConFecha } from "@/lib/inventario-csv";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { exportarCatalogoCsv } from "@/server/orders/inventario-csv";
import { respuestaCsv } from "@/server/orders/respuesta-csv";

export const dynamic = "force-dynamic";

/** GET /api/inventory/export.csv — el catálogo de la organización de la sesión. */
export const GET = withAuth(async (session) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const csv = await exportarCatalogoCsv(session.organizationId);
  await anotarExportacion(session, "inventario", csv);
  return respuestaCsv(csv, nombreArchivoConFecha("inventario"));
});
