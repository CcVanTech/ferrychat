import { count, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { HORAS_REACTIVACION_NUEVAS } from "@/server/inbox/reactivacion";
import { registrarAuditoria } from "@/server/permisos/auditoria";
import { ACCION_APLICAR_POLITICA } from "@/server/permisos/politica";
import { organizacionUnica } from "./organizacion-instancia";
import { rolDeCompatibilidad } from "@/lib/permisos/membresia";
import { DEFAULT_WEEKLY_HOURS } from "@/server/agenda/settings";
import { isValidTimeZone } from "@/lib/time/slots";

/** Etapas sembradas del pipeline (US2). */
const SEED_STAGES: { name: string; kind: "open" | "won" | "lost" }[] = [
  { name: "Nuevo", kind: "open" },
  { name: "En conversación", kind: "open" },
  { name: "Interesado", kind: "open" },
  { name: "Cliente", kind: "won" },
  { name: "Perdido", kind: "lost" },
];

/**
 * Primer registro de la instancia: crea la organización, deja al usuario como
 * propietario y siembra pipeline + perfil del agente.
 *
 * Solo actúa si NO existe ninguna organización (las cuentas de equipo las crea
 * el propietario y reciben su membresía explícita). Un advisory lock evita que
 * dos registros simultáneos en instancia vacía creen dos organizaciones.
 *
 * Devuelve si esta cuenta quedó como propietaria.
 */
export async function onUserCreated(
  userId: string,
  userName: string,
  /** Zona del navegador de quien instala; si no es IANA válida se ignora. */
  zona?: string | null
): Promise<boolean> {
  const db = getDb();
  return db.transaction(async (tx) => {
    // Lock transaccional de "primer arranque" (clave arbitraria fija):
    // dos registros simultáneos en instancia vacía → solo uno crea la org.
    await tx.execute(sql`select pg_advisory_xact_lock(874201)`);
    const [orgs] = await tx
      .select({ n: count() })
      .from(schema.organization);
    if ((orgs?.n ?? 0) > 0) return false;

    const orgId = newId("organization");
    await tx.insert(schema.organization).values({
      id: orgId,
      name: userName ? `Negocio de ${userName}` : "Mi negocio",
      slug: "principal",
    });
    await tx.insert(schema.member).values({
      id: newId("member"),
      organizationId: orgId,
      userId,
      role: "owner",
    });
    // No hay accesos anteriores que preservar en una instalación nueva.
    await registrarAuditoria(tx, {
      organizationId: orgId, actor: { tipo: "sistema" }, accion: ACCION_APLICAR_POLITICA,
      resultado: "permitido", objetivoTipo: "organizacion", objetivoId: orgId,
    });
    await tx.insert(schema.pipelineStage).values(
      SEED_STAGES.map((s, i) => ({
        id: newId("stage"),
        organizationId: orgId,
        name: s.name,
        position: i,
        kind: s.kind,
      }))
    );
    await tx.insert(schema.agentProfile).values({
      id: newId("agentProfile"),
      organizationId: orgId,
      // 076: un negocio NUEVO nace con la IA que vuelve sola a las 24 h sin
      // respuesta del equipo; el de una instalación que actualiza, en «nunca».
      reactivateAfterHours: HORAS_REACTIVACION_NUEVAS,
    });
    // La zona del negocio vive con los ajustes de agenda, exista o no la agenda.
    if (zona && isValidTimeZone(zona)) {
      await tx.insert(schema.calendarSettings).values({
        id: newId("calendarSettings"),
        organizationId: orgId,
        weeklyHours: DEFAULT_WEEKLY_HOURS,
        timezone: zona,
      });
    }
    return true;
  });
}

/** Organización activa de un usuario (su primera membresía). */
export async function resolveActiveOrganizationId(
  userId: string
): Promise<string | null> {
  return (await resolveMembership(userId))?.organizationId ?? null;
}

export async function resolveMembership(
  userId: string
): Promise<{ organizationId: string; role: string } | null> {
  const rows = await getDb()
    .select({
      membresiaId: schema.member.id,
      organizacionId: schema.member.organizationId,
      rolBase: schema.member.role,
    })
    .from(schema.member)
    .where(eq(schema.member.userId, userId));
  const organizationId = organizacionUnica.deLaPersona(rows);
  if (!organizationId) return null;
  return { organizationId, role: rolDeCompatibilidad(rows, organizationId) ?? "" };
}
