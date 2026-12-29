import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { ALCANCES_CREDENCIAL, definicionDe, type AlcanceCredencial, type Permiso } from "@/lib/permisos/catalogo";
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

export function esAlcance(v: string): v is AlcanceCredencial {
  return (ALCANCES_CREDENCIAL as readonly string[]).includes(v);
}

export function alcancesVigentes(e: Efectivos): AlcanceCredencial[] {
  return ALCANCES_CREDENCIAL.filter((a) => e.permitidos.some((p) => definicionDe(p).credencial?.includes(a)));
}

/** Una instantánea por petición; los cambios del perfil y de la membresía no se mezclan. */
export async function cargarPolitica(
  organizationId: string,
  userId: string,
  alcances?: readonly string[],
): Promise<Efectivos | null> {
  return getDb().transaction(async (tx) => {
    if (!(await politicaAplicada(organizationId, tx))) return null;
    return cargarEfectivosDeUsuario({
      organizationId, userId,
      credencial: alcances && { alcances: [...new Set(alcances.filter(esAlcance))] },
    }, tx);
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}
