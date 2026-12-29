import { conConstancia, type Constancia } from "@/server/actividad/constancia";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import {
  empresaSchema, impresionSchema, type AjustesDeEmpresa, type AjustesDeImpresion,
} from "@/lib/negocio-ajustes";

/**
 * 092 — Ajustes › Empresa e Impresión (jsonb de `business_setting`). Una fila
 * ausente, vacía o dañada devuelve los valores por defecto: nunca un 500.
 * Cada guardado toca SOLO su columna; las demás conservan lo que tengan.
 */

const { businessSetting: ajustes } = schema;
type Transaccion = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Lector = ReturnType<typeof getDb> | Transaccion;

export async function leerAjustesDeEmpresa(organizationId: string, db: Lector = getDb()): Promise<AjustesDeEmpresa> {
  const [fila] = await db.select({ company: ajustes.company }).from(ajustes).where(scoped(ajustes.organizationId, organizationId));
  const leido = empresaSchema.safeParse(fila?.company ?? {});
  return leido.success ? leido.data : empresaSchema.parse({});
}

export async function leerAjustesDeImpresion(organizationId: string, db: Lector = getDb()): Promise<AjustesDeImpresion> {
  const [fila] = await db.select({ printing: ajustes.printing }).from(ajustes).where(scoped(ajustes.organizationId, organizationId));
  const leido = impresionSchema.safeParse(fila?.printing ?? {});
  return leido.success ? leido.data : impresionSchema.parse({});
}

export async function guardarAjustesDeEmpresa(organizationId: string, company: AjustesDeEmpresa,
  que?: Constancia
) {
  await conConstancia(que, async (tx) => {
    await tx.insert(ajustes).values({ organizationId, company }).onConflictDoUpdate({
      target: ajustes.organizationId, set: { company, updatedAt: new Date() },
      setWhere: scoped(ajustes.organizationId, organizationId),
    });
  });
  return company;
}

export async function guardarAjustesDeImpresion(organizationId: string, printing: AjustesDeImpresion,
  que?: Constancia
) {
  await conConstancia(que, async (tx) => {
    await tx.insert(ajustes).values({ organizationId, printing }).onConflictDoUpdate({
      target: ajustes.organizationId, set: { printing, updatedAt: new Date() },
      setWhere: scoped(ajustes.organizationId, organizationId),
    });
  });
  return printing;
}
