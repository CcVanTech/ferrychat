import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  bloquearGestion,
  exigirPropietario,
  exigirPropietarioVigente,
  type ActorSesion,
  type Transaccion,
} from "./acceso";
import { registrarDenegacion } from "./auditoria";
import { ErrorPermisos } from "./errores";

/**
 * 098 — Toda operación de gestión corre en una transacción con el bloqueo de
 * permisos tomado, exigiendo Propietario antes de leer o escribir. Si la
 * excepción es una denegación de permiso protegido, se registra fuera de la
 * transacción ya revertida (con límite por actor y minuto).
 */
export async function conGestion<T>(
  actor: ActorSesion,
  permiso: "equipo.perfiles" | "auditoria.ver",
  fn: (tx: Transaccion, propietario: { miembroId: string; userId: string; organizationId: string }) => Promise<T>,
  { candadoMs }: { candadoMs?: number } = {}
): Promise<T> {
  try {
    return await getDb().transaction(async (tx) => {
      // `set local` no admite parámetros: se fija con `set_config`, solo en esta transacción.
      if (candadoMs) await tx.execute(sql`select set_config('lock_timeout', ${`${candadoMs}ms`}, true)`);
      await bloquearGestion(tx);
      const propietario = await exigirPropietario(tx, actor, permiso);
      await exigirPropietarioVigente(tx, actor.organizationId);
      return fn(tx, propietario);
    });
  } catch (err) {
    if (err instanceof ErrorPermisos && err.permisoDenegado) {
      await registrarDenegacion({
        organizationId: actor.organizationId,
        actorId: actor.userId,
        permiso: err.permisoDenegado,
      }).catch(() => false);
    }
    throw err;
  }
}

export type { Transaccion };
