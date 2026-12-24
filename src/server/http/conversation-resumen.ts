import { conSesion } from "@/server/http/compartido";
import { resumenConversaciones } from "@/server/inbox/resumen";

/**
 * 112 — `GET /api/conversations/resumen`: lo mínimo que el menú necesita para
 * sus insignias y para «Esperando», sin pedir la lista completa.
 */
export const GET = conSesion(async (session) => {
  return Response.json(await resumenConversaciones(session.organizationId));
});
