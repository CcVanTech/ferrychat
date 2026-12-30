import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import type { Ejecutor } from "@/server/actividad/constancia";
import type { Operacion } from "@/lib/permisos/operaciones";

/**
 * 143 — Crear por una llave o app exige `Idempotency-Key`: un reintento (de
 * red, o del modelo) devuelve lo ya creado en vez de duplicarlo. La marca se
 * escribe en la transacción del alta: o quedan las dos cosas o ninguna.
 */
export const claveIdempotenciaSchema = z.string().regex(/^[A-Za-z0-9_-]{8,100}$/);

class YaRegistrada extends Error {}

type Alta = { organizationId: string; credentialId: string; operacion: Operacion; clave: string; huella: string };

export const huellaDeAlta = (cuerpo: unknown) => createHash("sha256").update(JSON.stringify(cuerpo)).digest("hex");

/** ¿Esta credencial ya creó exactamente esto con esa clave? Repetirlo no escribe nada. */
export async function altaHecha(a: Omit<Alta, "huella"> & { cuerpo: unknown }): Promise<boolean> {
  const huella = huellaDeAlta(a.cuerpo);
  return (await previa({ ...a, huella }))?.huella === huella;
}

async function previa(a: Alta): Promise<{ resourceId: string; huella: string } | null> {
  const t = schema.apiIdempotency;
  const [fila] = await getDb().select({ resourceId: t.resourceId, huella: t.fingerprint }).from(t)
    .where(scoped(t.organizationId, a.organizationId,
      eq(t.credentialId, a.credentialId), eq(t.operation, a.operacion), eq(t.key, a.clave)))
    .limit(1);
  return fila ?? null;
}

/**
 * `crear` recibe lo que debe llamar dentro de su transacción con el id creado.
 * `repetir` arma la respuesta de algo ya creado.
 */
export async function conIdempotencia(input: {
  organizationId: string;
  credentialId: string;
  operacion: Operacion;
  req: Request;
  cuerpo: unknown;
  crear: (registrar: (tx: Ejecutor, id: string) => Promise<void>) => Promise<Response>;
  repetir: (id: string) => Promise<Response>;
}): Promise<Response> {
  const clave = claveIdempotenciaSchema.safeParse(input.req.headers.get("idempotency-key"));
  if (!clave.success) {
    return apiError(422, "idempotency_key_required", "Manda la cabecera Idempotency-Key (8 a 100 letras, números, _ o -)");
  }
  const alta: Alta = {
    organizationId: input.organizationId, credentialId: input.credentialId, operacion: input.operacion,
    clave: clave.data, huella: huellaDeAlta(input.cuerpo),
  };
  const yaHecha = async () => {
    const f = await previa(alta);
    if (!f) return null;
    return f.huella === alta.huella
      ? input.repetir(f.resourceId)
      : apiError(409, "idempotency_conflict", "Esa Idempotency-Key ya se usó con otros datos");
  };
  const antes = await yaHecha();
  if (antes) return antes;
  try {
    const res = await input.crear(async (tx, id) => {
      const fila = await tx.insert(schema.apiIdempotency).values({
        organizationId: alta.organizationId, credentialId: alta.credentialId, operation: alta.operacion,
        key: alta.clave, fingerprint: alta.huella, resourceId: id,
      }).onConflictDoNothing().returning({ id: schema.apiIdempotency.resourceId });
      if (!fila.length) throw new YaRegistrada();
    });
    // Un SKU o código «repetido» puede ser este mismo alta, ganada por otra petición.
    return res.status === 409 ? ((await yaHecha()) ?? res) : res;
  } catch (error) {
    if (!(error instanceof YaRegistrada)) throw error;
    const ganadora = await yaHecha();
    if (!ganadora) throw error;
    return ganadora;
  }
}
