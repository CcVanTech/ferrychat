import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { registrarAuditoria } from "@/server/permisos/auditoria";

/** 129 — Cada quien cambió la suya: se apaga la obligación y queda constancia. */
export async function anotarCambioDeContrasena(userId: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    await tx.update(schema.user).set({ mustChangePassword: false }).where(eq(schema.user.id, userId));
    const [propia] = await tx
      .select({ id: schema.member.id, organizationId: schema.member.organizationId })
      .from(schema.member)
      .where(eq(schema.member.userId, userId))
      .limit(1);
    if (!propia) return;
    await registrarAuditoria(tx, {
      organizationId: propia.organizationId,
      actor: { tipo: "sesion", id: userId },
      accion: "acceso.contrasena_cambiada",
      resultado: "permitido",
      objetivoTipo: "membresia",
      objetivoId: propia.id,
    });
  });
}
