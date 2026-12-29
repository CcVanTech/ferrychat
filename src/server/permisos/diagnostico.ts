import { getDb, schema } from "@/lib/db";
import { diagnosticarAsignaciones, type Diagnostico } from "@/lib/permisos/membresia";

/**
 * 098 — Precondiciones para asignar perfiles. Solo lee y solo devuelve IDs
 * opacos; ninguna ruta lo llama. Mira todas las organizaciones a propósito:
 * encontrar más de una es la anomalía que busca.
 */
export async function diagnosticoDeMigracion(): Promise<Diagnostico> {
  const db = getDb();
  const organizaciones = await db.select({ id: schema.organization.id }).from(schema.organization);
  const membresias = await db
    .select({
      membresiaId: schema.member.id,
      organizacionId: schema.member.organizationId,
      usuarioId: schema.member.userId,
      rolBase: schema.member.role,
    })
    .from(schema.member);
  return diagnosticarAsignaciones(
    organizaciones.map((o) => o.id),
    membresias
  );
}
