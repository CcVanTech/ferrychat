import { createHash, timingSafeEqual } from "node:crypto";
import { count } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

/**
 * Registro público cerrado tras la primera organización (FR-060), salvo la
 * variable de escape ALLOW_SIGNUP=true. Las cuentas de equipo las crea el
 * propietario (bypass interno del gate).
 */
export async function isPublicSignupAllowed(): Promise<boolean> {
  if (process.env.ALLOW_SIGNUP === "true") return true;
  const db = getDb();
  const rows = await db.select({ n: count() }).from(schema.organization);
  return (rows[0]?.n ?? 0) === 0;
}

/** Cabecera con la que la pantalla de registro manda el código de instalación. */
export const CABECERA_CODIGO = "x-codigo-instalacion";

/**
 * Código que hay que escribir para quedar como propietario de una instancia
 * vacía. `null` = no se pide (sin `CODIGO_INSTALACION` o ya hay organización).
 */
export async function codigoDeInstalacionExigido(): Promise<string | null> {
  const codigo = process.env.CODIGO_INSTALACION?.trim();
  if (!codigo) return null;
  return (await hayOrganizacion()) ? null : codigo;
}

export async function hayOrganizacion(): Promise<boolean> {
  const rows = await getDb().select({ n: count() }).from(schema.organization);
  return (rows[0]?.n ?? 0) > 0;
}

/** Comparación en tiempo constante (sobre huellas: tampoco revela el largo). */
export function codigoCoincide(dado: string, esperado: string): boolean {
  const huella = (v: string) => createHash("sha256").update(v.trim(), "utf8").digest();
  return timingSafeEqual(huella(dado), huella(esperado));
}
