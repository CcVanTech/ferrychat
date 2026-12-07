import { apiError, withAuth } from "@/lib/api";
import { MAX_BYTES_IMAGEN } from "@/lib/inventario-imagen";
import { checkRateLimit } from "@/lib/rate-limit";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { guardarImagen, quitarImagen, type ErrorDeImagen } from "@/server/orders/imagen";
import { leerCuerpoAcotado } from "@/server/orders/imagen-cuerpo";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

const ERRORES: Record<ErrorDeImagen, { status: number; message: string }> = {
  imagen_vacia: { status: 422, message: "No llegó ninguna imagen" },
  imagen_demasiado_grande: { status: 413, message: "La imagen es demasiado grande (máximo 1 MB)" },
  imagen_no_soportada: { status: 422, message: "Formato no reconocido. Usa JPEG, PNG o WebP" },
  imagen_dimensiones: { status: 422, message: "La imagen es demasiado grande en píxeles (máximo 2048 px por lado)" },
  imagen_corrupta: { status: 422, message: "La imagen está dañada o incompleta" },
};

/**
 * Sube o reemplaza la foto del artículo. Cuerpo CRUDO (sin multipart): el tipo
 * sale de los bytes, no del `content-type`. Cualquier miembro puede.
 */
export const PUT = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!checkRateLimit(`inv-img:${session.organizationId}`, { windowMs: 60_000, max: 30 }).allowed) {
    return apiError(429, "rate_limited", "Demasiadas subidas seguidas. Espera un momento");
  }
  const cuerpo = await leerCuerpoAcotado(request, MAX_BYTES_IMAGEN);
  if (!cuerpo.ok) return apiError(413, "imagen_demasiado_grande", ERRORES.imagen_demasiado_grande.message);

  const { id } = await context.params;
  const r = await guardarImagen({ organizationId: session.organizationId, itemId: id, bytes: cuerpo.bytes });
  if (r.status === "not_found") return apiError(404, "not_found", "No existe un artículo con ese ID");
  if (r.status === "error") return apiError(ERRORES[r.codigo].status, r.codigo, ERRORES[r.codigo].message);
  return Response.json({ item: { id, imageAssetId: r.imageAssetId, imageUrl: r.imageUrl } });
});

/** Quita la foto del artículo (sin foto: 200, idempotente). */
export const DELETE = withAuth(async (session, _request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const { id } = await context.params;
  const r = await quitarImagen({ organizationId: session.organizationId, itemId: id });
  if (r.status === "not_found") return apiError(404, "not_found", "No existe un artículo con ese ID");
  if (r.status === "error") return apiError(ERRORES[r.codigo].status, r.codigo, ERRORES[r.codigo].message);
  return Response.json({ item: { id, imageAssetId: null, imageUrl: null } });
});
