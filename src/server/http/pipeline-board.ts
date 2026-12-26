import { conSesion } from "@/server/http/compartido";
import { apiError } from "@/lib/api";
import { leerParametrosTablero } from "@/lib/pipeline-tablero";
import { tableroCompleto, tableroPorPartes } from "@/server/pipeline/board";

/**
 * 120 — Tablero del Pipeline. Sin parámetros nuevos responde igual que antes;
 * con `partes=1` (y sus filtros/orden/cursor) entrega el tablero por partes.
 */
export const GET = conSesion(async (session, req: Request) => {
  const url = new URL(req.url);
  const leidos = leerParametrosTablero(url);
  if (!leidos.ok) {
    return apiError(422, leidos.error.code, leidos.error.message);
  }
  const parametros = leidos.parametros;
  if (parametros.modo === "completo") {
    return Response.json(await tableroCompleto(session.organizationId));
  }
  const res = await tableroPorPartes(session.organizationId, parametros);
  if (!res.ok) return apiError(res.status, res.code, res.message);
  return Response.json(res.body);
});
