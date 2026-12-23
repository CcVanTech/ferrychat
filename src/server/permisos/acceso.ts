import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { resolverMembresia } from "@/lib/permisos/membresia";
import { ErrorPermisos } from "./errores";

/**
 * 098 — Puerta de la gestión de perfiles, excepciones y auditoría. La
 * organización llega explícita desde la sesión del servidor (nunca de un
 * parámetro del cliente); todo se consulta con `scoped()`. Los roles base
 * ilegibles no gestionan nada (D-4) y el propietario nunca se edita por aquí.
 */

export type ActorSesion = { organizationId: string; userId: string };
export type Transaccion = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** Serializa las mutaciones de permisos (y la migración) de la instancia. */
export async function bloquearGestion(tx: Transaccion): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('permisos:gestion', 0))`);
}

export async function exigirPropietario(
  tx: Transaccion,
  actor: ActorSesion,
  permiso: "equipo.perfiles" | "auditoria.ver"
): Promise<{ miembroId: string; userId: string; organizationId: string }> {
  const filas = await tx
    .select({ id: schema.member.id, organizationId: schema.member.organizationId, userId: schema.member.userId, role: schema.member.role })
    .from(schema.member)
    .where(scoped(schema.member.organizationId, actor.organizationId, eq(schema.member.userId, actor.userId)));

  const vigente = resolverMembresia(
    filas.map((f) => ({ membresiaId: f.id, organizacionId: f.organizationId, rolBase: f.role })),
    actor.organizationId
  );
  if (!vigente || vigente.rolBase !== "owner") {
    throw new ErrorPermisos(
      403,
      "forbidden",
      "Solo el propietario puede gestionar perfiles, excepciones y auditoría",
      permiso
    );
  }
  const propia = filas.find((f) => f.id === vigente.membresiaId)!;
  return { miembroId: propia.id, userId: propia.userId, organizationId: propia.organizationId };
}

/**
 * Nunca queda la organización sin un propietario válido. Toma el bloqueo de
 * las filas `owner` dentro de la misma transacción del cambio; si no hay
 * ninguna, aborta antes de tocar nada.
 */
export async function exigirPropietarioVigente(tx: Transaccion, organizationId: string): Promise<void> {
  const propietarios = await tx
    .select({ id: schema.member.id })
    .from(schema.member)
    .where(scoped(schema.member.organizationId, organizationId, eq(schema.member.role, "owner")))
    .for("update");
  if (propietarios.length === 0) {
    throw new ErrorPermisos(409, "sin_propietario", "El negocio no tiene un propietario válido; revisa antes de continuar");
  }
}

export async function cargarMiembro(
  tx: Transaccion,
  organizationId: string,
  memberId: string
): Promise<{ id: string; userId: string; role: string; organizationId: string }> {
  const [fila] = await tx
    .select({
      id: schema.member.id,
      userId: schema.member.userId,
      role: schema.member.role,
      organizationId: schema.member.organizationId,
    })
    .from(schema.member)
    .where(scoped(schema.member.organizationId, organizationId, eq(schema.member.id, memberId)))
    .limit(1);
  if (!fila) throw new ErrorPermisos(404, "not_found", "Miembro no encontrado");
  return fila;
}

/** Protege al propietario y deja D-4 como bloqueo manual, no como ascenso. */
export function comprobarMiembroEditable(
  objetivo: { userId: string; role: string },
  actor: ActorSesion
): void {
  if (objetivo.role === "owner") {
    throw new ErrorPermisos(
      409,
      "owner_protegido",
      "El propietario no se edita desde perfiles: su acceso lo da el rol propietario"
    );
  }
  if (objetivo.role !== "admin" && objetivo.role !== "member") {
    throw new ErrorPermisos(
      409,
      "rol_ilegible",
      "Este miembro tiene un rol no legible; requiere revisión manual antes de asignar perfil"
    );
  }
  if (objetivo.userId === actor.userId) {
    throw new ErrorPermisos(409, "auto_cambio", "Nadie puede cambiar su propio perfil ni sus excepciones");
  }
}
