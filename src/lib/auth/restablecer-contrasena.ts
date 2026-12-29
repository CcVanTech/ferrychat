import { hashPassword } from "better-auth/crypto";
import { and, eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "@/lib/db/schema";

/**
 * Cambia la contraseña de una cuenta y cierra todas sus sesiones. Solo lo usa
 * el operador desde la terminal del servidor: no hay ruta HTTP.
 * `false` si no existe una cuenta con contraseña para ese correo.
 */
export async function restablecerContrasena(
  db: PgDatabase<PgQueryResultHKT, typeof schema>,
  correo: string,
  contrasena: string
): Promise<boolean> {
  if (contrasena.length < 8) throw new Error("La contraseña debe tener al menos 8 caracteres.");
  const password = await hashPassword(contrasena);
  return db.transaction(async (tx) => {
    const [usuario] = await tx
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(sql`lower(${schema.user.email}) = lower(${correo.trim()})`)
      .limit(1);
    if (!usuario) return false;
    const cambiadas = await tx
      .update(schema.account)
      .set({ password, updatedAt: new Date() })
      .where(and(eq(schema.account.userId, usuario.id), eq(schema.account.providerId, "credential")))
      .returning({ id: schema.account.id });
    if (cambiadas.length === 0) return false;
    await tx.update(schema.user).set({ mustChangePassword: false }).where(eq(schema.user.id, usuario.id));
    await tx.delete(schema.session).where(eq(schema.session.userId, usuario.id));
    return true;
  });
}
