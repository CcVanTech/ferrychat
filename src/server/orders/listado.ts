import { asc, count, desc, eq, gte, ilike, lt, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { patronIlike, normalizarBusqueda } from "@/lib/listado";
import { paginaEfectiva, totalDePaginas } from "@/lib/movimientos-pagina";
import { pedidoConSaldo, sumaDeAbonos } from "@/server/orders/pagos";
import { condicionContactoDelPedido, pedidoLegibleComercial, proyectarPedidoComercial } from "./historial-comercial";
import { ESTADOS_PEDIDO } from "@/lib/pedidos-ui";

/** 102 — Condiciones, búsqueda y páginas de Pedidos calculadas en el servidor. */

const { customerOrder: pedido, contact } = schema;

export type EstadoPedidoFiltro = "borrador" | "confirmado" | "preparando" | "entregado" | "cancelado";
export type EntregaFiltro = "retiro" | "domicilio";
export type OrdenPedido = "id" | "cliente" | "fecha" | "estado" | "entrega" | "pago" | "total";
export type DireccionOrden = "asc" | "desc";

export const ORDENES_DE_PEDIDO: readonly OrdenPedido[] = ["id", "cliente", "fecha", "estado", "entrega", "pago", "total"];
export const ESTADOS_DE_PEDIDO: readonly EstadoPedidoFiltro[] = ESTADOS_PEDIDO;

export type FiltrosDePedido = {
  contactId?: string;
  q?: string;
  estado?: EstadoPedidoFiltro;
  entrega?: EntregaFiltro;
  desde?: Date;
  hasta?: Date;
  conSaldo?: boolean;
  orden?: OrdenPedido;
  dir?: DireccionOrden;
};

/**
 * Texto comparable sin mayúsculas ni acentos en SQL. `translate` cubre las
 * vocales acentuadas y la eñe; `normalizarBusqueda` hace lo mismo en JS con
 * NFD, así que ambos lados comparan los términos de la misma forma.
 */
const ACENTOS_SQL = "áàäâãéèëêíìïîóòöôõúùüûñç";
const SIN_ACENTOS_SQL = "aaaaaeeeeiiiiooooouuuunc";

export function normalizarSql(expresion: SQLWrapper): SQL {
  return sql`translate(lower(coalesce(${expresion}, '')), ${ACENTOS_SQL}, ${SIN_ACENTOS_SQL})`;
}

/** Un `iliKE` por término (todos deben aparecer en el texto normalizado). */
export function condicionesDeBusqueda(texto: SQLWrapper, q: string | undefined): SQL[] {
  if (!q?.trim()) return [];
  return normalizarBusqueda(q).split(/\s+/).filter(Boolean)
    .map((termino) => ilike(normalizarSql(texto), patronIlike(termino)));
}

/** Folio visible («PED-…») como expresión SQL, sin depender del formato del id. */
export function folioSql(id: SQLWrapper): SQL {
  return sql`('PED-' || upper(case when strpos(${id}, '_') > 0 then substr(${id}, strpos(${id}, '_') + 1) else ${id} end))`;
}

/** Texto donde busca el buscador de Pedidos: id, folio y cliente. */
export function textoDeBusquedaDePedido(): SQL {
  return sql`${pedido.id} || ' ' || ${folioSql(pedido.id)} || ' ' || coalesce(${contact.name}, '')`;
}

/** Instante de corte con microsegundos de la base (mismo reloj que `created_at`). */
export async function corteDeConsulta(): Promise<string> {
  const filas = await getDb().execute(sql`
    select to_char(clock_timestamp(), 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as corte
  `);
  const corte = (filas as unknown as Array<{ corte?: unknown }>)[0]?.corte;
  if (typeof corte !== "string" || !corte) throw new Error("No se pudo obtener el corte de la consulta");
  return corte;
}

/**
 * Condiciones de Pedidos separadas entre el alcance de la pantalla (organización,
 * contacto opcional y corte estable) y los filtros de la persona. El total
 * general cuenta el alcance; el total filtrado suma los filtros.
 */
export function condicionesDePedido(organizationId: string, filtros: FiltrosDePedido, corte?: string): {
  base: SQL[];
  propios: SQL[];
} {
  const base: SQL[] = [];
  if (filtros.contactId) base.push(eq(pedido.contactId, filtros.contactId));
  if (corte) base.push(sql`${pedido.createdAt} <= ${corte}::timestamp`);
  const propios: SQL[] = [];
  if (filtros.conSaldo) propios.push(pedidoConSaldo(organizationId)!);
  if (filtros.estado) propios.push(eq(pedido.status, filtros.estado));
  if (filtros.entrega) propios.push(eq(pedido.deliveryType, filtros.entrega));
  if (filtros.desde) propios.push(gte(pedido.createdAt, filtros.desde));
  if (filtros.hasta) propios.push(lt(pedido.createdAt, filtros.hasta));
  if (filtros.q) propios.push(...condicionesDeBusqueda(textoDeBusquedaDePedido(), filtros.q));
  return { base, propios };
}

export function hayFiltrosDePedido(filtros: FiltrosDePedido): boolean {
  return Boolean(filtros.q || filtros.estado || filtros.entrega || filtros.desde || filtros.hasta || filtros.conSaldo);
}

/** Orden estable de Pedidos: la columna pedida y el id como desempate único. */
export function ordenDePedido(
  organizationId: string,
  orden: OrdenPedido | undefined,
  dir: DireccionOrden = "asc"
): SQL[] {
  const sentido = (expresion: SQLWrapper) => (dir === "desc" ? desc(expresion) : asc(expresion));
  const porDefecto = () => [desc(pedido.createdAt), desc(pedido.id)];
  if (!orden) return porDefecto();
  if (orden === "id") return [sentido(pedido.id)];
  const primaria: SQLWrapper =
    orden === "cliente" ? sql`lower(coalesce(${contact.name}, ''))`
    : orden === "fecha" ? pedido.createdAt
    : orden === "estado" ? sql`case ${pedido.status}
        when 'borrador' then 1 when 'cancelado' then 2 when 'confirmado' then 3
        when 'entregado' then 4 when 'preparando' then 5 else 99 end`
    : orden === "entrega" ? sql`case when ${pedido.deliveryType} = 'domicilio' then 1 else 2 end`
    : orden === "pago" ? sql`greatest(${pedido.totalMinor} - ${sumaDeAbonos(organizationId, pedido.id)}, 0)`
    : pedido.totalMinor;
  return [sentido(primaria), sentido(pedido.id)];
}

export type LectorDePedidos = Pick<ReturnType<typeof getDb>, "select" | "execute">;

export async function contarPedidos({
  organizationId,
  filtros,
  corte,
  soloPropios = false,
  db = getDb(),
}: {
  organizationId: string;
  filtros: FiltrosDePedido;
  corte?: string;
  soloPropios?: boolean;
  /** Solo interno/pruebas: permite leer dentro de una transacción con rollback. */
  db?: LectorDePedidos;
}): Promise<number> {
  const { base, propios } = condicionesDePedido(organizationId, filtros, corte);
  const condiciones = soloPropios ? [...base, ...propios] : base;
  const [fila] = await db.select({ n: count() }).from(pedido)
    .leftJoin(contact, condicionContactoDelPedido(organizationId))
    .where(scoped(pedido.organizationId, organizationId, pedidoLegibleComercial(), ...condiciones));
  return Number(fila?.n ?? 0);
}

export type FilaDePedido = {
  order: typeof pedido.$inferSelect;
  contactName: string | null;
  pagadoMinor: number;
};

export async function listarPedidosPagina({
  organizationId,
  limite,
  pagina,
  filtros,
  corte,
  db: dbInyectada,
}: {
  organizationId: string;
  limite: number;
  pagina: number;
  filtros: FiltrosDePedido;
  corte: string;
  /** Solo interno/pruebas: lectura dentro de una transacción con rollback. */
  db?: LectorDePedidos;
}): Promise<{
  filas: FilaDePedido[];
  total: number;
  totalGeneral: number;
  pagina: number;
  paginas: number;
  desde: number;
  hasta: number;
}> {
  const db = dbInyectada ?? getDb();
  const { base, propios } = condicionesDePedido(organizationId, filtros, corte);
  const join = condicionContactoDelPedido(organizationId);
  const total = await contarPedidos({ organizationId, filtros, corte, soloPropios: true, db });
  const totalGeneral = hayFiltrosDePedido(filtros)
    ? await contarPedidos({ organizationId, filtros, corte, db })
    : total;
  const paginaServida = paginaEfectiva(pagina, total, limite);
  const paginas = totalDePaginas(total, limite);
  if (total === 0) {
    return { filas: [], total: 0, totalGeneral, pagina: 1, paginas: 1, desde: 0, hasta: 0 };
  }
  const desdeIdx = (paginaServida - 1) * limite;
  const filas = await db.select({
    order: pedido,
    contactName: contact.name,
    pagadoMinor: sumaDeAbonos(organizationId, pedido.id),
  }).from(pedido)
    .leftJoin(contact, join)
    .where(scoped(pedido.organizationId, organizationId, pedidoLegibleComercial(), ...base, ...propios))
    .orderBy(...ordenDePedido(organizationId, filtros.orden, filtros.dir))
    .limit(limite)
    .offset(desdeIdx);
  const filasSeguras = filas.map((fila) => ({
    ...fila,
    order: proyectarPedidoComercial(fila.order),
    contactName: fila.contactName ?? null,
  }));
  return {
    filas: filasSeguras,
    total,
    totalGeneral,
    pagina: paginaServida,
    paginas,
    desde: filas.length > 0 ? desdeIdx + 1 : 0,
    hasta: filas.length > 0 ? desdeIdx + filas.length : 0,
  };
}
