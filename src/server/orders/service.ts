import { actorDe, anotar, type Constancia, type Escritura } from "@/server/actividad/constancia";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId, newOrderId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { claveDeCiclo, puedeTransicionar } from "@/lib/pedidos-transiciones";
import { camposNoPermitidos, esSoloLectura, type CampoEditable } from "@/lib/pedidos-edicion";
import type { ArticuloPatch } from "@/server/orders/articulo-patch";
import { tieneHistorial } from "@/server/orders/articulo-historial";
import { descartarFotoDeArticulo } from "@/server/orders/imagen";
import { aparienciaInvalida } from "@/lib/inventario-apariencia";
import { claveSku } from "@/lib/inventario-csv";
import { DireccionGuardadaInvalidaError, DireccionRequeridaError, PedidoEnPruebaError } from "@/server/orders/errores";
import { modalidadAlCrearPedido, type ModalidadDeCobro } from "@/lib/modalidades-cobro";
import { direccionParaCopiar, esDireccionBorrada } from "@/server/orders/entrega";
import { totalAbonado } from "@/server/orders/pagos";
import { bloquearFamilias, validarAsignacionFamilia } from "@/server/orders/familias";
import {
  ivaMitadArriba, cotizarPromo, normalizarCodigo,
  type LineaParaPromo,
} from "@/lib/promos";
import { promoParaCotizarPorCodigo } from "@/server/promos";
import { evaluarFiscalPedido } from "@/lib/fiscal-pedido";
import { cotejarVentaFiscal } from "@/lib/venta-fiscal";
import { bloquearConfiguracionFiscal, contextoFiscalDelNegocio, tokenRevisionFiscal } from "./fiscal";
import {
  familiasDeLaOrganizacion, liberarCanjeActivo, previewDtoDeCotizacion, previewInvalida,
  registrarCanje, requiereAutorizacionLegacy,
  bloquearPromocionesAutomaticas, evaluarPoliticaDelPedido, previewDtoDePolitica,
  registrarGanadoresPolitica, usaPolitica117,
} from "@/server/orders/promo";
import { revocarAutorizacionPrecioPorCambio, tieneAutorizacionPrecioVigente } from "@/server/orders/autorizacion-precio";
import { registrarAuditoria } from "@/server/permisos/auditoria";
import {
  MENSAJE_MOTIVO_AUTORIZACION, motivoAutorizacionValido, normalizarMotivoAutorizacion,
} from "@/lib/motivo-autorizacion";
import type { PromoPreviewDto as PromoPreview } from "@/lib/promos";

type AccionSobrePedido = { organizationId: string; orderId: string; actorUserId: string };
type Transaccion = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** Artículo que faltó al confirmar: lo que hay y lo que el pedido pide. */
export type ArticuloSinStock = { sku: string; name: string; disponible: number; pedido: number };

export type OrderResult =
  | { ok: true; orderId: string; changed: boolean; abonadoAlCancelarMinor?: number }
  | {
      ok: false;
      reason: "not_found" | "invalid_state" | "insufficient_stock" | "empty_order" | "abonos_activos"
        | "envio_en_camino" | "importe_requiere_revision";
      /** Solo con `insufficient_stock`. */
      item?: ArticuloSinStock;
    }
  | {
      ok: false;
      reason: "promo_invalida" | "promo_requiere_revision" | "promo_requiere_autorizacion";
      /** Vista previa vigente para explicar o revisar antes de reintentar. */
      promo: PromoPreview;
    }
  | { ok: false; reason: "motivo_autorizacion_requerido"; message: string }
  | { ok: false; reason: "precio_requiere_autorizacion" }
  | {
      ok: false;
      reason: "fiscal_incoherente" | "fiscal_requiere_revision";
      message: string;
      codigo?: string;
    };

const cents = (value: number) => Number.isSafeInteger(value) && value >= 0;
const taxFor = (base: number, rateBps: number | null) => ivaMitadArriba(base, rateBps);

// IDs ASCII: los bloqueos de FK al escribir renglones siguen el orden de confirmar/reponer.
const ordenDeArticulos = () => sql`${schema.inventoryItem.id} collate "C"`;
const porArticulo = (a: { inventoryItemId: string }, b: { inventoryItemId: string }) =>
  a.inventoryItemId < b.inventoryItemId ? -1 : a.inventoryItemId > b.inventoryItemId ? 1 : 0;

class OrderAbort extends Error {
  constructor(readonly result: OrderResult) {
    super(result.ok ? "order_abort" : result.reason);
  }
}

/**
 * Cada item se descuenta por UPDATE condicional. PostgreSQL bloquea cada fila;
 * en concurrencia el segundo UPDATE reevalúa `stock >= qty` y no sobrevende.
 * Todas las filas, el pedido y —si el pedido lleva código— su canje comparten
 * transacción: cualquier fallo (stock, cupo, cambio material) revierte todo.
 *
 * Bloqueos en orden fijo: pedido → árbol de familias (advisory) → promo (fila)
 * → configuración fiscal (compartido) → artículos (por id). El cupo se lee con la fila de la promo bloqueada, así
 * dos confirmaciones simultáneas del último uso se serializan: solo una
 * inserta canje activo. El `promoToken` es el de la vista previa que revisó la
 * persona; si el resultado material cambió, no se confirma: se devuelve la
 * vista nueva para revisar.
 */
export async function confirmOrder(input: {
  organizationId: string;
  orderId: string;
  actorUserId: string;
  /** Token de la vista previa revisada; obligatorio si el borrador lleva código. */
  promoToken?: string;
  fiscalToken?: string;
  /** 117 — rol de la sesión y motivo corto para autorizar venta bajo costo. */
  puedeAutorizarBajoCosto?: boolean;
  motivoAutorizacion?: string;
  /** Total que veía quien confirma; sin él se comparan precio e IVA del borrador. */
  totalVisto?: number;
}): Promise<OrderResult> {
  try {
    return await getDb().transaction(async (tx) => {
    const orders = await tx.select().from(schema.customerOrder).where(scoped(
      schema.customerOrder.organizationId, input.organizationId,
      eq(schema.customerOrder.id, input.orderId)
    )).limit(1).for("update");
    const order = orders[0];
    if (!order) return { ok: false, reason: "not_found" };
    if (order.status === "borrador" && order.contactId === null) return { ok: false, reason: "invalid_state" };
    if (order.status !== "borrador") {
      if (order.status === "confirmado" || order.status === "preparando" || order.status === "entregado") {
        return { ok: true, orderId: order.id, changed: false };
      }
      return { ok: false, reason: "invalid_state" };
    }

    const lines = await tx.select().from(schema.customerOrderLine).where(scoped(
      schema.customerOrderLine.organizationId, input.organizationId,
      eq(schema.customerOrderLine.orderId, input.orderId)
    ));
    if (!lines.length) return { ok: false, reason: "empty_order" };
    const ordered = lines.sort(porArticulo);

    // Coherencia del árbol de familias durante toda la evaluación (mismo lock que sus mutaciones).
    await bloquearFamilias(tx, input.organizationId);

    const ahora = new Date();
    const usaPolitica = await usaPolitica117(tx, input.organizationId, order.promoCode);
    const codigoAplicado = order.promoCode ? normalizarCodigo(order.promoCode) : null;
    const promo = codigoAplicado
      ? await promoParaCotizarPorCodigo(tx, input.organizationId, codigoAplicado, true)
      : null;
    if (codigoAplicado && !promo) {
      throw new OrderAbort({
        ok: false, reason: "promo_invalida", promo: previewInvalida(codigoAplicado, "no_existe"),
      });
    }
    // Mismo orden de bloqueos que cancelar/volver a borrador: pedido → familias →
    // promo (cupón y automáticas) → fiscal → artículos (por id). Las promociones
    // se bloquean antes de evaluar y los artículos antes de leer precio/IVA/costo:
    // así el cálculo, la validación del token y el snapshot usan los mismos datos
    // vigentes aunque otro proceso cambie precio o IVA al mismo tiempo.
    if (usaPolitica) await bloquearPromocionesAutomaticas(tx, input.organizationId);
    await bloquearConfiguracionFiscal(tx, input.organizationId);
    const articulosBloqueados = await tx.select().from(schema.inventoryItem).where(scoped(
      schema.inventoryItem.organizationId, input.organizationId,
      inArray(schema.inventoryItem.id, [...new Set(ordered.map((line) => line.inventoryItemId))]),
    )).orderBy(ordenDeArticulos()).for("update");
    const articuloPorId = new Map(articulosBloqueados.map((item) => [item.id, item]));
    const politicaCtx = usaPolitica
      ? await evaluarPoliticaDelPedido(tx, input.organizationId, order, ahora, false)
      : null;

    // Ciclo: cuántas veces se confirmó antes de volver a borrador o reabrir.
    const [{ n: ciclo = 0 } = {}] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.orderStatusEvent).where(scoped(
      schema.orderStatusEvent.organizationId, input.organizationId,
      and(eq(schema.orderStatusEvent.orderId, order.id), eq(schema.orderStatusEvent.toStatus, "confirmado"))
    ));
    const lineasCotizacion: Array<LineaParaPromo & { costMinor: number | null }> = [];
    const itemsPorLinea = new Map<string, { item: typeof schema.inventoryItem.$inferSelect; line: typeof schema.customerOrderLine.$inferSelect }>();
    const snapshots: Array<{
      id: string; itemId: string; qty: number; sku: string; name: string; unit: string;
      price: number; cost: number | null; rate: number | null; lineSubtotal: number; lineDiscount: number; lineTax: number;
    }> = [];

    for (const line of ordered) {
      const changed = await tx.update(schema.inventoryItem)
        .set({ stock: sql`${schema.inventoryItem.stock} - ${line.quantity}`, updatedAt: ahora })
        .where(scoped(
          schema.inventoryItem.organizationId, input.organizationId,
          and(eq(schema.inventoryItem.id, line.inventoryItemId), eq(schema.inventoryItem.active, true),
            sql`${schema.inventoryItem.stock} >= ${line.quantity}`)
        )).returning();
      const actualizado = changed[0];
      const item = articuloPorId.get(line.inventoryItemId);
      if (!actualizado || !item) {
        const [actual] = await tx.select({
          sku: schema.inventoryItem.sku, name: schema.inventoryItem.name,
          stock: schema.inventoryItem.stock, active: schema.inventoryItem.active,
        }).from(schema.inventoryItem).where(scoped(
          schema.inventoryItem.organizationId, input.organizationId,
          eq(schema.inventoryItem.id, line.inventoryItemId)
        )).limit(1);
        throw new OrderAbort({
          ok: false, reason: "insufficient_stock",
          item: {
            sku: actual?.sku ?? line.sku, name: actual?.name ?? line.name,
            disponible: actual && actual.active ? actual.stock : 0, pedido: line.quantity,
          },
        });
      }
      // El artículo bloqueado es la única fuente de precio/IVA/costo/familia para
      // la cotización y el snapshot; el UPDATE solo descuenta existencia.
      itemsPorLinea.set(line.id, { item, line });
      lineasCotizacion.push({
        lineId: line.id, inventoryItemId: item.id, quantity: line.quantity,
        unitPriceMinor: item.priceMinor, taxRateBps: item.taxRateBps, familyId: item.familyId,
        costMinor: item.costMinor ?? null,
      });
      await tx.insert(schema.inventoryMovement).values({
        id: newId("inventoryMovement"), organizationId: input.organizationId,
        inventoryItemId: item.id, orderId: order.id, kind: "confirmacion",
        quantityDelta: -line.quantity, stockAfter: actualizado.stock, reason: `Pedido ${order.id}`,
        idempotencyKey: claveDeCiclo(`order:${order.id}:confirm:${item.id}`, ciclo), actorUserId: input.actorUserId,
        createdAt: sql`clock_timestamp()`,
      });
    }

    let subtotal = 0;
    let discount = 0;
    let tax = 0;
    let total = 0;
    let cotizacionConfirmada: Extract<ReturnType<typeof cotizarPromo>, { ok: true }> | null = null;
    let previewPoliticaConfirmada: PromoPreview | null = null;
    let motivoAutorizado: string | null = null;
    const exigirAutorizacion = () => {
      if (!input.puedeAutorizarBajoCosto) {
        throw new OrderAbort({
          ok: false, reason: "promo_requiere_autorizacion",
          promo: previewPoliticaConfirmada ?? previewInvalida(codigoAplicado ?? "", "sin_beneficio"),
        });
      }
      const motivo = normalizarMotivoAutorizacion(input.motivoAutorizacion);
      if (!motivoAutorizacionValido(motivo)) {
        throw new OrderAbort({
          ok: false, reason: "motivo_autorizacion_requerido",
          message: MENSAJE_MOTIVO_AUTORIZACION,
        });
      }
      motivoAutorizado = motivo;
    };
    const sumarSinPromo = () => {
      for (const l of lineasCotizacion) {
        const { item, line } = itemsPorLinea.get(l.lineId)!;
        const lineSubtotal = item.priceMinor * line.quantity;
        const lineTax = taxFor(lineSubtotal, item.taxRateBps);
        if (!cents(lineSubtotal) || !cents(lineTax)) throw new OrderAbort({ ok: false, reason: "invalid_state" });
        subtotal += lineSubtotal;
        tax += lineTax;
        snapshots.push({
          id: line.id, itemId: item.id, qty: line.quantity, sku: item.sku, name: item.name,
          unit: item.unit, price: item.priceMinor, cost: item.costMinor ?? null, rate: item.taxRateBps,
          lineSubtotal, lineDiscount: 0, lineTax,
        });
      }
      const totalCalculado = subtotal + tax;
      if (![subtotal, tax, totalCalculado].every(cents)) throw new OrderAbort({ ok: false, reason: "invalid_state" });
      total = totalCalculado;
    };
    if (usaPolitica && politicaCtx) {
      const res = politicaCtx.resultado;
      const preview = previewDtoDePolitica(politicaCtx, order);
      const tieneGanadores = res.estado === "aplicada" && res.ahorroTotalMinor > 0;
      if (tieneGanadores) {
        const tokenEsperado = preview?.status === "valida" ? preview.previewToken : null;
        if (!input.promoToken || !tokenEsperado || input.promoToken !== tokenEsperado) {
          throw new OrderAbort({
            ok: false, reason: "promo_requiere_revision",
            promo: preview ?? previewInvalida(codigoAplicado ?? "", "sin_beneficio"),
          });
        }
        previewPoliticaConfirmada = preview;
        if (res.senalCosto.requiereAutorizacion) exigirAutorizacion();
        discount = res.ahorroTotalMinor;
        for (const l of res.lineas) {
          const { item, line } = itemsPorLinea.get(l.lineId)!;
          const lineTax = taxFor(l.netBaseMinor, item.taxRateBps);
          subtotal += l.baseMinor;
          tax += lineTax;
          snapshots.push({
            id: line.id, itemId: item.id, qty: line.quantity, sku: item.sku, name: item.name,
            unit: item.unit, price: item.priceMinor, cost: item.costMinor ?? null, rate: item.taxRateBps,
            lineSubtotal: l.baseMinor, lineDiscount: l.discountMinor, lineTax,
          });
        }
        total = subtotal - discount + tax;
      } else if (codigoAplicado) {
        throw new OrderAbort({
          ok: false, reason: "promo_invalida",
          promo: preview ?? previewInvalida(codigoAplicado, "sin_beneficio"),
        });
      } else if (input.promoToken) {
        // Tenía una cotización con beneficio y el cupo/límite cambió: exigir revisión, no vender sin descuento.
        throw new OrderAbort({
          ok: false, reason: "promo_requiere_revision",
          promo: preview ?? previewInvalida("PROMO", "agotado"),
        });
      } else {
        sumarSinPromo();
      }
    } else if (promo) {
      const familias = await familiasDeLaOrganizacion(tx, input.organizationId);
      const cotizacion = cotizarPromo({
        promo, lineas: lineasCotizacion, currency: order.currency, ahora, familias,
      });
      const previewCot = previewDtoDeCotizacion(cotizacion, codigoAplicado!, lineasCotizacion);
      if (!cotizacion.ok) {
        throw new OrderAbort({
          ok: false, reason: "promo_invalida", promo: previewCot,
        });
      }
      if (previewCot.status !== "valida" || !input.promoToken || input.promoToken !== previewCot.previewToken) {
        throw new OrderAbort({
          ok: false, reason: "promo_requiere_revision", promo: previewCot,
        });
      }
      if (requiereAutorizacionLegacy(cotizacion, lineasCotizacion)) {
        previewPoliticaConfirmada = previewCot;
        exigirAutorizacion();
        previewPoliticaConfirmada = null;
      }
      cotizacionConfirmada = cotizacion;
      subtotal = cotizacion.subtotalMinor;
      discount = cotizacion.discountMinor;
      tax = cotizacion.taxMinor;
      total = cotizacion.totalMinor;
      for (const l of cotizacion.lines) {
        const { item, line } = itemsPorLinea.get(l.lineId)!;
        snapshots.push({
          id: line.id, itemId: item.id, qty: line.quantity, sku: item.sku, name: item.name,
          unit: item.unit, price: item.priceMinor, cost: item.costMinor ?? null, rate: item.taxRateBps,
          lineSubtotal: l.baseMinor, lineDiscount: l.discountMinor, lineTax: l.taxMinor,
        });
      }
    } else {
      sumarSinPromo();
    }
    if (![subtotal, discount, tax, total].every(cents)) throw new OrderAbort({ ok: false, reason: "invalid_state" });

    // Revalidación por línea: descuento bajo costo exige autorización puntual de
    // esa cotización; precio normal bajo costo exige autorización vigente del
    // artículo por sus condiciones actuales. Margen cero avisa; costo null no bloquea.
    for (const s of snapshots) {
      const actualItem = itemsPorLinea.get(s.id)?.item;
      if (!actualItem || actualItem.costMinor === null) continue;
      const neto = s.lineSubtotal - s.lineDiscount;
      const costoTotal = actualItem.costMinor * s.qty;
      if (neto >= costoTotal) continue;
      if (s.lineDiscount > 0) {
        if (!motivoAutorizado) {
          throw new OrderAbort({
            ok: false, reason: "promo_requiere_autorizacion",
            promo: previewPoliticaConfirmada ?? previewInvalida(codigoAplicado ?? "", "sin_beneficio"),
          });
        }
      } else {
        const vigente = await tieneAutorizacionPrecioVigente(
          tx, input.organizationId, s.itemId, actualItem.priceMinor, actualItem.costMinor,
        );
        if (!vigente) throw new OrderAbort({ ok: false, reason: "precio_requiere_autorizacion" });
      }
    }

    // Los tokens de promoción y fiscal ya fijan los importes; sin ellos se coteja lo visto.
    if (!input.promoToken && !input.fiscalToken) {
      const cambio = input.totalVisto !== undefined
        ? input.totalVisto !== total
        : [...itemsPorLinea.values()].some(({ item, line }) =>
          item.priceMinor !== line.unitPriceMinor || item.taxRateBps !== line.taxRateBps);
      if (cambio) throw new OrderAbort({ ok: false, reason: "importe_requiere_revision" });
    }

    const lineasFiscales = lineasCotizacion.map((l) => ({
      ...l, periodosFiscales: itemsPorLinea.get(l.lineId)!.item.periodosFiscales ?? null,
    }));
    const fiscal = lineasFiscales.some((l) => l.periodosFiscales !== null)
      ? evaluarFiscalPedido({
          lineas: lineasFiscales, currency: order.currency, ahora,
          ...await contextoFiscalDelNegocio(tx, input.organizationId),
          promo: cotizacionConfirmada
            ? previewDtoDeCotizacion(cotizacionConfirmada, cotizacionConfirmada.code, lineasCotizacion)
            : previewPoliticaConfirmada,
        })
      : null;
    if (fiscal?.estado === "bloqueada") {
      throw new OrderAbort({ ok: false, reason: "fiscal_incoherente", message: fiscal.mensaje, codigo: fiscal.codigo });
    }
    const fotografia = fiscal?.fotografia ?? null;
    if (fotografia && !cotejarVentaFiscal(fotografia, {
      currency: order.currency, subtotalMinor: subtotal, discountMinor: discount, taxMinor: tax, totalMinor: total,
      lineas: snapshots.map((s) => ({
        lineId: s.id, inventoryItemId: s.itemId, quantity: s.qty, unitPriceMinor: s.price,
        lineSubtotalMinor: s.lineSubtotal, lineDiscountMinor: s.lineDiscount, lineTaxMinor: s.lineTax,
      })),
    }).coincide) {
      throw new OrderAbort({ ok: false, reason: "fiscal_incoherente", message: "La fotografía no concuerda con los importes a registrar." });
    }
    const tokenFiscal = fotografia ? tokenRevisionFiscal(order.id, fotografia) : undefined;
    if (tokenFiscal !== input.fiscalToken) {
      throw new OrderAbort({
        ok: false, reason: "fiscal_requiere_revision",
        message: "La revisión de impuestos falta o cambió. Revisa la vista del pedido y confirma de nuevo.",
      });
    }

    for (const s of snapshots) {
      await tx.update(schema.customerOrderLine).set({
        sku: s.sku, name: s.name, unit: s.unit, unitPriceMinor: s.price,
        unitCostMinor: s.cost,
        taxRateBps: s.rate, lineSubtotalMinor: s.lineSubtotal,
        lineDiscountMinor: s.lineDiscount, lineTaxMinor: s.lineTax,
      }).where(scoped(schema.customerOrderLine.organizationId, input.organizationId, eq(schema.customerOrderLine.id, s.id)));
    }
    await tx.update(schema.customerOrder).set({
      status: "confirmado", subtotalMinor: subtotal, discountMinor: discount, taxMinor: tax, totalMinor: total,
      ...(cotizacionConfirmada ? { promoCode: cotizacionConfirmada.code } : {}),
      confirmedAt: ahora, updatedAt: ahora,
    }).where(scoped(schema.customerOrder.organizationId, input.organizationId, eq(schema.customerOrder.id, order.id)));
    await tx.insert(schema.orderStatusEvent).values({
      id: newId("orderStatusEvent"), organizationId: input.organizationId,
      orderId: order.id, fromStatus: "borrador", toStatus: "confirmado",
      fotografiaFiscal: fotografia,
      actorUserId: input.actorUserId, occurredAt: sql`clock_timestamp()`,
    });
    if (cotizacionConfirmada && promo) {
      await registrarCanje({
        tx, organizationId: input.organizationId, orderId: order.id, actorUserId: input.actorUserId,
        cycle: ciclo, promoId: promo.id, cotizacion: cotizacionConfirmada,
      });
    } else if (previewPoliticaConfirmada && politicaCtx) {
      await registrarGanadoresPolitica({
        tx, organizationId: input.organizationId, orderId: order.id, actorUserId: input.actorUserId,
        cycle: ciclo, currency: order.currency, ctx: politicaCtx,
      });
    }
    if (motivoAutorizado) {
      await tx.insert(schema.orderCostAuthorization).values({
        id: newId("orderCostAuthorization"),
        organizationId: input.organizationId,
        orderId: order.id,
        actorUserId: input.actorUserId,
        reason: motivoAutorizado,
        createdAt: sql`clock_timestamp()`,
      });
      await registrarAuditoria(tx, {
        organizationId: input.organizationId,
        actor: { tipo: "sesion", id: input.actorUserId },
        accion: "pedido.autorizacion_costo",
        resultado: "permitido",
        objetivoTipo: "pedido",
        objetivoId: order.id,
      });
    }
    return { ok: true, orderId: order.id, changed: true };
    });
  } catch (error) {
    if (error instanceof OrderAbort) return error.result;
    throw error;
  }
}

export async function createDraftOrder(input: {
  organizationId: string; contactId: string; conversationId?: string;
  currency: string; deliveryAddress?: string;
  /** 087 — `AAAA-MM-DD`; con retiro es la fecha de retiro. */
  deliveryDate?: string; deliveryAddressId?: string;
  deliveryType?: "retiro" | "domicilio"; note?: string;
  /** 111 — modalidad explícita; sin ella se copia la predeterminada del negocio. */
  modalidad?: ModalidadDeCobro;
  lines: Array<{ inventoryItemId: string; quantity: number }>;
}, escritura: Escritura = {}): Promise<{ id: string } | null> {
  /**
   * 080 — El ID corto (`newOrderId`) tiene 8 caracteres de base32: una colisión
   * es improbable pero posible. Reintentamos la transacción completa (la
   * violación de unicidad de PostgreSQL la aborta, así que no vale reintentar
   * el INSERT dentro de ella) y, si se agotan los intentos, fallamos con un
   * error explícito en vez de devolver un pedido a medias.
   */
  const intentos = 5;
  for (let intento = 1; ; intento++) {
    try {
      return await crearBorradorDePedido(input, escritura);
    } catch (error) {
      if (esDireccionBorrada(error)) throw new DireccionGuardadaInvalidaError();
      if (!esColisionDeId(error)) throw error;
      if (intento >= intentos) {
        throw new Error(
          `No se pudo generar un identificador único para el pedido tras ${intentos} intentos`,
          { cause: error }
        );
      }
    }
  }
}

async function crearBorradorDePedido(input: {
  organizationId: string; contactId: string; conversationId?: string;
  currency: string; deliveryAddress?: string;
  /** 087 — `AAAA-MM-DD`; con retiro es la fecha de retiro. */
  deliveryDate?: string; deliveryAddressId?: string;
  deliveryType?: "retiro" | "domicilio"; note?: string;
  /** 111 — modalidad explícita; sin ella se copia la predeterminada del negocio. */
  modalidad?: ModalidadDeCobro;
  lines: Array<{ inventoryItemId: string; quantity: number }>;
}, escritura: Escritura): Promise<{ id: string } | null> {
  return getDb().transaction(async (tx) => {
    const contact = await tx.select({ id: schema.contact.id }).from(schema.contact).where(scoped(
      schema.contact.organizationId, input.organizationId, eq(schema.contact.id, input.contactId)
    )).limit(1);
    if (!contact[0]) return null;
    if (input.conversationId) {
      const conversation = await tx.select({
        id: schema.conversation.id, isTest: schema.conversation.isTest,
      }).from(schema.conversation).where(scoped(
        schema.conversation.organizationId, input.organizationId,
        and(eq(schema.conversation.id, input.conversationId), eq(schema.conversation.contactId, input.contactId))
      )).limit(1);
      if (!conversation[0]) return null;
      // Sandbox: el Laboratorio jamás deja pedidos (ni descuenta stock después).
      if (conversation[0].isTest) throw new PedidoEnPruebaError();
    }
    const ids = [...new Set(input.lines.map((line) => line.inventoryItemId))];
    if (ids.length !== input.lines.length || ids.length === 0) return null;
    const items = await tx.select().from(schema.inventoryItem).where(scoped(
      schema.inventoryItem.organizationId, input.organizationId,
      inArray(schema.inventoryItem.id, ids)
    )).orderBy(ordenDeArticulos()).for("key share");
    if (items.length !== ids.length || items.some((item) => !item.active)) return null;
    // 087 — Una dirección guardada se COPIA como texto; el id queda solo como dato de origen.
    const guardada = input.deliveryAddressId
      ? await direccionParaCopiar(tx, input.organizationId, input.contactId, input.deliveryAddressId)
      : null;
    if (input.deliveryAddressId && !guardada) throw new DireccionGuardadaInvalidaError();
    // Sin tipo explícito, una dirección implica domicilio (compatibilidad con clientes previos).
    const direccion = guardada?.texto || input.deliveryAddress?.trim() || null;
    const deliveryType = input.deliveryType ?? (direccion ? "domicilio" : "retiro");
    if (deliveryType === "domicilio" && !direccion) throw new DireccionRequeridaError();
    const [ajusteCobro] = await tx.select({
      modalidadPredeterminada: schema.businessSetting.defaultCollectionMode,
    }).from(schema.businessSetting).where(scoped(
      schema.businessSetting.organizationId, input.organizationId
    )).limit(1);
    const modalidad = modalidadAlCrearPedido(input.modalidad, ajusteCobro?.modalidadPredeterminada ?? null);
    const orderId = newOrderId();
    await tx.insert(schema.customerOrder).values({
      id: orderId, organizationId: input.organizationId, contactId: input.contactId,
      conversationId: input.conversationId ?? null, currency: input.currency,
      deliveryType, deliveryAddress: deliveryType === "domicilio" ? direccion : null,
      deliveryAddressId: deliveryType === "domicilio" ? (guardada?.id ?? null) : null,
      deliveryDate: input.deliveryDate ?? null,
      note: input.note?.trim() || null,
      collectionMode: modalidad,
    });
    const byId = new Map(items.map((item) => [item.id, item]));
    await tx.insert(schema.customerOrderLine).values(input.lines.map((line) => {
      const item = byId.get(line.inventoryItemId)!;
      return {
        id: newId("orderLine"), organizationId: input.organizationId, orderId,
        inventoryItemId: item.id, quantity: line.quantity,
        sku: item.sku, name: item.name, unit: item.unit, unitPriceMinor: item.priceMinor,
        taxRateBps: item.taxRateBps, lineSubtotalMinor: 0, lineTaxMinor: 0,
      };
    }));
    await escritura.alEscribir?.(tx, orderId);
    return { id: orderId };
  });
}

/** 23505 es la violación de unicidad de PostgreSQL, directa o envuelta. */
function esColisionDeId(error: unknown): boolean {
  const code =
    (error as { code?: string })?.code ??
    (error as { cause?: { code?: string } })?.cause?.code;
  return code === "23505";
}

export type EditOrderPatch = {
  deliveryType?: "retiro" | "domicilio";
  deliveryAddress?: string | null;
  /** 087 — `AAAA-MM-DD` o null para quitarla. */
  deliveryDate?: string | null;
  /** 087 — Dirección guardada: su texto se copia a `deliveryAddress`; null suelta solo el vínculo. */
  deliveryAddressId?: string | null;
  note?: string | null;
  /** 111 — reemplaza explícitamente la modalidad copiada; solo antes del despacho. */
  modalidad?: ModalidadDeCobro;
  lines?: Array<{ inventoryItemId: string; quantity: number }>;
};

export type EditOrderResult =
  | { ok: true; orderId: string; changed: boolean }
  | { ok: false; reason: "not_found" | "invalid_state" | "field_locked" | "address_required" | "invalid_address" | "invalid_lines" };

/** Mismas líneas (artículo y cantidad), sin importar el orden. */
const firmaDeLineas = (lines: Array<{ inventoryItemId: string; quantity: number }>) =>
  lines.map((l) => `${l.inventoryItemId}:${l.quantity}`).sort().join("|");

/**
 * Edita un pedido según su estado (`camposEditables`). Retiro implica sin
 * dirección; domicilio exige una. En borrador, `lines` reemplaza todas las
 * líneas con un snapshot nuevo (el borrador no descuenta stock). Cada cambio
 * real deja un `order_change_event` sin el texto (PII).
 */
export async function editOrder(input: {
  organizationId: string; orderId: string; actorUserId: string; patch: EditOrderPatch;
  /** 143 — Una llave o app solo edita borradores; se comprueba con la fila tomada. */
  soloBorrador?: boolean;
}, escritura: Escritura = {}): Promise<EditOrderResult> {
  const { patch } = input;
  try {
    return await editarEnTransaccion(input, patch, escritura);
  } catch (error) {
    if (esDireccionBorrada(error)) return { ok: false, reason: "invalid_address" };
    throw error;
  }
}

async function editarEnTransaccion(
  input: { organizationId: string; orderId: string; actorUserId: string; soloBorrador?: boolean },
  patch: EditOrderPatch,
  escritura: Escritura,
): Promise<EditOrderResult> {
  return getDb().transaction(async (tx): Promise<EditOrderResult> => {
    const [order] = await tx.select().from(schema.customerOrder).where(scoped(
      schema.customerOrder.organizationId, input.organizationId,
      eq(schema.customerOrder.id, input.orderId)
    )).limit(1).for("update");
    if (!order) return { ok: false, reason: "not_found" };
    if (esSoloLectura(order.status) || (input.soloBorrador && order.status !== "borrador")) {
      return { ok: false, reason: "invalid_state" };
    }
    const pedidos = (["deliveryType", "deliveryAddress", "deliveryDate", "deliveryAddressId", "note", "lines"] as const)
      .filter((c): c is CampoEditable => patch[c] !== undefined);
    if (camposNoPermitidos(order.status, pedidos).length) return { ok: false, reason: "field_locked" };
    // 111 — La modalidad se cambia solo antes del despacho; ya «En camino» queda fija.
    if (patch.modalidad !== undefined && order.shipmentState === "en_camino") {
      return { ok: false, reason: "field_locked" };
    }

    const tipo = patch.deliveryType ?? order.deliveryType;
    // 087 — Elegir una dirección guardada copia su texto; escribir texto a mano suelta el vínculo.
    let guardada: { id: string; texto: string } | null = null;
    if (patch.deliveryAddressId) {
      guardada = await direccionParaCopiar(tx, input.organizationId, order.contactId, patch.deliveryAddressId);
      if (!guardada) return { ok: false, reason: "invalid_address" };
    }
    const direccionPedida = guardada
      ? guardada.texto
      : patch.deliveryAddress === undefined ? order.deliveryAddress : (patch.deliveryAddress?.trim() || null);
    if (tipo === "domicilio" && !direccionPedida) return { ok: false, reason: "address_required" };
    const direccion = tipo === "domicilio" ? direccionPedida : null;
    const direccionId = tipo !== "domicilio" ? null
      : guardada ? guardada.id
      : patch.deliveryAddressId === null || (patch.deliveryAddress !== undefined && direccion !== order.deliveryAddress)
        ? null : order.deliveryAddressId;
    const fecha = patch.deliveryDate === undefined ? order.deliveryDate : patch.deliveryDate;
    const nota = patch.note === undefined ? order.note : (patch.note?.trim() || null);
    const modalidad = patch.modalidad === undefined ? order.collectionMode : patch.modalidad;

    const kinds: Array<"direccion" | "fecha" | "nota" | "tipo" | "lineas" | "modalidad"> = [];
    if (tipo !== order.deliveryType) kinds.push("tipo");
    if (tipo === "domicilio" && direccion !== order.deliveryAddress) kinds.push("direccion");
    if (fecha !== order.deliveryDate) kinds.push("fecha");
    if (nota !== order.note) kinds.push("nota");
    if (modalidad !== order.collectionMode) kinds.push("modalidad");

    if (patch.lines !== undefined) {
      const lines = patch.lines;
      const ids = [...new Set(lines.map((l) => l.inventoryItemId))];
      if (!lines.length || ids.length !== lines.length) return { ok: false, reason: "invalid_lines" };
      const items = await tx.select().from(schema.inventoryItem).where(scoped(
        schema.inventoryItem.organizationId, input.organizationId, inArray(schema.inventoryItem.id, ids)
      )).orderBy(ordenDeArticulos()).for("key share");
      if (items.length !== ids.length || items.some((item) => !item.active)) return { ok: false, reason: "invalid_lines" };
      const actuales = await tx.select().from(schema.customerOrderLine).where(scoped(
        schema.customerOrderLine.organizationId, input.organizationId,
        eq(schema.customerOrderLine.orderId, order.id)
      ));
      const vigentes = new Map(items.map((item) => [item.id, item]));
      const importesViejos = order.status === "borrador" && actuales.some((l) => {
        const item = vigentes.get(l.inventoryItemId);
        return item && (item.priceMinor !== l.unitPriceMinor || item.taxRateBps !== l.taxRateBps);
      });
      if (importesViejos || firmaDeLineas(actuales) !== firmaDeLineas(lines)) {
        kinds.push("lineas");
        await tx.delete(schema.customerOrderLine).where(scoped(
          schema.customerOrderLine.organizationId, input.organizationId,
          eq(schema.customerOrderLine.orderId, order.id)
        ));
        const byId = new Map(items.map((item) => [item.id, item]));
        await tx.insert(schema.customerOrderLine).values(lines.map((line) => {
          const item = byId.get(line.inventoryItemId)!;
          return {
            id: newId("orderLine"), organizationId: input.organizationId, orderId: order.id,
            inventoryItemId: item.id, quantity: line.quantity,
            sku: item.sku, name: item.name, unit: item.unit, unitPriceMinor: item.priceMinor,
            taxRateBps: item.taxRateBps, lineSubtotalMinor: 0, lineTaxMinor: 0,
          };
        }));
      }
    }

    // Solo cambió el vínculo de origen (mismo texto): se guarda sin evento en el hilo.
    const soloVinculo = direccionId !== order.deliveryAddressId;
    if (!kinds.length && !soloVinculo) return { ok: true, orderId: order.id, changed: false };
    await tx.update(schema.customerOrder).set({
      deliveryType: tipo, deliveryAddress: direccion, deliveryAddressId: direccionId,
      deliveryDate: fecha, note: nota, collectionMode: modalidad, updatedAt: new Date(),
    }).where(scoped(schema.customerOrder.organizationId, input.organizationId, eq(schema.customerOrder.id, order.id)));
    if (kinds.length) await tx.insert(schema.orderChangeEvent).values(kinds.map((kind) => ({
      id: newId("orderChangeEvent"), organizationId: input.organizationId,
      orderId: order.id, kind, actorUserId: input.actorUserId,
    })));
    await escritura.alEscribir?.(tx, order.id);
    return { ok: true, orderId: order.id, changed: true };
  });
}

export async function transitionOrder(input: {
  organizationId: string; orderId: string; to: "preparando" | "entregado"; actorUserId: string;
}): Promise<OrderResult> {
  return getDb().transaction(async (tx) => {
    const [order] = await tx.select().from(schema.customerOrder).where(scoped(
      schema.customerOrder.organizationId, input.organizationId, eq(schema.customerOrder.id, input.orderId)
    )).limit(1).for("update");
    if (!order) return { ok: false, reason: "not_found" };
    if (order.contactId === null) return { ok: false, reason: "invalid_state" };
    if (order.status === input.to) return { ok: true, orderId: order.id, changed: false };
    if (!puedeTransicionar(order.status, input.to)) return { ok: false, reason: "invalid_state" };
    await tx.update(schema.customerOrder).set({ status: input.to, updatedAt: new Date() })
      .where(scoped(schema.customerOrder.organizationId, input.organizationId, eq(schema.customerOrder.id, order.id)));
    await tx.insert(schema.orderStatusEvent).values({
      id: newId("orderStatusEvent"), organizationId: input.organizationId,
      orderId: order.id, fromStatus: order.status, toStatus: input.to, actorUserId: input.actorUserId,
      occurredAt: sql`clock_timestamp()`,
    });
    return { ok: true, orderId: order.id, changed: true };
  });
}

export function cancelOrder(input: AccionSobrePedido): Promise<OrderResult> {
  return revertirPedido(input, "cancelado");
}

/**
 * Volver desde confirmado repone stock; reabrir desde cancelado no.
 * `desde` distingue las dos acciones si el cliente envía el estado que vio.
 */
export function pasarABorrador(input: AccionSobrePedido & { desde?: "confirmado" | "cancelado" }): Promise<OrderResult> {
  return revertirPedido(input, "borrador", input.desde);
}

async function revertirPedido(
  input: AccionSobrePedido, destino: "borrador" | "cancelado", desde?: "confirmado" | "cancelado",
): Promise<OrderResult> {
  const { organizationId, orderId, actorUserId } = input;
  try {
    return await getDb().transaction(async (tx): Promise<OrderResult> => {
      const pedido = scoped(schema.customerOrder.organizationId, organizationId, eq(schema.customerOrder.id, orderId));
      const [order] = await tx.select().from(schema.customerOrder).where(pedido).for("update");
      if (!order) return { ok: false, reason: "not_found" };
      if (order.contactId === null && destino === "borrador") return { ok: false, reason: "invalid_state" };
      // PROVISIONAL PROV-01: la suma se lee con el mismo bloqueo que toman los abonos.
      const abonado = await totalAbonado(tx, organizationId, orderId);
      const aviso = destino === "cancelado" ? { abonadoAlCancelarMinor: abonado } : {};
      if (destino === "cancelado" && order.status === destino) return { ok: true, orderId, changed: false, ...aviso };
      if ((desde && order.status !== desde) || !puedeTransicionar(order.status, destino)) {
        return { ok: false, reason: "invalid_state" };
      }
      if (destino === "borrador" && abonado > 0) return { ok: false, reason: "abonos_activos" };
      if (destino === "borrador" && order.conversationId) {
        const [prueba] = await tx.select({ id: schema.conversation.id }).from(schema.conversation).where(scoped(
          schema.conversation.organizationId, organizationId,
          eq(schema.conversation.id, order.conversationId), eq(schema.conversation.isTest, true),
        ));
        if (prueba) return { ok: false, reason: "invalid_state" };
      }

      const reponer = order.status === "confirmado" || order.status === "preparando";
      // Mercancía en reparto: no se repone hasta que alguien cambie antes el envío.
      if (reponer && order.shipmentState === "en_camino") return { ok: false, reason: "envio_en_camino" };
      const limpiarTotales = destino === "borrador" && reponer;
      if (reponer) {
        // 094 — Devolver el uso activo va en la MISMA transacción que la transición admitida.
        // Se toma la fila de la promo ANTES que los artículos (mismo orden que confirmar).
        await liberarCanjeActivo({
          tx, organizationId, orderId, actorUserId,
          motivo: destino === "cancelado" ? "cancelado" : "borrador",
        });
        await reponerStockDePedido(tx, input, destino);
      }
      if (limpiarTotales) {
        await tx.update(schema.customerOrderLine).set({
          lineSubtotalMinor: 0, lineDiscountMinor: 0, lineTaxMinor: 0,
        }).where(scoped(
          schema.customerOrderLine.organizationId, organizationId, eq(schema.customerOrderLine.orderId, orderId),
        ));
      }
      await tx.update(schema.customerOrder).set({
        status: destino, updatedAt: new Date(),
        ...(limpiarTotales && { subtotalMinor: 0, discountMinor: 0, taxMinor: 0, totalMinor: 0, confirmedAt: null }),
      }).where(pedido);
      await tx.insert(schema.orderStatusEvent).values({
        id: newId("orderStatusEvent"), organizationId, orderId, actorUserId,
        fromStatus: order.status, toStatus: destino, occurredAt: sql`clock_timestamp()`,
      });
      return { ok: true, orderId, changed: true, ...aviso };
    }, { isolationLevel: "read committed" });
  } catch (error) {
    if (error instanceof OrderAbort) return error.result;
    throw error;
  }
}

/** Con el pedido ya bloqueado, toma los artículos en el mismo orden que al confirmar. */
async function reponerStockDePedido(tx: Transaccion, input: AccionSobrePedido, destino: "borrador" | "cancelado") {
  const { organizationId, orderId, actorUserId } = input;
  const aBorrador = destino === "borrador";
  const lineas = await tx.select().from(schema.customerOrderLine).where(scoped(
    schema.customerOrderLine.organizationId, organizationId, eq(schema.customerOrderLine.orderId, orderId),
  ));
  if (!lineas.length) throw new OrderAbort({ ok: false, reason: "invalid_state" });
  const [{ n: ciclo = 0 } = {}] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.orderStatusEvent).where(scoped(
    schema.orderStatusEvent.organizationId, organizationId,
    eq(schema.orderStatusEvent.orderId, orderId), eq(schema.orderStatusEvent.toStatus, destino),
    aBorrador ? eq(schema.orderStatusEvent.fromStatus, "confirmado") : undefined,
  ));
  // Bloqueo común por id (collate C) con confirmar: evita interbloqueos entre
  // confirmación y cancelación/volver a borrador con los mismos artículos.
  await tx.select({ id: schema.inventoryItem.id }).from(schema.inventoryItem).where(scoped(
    schema.inventoryItem.organizationId, organizationId,
    inArray(schema.inventoryItem.id, [...new Set(lineas.map((l) => l.inventoryItemId))]),
  )).orderBy(ordenDeArticulos()).for("update");
  for (const linea of lineas.sort(porArticulo)) {
    const articulo = scoped(
      schema.inventoryItem.organizationId, organizationId, eq(schema.inventoryItem.id, linea.inventoryItemId),
    );
    // Un artículo inactivo también recibe la reposición; las FK impiden que haya sido borrado.
    const [item] = await tx.select({ stock: schema.inventoryItem.stock }).from(schema.inventoryItem).where(articulo).for("update");
    if (!item) throw new OrderAbort({ ok: false, reason: "invalid_state" });
    const stock = item.stock + linea.quantity;
    await tx.update(schema.inventoryItem).set({ stock, updatedAt: new Date() }).where(articulo);
    await tx.insert(schema.inventoryMovement).values({
      id: newId("inventoryMovement"), organizationId, inventoryItemId: linea.inventoryItemId,
      orderId, kind: "cancelacion", quantityDelta: linea.quantity, stockAfter: stock, actorUserId,
      reason: `${aBorrador ? "Vuelta a borrador" : "Cancelación"} ${orderId}`,
      idempotencyKey: claveDeCiclo(`order:${orderId}:${aBorrador ? "draft" : "cancel"}:${linea.inventoryItemId}`, ciclo),
      createdAt: sql`clock_timestamp()`,
    });
  }
}

type AjusteInventario = {
  organizationId: string; itemId: string; delta: number; reason: string; actorUserId: string; idempotencyKey: string;
};

export async function adjustInventory(input: AjusteInventario, fechaReposicion?: string): Promise<{ stock: number } | null> {
  const itemTabla = schema.inventoryItem;
  const movimiento = schema.inventoryMovement;
  const dondeArticulo = scoped(itemTabla.organizationId, input.organizationId, eq(itemTabla.id, input.itemId));
  const clave = fechaReposicion === undefined
    ? `manual:${input.idempotencyKey}`
    : `reposicion:${input.itemId}:${input.idempotencyKey}`;
  // El intermedio bigint evita desbordar antes de comprobar el rango de stock (integer).
  const nuevoStock = sql`${itemTabla.stock}::bigint + ${input.delta}::bigint`;
  return getDb().transaction(async (tx) => {
    // Serializa dos reintentos de llegada para el mismo artículo antes de leer el movimiento.
    if (fechaReposicion !== undefined) {
      const [existe] = await tx.select({ id: itemTabla.id }).from(itemTabla).where(dondeArticulo).for("no key update");
      if (!existe) return null;
    }
    const prior = await tx.select({ stock: movimiento.stockAfter })
      .from(movimiento).where(scoped(movimiento.organizationId, input.organizationId, eq(movimiento.idempotencyKey, clave))).limit(1);
    if (prior[0]) return { stock: prior[0].stock };
    const [item] = await tx.update(itemTabla).set({
      stock: nuevoStock,
      ...(fechaReposicion !== undefined && { restockDate: fechaReposicion }),
      updatedAt: new Date(),
    }).where(and(dondeArticulo, sql`${nuevoStock} between 0 and 2147483647`)).returning();
    if (!item) return null;
    await tx.insert(schema.inventoryMovement).values({
      id: newId("inventoryMovement"), organizationId: input.organizationId,
      inventoryItemId: item.id, kind: "ajuste", quantityDelta: input.delta,
      stockAfter: item.stock, reason: input.reason,
      idempotencyKey: clave, actorUserId: input.actorUserId,
    });
    return { stock: item.stock };
  });
}

export class SkuDuplicadoError extends Error {
  constructor() { super("sku_duplicado"); }
}

type Articulo = typeof schema.inventoryItem.$inferSelect;
const CAMPOS_DE_CATALOGO = [
  "name", "sku", "description", "minimumStock", "categoryId", "familyId", "icon", "imageFit", "imageBg",
] as const;
const sinNulos = (d: Record<string, number | null | undefined>) =>
  Object.fromEntries(Object.entries(d).filter((e): e is [string, number] => e[1] !== null && e[1] !== undefined));

/** 124 — Qué cambió de un artículo: importes aparte; del resto solo consta que se editó. */
async function anotarEdicion(
  tx: Parameters<typeof anotar>[0], actor: Constancia["actor"], antes: Articulo, despues: Articulo,
) {
  const base: Omit<Constancia, "accion"> = {
    organizationId: antes.organizationId, actor, objetivoTipo: "articulo", objetivoId: antes.id,
  };
  const importes = (a: Articulo) => sinNulos({ precioCentavos: a.priceMinor, ivaPb: a.taxRateBps });
  if (antes.priceMinor !== despues.priceMinor || antes.taxRateBps !== despues.taxRateBps) {
    await anotar(tx, { ...base, accion: "articulo.precio_cambiado", antes: importes(antes), despues: importes(despues) });
  }
  if (antes.costMinor !== despues.costMinor) {
    await anotar(tx, {
      ...base, accion: "articulo.costo_cambiado",
      antes: sinNulos({ costoCentavos: antes.costMinor }), despues: sinNulos({ costoCentavos: despues.costMinor }),
    });
  }
  if (antes.active && !despues.active) await anotar(tx, { ...base, accion: "articulo.archivado" });
  if ((!antes.active && despues.active) || CAMPOS_DE_CATALOGO.some((k) => antes[k] !== despues[k])) {
    await anotar(tx, { ...base, accion: "articulo.editado" });
  }
}

/**
 * Edita un artículo: nombre y SKU (F3c), precio, IVA, mínimo, categoría, apariencia y activo. Nunca toca `stock`: la existencia
 * solo cambia por ajustes o pedidos, para que cada cambio quede en el libro.
 * Devuelve `null` si el artículo no existe en esta organización.
 */
export async function updateInventoryItem(input: {
  organizationId: string; itemId: string; patch: ArticuloPatch; actorUserId?: string | null;
}, escritura: Escritura = {}): Promise<typeof schema.inventoryItem.$inferSelect | null> {
  const { name, sku, description, priceMinor, costMinor, taxRateBps, minimumStock, active, categoryId, familyId, icon, imageFit, imageBg } = input.patch;
  // Defensa final: la apariencia solo entra desde las listas cerradas (las rutas ya responden 422 tipado).
  if (aparienciaInvalida({ icon, imageFit, imageBg })) throw new Error("apariencia_invalida");
  const cambios = {
    ...(name !== undefined && { name }),
    ...(sku !== undefined && { sku }),
    ...(description !== undefined && { description }),
    ...(icon !== undefined && { icon }),
    ...(imageFit !== undefined && { imageFit }),
    ...(imageBg !== undefined && { imageBg }),
    ...(priceMinor !== undefined && { priceMinor }),
    ...(costMinor !== undefined && { costMinor }),
    ...(taxRateBps !== undefined && { taxRateBps }),
    ...(minimumStock !== undefined && { minimumStock }),
    ...(active !== undefined && { active }),
    ...(categoryId !== undefined && { categoryId }),
    ...(familyId !== undefined && { familyId }),
    updatedAt: new Date(),
  };
  const donde = scoped(
    schema.inventoryItem.organizationId, input.organizationId,
    eq(schema.inventoryItem.id, input.itemId)
  );
  try {
    return await getDb().transaction(async (tx) => {
      await escritura.antesDeEscribir?.(tx);
      if (familyId !== undefined) {
        await bloquearFamilias(tx, input.organizationId);
        await validarAsignacionFamilia(tx, input.organizationId, familyId);
      }
      // La importación CSV compara el SKU sin mayúsculas ni espacios repetidos (`claveSku`): se
      // rechaza lo que ahí chocaría con otro artículo, no solo la igualdad exacta del índice.
      if (sku !== undefined) {
        const [choque] = await tx.select({ id: schema.inventoryItem.id }).from(schema.inventoryItem).where(scoped(
          schema.inventoryItem.organizationId, input.organizationId,
          and(
            ne(schema.inventoryItem.id, input.itemId),
            sql`lower(regexp_replace(btrim(${schema.inventoryItem.sku}), '\\s+', ' ', 'g')) = ${claveSku(sku)}`
          )
        )).limit(1);
        if (choque) throw new SkuDuplicadoError();
      }
      const [actual] = await tx.select().from(schema.inventoryItem).where(donde).limit(1).for("update");
      if (!actual) return null;
      const [item] = await tx.update(schema.inventoryItem).set(cambios).where(donde).returning();
      if (!item) return null;
      await revocarAutorizacionPrecioPorCambio(tx, {
        organizationId: input.organizationId, itemId: input.itemId, actorUserId: input.actorUserId,
        priceMinorAnterior: actual.priceMinor, costMinorAnterior: actual.costMinor,
        priceMinorNuevo: item.priceMinor, costMinorNuevo: item.costMinor,
      });
      if (input.actorUserId) {
        await anotarEdicion(tx, escritura.actor ?? actorDe({ userId: input.actorUserId }), actual, item);
      }
      return item;
    });
  } catch (error) {
    if (error instanceof SkuDuplicadoError) throw error;
    const code = (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    // El índice único es la defensa final ante una carrera.
    if (code === "23505") throw new SkuDuplicadoError();
    throw error;
  }
}

export type BorrarArticuloResultado =
  | { status: "not_found" }
  | { status: "tiene_historial" }
  | { status: "deleted" };

/**
 * Borra un artículo sin historial. Con movimientos o líneas de pedido no borra
 * nada: devuelve `tiene_historial` y quien llama ofrece desactivarlo. El
 * artículo se bloquea mientras se decide, para que un pedido que lo tome a la
 * vez no deje una FK colgando; si aun así la base lo rechaza (23503), también
 * es `tiene_historial`.
 */
export async function deleteInventoryItem(input: {
  organizationId: string; itemId: string; actorUserId?: string;
}): Promise<BorrarArticuloResultado> {
  try {
    let fotoABorrar = null as string | null;
    const resultado = await getDb().transaction(async (tx): Promise<BorrarArticuloResultado> => {
      await bloquearFamilias(tx, input.organizationId);
      const [item] = await tx.select({ id: schema.inventoryItem.id, imageAssetId: schema.inventoryItem.imageAssetId }).from(schema.inventoryItem).where(scoped(
        schema.inventoryItem.organizationId, input.organizationId,
        eq(schema.inventoryItem.id, input.itemId)
      )).limit(1).for("update");
      if (!item) return { status: "not_found" };

      const [movimiento] = await tx.select({ id: schema.inventoryMovement.id }).from(schema.inventoryMovement).where(scoped(
        schema.inventoryMovement.organizationId, input.organizationId,
        eq(schema.inventoryMovement.inventoryItemId, item.id)
      )).limit(1);
      const [linea] = await tx.select({ id: schema.customerOrderLine.id }).from(schema.customerOrderLine).where(scoped(
        schema.customerOrderLine.organizationId, input.organizationId,
        eq(schema.customerOrderLine.inventoryItemId, item.id)
      )).limit(1);
      if (tieneHistorial({ movimientos: Boolean(movimiento), lineas: Boolean(linea) })) {
        return { status: "tiene_historial" };
      }

      await tx.delete(schema.inventoryItem).where(scoped(
        schema.inventoryItem.organizationId, input.organizationId,
        eq(schema.inventoryItem.id, item.id)
      ));
      if (input.actorUserId) {
        await anotar(tx, {
          organizationId: input.organizationId, actor: actorDe({ userId: input.actorUserId }),
          accion: "articulo.eliminado", objetivoTipo: "articulo", objetivoId: item.id,
        });
      }
      fotoABorrar = item.imageAssetId;
      return { status: "deleted" };
    });
    // 081: con el artículo ya borrado, su foto (fila y archivo) no la usa nadie.
    if (resultado.status === "deleted" && fotoABorrar) await descartarFotoDeArticulo(input.organizationId, fotoABorrar);
    return resultado;
  } catch (error) {
    const code = (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (code === "23503") return { status: "tiene_historial" };
    throw error;
  }
}

export async function createInventoryItem(input: {
  organizationId: string; sku: string; name: string; unit: string;
  priceMinor: number; taxRateBps: number | null; stock: number; minimumStock: number;
  /** 115 — costo unitario opcional; `null` o ausente = sin costo registrado. */
  costMinor?: number | null;
  description?: string | null;
  categoryId?: string | null;
  familyId?: string | null;
  /** 081 (F3b) — apariencia opcional; sin ella valen los predeterminados de la base. */
  icon?: string | null;
  imageFit?: string;
  imageBg?: string;
}, actorUserId?: string, escritura: Escritura = {}): Promise<{ id: string; description: string | null; familyId: string | null } | null> {
  if (aparienciaInvalida(input)) throw new Error("apariencia_invalida");
  const id = newId("inventoryItem");
  const db = getDb();
  const result = await db.transaction(async (tx) => {
    if (input.familyId != null) {
      await bloquearFamilias(tx, input.organizationId);
      await validarAsignacionFamilia(tx, input.organizationId, input.familyId);
    }
    const [item] = await tx.insert(schema.inventoryItem).values({
      id, ...input, costMinor: input.costMinor ?? null,
    }).onConflictDoNothing({
      target: [schema.inventoryItem.organizationId, schema.inventoryItem.sku],
    }).returning({
      id: schema.inventoryItem.id, stock: schema.inventoryItem.stock, description: schema.inventoryItem.description,
      familyId: schema.inventoryItem.familyId,
    });
    if (!item) return null;
    if (item.stock > 0) {
      await tx.insert(schema.inventoryMovement).values({
        id: newId("inventoryMovement"), organizationId: input.organizationId,
        inventoryItemId: id, kind: "ajuste", quantityDelta: item.stock,
        stockAfter: item.stock, reason: "Existencia inicial",
        idempotencyKey: `initial:${id}`, actorUserId: actorUserId ?? null,
      });
    }
    if (actorUserId) {
      await anotar(tx, {
        organizationId: input.organizationId, actor: escritura.actor ?? actorDe({ userId: actorUserId }),
        accion: "articulo.creado", objetivoTipo: "articulo", objetivoId: id,
        despues: sinNulos({ precioCentavos: input.priceMinor, ivaPb: input.taxRateBps }),
      });
    }
    await escritura.alEscribir?.(tx, id);
    return { id: item.id, description: item.description, familyId: item.familyId };
  });
  return result;
}
