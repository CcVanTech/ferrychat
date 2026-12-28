import { randomInt } from "node:crypto";
import { cifrarContrasena } from "@/lib/auth/cifrar-contrasena";
import { conTurnoDeContrasena, LIMITES_DE_TURNO, TURNO_OCUPADO, TurnoOcupado } from "@/lib/auth/turno-de-contrasena";
import { and, count, eq, inArray, ne, sql } from "drizzle-orm";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { pedidoConSaldo } from "@/server/orders/pagos";
import { cargarMiembro, type ActorSesion, type Transaccion } from "./acceso";
import { registrarAuditoria } from "./auditoria";
import { cortarAccesos } from "./cortar-accesos";
import { ErrorPermisos } from "./errores";
import { conGestion } from "./transaccion";

/**
 * 129 — «Quitar del equipo» y «Restablecer contraseña». Solo Propietario, nunca
 * sobre sí mismo ni sobre otro Propietario. Quitar no borra la fila de `user`:
 * el historial sigue mostrando su nombre.
 */

const { member, user, account, customerOrder: pedido, removedMember } = schema;

/** La persona sobre la que se actúa, con todas sus membresías bloqueadas. */
async function objetivoBloqueado(tx: Transaccion, actor: ActorSesion, memberId: string) {
  const org = actor.organizationId;
  const objetivo = await cargarMiembro(tx, org, memberId);
  if (objetivo.userId === actor.userId) {
    throw new ErrorPermisos(409, "auto_cambio", "No puedes hacer esto con tu propia cuenta");
  }
  const filas = await tx
    .select({ id: member.id, role: member.role })
    .from(member)
    .where(scoped(member.organizationId, org, eq(member.userId, objetivo.userId)))
    .for("update");
  if (filas.some((f) => f.role.includes("owner"))) {
    throw new ErrorPermisos(409, "owner_protegido", "No se puede hacer esto con otro propietario");
  }
  return { userId: objetivo.userId, miembros: filas.map((f) => f.id) };
}

/** Postgres admite 65 535 parámetros por sentencia; cada evento gasta cinco. */
const EVENTOS_POR_INSERCION = 5_000;

const cobrosDe = (organizationId: string, miembros: string[]) =>
  scoped(pedido.organizationId, organizationId,
    inArray(pedido.collectionResponsibleMemberId, miembros), pedidoConSaldo(organizationId));

async function contarCobros(tx: Transaccion, organizationId: string, miembros: string[]): Promise<number> {
  const [fila] = await tx.select({ n: count() }).from(pedido).where(cobrosDe(organizationId, miembros));
  return Number(fila?.n ?? 0);
}

/** Lo que el diálogo necesita antes de quitar a alguien. */
export async function cobrosPendientesDe(actor: ActorSesion, memberId: string) {
  return conGestion(actor, "equipo.perfiles", async (tx) => {
    const { miembros } = await objetivoBloqueado(tx, actor, memberId);
    return { cobrosPendientes: await contarCobros(tx, actor.organizationId, miembros) };
  });
}

export async function quitarDelEquipo(
  actor: ActorSesion,
  memberId: string,
  { cobrosVistos, nuevoResponsableId }: { cobrosVistos: number; nuevoResponsableId: string | null }
): Promise<{ cobrosTraspasados: number }> {
  return conGestion(actor, "equipo.perfiles", async (tx) => {
    const org = actor.organizationId;
    // Bloqueadas las membresías, nadie puede asignarle un cobro más hasta que esto termine.
    const { userId, miembros } = await objetivoBloqueado(tx, actor, memberId);
    const pendientes = await contarCobros(tx, org, miembros);
    if (pendientes !== cobrosVistos || (pendientes > 0 && !nuevoResponsableId)) {
      throw new ErrorPermisos(
        409,
        "cobros_pendientes",
        "Revisa los cobros pendientes y elige a quién pasan",
        undefined,
        { cobrosPendientes: pendientes }
      );
    }
    if (pendientes > 0) {
      const [nuevo] = await tx
        .select({ id: member.id })
        .from(member)
        .where(scoped(member.organizationId, org, eq(member.id, nuevoResponsableId!), ne(member.userId, userId)))
        .for("share");
      if (!nuevo) throw new ErrorPermisos(422, "responsable_invalido", "Elige a otra persona del equipo");
      // También los saldados: si se anula un abono, la deuda vuelve a tener responsable.
      const traspasados = await tx
        .update(pedido)
        .set({ collectionResponsibleMemberId: nuevo.id, updatedAt: new Date() })
        .where(scoped(pedido.organizationId, org,
          inArray(pedido.collectionResponsibleMemberId, miembros), ne(pedido.status, "cancelado")))
        .returning({ id: pedido.id });
      for (let i = 0; i < traspasados.length; i += EVENTOS_POR_INSERCION) {
        await tx.insert(schema.orderChangeEvent).values(traspasados.slice(i, i + EVENTOS_POR_INSERCION).map(({ id }) => ({
          id: newId("orderChangeEvent"), organizationId: org, orderId: id, kind: "responsable_cobro" as const,
          actorUserId: actor.userId, occurredAt: sql`clock_timestamp()`,
        })));
      }
    }

    await cortarAccesos(tx, org, userId);
    // Perfil y excepciones caen con la membresía.
    await tx.delete(member).where(scoped(member.organizationId, org, eq(member.userId, userId)));
    await tx.insert(removedMember).values(miembros.map((id) => ({ memberId: id, organizationId: org, userId })));
    // Sin credencial no hay forma de entrar; la cuenta (y su nombre) se quedan.
    await tx.delete(account).where(and(
      eq(account.userId, userId),
      sql`not exists (select 1 from ${member} where ${member.userId} = ${userId})`,
    ));
    await tx.update(user).set({ mustChangePassword: false }).where(eq(user.id, userId));
    await registrarAuditoria(tx, {
      organizationId: org,
      actor: { tipo: "sesion", id: actor.userId },
      accion: "acceso.persona_retirada",
      resultado: "permitido",
      objetivoTipo: "membresia",
      objetivoId: memberId,
      despues: { cantidad: pendientes },
    });
    return { cobrosTraspasados: pendientes };
  });
}

/** Sin caracteres que se confundan al dictarla (l/1, O/0). */
const ALFABETO = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function contrasenaTemporal(largo = 16): string {
  return Array.from({ length: largo }, () => ALFABETO[randomInt(ALFABETO.length)]).join("");
}

/** Devuelve la contraseña temporal: es la única vez que existe en claro. */
export async function restablecerContrasenaDePersona(
  actor: ActorSesion,
  memberId: string
): Promise<{ contrasena: string }> {
  const contrasena = contrasenaTemporal();
  const password = await cifrarContrasena(contrasena);
  try {
    return await conTurnoDeContrasena(() => conGestion(actor, "equipo.perfiles", async (tx) => {
      const { userId } = await objetivoBloqueado(tx, actor, memberId);
      const cambiadas = await tx
        .update(account)
        .set({ password, updatedAt: new Date() })
        .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
        .returning({ id: account.id });
      if (cambiadas.length === 0) {
        throw new ErrorPermisos(409, "sin_credencial", "Esta persona no entra con contraseña");
      }
      await tx.update(user).set({ mustChangePassword: true, updatedAt: new Date() }).where(eq(user.id, userId));
      await tx.delete(schema.session).where(eq(schema.session.userId, userId));
      await registrarAuditoria(tx, {
        organizationId: actor.organizationId,
        actor: { tipo: "sesion", id: actor.userId },
        accion: "acceso.contrasena_restablecida",
        resultado: "permitido",
        objetivoTipo: "membresia",
        objetivoId: memberId,
      });
      return { contrasena };
    }, { candadoMs: LIMITES_DE_TURNO.candadoMs }));
  } catch (err) {
    // 55P03: la base no soltó un candado a tiempo. Drizzle lo envuelve en `cause`.
    const { code, cause } = err as { code?: string; cause?: { code?: string } };
    if (err instanceof TurnoOcupado || code === "55P03" || cause?.code === "55P03") {
      throw new ErrorPermisos(503, "ocupado", TURNO_OCUPADO);
    }
    throw err;
  }
}
