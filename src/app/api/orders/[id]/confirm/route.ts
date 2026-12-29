import { z } from "zod";
import { withAuth, apiError } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { detalleDePedido } from "@/server/orders/detalle";
import { puedeAnularAbonos, puedeAutorizarBajoCosto, veCostos } from "@/server/permisos/datos";
import { confirmOrder } from "@/server/orders/service";
import { MOTIVO_AUTORIZACION_MAX, MOTIVO_AUTORIZACION_MIN, MENSAJE_MOTIVO_AUTORIZACION } from "@/lib/motivo-autorizacion";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

const confirmarSchema = z.strictObject({
  /** Token de la vista previa revisada; obligatorio si el borrador lleva código. */
  promoToken: z.string().min(1).max(200).optional(),
  fiscalToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional(),
  /** Total que veía el vendedor al confirmar. */
  totalVisto: z.number().int().nonnegative().optional(),
  /** 117 — motivo corto obligatorio si la venta con descuento queda bajo costo. */
  motivoAutorizacion: z.string().trim().min(MOTIVO_AUTORIZACION_MIN, MENSAJE_MOTIVO_AUTORIZACION).max(MOTIVO_AUTORIZACION_MAX).optional(),
});

export const POST = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  // El cuerpo es opcional (compatibilidad con pedidos sin código).
  let datos: z.output<typeof confirmarSchema> = {};
  const texto = await request.text().catch(() => "");
  if (texto.trim().length > 0) {
    let crudo: unknown;
    try {
      crudo = JSON.parse(texto);
    } catch {
      return apiError(422, "invalid_body", "El body debe ser JSON válido");
    }
    const parsed = confirmarSchema.safeParse(crudo);
    if (!parsed.success) {
      const detalle = parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
      return apiError(422, "invalid_body", detalle);
    }
    datos = parsed.data;
  }
  const { id } = await context.params;
  const result = await confirmOrder({
    organizationId: session.organizationId, orderId: id, actorUserId: session.userId,
    puedeAutorizarBajoCosto: puedeAutorizarBajoCosto(session, session.role),
    motivoAutorizacion: datos.motivoAutorizacion,
    promoToken: datos.promoToken, fiscalToken: datos.fiscalToken, totalVisto: datos.totalVisto,
  });
  if (!result.ok) {
    if (result.reason === "fiscal_incoherente" || result.reason === "fiscal_requiere_revision") {
      return apiError(409, result.reason, result.message, result.codigo ? { motivo: result.codigo } : undefined);
    }
    if (result.reason === "importe_requiere_revision") {
      return apiError(409, result.reason,
        "El precio o el impuesto cambió. El pedido sigue en borrador: revisa el importe y confirma de nuevo.");
    }
    if (result.reason === "motivo_autorizacion_requerido") {
      return apiError(422, result.reason, result.message);
    }
    if (result.reason === "precio_requiere_autorizacion") {
      return apiError(409, result.reason,
        "El pedido sigue en borrador: necesita una autorización de precio vigente en Inventario. Pide a una persona autorizada que revise el artículo y vuelva a intentar.");
    }
    if (result.reason === "promo_invalida" || result.reason === "promo_requiere_revision" || result.reason === "promo_requiere_autorizacion") {
      return apiError(
        409, result.reason,
        result.reason === "promo_requiere_revision"
          ? "El descuento cambió o falta revisar la vista previa. Revísala y confirma de nuevo."
          : result.reason === "promo_requiere_autorizacion"
            ? "El pedido sigue en borrador: necesita que una persona autorizada lo confirme con un motivo."
            : "El código ya no es válido para este pedido. Corrígelo o quítalo antes de confirmar.",
        {
          promo: result.promo,
          ...(result.promo.status === "invalida" ? { motivo: result.promo.motivo } : {}),
        },
      );
    }
    const status = result.reason === "not_found" ? 404 : result.reason === "insufficient_stock" ? 409 : 422;
    return apiError(
      status, result.reason, "No se pudo confirmar el pedido",
      "item" in result && result.item ? { items: [result.item] } : undefined
    );
  }
  // Aditivo: el detalle ya actualizado, para que la UI refresque sin otra petición.
  const detalle = await detalleDePedido(session.organizationId, result.orderId, session.role, veCostos(session, session.role), puedeAutorizarBajoCosto(session, session.role), undefined, puedeAnularAbonos(session, session.role));
  return Response.json({ orderId: result.orderId, changed: result.changed, ...(detalle ? { detalle } : {}) });
});
