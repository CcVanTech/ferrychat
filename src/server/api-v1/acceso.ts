import { eq } from "drizzle-orm";
import { canConfigure } from "@/lib/auth/roles";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { rolDeCompatibilidad } from "@/lib/permisos/membresia";
import { ALCANCES_COMERCIALES, esAlcanceComercial } from "@/lib/permisos/catalogo";
import { alcancesVigentes, type Autorizacion } from "@/server/permisos/politica";

/**
 * 069 — Qué puede hacer HOY la persona detrás de una llave o de una app
 * conectada por OAuth.
 *
 * En la raíz el acceso es la membresía: `owner` y `admin` configuran
 * (`canConfigure`), cualquier miembro lee y opera la Bandeja. Si a la persona
 * la sacan del equipo, su llave y sus apps dejan de servir sin que nadie tenga
 * que acordarse de revocarlas; si la bajan a miembro, dejan de configurar.
 */
export const CAPACIDADES = ["read", "operate", "configure", ...ALCANCES_COMERCIALES] as const;
export type Capacidad = (typeof CAPACIDADES)[number];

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

export function alcanceDePersona(persona: Autorizacion & { role: string }, alcance: string): boolean {
  return persona.efectivos
    ? alcancesVigentes(persona.efectivos).some((a) => a === alcance)
    : rolPuede(persona.role, alcance);
}

export function rolPuede(role: string, capacidad: string): boolean {
  if (capacidad === "configure") return canConfigure(role);
  // 137 — Sin política aplicada, cualquier miembro ya consulta pedidos,
  // inventario y promociones en la pantalla.
  return capacidad === "read" || capacidad === "operate" || esAlcanceComercial(capacidad);
}
