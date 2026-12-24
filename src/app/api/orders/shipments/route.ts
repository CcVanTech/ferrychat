import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { cambioDeEnvioSchema } from "@/lib/envios";
import { mensajeDespachoConSaldo } from "@/lib/modalidades-cobro";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import {
  cambiarEnvios, contarEnviosBase, listarEnvios, listarEnviosPagina, type FiltrosDeEnvio,
} from "@/server/orders/envios";
import { corteDeConsulta } from "@/server/orders/listado";
import { enviosMinimos } from "@/server/permisos/datos";
import { permite } from "@/server/permisos/politica";
import {
  ENVIOS_TARJETAS_POR_PAGINA, LIMITE_MAXIMO_LISTADO, crearReferencia, huellaDeConsulta, leerReferencia,
} from "@/lib/pedidos-paginacion";

export const dynamic = "force-dynamic";

const consultaSchema = z.object({
  conSaldo: z.enum(["true", "false", "1", "0"]).optional(),
  q: z.string().trim().min(1).max(120).optional(),
  pagina: z.coerce.number().int().min(1).max(1_000_000).optional(),
  limit: z.coerce.number().int().min(1).max(LIMITE_MAXIMO_LISTADO).optional(),
  ref: z.string().min(1).max(2000).optional(),
}).strict();

function esVerdadero(valor: string | undefined): boolean {
  return valor === "true" || valor === "1";
}

/**
 * 092 — Envíos: pedidos a domicilio en Confirmado/Preparando. Cualquier miembro puede verlos y cambiarlos.
 * 102 — Sin `pagina`/`limit` conserva el contrato histórico (todos los envíos). Con paginación devuelve
 * filas, total filtrado, total general (sin filtros de la persona), página servida y referencia estable.
 */
export const GET = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = consultaSchema.safeParse(params);
  if (!parsed.success) return apiError(422, "invalid_query", "Parámetros de envíos inválidos");
  const { q, conSaldo, pagina, limit, ref } = parsed.data;
  const puedeVerCobro = permite(session, "pedidos.ver");
  if (!puedeVerCobro && esVerdadero(conSaldo)) {
    return apiError(403, "forbidden", "No tienes permiso para filtrar por saldo");
  }
  const proyectar = (orders: Awaited<ReturnType<typeof listarEnvios>>) =>
    puedeVerCobro ? orders : enviosMinimos(session.organizationId, orders);
  const filtros: FiltrosDeEnvio = { q, conSaldo: esVerdadero(conSaldo) };
  const paginado = pagina !== undefined || limit !== undefined;
  if (!paginado) {
    const orders = await listarEnvios(session.organizationId, filtros);
    const totalGeneral = q || filtros.conSaldo
      ? await contarEnviosBase(session.organizationId)
      : orders.length;
    return Response.json({
      orders: await proyectar(orders),
      total: orders.length,
      totalGeneral,
      pagina: 1,
      paginas: 1,
      desde: orders.length > 0 ? 1 : 0,
      hasta: orders.length,
    });
  }
  const limite = limit ?? ENVIOS_TARJETAS_POR_PAGINA;
  const consulta = huellaDeConsulta([
    ["pantalla", "envios"],
    ["q", q],
    ["conSaldo", filtros.conSaldo],
    ["limit", limite],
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
  const resultado = await listarEnviosPagina({
    organizationId: session.organizationId,
    limite,
    pagina: pagina ?? 1,
    filtros,
    corte,
  });
  return Response.json({ ...resultado, orders: await proyectar(resultado.orders), ref: referencia });
});

/** Día de despacho y/o estado de envío de uno o varios pedidos, todo o nada. No toca el estado del pedido. */
export const PATCH = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = await parseBody(request, cambioDeEnvioSchema);
  if (!parsed.ok) return parsed.response;
  const resultado = await cambiarEnvios({ ...parsed.data, organizationId: session.organizationId });
  if (resultado.ok) return Response.json({ orders: resultado.orders });
  // Solo llega aquí con envíos que quien pregunta ya ve; el aviso no lleva importes.
  if (resultado.reason === "pago_anticipado_pendiente") {
    return apiError(409, "pago_anticipado_pendiente", mensajeDespachoConSaldo(resultado.orderIds), { orderIds: resultado.orderIds });
  }
  if (!permite(session, "pedidos.ver")) {
    return apiError(404, "not_found", "Algún envío no está disponible. No se cambió ninguno.");
  }
  if (resultado.reason === "not_found") {
    return apiError(404, "not_found", "Algún pedido no existe. No se cambió ninguno.", { orderIds: resultado.orderIds });
  }
  return apiError(409, "envio_no_elegible",
    "Solo se pueden programar pedidos a domicilio confirmados o en preparación. No se cambió ninguno.",
    { orderIds: resultado.orderIds });
});
