import { conConstancia, type Constancia } from "@/server/actividad/constancia";
import { asc, eq, isNotNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { newId } from "@/lib/db/ids";
import { resumenDeCobro } from "@/lib/cobro";
import {
  avisoInternoDeCobro, modalidadDeCobroSchema, responsableCobroSchema,
  type AvisoInternoDeCobro, type ModalidadDeCobro,
} from "@/lib/modalidades-cobro";
import { pedidoConSaldo, sumaDeAbonos } from "./pagos";

/**
 * 111 — Persistencia de modalidades de cobro y aviso interno de crédito.
 * Todo pasa por `scoped()` con la organización de la sesión; la modalidad del
 * negocio solo se lee al crear un pedido y nunca se rellena en los existentes.
 */

const { businessSetting: ajustes, customerOrder: pedido, member } = schema;
type Transaccion = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Lector = ReturnType<typeof getDb> | Transaccion;

/** NULL = sin configurar; un valor dañado en la base también vuelve a NULL. */
export async function leerModalidadPredeterminada(
  organizationId: string,
  db: Lector = getDb(),
): Promise<ModalidadDeCobro | null> {
  const [fila] = await db.select({ modalidad: ajustes.defaultCollectionMode })
    .from(ajustes).where(scoped(ajustes.organizationId, organizationId)).limit(1);
  const leida = modalidadDeCobroSchema.safeParse(fila?.modalidad);
  return leida.success ? leida.data : null;
}

export async function guardarModalidadPredeterminada(
  organizationId: string,
  modalidad: ModalidadDeCobro,
  que?: Constancia
): Promise<ModalidadDeCobro> {
  const valor = modalidadDeCobroSchema.parse(modalidad);
  await conConstancia(que, async (tx) => {
    await tx.insert(ajustes).values({ organizationId, defaultCollectionMode: valor }).onConflictDoUpdate({
      target: ajustes.organizationId, set: { defaultCollectionMode: valor, updatedAt: new Date() },
      setWhere: scoped(ajustes.organizationId, organizationId),
    });
  });
  return valor;
}

export type ResultadoResponsableCobro =
  | { ok: true; orderId: string; responsableMiembroId: string | null; changed: boolean }
  | { ok: false; reason: "not_found" | "miembro_invalido" };

/**
 * Fija o quita el responsable del aviso interno. No se infiere de nadie:
 * vacío es vacío. El miembro debe existir en la misma organización.
 */
export async function fijarResponsableCobro(input: {
  organizationId: string;
  orderId: string;
  actorUserId: string;
  responsableMiembroId: string | null;
}): Promise<ResultadoResponsableCobro> {
  const parsed = responsableCobroSchema.safeParse({ responsableMiembroId: input.responsableMiembroId });
  if (!parsed.success) return { ok: false, reason: "miembro_invalido" };
  const { organizationId, orderId, actorUserId } = input;
  const responsableMiembroId = parsed.data.responsableMiembroId;
  return getDb().transaction(async (tx): Promise<ResultadoResponsableCobro> => {
    const [actual] = await tx.select({
      id: pedido.id, responsableMiembroId: pedido.collectionResponsibleMemberId,
    }).from(pedido).where(scoped(
      pedido.organizationId, organizationId, eq(pedido.id, orderId)
    )).limit(1).for("update");
    if (!actual) return { ok: false, reason: "not_found" };
    if (responsableMiembroId !== null) {
      const [miembro] = await tx.select({ id: member.id }).from(member).where(scoped(
        member.organizationId, organizationId, eq(member.id, responsableMiembroId)
      // 129 — Espera a un «Quitar del equipo» en curso: después ya no existe.
      )).limit(1).for("share");
      if (!miembro) return { ok: false, reason: "miembro_invalido" };
    }
    if (actual.responsableMiembroId === responsableMiembroId) {
      return { ok: true, orderId, responsableMiembroId, changed: false };
    }
    await tx.update(pedido).set({
      collectionResponsibleMemberId: responsableMiembroId, updatedAt: new Date(),
    }).where(scoped(pedido.organizationId, organizationId, eq(pedido.id, orderId)));
    // Solo quién y cuándo: ni el responsable ni importes.
    await tx.insert(schema.orderChangeEvent).values({
      id: newId("orderChangeEvent"), organizationId, orderId, kind: "responsable_cobro",
      actorUserId, occurredAt: sql`clock_timestamp()`,
    });
    return { ok: true, orderId, responsableMiembroId, changed: true };
  });
}

/**
 * Listado interno derivado (no crea cola ni emite por SSE): pedidos a crédito
 * con saldo, seguimiento vencido y responsable igual al miembro de la sesión.
 * Sin responsable válido —o si quien mira no es el responsable— no devuelve nada.
 */
export async function avisosInternosDeCobro(input: {
  organizationId: string;
  userId: string;
  hoy: string;
}): Promise<AvisoInternoDeCobro[]> {
  const { organizationId, userId, hoy } = input;
  const [miembro] = await getDb().select({ id: member.id }).from(member)
    .where(scoped(member.organizationId, organizationId, eq(member.userId, userId))).limit(1);
  if (!miembro) return [];
  const filas = await getDb().select({
    id: pedido.id,
    status: pedido.status,
    totalMinor: pedido.totalMinor,
    paymentFollowUpDate: pedido.paymentFollowUpDate,
    modalidad: pedido.collectionMode,
    responsableMiembroId: pedido.collectionResponsibleMemberId,
    pagadoMinor: sumaDeAbonos(organizationId, pedido.id),
  }).from(pedido).where(scoped(
    pedido.organizationId, organizationId,
    eq(pedido.collectionMode, "credito"),
    eq(pedido.collectionResponsibleMemberId, miembro.id),
    isNotNull(pedido.paymentFollowUpDate),
    sql`${pedido.paymentFollowUpDate} <= ${hoy}`,
    pedidoConSaldo(organizationId),
  )).orderBy(asc(pedido.paymentFollowUpDate), asc(pedido.createdAt), asc(pedido.id));
  const avisos: AvisoInternoDeCobro[] = [];
  for (const fila of filas) {
    const aviso = avisoInternoDeCobro({
      id: fila.id,
      status: fila.status,
      cobro: resumenDeCobro(fila.totalMinor, [{ amountMinor: fila.pagadoMinor }]),
      paymentFollowUpDate: fila.paymentFollowUpDate,
      modalidad: fila.modalidad,
      responsableMiembroId: fila.responsableMiembroId,
    }, { miembroId: miembro.id, puedeVerPedidoEnOrganizacion: true }, hoy);
    if (aviso) avisos.push(aviso);
  }
  return avisos;
}
