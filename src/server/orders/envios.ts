import { asc, count, eq, inArray, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { resumenDeCobro } from "@/lib/cobro";
import { ESTADOS_DE_DESPACHO, esEnvioElegible, type CambioDeEnvio } from "@/lib/envios";
import { bloqueoAlDespachar } from "@/lib/modalidades-cobro";
import { paginaEfectiva, totalDePaginas } from "@/lib/movimientos-pagina";
import { pedidoConSaldo, sumaDeAbonos, totalAbonado } from "@/server/orders/pagos";
import { condicionesDeBusqueda, folioSql } from "@/server/orders/listado";
import { condicionContactoDelPedido, pedidoLegibleComercial } from "./historial-comercial";

/** 092 — Envíos: pedidos a domicilio por despachar y cambios de día / estado de envío. 102 — página en servidor. */

const { customerOrder: pedido, contact } = schema;

export type FiltrosDeEnvio = { q?: string; conSaldo?: boolean };
export type EnvioDto = {
  id: string; contactId: string; contactName: string; contactPhone: string | null;
  status: string; deliveryType: string; deliveryAddress: string | null;
  deliveryDate: string | null; shipDate: string | null; shipmentState: "pendiente" | "en_camino";
  currency: string; totalMinor: number; cobro: ReturnType<typeof resumenDeCobro>;
};

function textoDeBusquedaDeEnvio(): SQL {
  const direccion = sql`replace(replace(coalesce(${pedido.deliveryAddress}, ''), E'\\n', ', '), E'\\r', '')`;
  return sql`${pedido.id} || ' ' || ${folioSql(pedido.id)} || ' ' || coalesce(${contact.name}, '') || ' ' || ${direccion}`;
}

function condicionesBaseDeEnvio(): SQL[] {
  return [
    eq(pedido.deliveryType, "domicilio"),
    inArray(pedido.status, [...ESTADOS_DE_DESPACHO]),
  ];
}

function condicionesPropiasDeEnvio(organizationId: string, filtros: FiltrosDeEnvio): SQL[] {
  const propias: SQL[] = [];
  if (filtros.conSaldo) propias.push(pedidoConSaldo(organizationId)!);
  if (filtros.q) propias.push(...condicionesDeBusqueda(textoDeBusquedaDeEnvio(), filtros.q));
  return propias;
}

function hayFiltrosDeEnvio(filtros: FiltrosDeEnvio): boolean {
  return Boolean(filtros.q || filtros.conSaldo);
}

function aEnvioDto({ order, contactName, contactPhone, pagadoMinor }: {
  order: typeof pedido.$inferSelect; contactName: string | null; contactPhone: string | null; pagadoMinor: number;
}): EnvioDto {
  return {
    id: order.id,
    contactId: order.contactId,
    // Los envíos son pedidos en curso: `pedidoLegibleComercial` garantiza contacto válido.
    contactName: contactName ?? "",
    contactPhone,
    status: order.status,
    deliveryType: order.deliveryType,
    deliveryAddress: order.deliveryAddress,
    deliveryDate: order.deliveryDate,
    shipDate: order.shipDate,
    shipmentState: order.shipmentState,
    currency: order.currency,
    totalMinor: order.totalMinor,
    cobro: resumenDeCobro(order.totalMinor, [{ amountMinor: pagadoMinor }]),
  };
}

async function contarEnvios(organizationId: string, filtros: FiltrosDeEnvio, corte?: string, soloBase = false): Promise<number> {
  const base = condicionesBaseDeEnvio();
  if (corte) base.push(sql`${pedido.createdAt} <= ${corte}::timestamp`);
  const propias = soloBase ? [] : condicionesPropiasDeEnvio(organizationId, filtros);
  const [fila] = await getDb().select({ n: count() }).from(pedido)
    .leftJoin(contact, condicionContactoDelPedido(organizationId))
    .where(scoped(pedido.organizationId, organizationId, pedidoLegibleComercial(), ...base, ...propias));
  return Number(fila?.n ?? 0);
}

async function filasDeEnvios(organizationId: string, filtros: FiltrosDeEnvio, corte?: string, limite?: number, offset?: number) {
  const base = condicionesBaseDeEnvio();
  if (corte) base.push(sql`${pedido.createdAt} <= ${corte}::timestamp`);
  const propias = condicionesPropiasDeEnvio(organizationId, filtros);
  const consulta = getDb().select({
    order: pedido,
    contactName: contact.name,
    contactPhone: contact.phone,
    pagadoMinor: sumaDeAbonos(organizationId, pedido.id),
  }).from(pedido)
    .leftJoin(contact, condicionContactoDelPedido(organizationId))
    .where(scoped(pedido.organizationId, organizationId, pedidoLegibleComercial(), ...base, ...propias))
    .orderBy(sql`coalesce(${pedido.shipDate}, ${pedido.deliveryDate}) asc nulls last`, asc(pedido.createdAt), asc(pedido.id));
  if (limite !== undefined) return consulta.limit(limite).offset(offset ?? 0);
  return consulta;
}

/**
 * Pedidos a domicilio en Confirmado o Preparando, del más próximo al más tardío
 * (día de despacho; sin día, al final) y luego por antigüedad. Sin paginación
 * conserva el contrato histórico (todos los envíos); el cobro se informa, no se interpreta.
 */
export async function listarEnvios(organizationId: string, filtros: FiltrosDeEnvio = {}): Promise<EnvioDto[]> {
  const filas = await filasDeEnvios(organizationId, filtros);
  return filas.map(aEnvioDto);
}

/** Total general de Envíos sin filtros de la persona (el de la pantalla). */
export async function contarEnviosBase(organizationId: string): Promise<number> {
  return contarEnvios(organizationId, {}, undefined, true);
}

/** Página numerada de Envíos; el corte y los totales son los de la pantalla, contando pedidos. */
export async function listarEnviosPagina({
  organizationId,
  limite,
  pagina,
  filtros,
  corte,
}: {
  organizationId: string;
  limite: number;
  pagina: number;
  filtros: FiltrosDeEnvio;
  corte: string;
}): Promise<{
  orders: EnvioDto[];
  total: number;
  totalGeneral: number;
  pagina: number;
  paginas: number;
  desde: number;
  hasta: number;
}> {
  const total = await contarEnvios(organizationId, filtros, corte);
  const totalGeneral = hayFiltrosDeEnvio(filtros)
    ? await contarEnvios(organizationId, filtros, corte, true)
    : total;
  const paginaServida = paginaEfectiva(pagina, total, limite);
  const paginas = totalDePaginas(total, limite);
  if (total === 0) {
    return { orders: [], total: 0, totalGeneral, pagina: 1, paginas: 1, desde: 0, hasta: 0 };
  }
  const desdeIdx = (paginaServida - 1) * limite;
  const filas = await filasDeEnvios(organizationId, filtros, corte, limite, desdeIdx);
  const orders = filas.map(aEnvioDto);
  return {
    orders,
    total,
    totalGeneral,
    pagina: paginaServida,
    paginas,
    desde: orders.length > 0 ? desdeIdx + 1 : 0,
    hasta: orders.length > 0 ? desdeIdx + orders.length : 0,
  };
}

export type ResultadoDeCambioDeEnvio =
  | { ok: true; orders: Array<{ id: string; shipDate: string | null; shipmentState: "pendiente" | "en_camino"; status: string }> }
  | { ok: false; reason: "not_found" | "no_elegible" | "pago_anticipado_pendiente"; orderIds: string[] };

/**
 * Fija el día de despacho y/o el estado de envío de uno o varios pedidos, todo
 * o nada: si alguno no existe en la organización, no es a domicilio o no está
 * en Confirmado/Preparando, no cambia ninguno. NUNCA toca `status`.
 */
export async function cambiarEnvios(
  input: CambioDeEnvio & { organizationId: string }
): Promise<ResultadoDeCambioDeEnvio> {
  const { organizationId, orderIds, shipDate, shipmentState } = input;
  return getDb().transaction(async (tx) => {
    // Bloqueo en orden estable: dos cambios en bloque que se cruzan no se interbloquean.
    const filas = await tx.select({
      id: pedido.id, status: pedido.status, deliveryType: pedido.deliveryType,
      shipmentState: pedido.shipmentState, collectionMode: pedido.collectionMode,
      totalMinor: pedido.totalMinor,
    })
      .from(pedido)
      .where(scoped(pedido.organizationId, organizationId, inArray(pedido.id, orderIds)))
      .orderBy(sql`${pedido.id} collate "C"`)
      .for("update");
    const encontrados = new Set(filas.map((f) => f.id));
    const faltan = orderIds.filter((id) => !encontrados.has(id));
    if (faltan.length > 0) return { ok: false, reason: "not_found", orderIds: faltan } as const;
    const noElegibles = filas.filter((f) => !esEnvioElegible(f)).map((f) => f.id);
    if (noElegibles.length > 0) return { ok: false, reason: "no_elegible", orderIds: noElegibles } as const;
    // 111 — Despacho de un anticipado con saldo: el abono se lee DESPUÉS del bloqueo
    // (READ COMMITTED ve al escritor que iba primero), así un abono simultáneo o
    // posterior decide el resultado sin ventana de saldo viejo.
    if (shipmentState === "en_camino") {
      const pendientes: string[] = [];
      for (const fila of filas) {
        if (fila.collectionMode !== "anticipado" || fila.shipmentState === "en_camino") continue;
        const abonado = await totalAbonado(tx, organizationId, fila.id);
        const saldoMinor = resumenDeCobro(fila.totalMinor, [{ amountMinor: abonado }]).saldoMinor;
        if (bloqueoAlDespachar({
          status: fila.status, deliveryType: fila.deliveryType, shipmentState: fila.shipmentState,
          modalidad: fila.collectionMode, saldoMinor,
        }, shipmentState)) pendientes.push(fila.id);
      }
      if (pendientes.length > 0) {
        return { ok: false, reason: "pago_anticipado_pendiente", orderIds: pendientes } as const;
      }
    }
    const actualizados = await tx.update(pedido).set({
      ...(shipDate !== undefined && { shipDate }),
      ...(shipmentState !== undefined && { shipmentState }),
      updatedAt: new Date(),
    }).where(scoped(pedido.organizationId, organizationId, inArray(pedido.id, orderIds)))
      .returning({ id: pedido.id, shipDate: pedido.shipDate, shipmentState: pedido.shipmentState, status: pedido.status });
    return { ok: true, orders: actualizados } as const;
  }, { isolationLevel: "read committed" });
}
