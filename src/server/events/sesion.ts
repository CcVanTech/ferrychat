import { permite } from "@/server/permisos/politica";
import type { SessionContext } from "@/lib/auth/session";
import type { Permiso } from "@/lib/permisos/catalogo";
import { agendaEnabled } from "@/server/agenda/flag";
import { moduloAgenteActivado } from "@/server/agent/estado";
import type { SseEvent } from "./bus";

export const PERMISO_EVENTO = {
  "message.new": "conversaciones.ver",
  "message.status": "conversaciones.ver",
  "message.media": "conversaciones.ver",
  "message.updated": "conversaciones.ver",
  "conversation.updated": "conversaciones.ver",
  "conversation.deleted": "conversaciones.ver",
  "note.new": "conversaciones.ver",
  "note.deleted": "conversaciones.ver",
  "reaction.updated": "conversaciones.ver",
  "pipeline.updated": "ventas.operar",
  "booking.updated": "ventas.operar",
  "lab.run": "agente.configurar",
} as const satisfies Record<SseEvent["type"], Permiso>;

export async function permisosSse(sesion: SessionContext): Promise<ReadonlySet<Permiso>> {
  const permisos = new Set<Permiso>();
  if (permite(sesion, "conversaciones.ver")) permisos.add("conversaciones.ver");
  if (permite(sesion, "ventas.operar")) permisos.add("ventas.operar");
  if (agendaEnabled() && permite(sesion, "ventas.operar")) permisos.add("ventas.operar");
  if (permite(sesion, "agente.configurar") && await moduloAgenteActivado(sesion.organizationId)) {
    permisos.add("agente.configurar");
  }
  return permisos;
}
