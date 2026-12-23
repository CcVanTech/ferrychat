import { randomUUID } from "node:crypto";
import { count, desc, eq, gte, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { definicionDe, esPermiso } from "@/lib/permisos/catalogo";
import {
  ErrorAuditoria,
  LIMITE_DENEGACIONES_POR_MINUTO,
  esAccionAuditoria,
  esIdOpaco,
  esResultadoAuditoria,
  esTipoActorAuditoria,
  esTipoObjetivoAuditoria,
  sanearDetalle,
  type AccionAuditoria,
  type DetalleAuditoria,
  type ResultadoAuditoria,
  type TipoActorAuditoria,
  type TipoObjetivoAuditoria,
} from "@/lib/permisos/auditoria";
import type { Transaccion } from "./acceso";

/**
 * 098 — Escritura y consulta de `authorization_audit`. Solo inserción; la
 * escritura ocurre en la MISMA transacción que el cambio (si no se puede
 * auditar, el cambio no se aplica). Solo se guardan IDs opacos y claves de
 * catálogo cerrado.
 */

export type ActorAuditoria = { tipo: TipoActorAuditoria; id?: string | null };

export type EventoAuditoria = {
  organizationId: string;
  actor: ActorAuditoria;
  accion: AccionAuditoria;
  permiso?: string | null;
  resultado: ResultadoAuditoria;
  objetivoTipo?: TipoObjetivoAuditoria | null;
  objetivoId?: string | null;
  antes?: DetalleAuditoria | null;
  despues?: DetalleAuditoria | null;
};

const idAuditoria = () => `aud_${randomUUID().replace(/-/g, "").slice(0, 20)}`;

function opaco(valor: string | null | undefined): string | null {
  if (valor === null || valor === undefined) return null;
  if (!esIdOpaco(valor)) throw new ErrorAuditoria("valor_no_permitido");
  return valor;
}

export async function registrarAuditoria(tx: Transaccion, evento: EventoAuditoria): Promise<void> {
  if (!esAccionAuditoria(evento.accion)) throw new ErrorAuditoria("valor_no_permitido");
  if (!esTipoActorAuditoria(evento.actor.tipo)) throw new ErrorAuditoria("valor_no_permitido");
  if (!esResultadoAuditoria(evento.resultado)) throw new ErrorAuditoria("valor_no_permitido");
  if (evento.permiso !== null && evento.permiso !== undefined && !esPermiso(evento.permiso)) {
    throw new ErrorAuditoria("valor_no_permitido");
  }
  if (evento.objetivoTipo && !esTipoObjetivoAuditoria(evento.objetivoTipo)) throw new ErrorAuditoria("valor_no_permitido");
  const actorId = opaco(evento.actor.id);
  const objetivoId = opaco(evento.objetivoId);
  const antes = sanearDetalle(evento.antes ?? null);
  const despues = sanearDetalle(evento.despues ?? null);

  await tx.insert(schema.authorizationAudit).values({
    id: idAuditoria(),
    organizationId: evento.organizationId,
    actorType: evento.actor.tipo,
    actorId,
    action: evento.accion,
    permissionKey: evento.permiso ?? null,
    result: evento.resultado,
    targetType: evento.objetivoTipo ?? null,
    targetId: objetivoId,
    before: antes ?? null,
    after: despues ?? null,
  });
}

/**
 * Denegación de un permiso protegido: máximo
 * `LIMITE_DENEGACIONES_POR_MINUTO` por actor y permiso en la organización.
 * No debe tumbar la respuesta 403 si la auditoría falla.
 */
export async function registrarDenegacion(input: {
  organizationId: string;
  actorId: string;
  permiso: string;
}): Promise<boolean> {
  if (!esPermiso(input.permiso) || !definicionDe(input.permiso).protegido) return false;
  if (!esIdOpaco(input.actorId)) return false;
  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`denegacion:${input.organizationId}:${input.actorId}:${input.permiso}`}, 0))`
    );
    const desde = new Date(Date.now() - 60_000);
    const [fila] = await tx
      .select({ n: count() })
      .from(schema.authorizationAudit)
      .where(
        scoped(
          schema.authorizationAudit.organizationId,
          input.organizationId,
          eq(schema.authorizationAudit.action, "autorizacion.denegada"),
          eq(schema.authorizationAudit.result, "denegado"),
          eq(schema.authorizationAudit.actorType, "sesion"),
          eq(schema.authorizationAudit.actorId, input.actorId),
          eq(schema.authorizationAudit.permissionKey, input.permiso),
          gte(schema.authorizationAudit.createdAt, desde)
        )
      );
    if (Number(fila?.n ?? 0) >= LIMITE_DENEGACIONES_POR_MINUTO) return false;
    await registrarAuditoria(tx, {
      organizationId: input.organizationId,
      actor: { tipo: "sesion", id: input.actorId },
      accion: "autorizacion.denegada",
      permiso: input.permiso,
      resultado: "denegado",
    });
    return true;
  });
}

export type FilaAuditoria = {
  id: string;
  createdAt: string;
  actorTipo: TipoActorAuditoria;
  actorId: string | null;
  accion: string;
  permiso: string | null;
  resultado: ResultadoAuditoria;
  objetivoTipo: string | null;
  objetivoId: string | null;
  antes: DetalleAuditoria | null;
  despues: DetalleAuditoria | null;
};

/** Consulta paginada, filtrada por organización. Quien llama ya exigió `auditoria.ver`. */
export async function consultarAuditoria(
  organizationId: string,
  opciones: { limite: number; pagina: number }
): Promise<{ eventos: FilaAuditoria[]; pagina: number; limite: number; hayMas: boolean }> {
  const exceso = await getDb()
    .select({
      id: schema.authorizationAudit.id,
      createdAt: schema.authorizationAudit.createdAt,
      actorType: schema.authorizationAudit.actorType,
      actorId: schema.authorizationAudit.actorId,
      action: schema.authorizationAudit.action,
      permissionKey: schema.authorizationAudit.permissionKey,
      result: schema.authorizationAudit.result,
      targetType: schema.authorizationAudit.targetType,
      targetId: schema.authorizationAudit.targetId,
      before: schema.authorizationAudit.before,
      after: schema.authorizationAudit.after,
    })
    .from(schema.authorizationAudit)
    .where(scoped(schema.authorizationAudit.organizationId, organizationId))
    .orderBy(desc(schema.authorizationAudit.createdAt), desc(schema.authorizationAudit.id))
    .limit(opciones.limite + 1)
    .offset((opciones.pagina - 1) * opciones.limite);
  const hayMas = exceso.length > opciones.limite;
  const filas = hayMas ? exceso.slice(0, opciones.limite) : exceso;
  return {
    eventos: filas.map((f) => ({
      id: f.id,
      createdAt: f.createdAt.toISOString(),
      actorTipo: f.actorType,
      actorId: f.actorId,
      accion: f.action,
      permiso: f.permissionKey,
      resultado: f.result,
      objetivoTipo: f.targetType,
      objetivoId: f.targetId,
      antes: (f.before as DetalleAuditoria | null) ?? null,
      despues: (f.after as DetalleAuditoria | null) ?? null,
    })),
    pagina: opciones.pagina,
    limite: opciones.limite,
    hayMas,
  };
}
