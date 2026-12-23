import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import {
  compararAltaDevolucion,
  evaluarAnulacionDevolucion,
  puedeAnularDevolucion,
  puedeRegistrarDevolucion,
  resumenDeDevolucion,
  revisarFechaDeDevolucion,
  validarAltaDevolucion,
  type ResumenDeDevolucion,
} from "@/lib/devoluciones";
import { registrarAuditoria } from "@/server/permisos/auditoria";
import { totalAbonado } from "./pagos";

/**
 * 109 — Servicio de devoluciones manuales (C05).
 *
 * Solo pedidos cancelados con abonos activos. La suma de devoluciones activas
 * no supera los abonos activos: se lee y escribe dentro de una transacción
 * READ COMMITTED con la fila del pedido bloqueada `FOR NO KEY UPDATE`. No toca
 * `order_payment`, inventario, stock ni totales; una fila no se borra ni edita,
 * solo se anula conservando motivo, actor y fecha.
 */

type Transaccion = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Lector = ReturnType<typeof getDb> | Transaccion;
type FilaDevolucion = typeof schema.orderRefund.$inferSelect;
const { customerOrder: pedido, orderRefund: devolucion } = schema;

export type DevolucionDto = {
  id: string;
  amountMinor: number;
  method: string;
  reason: string;
  reference: string | null;
  paidAt: string;
  actorName: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  voidedByName: string | null;
};

export type DatosDeDevolucionDePedido = {
  resumen: ResumenDeDevolucion;
  /** Solo para owner/admin; nunca viaja en respuestas de otros roles. */
  refunds?: DevolucionDto[];
};

function esRolDeDevoluciones(role: string | null | undefined): boolean {
  return puedeRegistrarDevolucion(role) || puedeAnularDevolucion(role);
}

function aDto(fila: FilaDevolucion, nombres: Map<string, string>): DevolucionDto {
  return {
    id: fila.id,
    amountMinor: fila.amountMinor,
    method: fila.method,
    reason: fila.reason,
    reference: fila.reference,
    paidAt: fila.paidAt.toISOString(),
    actorName: fila.actorUserId ? nombres.get(fila.actorUserId) ?? null : null,
    voidedAt: fila.voidedAt?.toISOString() ?? null,
    voidReason: fila.voidReason,
    voidedByName: fila.voidedByUserId ? nombres.get(fila.voidedByUserId) ?? null : null,
  };
}

async function nombresDeUsuarios(db: Lector, ids: Array<string | null | undefined>): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter((id): id is string => typeof id === "string" && id.length > 0))];
  if (unicos.length === 0) return new Map();
  const filas = await db.select({ id: schema.user.id, name: schema.user.name })
    .from(schema.user).where(inArray(schema.user.id, unicos));
  return new Map(filas.map((f) => [f.id, f.name] as const));
}

/**
 * Resúmenes y, solo si el rol es owner/admin, las filas completas (motivo,
 * referencia, actor, anulación) para detalle y listado. Para otros roles la
 * consulta ni siquiera selecciona las columnas sensibles.
 */
/**
 * Comprueba que la migración 0048 esté aplicada. La demo puede correr con el
 * checkout actualizado y una BD anterior: las lecturas de consumidores y la
 * guarda de abonos se omiten si la tabla falta en vez de romper el pedido.
 */
export async function tablaDeDevolucionesDisponible(db: Lector = getDb()): Promise<boolean> {
  const filas = await db.execute(sql`select to_regclass('public.order_refund') is not null as existe`);
  const fila = (filas as unknown as Array<{ existe?: boolean | string }>)[0];
  return fila?.existe === true || fila?.existe === "t";
}

export async function datosDeDevolucionDePedidos(input: {
  organizationId: string;
  pedidos: ReadonlyArray<{ id: string; status: string; pagadoMinor: number }>;
  role?: string | null;
  db?: Lector;
}): Promise<Map<string, DatosDeDevolucionDePedido> | null> {
  const { organizationId, pedidos, role } = input;
  const db = input.db ?? getDb();
  if (!(await tablaDeDevolucionesDisponible(db))) return null;
  const salida = new Map<string, DatosDeDevolucionDePedido>();
  if (pedidos.length === 0) return salida;
  const ids = [...new Set(pedidos.map((p) => p.id))];
  const verDetalle = esRolDeDevoluciones(role);

  if (!verDetalle) {
    const filas = await db.select({
      orderId: devolucion.orderId,
      amountMinor: devolucion.amountMinor,
      voidedAt: devolucion.voidedAt,
    }).from(devolucion)
      .where(scoped(devolucion.organizationId, organizationId, inArray(devolucion.orderId, ids)))
      .orderBy(desc(devolucion.paidAt), desc(devolucion.id));
    const porPedido = new Map<string, Array<{ amountMinor: number; voidedAt: Date | null }>>();
    for (const fila of filas) {
      const lista = porPedido.get(fila.orderId) ?? [];
      lista.push({ amountMinor: fila.amountMinor, voidedAt: fila.voidedAt });
      porPedido.set(fila.orderId, lista);
    }
    for (const p of pedidos) {
      const filasPedido = porPedido.get(p.id) ?? [];
      salida.set(p.id, {
        resumen: resumenDeDevolucion({
          estadoPedido: p.status,
          abonos: [{ amountMinor: p.pagadoMinor }],
          devoluciones: filasPedido,
        }),
      });
    }
    return salida;
  }

  const filas = await db.select().from(devolucion)
    .where(scoped(devolucion.organizationId, organizationId, inArray(devolucion.orderId, ids)))
    .orderBy(desc(devolucion.paidAt), desc(devolucion.id));
  const nombres = await nombresDeUsuarios(db, filas.flatMap((f) => [f.actorUserId, f.voidedByUserId]));
  const porPedido = new Map<string, FilaDevolucion[]>();
  for (const fila of filas) {
    const lista = porPedido.get(fila.orderId) ?? [];
    lista.push(fila);
    porPedido.set(fila.orderId, lista);
  }
  for (const p of pedidos) {
    const filasPedido = porPedido.get(p.id) ?? [];
    salida.set(p.id, {
      resumen: resumenDeDevolucion({
        estadoPedido: p.status,
        abonos: [{ amountMinor: p.pagadoMinor }],
        devoluciones: filasPedido,
      }),
      refunds: filasPedido.map((f) => aDto(f, nombres)),
    });
  }
  return salida;
}

export async function datosDeDevolucionDePedido(input: {
  organizationId: string;
  orderId: string;
  estadoPedido: string;
  abonadoMinor: number;
  role?: string | null;
  db?: Lector;
}): Promise<DatosDeDevolucionDePedido | null> {
  const mapa = await datosDeDevolucionDePedidos({
    organizationId: input.organizationId,
    pedidos: [{ id: input.orderId, status: input.estadoPedido, pagadoMinor: input.abonadoMinor }],
    role: input.role,
    db: input.db,
  });
  if (!mapa) return null;
  return mapa.get(input.orderId) ?? {
    resumen: resumenDeDevolucion({
      estadoPedido: input.estadoPedido,
      abonos: [{ amountMinor: input.abonadoMinor }],
      devoluciones: [],
    }),
  };
}

function bloquearPedido(tx: Transaccion, { organizationId, orderId }: { organizationId: string; orderId: string }) {
  return tx.select({
    status: pedido.status,
    totalMinor: pedido.totalMinor,
    createdAt: pedido.createdAt,
  }).from(pedido).where(scoped(pedido.organizationId, organizationId, eq(pedido.id, orderId)))
    .for("no key update");
}

async function registrarEvento(
  tx: Transaccion,
  input: { organizationId: string; orderId: string; actorUserId: string },
  kind: "devolucion_registrada" | "devolucion_anulada",
) {
  await tx.insert(schema.orderChangeEvent).values({
    id: newId("orderChangeEvent"),
    organizationId: input.organizationId,
    orderId: input.orderId,
    actorUserId: input.actorUserId,
    kind,
    occurredAt: sql`clock_timestamp()`,
  });
}

async function auditar(
  tx: Transaccion,
  input: { organizationId: string; orderId: string; actorUserId: string },
  accion: "devolucion.registrar" | "devolucion.anular",
) {
  await registrarAuditoria(tx, {
    organizationId: input.organizationId,
    actor: { tipo: "sesion", id: input.actorUserId },
    accion,
    resultado: "permitido",
    objetivoTipo: "pedido",
    objetivoId: input.orderId,
    antes: null,
    despues: null,
  });
}

async function dtoConNombres(db: Lector, fila: FilaDevolucion): Promise<DevolucionDto> {
  return aDto(fila, await nombresDeUsuarios(db, [fila.actorUserId, fila.voidedByUserId]));
}

export type ResultadoRegistrarDevolucion =
  | { ok: true; refund: DevolucionDto; created: boolean }
  | {
      ok: false;
      reason:
        | "forbidden"
        | "not_found"
        | "estado_sin_devolucion"
        | "devuelto"
        | "supera_por_devolver"
        | "importe_invalido"
        | "clave_reutilizada"
        | "fecha_invalida";
    };

export async function registrarDevolucion(input: {
  organizationId: string;
  orderId: string;
  actorUserId: string;
  role?: string | null;
  amountMinor: number;
  method: string;
  reason: string;
  reference?: string;
  paidAt?: Date;
  idempotencyKey?: string;
}): Promise<ResultadoRegistrarDevolucion> {
  if (!puedeRegistrarDevolucion(input.role)) return { ok: false, reason: "forbidden" } as const;
  const { organizationId, orderId, actorUserId, amountMinor, idempotencyKey } = input;
  const method = input.method.trim();
  const reason = input.reason.trim();
  const reference = input.reference?.trim() || null;
  if (!(await tablaDeDevolucionesDisponible())) return { ok: false, reason: "not_found" } as const;
  return getDb().transaction(async (tx) => {
    const [actual] = await bloquearPedido(tx, input);
    if (!actual) return { ok: false, reason: "not_found" } as const;

    if (idempotencyKey) {
      const [previa] = await tx.select().from(devolucion).where(scoped(
        devolucion.organizationId, organizationId,
        eq(devolucion.orderId, orderId),
        eq(devolucion.idempotencyKey, idempotencyKey),
      ));
      if (previa) {
        const comparacion = compararAltaDevolucion(
          { amountMinor: previa.amountMinor, method: previa.method, reason: previa.reason, reference: previa.reference },
          { amountMinor, method, reason, reference },
        );
        if (comparacion === "clave_reutilizada") return { ok: false, reason: "clave_reutilizada" } as const;
        return { ok: true, refund: await dtoConNombres(tx, previa), created: false } as const;
      }
    }

    const fecha = input.paidAt ?? new Date();
    const revision = revisarFechaDeDevolucion({
      paidAt: fecha,
      pedidoCreadoEn: actual.createdAt,
      ahora: new Date(),
    });
    if (!revision.ok) return { ok: false, reason: "fecha_invalida" } as const;

    const pagado = await totalAbonado(tx, organizationId, orderId);
    const activas = await tx.select({ amountMinor: devolucion.amountMinor }).from(devolucion).where(scoped(
      devolucion.organizationId, organizationId,
      eq(devolucion.orderId, orderId),
      isNull(devolucion.voidedAt),
    ));
    const guarda = validarAltaDevolucion({
      estadoPedido: actual.status,
      abonos: [{ amountMinor: pagado }],
      devoluciones: activas,
      amountMinor,
    });
    if (!guarda.ok) return { ok: false, reason: guarda.reason } as const;

    const [nueva] = await tx.insert(devolucion).values({
      id: newId("orderRefund"),
      organizationId,
      orderId,
      amountMinor,
      method,
      reference,
      reason,
      paidAt: fecha,
      actorUserId,
      idempotencyKey: idempotencyKey ?? null,
    }).returning();
    if (!nueva) throw new Error("No se insertó la devolución");
    await registrarEvento(tx, input, "devolucion_registrada");
    await auditar(tx, input, "devolucion.registrar");
    return { ok: true, refund: await dtoConNombres(tx, nueva), created: true } as const;
  }, { isolationLevel: "read committed" });
}

export type ResultadoAnularDevolucion =
  | { ok: true; refund: DevolucionDto; created: boolean }
  | { ok: false; reason: "forbidden" | "not_found" | "devolucion_anulada" | "clave_reutilizada" };

export async function anularDevolucion(input: {
  organizationId: string;
  orderId: string;
  refundId: string;
  actorUserId: string;
  role?: string | null;
  reason: string;
  idempotencyKey?: string;
}): Promise<ResultadoAnularDevolucion> {
  if (!puedeAnularDevolucion(input.role)) return { ok: false, reason: "forbidden" } as const;
  const { organizationId, orderId, refundId, actorUserId, idempotencyKey } = input;
  const reason = input.reason.trim();
  if (!(await tablaDeDevolucionesDisponible())) return { ok: false, reason: "not_found" } as const;
  return getDb().transaction(async (tx) => {
    if (!(await bloquearPedido(tx, input)).length) return { ok: false, reason: "not_found" } as const;
    const filtro = scoped(devolucion.organizationId, organizationId, eq(devolucion.orderId, orderId), eq(devolucion.id, refundId));
    const [actual] = await tx.select().from(devolucion).where(filtro);
    if (!actual) return { ok: false, reason: "not_found" } as const;

    const evaluacion = evaluarAnulacionDevolucion({
      devolucion: {
        voidedAt: actual.voidedAt,
        voidReason: actual.voidReason,
        voidIdempotencyKey: actual.voidIdempotencyKey,
      },
      motivo: reason,
      idempotencyKey: idempotencyKey ?? null,
    });
    if (evaluacion.accion === "rechazo") return { ok: false, reason: evaluacion.reason } as const;
    if (evaluacion.accion === "repetida") {
      return { ok: true, refund: await dtoConNombres(tx, actual), created: false } as const;
    }

    if (idempotencyKey) {
      const [otra] = await tx.select({ id: devolucion.id }).from(devolucion).where(scoped(
        devolucion.organizationId, organizationId,
        eq(devolucion.orderId, orderId),
        eq(devolucion.voidIdempotencyKey, idempotencyKey),
        sql`${devolucion.id} <> ${refundId}`,
      ));
      if (otra) return { ok: false, reason: "clave_reutilizada" } as const;
    }

    const [anulada] = await tx.update(devolucion).set({
      voidedAt: sql`clock_timestamp()`,
      voidedByUserId: actorUserId,
      voidReason: reason,
      voidIdempotencyKey: idempotencyKey ?? null,
    }).where(and(filtro, isNull(devolucion.voidedAt))).returning();
    if (!anulada) return { ok: false, reason: "devolucion_anulada" } as const;
    await registrarEvento(tx, input, "devolucion_anulada");
    await auditar(tx, input, "devolucion.anular");
    return { ok: true, refund: await dtoConNombres(tx, anulada), created: true } as const;
  }, { isolationLevel: "read committed" });
}
