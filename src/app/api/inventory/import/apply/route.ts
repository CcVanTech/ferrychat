import { apiError, withAuth } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { leerPeticionImportacion } from "@/server/orders/importar-peticion";
import { rechazoDeImportar } from "@/server/orders/permisos";
import { aplicarImportacion } from "@/server/orders/inventario-csv";

export const dynamic = "force-dynamic";

/**
 * POST /api/inventory/import/apply `{ csv, actualizarExistentes? }`
 * → `{ backupId, resumen, filas }`. Todo en una transacción; los SKU existentes
 * solo se actualizan con `actualizarExistentes: true`.
 */
export const POST = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const peticion = await leerPeticionImportacion(request);
  if (!peticion.ok) return peticion.response;
  const rechazo = session.efectivos ? null : rechazoDeImportar(session.role);
  if (rechazo) return apiError(403, "forbidden", rechazo);
  try {
    const resultado = await aplicarImportacion({
      organizationId: session.organizationId, actorUserId: session.userId,
      csv: peticion.csv, actualizarExistentes: peticion.actualizarExistentes,
    });
    if (!resultado.ok) return apiError(422, "archivo_invalido", resultado.error);
    return Response.json({ backupId: resultado.backupId, resumen: resultado.resumen, filas: resultado.filas });
  } catch (error) {
    // Dos importaciones a la vez con el mismo SKU nuevo: la segunda aborta entera.
    if ((error as { code?: string; cause?: { code?: string } }).code === "23505"
      || (error as { cause?: { code?: string } }).cause?.code === "23505") {
      return apiError(409, "import_conflict", "El catálogo cambió mientras se importaba. No se aplicó nada; intenta de nuevo.");
    }
    throw error;
  }
});
