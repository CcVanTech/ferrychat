import { eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { esRolBase } from "@/lib/permisos/membresia";
import { moduloAgenteActivado } from "@/server/agent/estado";
import { operacionDeRuta } from "@/lib/permisos/operaciones";
import { rolVigente } from "@/server/api-v1/acceso";
import { apiV1Enabled } from "@/server/api-v1/flag";
import { banderaAusente, permiteRutaV1 } from "@/server/permisos/guardas";
import { cargarPolitica, operacionesVigentes, recortarPorCredencial } from "@/server/permisos/politica";

/**
 * 137 — ¿Quien pidió esta acción todavía podría ejecutarla? Se pregunta antes
 * de enseñarle el detalle a nadie y antes de anotar su decisión: banderas,
 * credencial viva y permisos de HOY.
 */
export type Origen = {
  organizationId: string;
  userId: string;
  credencial: { tipo: "llave" | "oauth"; id: string };
  /** Informativo: la operación que se exige sale de `method` y `path`. */
  alcance: string;
  method: string;
  path: string;
  moduloIa: boolean;
};

/** Los alcances que la credencial conserva, o null si ya no sirve. */
async function alcancesDeCredencial(o: Origen): Promise<string[] | null> {
  const sinContrasenaTemporal =
    sql`not exists (select 1 from ${schema.user} where ${schema.user.id} = ${o.userId} and ${schema.user.mustChangePassword})`;
  if (o.credencial.tipo === "llave") {
    const t = schema.apiKey;
    const [f] = await getDb().select({ scopes: t.scopes }).from(t).where(scoped(
      t.organizationId, o.organizationId,
      eq(t.id, o.credencial.id), eq(t.createdByUserId, o.userId), isNull(t.revokedAt), sinContrasenaTemporal,
    )).limit(1);
    return f?.scopes ?? null;
  }
  const t = schema.oauthGrant;
  const [f] = await getDb().select({ scopes: t.scopes }).from(t).where(scoped(
    t.organizationId, o.organizationId,
    eq(t.id, o.credencial.id), eq(t.userId, o.userId), isNull(t.revokedAt), sinContrasenaTemporal,
  )).limit(1);
  return f?.scopes ?? null;
}

export async function sigueVigente(o: Origen): Promise<boolean> {
  if (!apiV1Enabled() || banderaAusente(o.path)) return false;
  if (o.moduloIa && !(await moduloAgenteActivado(o.organizationId))) return false;
  const scopes = await alcancesDeCredencial(o);
  const operacion = operacionDeRuta(o.path, o.method);
  if (!scopes || !operacion) return false;
  const efectivos = await cargarPolitica(o.organizationId, o.userId);
  const rol = efectivos ? efectivos.rolBase : await rolVigente(o.userId, o.organizationId);
  if (!rol || (efectivos && !esRolBase(rol))) return false;
  const operaciones = operacionesVigentes({ role: rol, efectivos }, scopes);
  return operaciones.includes(operacion) &&
    (!efectivos || permiteRutaV1({ efectivos: recortarPorCredencial(efectivos, operaciones) }, o.path, o.method));
}
