import { apiError, withAuth } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { leerPeticionImportacion } from "@/server/orders/importar-peticion";
import { rechazoDeImportar } from "@/server/orders/permisos";
import { previsualizarImportacion } from "@/server/orders/inventario-csv";

export const dynamic = "force-dynamic";

/** POST /api/inventory/import/preview `{ csv }` → `{ resumen, filas }`. No escribe nada. */
export const POST = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const peticion = await leerPeticionImportacion(request);
  if (!peticion.ok) return peticion.response;
  const rechazo = session.efectivos ? null : rechazoDeImportar(session.role);
  if (rechazo) return apiError(403, "forbidden", rechazo);
  const vista = await previsualizarImportacion(session.organizationId, peticion.csv);
  if (!vista.ok) return apiError(422, "archivo_invalido", vista.error);
  return Response.json({ resumen: vista.resumen, filas: vista.filas });
});
