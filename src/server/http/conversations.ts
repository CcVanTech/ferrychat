import { apiError } from "@/lib/api";
import { estaEsperando, minutosDeEspera } from "@/lib/esperando";
import { leerParametrosConversaciones } from "@/lib/paginacion-bandeja";
import { conSesion } from "@/server/http/compartido";
import {
  listConversations,
  listConversationsPagina,
} from "@/server/inbox/queries";
import { withPins } from "@/server/inbox/pins";

/**
 * `?filter=esperando` (077): solo las que esperan a una persona, de la que más
 * lleva a la que menos, con los minutos de espera al momento de responder. Es
 * la misma regla que la pestaña «Esperando» de la Bandeja.
 *
 * 113 — Paginación por cursor y filtros de la Bandeja en servidor. Sin los
 * parámetros nuevos, la respuesta y el orden son los de siempre (la lista
 * completa, `filter=esperando` y `withPins`).
 */
export const GET = conSesion(async (session, req: Request) => {
  const url = new URL(req.url);
  const lectura = leerParametrosConversaciones(url);
  if (!lectura.ok) {
    return apiError(422, lectura.error.code, lectura.error.message);
  }
  const ahora = new Date();

  if (lectura.parametros.modo === "legado") {
    const sinceParam = url.searchParams.get("since");
    const since = sinceParam ? new Date(sinceParam) : undefined;
    const todas = await listConversations(
      session.organizationId,
      since && !Number.isNaN(since.getTime()) ? since : undefined,
      ahora
    );
    const conversations =
      lectura.parametros.filter !== "esperando"
        ? todas
        : todas
            .filter((c) => estaEsperando(c, ahora.getTime()))
            .sort((a, b) => Date.parse(a.espera!.desde) - Date.parse(b.espera!.desde))
            .map((c) => ({
              ...c,
              minutosEsperando: minutosDeEspera(c.espera!.desde, ahora.getTime()),
            }));
    // 070 — Los fijados son de una persona del equipo. La sesión de la API v1
    // (trae `capabilities`) no es una persona: su lista no los lleva.
    if ("capabilities" in session) return Response.json({ conversations });
    return Response.json({
      conversations: await withPins(conversations, session.organizationId, session.userId),
    });
  }

  // 070 — La API v1 no es una persona: sin fijados ni `pinnedAt`.
  const userId = "capabilities" in session ? null : session.userId;
  const pagina = await listConversationsPagina(
    session.organizationId,
    userId,
    lectura.parametros,
    ahora
  );
  const conversations =
    lectura.parametros.filter !== "esperando"
      ? pagina.conversations
      : pagina.conversations.map((c) => ({
          ...c,
          minutosEsperando: c.espera
            ? minutosDeEspera(c.espera.desde, ahora.getTime())
            : 0,
        }));
  return Response.json({
    ...(pagina.incluidas ? { incluidas: pagina.incluidas } : {}),
    ...(pagina.etapas ? { etapas: pagina.etapas } : {}),
    conversations,
    hayMas: pagina.hayMas,
    cursorSiguiente: pagina.cursorSiguiente,
  });
});
