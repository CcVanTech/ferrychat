import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { rolDeCompatibilidad } from "@/lib/permisos/membresia";
import { operacionesVigentes, type Autorizacion } from "@/server/permisos/politica";

/**
 * 069 — Qué puede hacer HOY la persona detrás de una llave o de una app
 * conectada por OAuth. Si la sacan del equipo, su llave y sus apps dejan de
 * servir sin que nadie tenga que acordarse de revocarlas.
 */

/** 129 — Cuenta con contraseña temporal pendiente de cambiar. */
export async function debeCambiarContrasena(userId: string): Promise<boolean> {
  const [fila] = await getDb()
    .select({ debe: schema.user.mustChangePassword })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);
  return fila?.debe === true;
}

/** El rol vigente de la persona en la organización, o null si ya no es del equipo. */
export async function rolVigente(userId: string, organizationId: string): Promise<string | null> {
  const filas = await getDb()
    .select({ membresiaId: schema.member.id, organizacionId: schema.member.organizationId, rolBase: schema.member.role })
    .from(schema.member)
    .where(scoped(schema.member.organizationId, organizationId, eq(schema.member.userId, userId)));
  return rolDeCompatibilidad(filas, organizationId);
}

/** ¿Puede HOY delegar algo de este alcance (paquete u operación)? */
export function alcanceDePersona(persona: Autorizacion & { role: string }, alcance: string): boolean {
  return operacionesVigentes(persona, [alcance]).length > 0;
}
