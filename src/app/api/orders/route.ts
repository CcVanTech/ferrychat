import { withAuth, apiError, parseBody } from "@/lib/api";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { and, desc, lt, or, sql } from "drizzle-orm";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { createDraftOrder } from "@/server/orders/service";
import { modalidadDeCobroSchema } from "@/lib/modalidades-cobro";
import { resumenDeLineas } from "@/server/orders/detalle";
import { getBranding } from "@/server/branding";
import { fechaEntregaSchema } from "@/server/orders/entrega";
import { respuestaDeErrorDePedido } from "@/server/orders/errores";
import { pedidoConSaldo, sumaDeAbonos } from "@/server/orders/pagos";
import { resumenDeCobro } from "@/lib/cobro";
import { condicionContactoDelPedido, pedidoLegibleComercial, proyectarPedidoComercial } from "@/server/orders/historial-comercial";
import { datosDeDevolucionDePedidos } from "@/server/orders/devoluciones";
import {
  ESTADOS_DE_PEDIDO, ORDENES_DE_PEDIDO, condicionesDePedido, contarPedidos, corteDeConsulta,
  listarPedidosPagina, type DireccionOrden, type EstadoPedidoFiltro, type FiltrosDePedido,
  type OrdenPedido,
} from "@/server/orders/listado";
import {
  crearReferencia, huellaDeConsulta, leerReferencia,
} from "@/lib/pedidos-paginacion";

export const dynamic = "force-dynamic";

const draftSchema = z.object({
  contactId: z.string().min(1),
  conversationId: z.string().min(1).optional(),
  deliveryAddress: z.string().trim().max(1000).optional(),
  deliveryType: z.enum(["retiro", "domicilio"]).optional(),
  /** 087 — `AAAA-MM-DD` (fecha de entrega o de retiro) y dirección guardada del cliente (se copia su texto). */
  deliveryDate: fechaEntregaSchema.optional(),
  deliveryAddressId: z.string().min(1).max(100).optional(),
  note: z.string().trim().max(500).optional(),
  /** 111 — modalidad explícita; si falta se copia la predeterminada del negocio. */
  modalidad: modalidadDeCobroSchema.optional(),
  lines: z.array(z.object({
    inventoryItemId: z.string().min(1),
    quantity: z.number().int().positive().max(100_000),
  })).min(1).max(100),
}).strict();
const listaSchema = z.object({
  contactId: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
  cursor: z.string().min(1).optional(),
  before: z.string().min(1).optional(),
  conSaldo: z.enum(["true", "false", "1", "0"]).optional(),
  /** 102 — página numerada (sin `pagina`, el cliente histórico recorre con `cursor`/`before`). */
  pagina: z.coerce.number().int().min(1).max(1_000_000).optional(),
  q: z.string().trim().min(1).max(120).optional(),
  estado: z.enum(ESTADOS_DE_PEDIDO as [EstadoPedidoFiltro, ...EstadoPedidoFiltro[]]).optional(),
  entrega: z.enum(["retiro", "domicilio"]).optional(),
  desde: z.coerce.date().optional(),
  hasta: z.coerce.date().optional(),
  orden: z.enum(ORDENES_DE_PEDIDO as [OrdenPedido, ...OrdenPedido[]]).optional(),
  dir: z.enum(["asc", "desc"]).optional(),
  ref: z.string().min(1).max(2000).optional(),
}).strict();

function esVerdadero(valor: string | undefined): boolean {
  return valor === "true" || valor === "1";
}

export const GET = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = listaSchema.safeParse(params);
  if (!parsed.success) return apiError(422, "invalid_query", "Parámetros de pedidos inválidos");
  const { contactId, limit, conSaldo, pagina, q, estado, entrega, desde, hasta, orden, ref } = parsed.data;
  const dir: DireccionOrden | undefined = orden ? parsed.data.dir ?? "asc" : undefined;
  if (desde && hasta && desde.getTime() >= hasta.getTime()) {
    return apiError(422, "invalid_query", "El rango de fechas debe empezar antes de terminar");
  }
  const filtros: FiltrosDePedido = {
    contactId, q, estado, entrega, desde, hasta, conSaldo: esVerdadero(conSaldo),
    ...(orden && { orden, dir }),
  };
  const { currency } = await getBranding(session.organizationId);

  if (pagina !== undefined) {
    if (parsed.data.cursor || parsed.data.before) {
      return apiError(422, "invalid_query", "Usa pagina o cursor, no ambos");
    }
    const consulta = huellaDeConsulta([
      ["pantalla", "pedidos"],
      ["contactId", contactId],
      ["q", q],
      ["estado", estado],
      ["entrega", entrega],
      ["conSaldo", esVerdadero(conSaldo)],
      ["desde", desde?.toISOString()],
      ["hasta", hasta?.toISOString()],
      ["orden", orden],
      ["dir", dir],
      ["limit", limit],
    ]);
    let corte: string;
    let referencia: string;
    if (ref) {
      const leida = leerReferencia(ref, { consulta });
      if (!leida.ok) {
        return leida.motivo === "expirada"
          ? apiError(410, "referencia_vencida", "La consulta quedó vencida. Vuelve a la página 1.")
          : apiError(422, "invalid_ref", "La referencia no corresponde a esta consulta. Vuelve a la página 1.");
      }
      corte = leida.corte;
      referencia = ref;
    } else {
      corte = await corteDeConsulta();
      referencia = crearReferencia({ consulta, corte });
    }
    const resultado = await listarPedidosPagina({
      organizationId: session.organizationId, limite: limit, pagina, filtros, corte,
    });
    const resumen = await resumenDeLineas(session.organizationId, resultado.filas.map(({ order }) => order.id));
    const datosDevolucion = await datosDeDevolucionDePedidos({
      organizationId: session.organizationId,
      pedidos: resultado.filas.map(({ order, pagadoMinor }) => ({
        id: order.id, status: order.status, pagadoMinor,
      })),
      role: session.role,
    });
    return Response.json({
      currency,
      nextCursor: null,
      ref: referencia,
      total: resultado.total,
      totalGeneral: resultado.totalGeneral,
      pagina: resultado.pagina,
      paginas: resultado.paginas,
      desde: resultado.desde,
      hasta: resultado.hasta,
      orders: resultado.filas.map(({ order, contactName, pagadoMinor }) => {
        const datos = datosDevolucion?.get(order.id);
        return {
          ...order, contactName,
          cobro: resumenDeCobro(order.totalMinor, [{ amountMinor: pagadoMinor }]),
          lines: resumen.get(order.id)?.lines ?? [],
          lineCount: resumen.get(order.id)?.lineCount ?? 0,
          ...(datos ? {
            devolucion: datos.resumen,
            ...(order.contactId !== null && datos.refunds !== undefined ? { refunds: datos.refunds } : {}),
          } : {}),
        };
      }),
    });
  }

  let cursor: { createdAt: string; id: string } | undefined;
  const token = parsed.data.cursor ?? parsed.data.before;
  if (token) {
    try {
      const decoded = JSON.parse(Buffer.from(token, "base64url").toString()) as { createdAt: string; id: string };
      if (typeof decoded.createdAt !== "string" || typeof decoded.id !== "string" || !decoded.id ||
          !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}(?:\d{3})?Z$/.test(decoded.createdAt) ||
          Number.isNaN(Date.parse(decoded.createdAt)) ||
          new Date(decoded.createdAt).toISOString().slice(0, 19) !== decoded.createdAt.slice(0, 19)) throw new Error();
      cursor = decoded;
    } catch {
      return apiError(422, "invalid_query", "Cursor inválido");
    }
  }
  const condiciones = condicionesDePedido(session.organizationId, { ...filtros, conSaldo: false });
  const orders = await getDb().select({
    order: schema.customerOrder,
    contactName: schema.contact.name,
    pagadoMinor: sumaDeAbonos(session.organizationId, schema.customerOrder.id),
    cursorFecha: sql<string>`to_char(${schema.customerOrder.createdAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
  }).from(schema.customerOrder)
    .leftJoin(schema.contact, condicionContactoDelPedido(session.organizationId))
    .where(scoped(schema.customerOrder.organizationId, session.organizationId,
      pedidoLegibleComercial(),
      ...condiciones.base,
      ...condiciones.propios,
      esVerdadero(conSaldo) ? pedidoConSaldo(session.organizationId) : undefined,
      cursor ? or(sql`${schema.customerOrder.createdAt} < ${cursor.createdAt}::timestamp`,
        and(sql`${schema.customerOrder.createdAt} = ${cursor.createdAt}::timestamp`, lt(schema.customerOrder.id, cursor.id))) : undefined))
    .orderBy(desc(schema.customerOrder.createdAt), desc(schema.customerOrder.id)).limit(limit + 1);
  const hasMore = orders.length > limit;
  orders.length = Math.min(orders.length, limit);
  const pedidosSeguros = orders.map((fila) => ({
    ...fila,
    order: proyectarPedidoComercial(fila.order),
    contactName: fila.order.contactId === null ? null : fila.contactName,
  }));
  const resumen = await resumenDeLineas(session.organizationId, pedidosSeguros.map(({ order }) => order.id));
  const datosDevolucion = await datosDeDevolucionDePedidos({
    organizationId: session.organizationId,
    pedidos: pedidosSeguros.map(({ order, pagadoMinor }) => ({
      id: order.id, status: order.status, pagadoMinor,
    })),
    role: session.role,
  });
  const total = await contarPedidos({
    organizationId: session.organizationId, filtros, soloPropios: true,
  });
  const totalGeneral = await contarPedidos({
    organizationId: session.organizationId, filtros: { contactId },
  });
  const ultimo = orders.at(-1);
  const nextCursor = hasMore && ultimo
    ? Buffer.from(JSON.stringify({ createdAt: ultimo.cursorFecha, id: ultimo.order.id })).toString("base64url")
    : null;
  return Response.json({
    currency,
    nextCursor,
    total,
    totalGeneral,
    orders: pedidosSeguros.map(({ order, contactName, pagadoMinor }) => {
      const datos = datosDevolucion?.get(order.id);
      return {
        ...order, contactName,
        cobro: resumenDeCobro(order.totalMinor, [{ amountMinor: pagadoMinor }]),
        lines: resumen.get(order.id)?.lines ?? [],
        lineCount: resumen.get(order.id)?.lineCount ?? 0,
        ...(datos ? {
          devolucion: datos.resumen,
          ...(order.contactId !== null && datos.refunds !== undefined ? { refunds: datos.refunds } : {}),
        } : {}),
      };
    }),
  });
});

export const POST = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = await parseBody(request, draftSchema);
  if (!parsed.ok) return parsed.response;
  const { currency } = await getBranding(session.organizationId);
  let order: Awaited<ReturnType<typeof createDraftOrder>>;
  try {
    order = await createDraftOrder({
      ...parsed.data,
      organizationId: session.organizationId,
      currency,
    });
  } catch (error) {
    const tipado = respuestaDeErrorDePedido(error);
    if (!tipado) throw error;
    return apiError(tipado.status, tipado.code, tipado.message);
  }
  if (!order) return apiError(422, "invalid_order", "Contacto, conversación o artículos inválidos");
  return Response.json({ order: { ...order, cobro: resumenDeCobro(0, []) } }, { status: 201 });
});
