import { veCedula } from "@/server/contactos-acceso";
import { desc, eq, inArray, sql } from "drizzle-orm";
import type { SessionContext } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { folioPedido } from "@/lib/eventos-hilo";
import { permite } from "@/server/permisos/politica";
import { registrarAuditoria } from "@/server/permisos/auditoria";
import type { Transaccion } from "@/server/permisos/acceso";
import { pedidosEnabled } from "@/server/orders/flag";
import {
  ADVERTENCIA_PEDIDO_BORRADOR,
  evaluarBorrado,
  type HechosParaBorrado,
} from "./evaluar-borrado";
import { puedeUsarPrivacidad } from "./guardia";
import { CaracterNoRepresentablePdf, renderizarPdfCopia } from "./pdf";
import {
  DECLARACION_PEDIDOS_OMITIDOS,
  type FormatoCopia,
  type MotivoCopia,
} from "@/lib/privacidad-exportacion";

/**
 * 118 — Copia parcial acotada: datos propios del titular con lista positiva.
 * No es una exportación legal completa ni una certificación; no incluye
 * texto libre no verificable, mensajes, notas, costos, secretos ni copias de
 * direcciones de pedidos o referencias que puedan afectar a terceros.
 */
const INCLUYE_SIN_PEDIDOS = [
  "Perfil del contacto (nombre, canal, origen y fechas).",
  "Teléfono, identidad de canal y BSUID si existe.",
  "Correo, ciudad y cédula/RUC (esta última solo si quien genera la copia puede verla).",
  "Direcciones de entrega del contacto (sin referencias libres).",
  "Consentimientos y bajas registrados (sin nota libre).",
] as const;
const INCLUYE_PEDIDOS = [
  "Pedidos propios: folio, estado, fechas, importes, abonos y devoluciones.",
  "Líneas de pedido (SKU, nombre, cantidad, precio e impuesto), sin costos.",
] as const;

const CEDULA_OMITIDA = "Omitida: quien generó la copia no puede ver la cédula.";

export const ALCANCE_EXPORTACION = {
  version: "ferrychat-datos-personales-v1",
  descripcion:
    "Copia parcial de los datos personales y del historial comercial propio que guarda este CRM.",
  incluye: [...INCLUYE_SIN_PEDIDOS, ...INCLUYE_PEDIDOS],
  excluye: [
    "Mensajes y conversaciones.",
    "Notas internas del equipo.",
    "Notas y ficha libre del contacto (texto no verificable).",
    "Nota libre del consentimiento (texto no verificable).",
    "Notas, referencias y motivos libres de pedidos, pagos y devoluciones.",
    "Direcciones copiadas en pedidos y referencias de dirección.",
    "Referencias de pago y claves de idempotencia.",
    "Costos, márgenes y autorizaciones internas.",
    "Datos de terceros, empleados y otros contactos.",
    "Adjuntos y medios privados.",
    "Secretos, tokens y payloads crudos.",
    "Respaldos, instantáneas y sistemas externos.",
    "Canjes y promociones.",
  ],
  advertencia:
    "Es una copia parcial, no una exportación legal completa ni una certificación: no incluye texto libre no verificable (notas, ficha del contacto ni nota del consentimiento), mensajes, adjuntos, direcciones copiadas en pedidos, respaldos del operador, Meta/Zernio, calendarios, cerebro/proveedor LLM ni impresiones o archivos ya descargados. Mensajes, adjuntos y otros datos pueden requerir revisión separada para proteger a terceros.",
} as const;

/** Lista positiva y negativa según si la copia puede llevar pedidos. */
export function alcanceExportacionPara(pedidosOmitidos: boolean) {
  return {
    descripcion: ALCANCE_EXPORTACION.descripcion,
    incluye: pedidosOmitidos
      ? [...INCLUYE_SIN_PEDIDOS]
      : [...INCLUYE_SIN_PEDIDOS, ...INCLUYE_PEDIDOS],
    excluye: pedidosOmitidos
      ? [...ALCANCE_EXPORTACION.excluye, DECLARACION_PEDIDOS_OMITIDOS]
      : [...ALCANCE_EXPORTACION.excluye],
    advertencia: ALCANCE_EXPORTACION.advertencia,
  };
}

/**
 * Única regla para decidir si la copia omite pedidos: con PEDIDOS apagado se
 * conserva el comportamiento histórico (la exportación los incluye) y, con el
 * módulo encendido, manda `pedidos.ver` (sin política, el legado lo permite).
 */
export function exportacionOmitiraPedidos(
  session: Pick<SessionContext, "role" | "efectivos">
): boolean {
  return pedidosEnabled() && !permite(session, "pedidos.ver");
}

type ContactoFila = typeof schema.contact.$inferSelect;
type DireccionFila = typeof schema.contactAddress.$inferSelect;
type ConsentimientoFila = typeof schema.contactConsentEvent.$inferSelect;
type PedidoFila = typeof schema.customerOrder.$inferSelect;
type LineaFila = typeof schema.customerOrderLine.$inferSelect;
type PagoFila = typeof schema.orderPayment.$inferSelect;
type DevolucionFila = typeof schema.orderRefund.$inferSelect;

export type EntradaExportacion = {
  contacto: ContactoFila;
  direcciones: readonly DireccionFila[];
  consentimientos: readonly ConsentimientoFila[];
  pedidos: readonly PedidoFila[];
  lineas: readonly LineaFila[];
  pagos: readonly PagoFila[];
  devoluciones: readonly DevolucionFila[];
  /** true cuando quien genera la copia no tiene `pedidos.ver`: no se leyó ni se entrega. */
  pedidosOmitidos?: boolean;
  /** 133 — true cuando quien genera la copia no puede ver la cédula. */
  cedulaOmitida?: boolean;
};

/**
 * Proyección pura de la exportación. Construye cada objeto con una lista
 * cerrada de campos: cualquier columna nueva en la base no se filtra sola.
 */
export function armarExportacionContacto(entrada: EntradaExportacion) {
  const { contacto } = entrada;
  const lineasPorPedido = new Map<string, LineaFila[]>();
  for (const l of entrada.lineas) {
    lineasPorPedido.set(l.orderId, [...(lineasPorPedido.get(l.orderId) ?? []), l]);
  }
  const pagosPorPedido = new Map<string, PagoFila[]>();
  for (const p of entrada.pagos) {
    pagosPorPedido.set(p.orderId, [...(pagosPorPedido.get(p.orderId) ?? []), p]);
  }
  const devolucionesPorPedido = new Map<string, DevolucionFila[]>();
  for (const d of entrada.devoluciones) {
    devolucionesPorPedido.set(d.orderId, [...(devolucionesPorPedido.get(d.orderId) ?? []), d]);
  }
  const pedidosOmitidos = entrada.pedidosOmitidos === true;

  return {
    etiqueta: "Copia parcial",
    formato: ALCANCE_EXPORTACION.version,
    generadoEn: new Date().toISOString(),
    alcance: {
      ...alcanceExportacionPara(pedidosOmitidos),
      esExportacionLegalCompleta: false,
      esCopiaParcial: true,
      ...(pedidosOmitidos
        ? {}
        : {
            comoLeer: {
              importes: "Todos los importes están en unidades menores de la moneda indicada (centavos).",
              moneda: "Cada pedido indica su moneda ISO-4217 (por ejemplo, USD).",
              fechas: "Las fechas y horas están en formato ISO 8601 UTC.",
            },
          }),
    },
    contacto: {
      nombre: contacto.name,
      canal: contacto.channel,
      identidadCanal: contacto.waIdentity,
      telefono: contacto.phone,
      correo: contacto.email,
      ciudad: contacto.city,
      ...(entrada.cedulaOmitida === false
        ? { cedulaRuc: contacto.nationalId }
        : { cedulaRuc: CEDULA_OMITIDA }),
      waUserId: contacto.waUserId,
      origen: contacto.origin,
      fuente: contacto.source,
      archivadoEn: contacto.archivedAt ? contacto.archivedAt.toISOString() : null,
      creadoEn: contacto.createdAt.toISOString(),
      actualizadoEn: contacto.updatedAt.toISOString(),
    },
    direcciones: entrada.direcciones.map((d) => ({
      etiqueta: d.label,
      calle: d.street,
      ciudad: d.city,
      sector: d.sector,
      principal: d.isPrimary,
      creadaEn: d.createdAt.toISOString(),
      actualizadaEn: d.updatedAt.toISOString(),
    })),
    consentimientos: entrada.consentimientos.map((c) => ({
      finalidad: c.finalidad,
      estado: c.estado,
      ocurridoEn: c.ocurridoEn.toISOString(),
      origen: c.origen,
      registradoEn: c.registradoEn.toISOString(),
    })),
    pedidosIncluidos: !pedidosOmitidos,
    declaracionPedidos: pedidosOmitidos ? DECLARACION_PEDIDOS_OMITIDOS : null,
    // Nunca una lista vacía que pueda leerse como «no tiene pedidos».
    pedidos: pedidosOmitidos
      ? null
      : entrada.pedidos.map((o) => ({
          folio: folioPedido(o.id),
          estado: o.status,
          moneda: o.currency,
          subtotalMinor: o.subtotalMinor,
          descuentoMinor: o.discountMinor,
          impuestoMinor: o.taxMinor,
          totalMinor: o.totalMinor,
          tipoEntrega: o.deliveryType,
          fechaEntrega: o.deliveryDate,
          fechaEnvio: o.shipDate,
          creadoEn: o.createdAt.toISOString(),
          confirmadoEn: o.confirmedAt ? o.confirmedAt.toISOString() : null,
          actualizadoEn: o.updatedAt.toISOString(),
          lineas: (lineasPorPedido.get(o.id) ?? []).map((l) => ({
            sku: l.sku,
            nombre: l.name,
            unidad: l.unit,
            cantidad: l.quantity,
            precioUnitarioMinor: l.unitPriceMinor,
            subtotalMinor: l.lineSubtotalMinor,
            descuentoMinor: l.lineDiscountMinor,
            impuestoMinor: l.lineTaxMinor,
          })),
          abonos: (pagosPorPedido.get(o.id) ?? []).map((p) => ({
            importeMinor: p.amountMinor,
            metodo: p.method,
            fecha: p.paidAt.toISOString(),
            estado: p.voidedAt ? "anulado" : "activo",
          })),
          devoluciones: (devolucionesPorPedido.get(o.id) ?? []).map((d) => ({
            importeMinor: d.amountMinor,
            metodo: d.method,
            fecha: d.paidAt.toISOString(),
            estado: d.voidedAt ? "anulado" : "activo",
          })),
        })),
  };
}

type ResultadoExportacion =
  | {
      ok: true;
      formato: FormatoCopia;
      contenido: ArrayBuffer;
      contentType: string;
      nombreArchivo: string;
      datos: ReturnType<typeof armarExportacionContacto>;
    }
  | {
      ok: false;
      motivo: "no_autorizado" | "no_encontrado" | "pdf_caracter_no_soportado";
    };

async function leerExportacion(
  tx: Transaccion,
  organizationId: string,
  contactId: string,
  pedidosOmitidos: boolean
): Promise<EntradaExportacion | null> {
  const [contacto] = await tx
    .select()
    .from(schema.contact)
    .where(scoped(schema.contact.organizationId, organizationId, eq(schema.contact.id, contactId)))
    .limit(1);
  if (!contacto) return null;

  const [direcciones, consentimientos] = await Promise.all([
    tx
      .select()
      .from(schema.contactAddress)
      .where(
        scoped(
          schema.contactAddress.organizationId,
          organizationId,
          eq(schema.contactAddress.contactId, contactId)
        )
      ),
    tx
      .select()
      .from(schema.contactConsentEvent)
      .where(
        scoped(
          schema.contactConsentEvent.organizationId,
          organizationId,
          eq(schema.contactConsentEvent.contactId, contactId)
        )
      )
      .orderBy(desc(schema.contactConsentEvent.ocurridoEn), desc(schema.contactConsentEvent.registradoEn)),
  ]);

  // Sin `pedidos.ver` no se lee ni se entrega nada de pedidos, abonos o
  // devoluciones: la copia lo declara en lugar de devolver listas vacías.
  if (pedidosOmitidos) {
    return {
      contacto,
      direcciones,
      consentimientos,
      pedidos: [],
      lineas: [],
      pagos: [],
      devoluciones: [],
      pedidosOmitidos: true,
    };
  }

  const pedidos = await tx
    .select()
    .from(schema.customerOrder)
    .where(
      scoped(
        schema.customerOrder.organizationId,
        organizationId,
        eq(schema.customerOrder.contactId, contactId)
      )
    )
    .orderBy(desc(schema.customerOrder.createdAt), desc(schema.customerOrder.id));

  const ids = pedidos.map((p) => p.id);
  const [lineas, pagos, devoluciones] = ids.length === 0
    ? [[], [], []]
    : await Promise.all([
        tx
          .select()
          .from(schema.customerOrderLine)
          .where(
            scoped(
              schema.customerOrderLine.organizationId,
              organizationId,
              inArray(schema.customerOrderLine.orderId, ids)
            )
          ),
        tx
          .select()
          .from(schema.orderPayment)
          .where(
            scoped(
              schema.orderPayment.organizationId,
              organizationId,
              inArray(schema.orderPayment.orderId, ids)
            )
          ),
        tx
          .select()
          .from(schema.orderRefund)
          .where(
            scoped(
              schema.orderRefund.organizationId,
              organizationId,
              inArray(schema.orderRefund.orderId, ids)
            )
          ),
      ]);

  return { contacto, direcciones, consentimientos, pedidos, lineas, pagos, devoluciones };
}

export async function exportarDatosPersonales(
  session: Pick<SessionContext, "userId" | "organizationId" | "role" | "efectivos">,
  contactId: string,
  opciones: { formato: FormatoCopia; motivo: MotivoCopia }
): Promise<ResultadoExportacion> {
  if (!puedeUsarPrivacidad(session)) return { ok: false, motivo: "no_autorizado" };
  if (!permite(session, "contactos.ver")) return { ok: false, motivo: "no_autorizado" };
  const pedidosOmitidos = exportacionOmitiraPedidos(session);
  const db = getDb();
  const entrada = await db.transaction((tx) =>
    leerExportacion(tx, session.organizationId, contactId, pedidosOmitidos)
  );
  if (!entrada) return { ok: false, motivo: "no_encontrado" };
  const datos = armarExportacionContacto({ ...entrada, cedulaOmitida: !veCedula(session) });
  let bytes: Uint8Array;
  if (opciones.formato === "pdf") {
    try {
      bytes = new Uint8Array(renderizarPdfCopia(datos));
    } catch (error) {
      // Sin sustituciones silenciosas: si el PDF no puede representar un
      // carácter, no se entrega ni se audita copia; se indica JSON.
      if (error instanceof CaracterNoRepresentablePdf) {
        return { ok: false, motivo: "pdf_caracter_no_soportado" };
      }
      throw error;
    }
  } else {
    bytes = new TextEncoder().encode(JSON.stringify(datos));
  }
  const contenido = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  // La auditoría es obligatoria y ocurre antes de entregar: si no se puede
  // escribir, no se devuelve la copia. Solo formato y motivo estructurado.
  await db.transaction((tx) =>
    registrarAuditoria(tx, {
      organizationId: session.organizationId,
      actor: { tipo: "sesion", id: session.userId },
      accion: "privacidad.exportar",
      resultado: "permitido",
      objetivoTipo: "contacto",
      objetivoId: contactId,
      despues: {
        formato: opciones.formato,
        motivoOperativo: opciones.motivo,
      },
    })
  );
  return {
    ok: true,
    formato: opciones.formato,
    contenido,
    contentType: opciones.formato === "pdf"
      ? "application/pdf"
      : "application/json; charset=utf-8",
    nombreArchivo: opciones.formato === "pdf" ? "datos-personales.pdf" : "datos-personales.json",
    datos,
  };
}

const ETIQUETAS_FUENTES: Record<string, string> = {
  identidad_y_consentimiento: "Identidad y consentimiento",
  pedidos_y_envios: "Pedidos y envíos",
  pagos_y_devoluciones: "Pagos y devoluciones",
  enlaces_e_historial_comercial: "Enlaces e historial comercial",
  agenda: "Agenda",
  chats_medios_y_reenvios: "Chats, medios y reenvíos",
  webhooks_y_reingreso: "Webhooks y reingreso",
  eventos_y_otras_copias_locales: "Eventos y otras copias locales",
};

export async function obtenerVistaPreviaPrivacidad(
  session: Pick<SessionContext, "userId" | "organizationId" | "role" | "efectivos">,
  contactId: string
) {
  if (!puedeUsarPrivacidad(session)) {
    return { ok: false as const, motivo: "no_autorizado" as const };
  }
  if (!permite(session, "contactos.ver")) {
    return { ok: false as const, motivo: "no_autorizado" as const };
  }
  const db = getDb();
  const organizationId = session.organizationId;

  const datos = await db.transaction(async (tx) => {
    const [contacto] = await tx
      .select({ id: schema.contact.id })
      .from(schema.contact)
      .where(scoped(schema.contact.organizationId, organizationId, eq(schema.contact.id, contactId)))
      .limit(1);
    if (!contacto) return null;

    const [
      pedidos,
      direcciones,
      consentimientos,
      citas,
      leads,
      conversaciones,
    ] = await Promise.all([
      tx
        .select()
        .from(schema.customerOrder)
        .where(
          scoped(
            schema.customerOrder.organizationId,
            organizationId,
            eq(schema.customerOrder.contactId, contactId)
          )
        )
        .orderBy(desc(schema.customerOrder.createdAt), desc(schema.customerOrder.id)),
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.contactAddress)
        .where(
          scoped(
            schema.contactAddress.organizationId,
            organizationId,
            eq(schema.contactAddress.contactId, contactId)
          )
        ),
      tx
        .select()
        .from(schema.contactConsentEvent)
        .where(
          scoped(
            schema.contactConsentEvent.organizationId,
            organizationId,
            eq(schema.contactConsentEvent.contactId, contactId)
          )
        )
        .orderBy(
          desc(schema.contactConsentEvent.ocurridoEn),
          desc(schema.contactConsentEvent.registradoEn)
        ),
      tx
        .select({ estado: schema.booking.status, esPrueba: schema.booking.isTest })
        .from(schema.booking)
        .where(
          scoped(
            schema.booking.organizationId,
            organizationId,
            eq(schema.booking.contactId, contactId),
            eq(schema.booking.kind, "session")
          )
        ),
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.lead)
        .where(
          scoped(
            schema.lead.organizationId,
            organizationId,
            eq(schema.lead.contactId, contactId)
          )
        ),
      tx
        .select({ id: schema.conversation.id })
        .from(schema.conversation)
        .where(
          scoped(
            schema.conversation.organizationId,
            organizationId,
            eq(schema.conversation.contactId, contactId)
          )
        ),
    ]);

    const orderIds = pedidos.map((p) => p.id);
    const conversationIds = conversaciones.map((c) => c.id);
    const [pagos, devoluciones, lineas, mensajes] = await Promise.all([
      orderIds.length === 0
        ? Promise.resolve([])
        : tx
            .select({
              orderId: schema.orderPayment.orderId,
              amountMinor: schema.orderPayment.amountMinor,
              voidedAt: schema.orderPayment.voidedAt,
            })
            .from(schema.orderPayment)
            .where(
              scoped(
                schema.orderPayment.organizationId,
                organizationId,
                inArray(schema.orderPayment.orderId, orderIds)
              )
            ),
      orderIds.length === 0
        ? Promise.resolve([])
        : tx
            .select({
              orderId: schema.orderRefund.orderId,
              amountMinor: schema.orderRefund.amountMinor,
              voidedAt: schema.orderRefund.voidedAt,
            })
            .from(schema.orderRefund)
            .where(
              scoped(
                schema.orderRefund.organizationId,
                organizationId,
                inArray(schema.orderRefund.orderId, orderIds)
              )
            ),
      orderIds.length === 0
        ? Promise.resolve([])
        : tx
            .select({ orderId: schema.customerOrderLine.orderId })
            .from(schema.customerOrderLine)
            .where(
              scoped(
                schema.customerOrderLine.organizationId,
                organizationId,
                inArray(schema.customerOrderLine.orderId, orderIds)
              )
            ),
      conversationIds.length === 0
        ? Promise.resolve([])
        : tx
            .select({
              mediaAssetId: schema.message.mediaAssetId,
            })
            .from(schema.message)
            .where(
              scoped(
                schema.message.organizationId,
                organizationId,
                inArray(schema.message.conversationId, conversationIds)
              )
            ),
    ]);

    return {
      pedidos,
      direcciones: direcciones[0]?.n ?? 0,
      consentimientos,
      citas,
      leads: leads[0]?.n ?? 0,
      conversaciones,
      pagos,
      devoluciones,
      lineas,
      mensajes,
    };
  });

  if (!datos) return { ok: false as const, motivo: "no_encontrado" as const };

  const puedeVerPedidos = pedidosEnabled() && permite(session as SessionContext, "pedidos.ver");
  const pedidosOmitidos = exportacionOmitiraPedidos(session);

  const pagosActivos = (orderId: string) =>
    datos.pagos
      .filter((p) => p.orderId === orderId && !p.voidedAt)
      .reduce((s, p) => s + p.amountMinor, 0);
  const devolucionesActivas = (orderId: string) =>
    datos.devoluciones
      .filter((d) => d.orderId === orderId && !d.voidedAt)
      .reduce((s, d) => s + d.amountMinor, 0);
  const pedidosEvaluados: HechosParaBorrado["pedidos"][number][] = [];
  const pedidosVista: Array<{
    motivos: string[];
    folio: string | null;
    estado: string | null;
    fecha: string | null;
    moneda: string | null;
    totalMinor: number | null;
    abonadoMinor: number | null;
    saldoMinor: number | null;
    devueltoMinor: number | null;
    devolucionPendienteMinor: number | null;
    enlace: string | null;
  }> = [];
  const borradores: Array<{ folio: string | null; fecha: string | null; enlace: string | null }> = [];

  for (const pedido of datos.pedidos) {
    const abonado = pagosActivos(pedido.id);
    const devuelto = devolucionesActivas(pedido.id);
    const saldo = pedido.status === "cancelado" ? 0 : Math.max(0, pedido.totalMinor - abonado);
    const devolucionPendiente =
      pedido.status === "cancelado" ? Math.max(0, abonado - devuelto) : 0;

    const enCurso = pedido.status === "confirmado" || pedido.status === "preparando";
    const cobroPendiente =
      (pedido.status === "confirmado" ||
        pedido.status === "preparando" ||
        pedido.status === "entregado") &&
      saldo > 0;
    const devolucionBloquea = pedido.status === "cancelado" && devolucionPendiente > 0;

    pedidosEvaluados.push({
      estado: pedido.status,
      envio: enCurso ? "pendiente" : "resuelta_o_no_aplica",
      cobro: cobroPendiente ? "pendiente" : "resuelta_o_no_aplica",
      devolucion: devolucionBloquea ? "pendiente" : "resuelta_o_no_aplica",
    });

    const motivos: string[] = [];
    if (enCurso) motivos.push("pedido_en_curso");
    if (cobroPendiente) motivos.push("saldo_pendiente");
    if (devolucionBloquea) motivos.push("devolucion_pendiente");

    if (pedido.status === "borrador") {
      borradores.push({
        folio: puedeVerPedidos ? folioPedido(pedido.id) : null,
        fecha: puedeVerPedidos ? pedido.createdAt.toISOString() : null,
        enlace: puedeVerPedidos
          ? `/orders?pedido=${encodeURIComponent(pedido.id)}&tab=pedido`
          : null,
      });
    }
    if (motivos.length > 0) {
      pedidosVista.push({
        motivos,
        folio: puedeVerPedidos ? folioPedido(pedido.id) : null,
        estado: puedeVerPedidos ? pedido.status : null,
        fecha: puedeVerPedidos ? pedido.createdAt.toISOString() : null,
        moneda: puedeVerPedidos ? pedido.currency : null,
        totalMinor: puedeVerPedidos ? pedido.totalMinor : null,
        abonadoMinor: puedeVerPedidos ? abonado : null,
        saldoMinor: puedeVerPedidos ? saldo : null,
        devueltoMinor: puedeVerPedidos ? devuelto : null,
        devolucionPendienteMinor: puedeVerPedidos ? devolucionPendiente : null,
        enlace: puedeVerPedidos
          ? `/orders?pedido=${encodeURIComponent(pedido.id)}&tab=pedido`
          : null,
      });
    }
  }

  // Baja vigente: el último hecho por fecha decide; a igual instante, retiro.
  const ultimoConsentimiento = datos.consentimientos[0] ?? null;
  const bajaVigente = ultimoConsentimiento?.estado === "retirado";

  const mensajesCount = datos.mensajes.length;
  const mediosCount = new Set(
    datos.mensajes.map((m) => m.mediaAssetId).filter((id): id is string => Boolean(id))
  ).size;
  const citasCount = datos.citas.length;
  const pagosCount = datos.pagos.length;
  const devolucionesCount = datos.devoluciones.length;
  const pedidosCount = datos.pedidos.length;

  const fuentesLocales: HechosParaBorrado["fuentesLocales"] = {
    identidad_y_consentimiento: "rastro_sin_resolver",
    pedidos_y_envios: pedidosCount > 0 ? "rastro_sin_resolver" : "sin_rastros",
    pagos_y_devoluciones: pagosCount + devolucionesCount > 0 ? "rastro_sin_resolver" : "sin_rastros",
    enlaces_e_historial_comercial: "sin_revisar",
    agenda: citasCount > 0 ? "rastro_sin_resolver" : "sin_rastros",
    chats_medios_y_reenvios:
      datos.conversaciones.length > 0 || mensajesCount > 0 || mediosCount > 0
        ? "rastro_sin_resolver"
        : "sin_revisar",
    webhooks_y_reingreso: "sin_revisar",
    eventos_y_otras_copias_locales: "sin_revisar",
  };

  const evaluacion = evaluarBorrado({
    pedidos: pedidosEvaluados,
    citas: datos.citas,
    otrasOperaciones: "sin_revisar",
    retencion: "por_determinar",
    bajaPromocional: bajaVigente ? "sin_continuidad" : "sin_baja_vigente",
    fuentesLocales,
  });

  const fuentes = [
    { fuente: "identidad_y_consentimiento", revision: fuentesLocales.identidad_y_consentimiento, conocido: true, conteo: 1 + datos.direcciones + datos.consentimientos.length },
    { fuente: "pedidos_y_envios", revision: fuentesLocales.pedidos_y_envios, conocido: true, conteo: pedidosCount },
    { fuente: "pagos_y_devoluciones", revision: fuentesLocales.pagos_y_devoluciones, conocido: true, conteo: pagosCount + devolucionesCount },
    { fuente: "enlaces_e_historial_comercial", revision: fuentesLocales.enlaces_e_historial_comercial, conocido: false, conteo: null },
    { fuente: "agenda", revision: fuentesLocales.agenda, conocido: true, conteo: citasCount },
    { fuente: "chats_medios_y_reenvios", revision: fuentesLocales.chats_medios_y_reenvios, conocido: true, conteo: mensajesCount + mediosCount },
    { fuente: "webhooks_y_reingreso", revision: fuentesLocales.webhooks_y_reingreso, conocido: false, conteo: null },
    { fuente: "eventos_y_otras_copias_locales", revision: fuentesLocales.eventos_y_otras_copias_locales, conocido: false, conteo: null },
  ].map((f) => ({ ...f, etiqueta: ETIQUETAS_FUENTES[f.fuente] ?? f.fuente }));

  // Auditoría obligatoria de la vista previa autorizada: si no se puede
  // escribir, no se entrega (sin PII: solo actor, acción y contacto opaco).
  await db.transaction((tx) =>
    registrarAuditoria(tx, {
      organizationId,
      actor: { tipo: "sesion", id: session.userId },
      accion: "privacidad.vista_previa",
      resultado: "permitido",
      objetivoTipo: "contacto",
      objetivoId: contactId,
    })
  );

  return {
    ok: true as const,
    vista: {
      ejecucionDisponible: false as const,
      mensajeEjecucion:
        "La eliminación de datos personales todavía no está disponible: falta aprobar el ADR 0009 y las decisiones de retención, y construir un ejecutor con revalidación transaccional. Eliminar la conversación (026) no sustituye este borrado.",
      contacto: { id: contactId },
      evaluacion,
      pedidos: {
        total: pedidosCount,
        puedeVerPedidos,
        pedidosOmitidos,
        bloqueantes: pedidosVista,
        borradores,
        advertenciaBorrador: evaluacion.advertencias.includes(ADVERTENCIA_PEDIDO_BORRADOR)
          ? ADVERTENCIA_PEDIDO_BORRADOR
          : null,
      },
      conteos: {
        direcciones: datos.direcciones,
        consentimientos: datos.consentimientos.length,
        leads: datos.leads,
        conversaciones: datos.conversaciones.length,
        mensajes: mensajesCount,
        medios: mediosCount,
        lineasDePedido: datos.lineas.length,
        pagos: pagosCount,
        devoluciones: devolucionesCount,
      },
      consentimiento: {
        eventos: datos.consentimientos.length,
        bajaVigente,
      },
      fuentes,
      retencion: {
        estado: "por_determinar" as const,
        respaldos:
          "Respaldos e instantáneas del operador pueden conservar copias hasta caducar; el CRM no los limpia ni puede certificar su eliminación.",
      },
      propuesta: evaluacion.propuesta,
      limites: {
        noPrometeAnonimizacion: true,
        tercerosFueraDeGarantia: true,
        reingestaYAdjuntosPendientes: true,
        bajasSinContinuidadPendientes: true,
      },
      alcanceExportacion: alcanceExportacionPara(pedidosOmitidos),
    },
  };
}
