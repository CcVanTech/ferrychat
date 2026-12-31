import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { canConfigure } from "@/lib/auth/roles";
import { definicionDe, permisoDeDelegacion, type Permiso } from "@/lib/permisos/catalogo";
import { definicionDeOperacion, expandirAlcances, type Operacion } from "@/lib/permisos/operaciones";
import { esRolBase } from "@/lib/permisos/membresia";
import { cargarEfectivosDeUsuario, type Efectivos } from "./efectivos";

type Lector = Pick<ReturnType<typeof getDb>, "select">;

export const ACCION_APLICAR_POLITICA = "autorizacion.politica_aplicada" as const;

/** La confirmación antigua era informativa. Solo esta marca explícita cambia todas las superficies. */
export async function politicaAplicada(organizationId: string, lector: Lector = getDb()): Promise<boolean> {
  const [marca] = await lector.select({ id: schema.authorizationAudit.id })
    .from(schema.authorizationAudit)
    .where(scoped(
      schema.authorizationAudit.organizationId, organizationId,
      eq(schema.authorizationAudit.action, ACCION_APLICAR_POLITICA),
      eq(schema.authorizationAudit.result, "permitido"),
    ))
    .limit(1);
  return Boolean(marca);
}

export type Autorizacion = { efectivos?: Efectivos | null };

/** null/ausente significa compatibilidad de una instalación que aún no aplicó la política. */
export function permite(
  actor: Autorizacion,
  permiso: Permiso,
  legado = true,
): boolean {
  return actor.efectivos ? actor.efectivos.permitidos.includes(permiso) : legado;
}

export function tienePerfil(actor: Autorizacion): boolean {
  const e = actor.efectivos;
  return !e || (
    e.rolBase !== null && esRolBase(e.rolBase) &&
    e.perfil !== "sin_asignar" &&
    e.perfil !== "desconocido" &&
    e.perfil !== "sin_membresia"
  );
}

/**
 * 143 — Lo que una credencial puede HOY: lo concedido ∩ los permisos de la
 * persona ∩ lo que puede delegar. `efectivos` va SIN credencial. Sin política
 * aplicada manda el rol: dueño y administrador todo; miembro solo lo que ya
 * podía antes (nada de configuración ni operaciones nuevas).
 */
export function operacionesVigentes(
  persona: Autorizacion & { role: string },
  alcances: readonly string[],
): Operacion[] {
  const { efectivos, role } = persona;
  return expandirAlcances(alcances).filter((op) => {
    const { requiere, paquete } = definicionDeOperacion(op);
    if (!efectivos) return canConfigure(role) || (paquete !== undefined && paquete !== "configure");
    return tienePerfil(persona) && efectivos.permitidos.includes(permisoDeDelegacion(op)) &&
      requiere.every((p) => efectivos.permitidos.includes(p as Permiso));
  });
}

/** La vista de la persona recortada a la credencial: lo que leen los handlers compartidos. */
export function recortarPorCredencial(efectivos: Efectivos, operaciones: readonly Operacion[]): Efectivos {
  const permitidos = efectivos.permitidos.filter((p) =>
    definicionDe(p).credencial?.some((op) => operaciones.includes(op)));
  return { ...efectivos, credencial: { alcances: [...operaciones] }, permitidos };
}

/** Una instantánea por petición; los cambios del perfil y de la membresía no se mezclan. */
export async function cargarPolitica(organizationId: string, userId: string): Promise<Efectivos | null> {
  return getDb().transaction(async (tx) => {
    if (!(await politicaAplicada(organizationId, tx))) return null;
    return cargarEfectivosDeUsuario({ organizationId, userId }, tx);
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}
