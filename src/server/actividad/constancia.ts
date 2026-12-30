import { getDb } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { registrarAuditoria, type ActorAuditoria, type EventoAuditoria } from "@/server/permisos/auditoria";

/**
 * 124 — Deja constancia de un cambio en la MISMA transacción que lo hace: si no
 * se puede anotar, no se aplica. Solo ids, importes, contadores y claves de
 * catálogo; nunca valores de configuración ni texto libre.
 */

export type Constancia = Omit<EventoAuditoria, "resultado">;

type Db = ReturnType<typeof getDb>;
export type Ejecutor = Parameters<Parameters<Db["transaction"]>[0]>[0];

export const anotar = (tx: Ejecutor, c: Constancia) => registrarAuditoria(tx, { ...c, resultado: "permitido" });

/** La pantalla actúa como la persona; la API y el MCP, como su llave o app. */
export function actorDe(session: Pick<SessionContext, "userId"> & { credencial?: { tipo: "llave" | "oauth"; id: string } }): ActorAuditoria {
  return session.credencial ?? { tipo: "sesion", id: session.userId };
}

export function constancia(
  session: SessionContext,
  accion: Constancia["accion"],
  extra: Partial<Omit<Constancia, "organizationId" | "actor" | "accion">> = {}
): Constancia {
  return { ...extra, organizationId: session.organizationId, actor: actorDe(session), accion };
}

/**
 * 143 — Quién escribe (una llave o app) y qué debe pasar en la MISMA
 * transacción. Sin opciones, el dominio escribe como siempre.
 */
export type Escritura = {
  actor?: ActorAuditoria;
  /** Antes de escribir: p. ej. comprobar lo que la persona aprobó. */
  antesDeEscribir?: (tx: Ejecutor) => Promise<void>;
  /** Después, con el id de lo escrito: idempotencia y constancia. */
  alEscribir?: (tx: Ejecutor, id: string) => Promise<void>;
};

/** Sin constancia (seed, tareas internas) la escritura va como siempre. */
export async function conConstancia<T>(
  que: Constancia | ((resultado: T) => Constancia | null) | undefined,
  fn: (db: Ejecutor) => Promise<T>
): Promise<T> {
  if (!que) return fn(getDb() as unknown as Ejecutor);
  return getDb().transaction(async (tx) => {
    const resultado = await fn(tx);
    const evento = typeof que === "function" ? que(resultado) : que;
    if (evento) await anotar(tx, evento);
    return resultado;
  });
}

/** Para los servicios que reciben al actor: sin él (seed, tareas internas) no se anota. */
export async function dejar(
  tx: Ejecutor, actor: ActorAuditoria | undefined, organizationId: string,
  accion: Constancia["accion"], objetivoTipo?: Constancia["objetivoTipo"], objetivoId?: string | null
) {
  if (actor) await anotar(tx, { organizationId, actor, accion, objetivoTipo, objetivoId });
}
