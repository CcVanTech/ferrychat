import { getDb, schema } from "@/lib/db";
import { decryptSecret, SecretoIlegibleError } from "@/lib/crypto";

/**
 * ¿La `ENCRYPTION_KEY` actual abre lo que hay guardado? Se prueba una fila de
 * cada tabla con secretos (la instancia es de un solo negocio). Solo lee:
 * nunca borra ni reescribe nada.
 *
 * `null` = no se pudo comprobar (base caída, tablas sin migrar).
 */
export async function secretosLegibles(): Promise<boolean | null> {
  try {
    const muestras = await Promise.all(TABLAS.map(muestra));
    for (const secreto of muestras) if (secreto) decryptSecret(secreto);
    return true;
  } catch (err) {
    return err instanceof SecretoIlegibleError ? false : null;
  }
}

const TABLAS = [
  () => [schema.metaCredentials, "token"],
  () => [schema.aiCredentials, "token"],
  () => [schema.capiSettings, "token"],
  () => [schema.instagramCredentials, "token"],
  () => [schema.messengerCredentials, "token"],
  () => [schema.tiktokCredentials, "token"],
  () => [schema.zoomCredentials, "secret"],
  () => [schema.googleCredentials, "clientSecret"],
] as const;

async function muestra(tabla: (typeof TABLAS)[number]) {
  const [t, campo] = tabla();
  const columnas = t as unknown as Record<string, never>;
  const [fila] = await getDb()
    .select({
      cipher: columnas[`${campo}Cipher`]!,
      iv: columnas[`${campo}Iv`]!,
      tag: columnas[`${campo}Tag`]!,
    })
    .from(t as typeof schema.metaCredentials)
    .limit(1);
  return fila as { cipher: string; iv: string; tag: string } | undefined;
}
