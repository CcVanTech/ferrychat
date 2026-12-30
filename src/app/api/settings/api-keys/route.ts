import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { withApiSettingsAuth } from "@/server/api-v1/ajustes";
import { alcanceDePersona } from "@/server/api-v1/acceso";
import { CANALES } from "@/lib/permisos/catalogo";
import { expandirAlcances, gruposDeOperaciones, IDS_DE_OPERACION } from "@/lib/permisos/operaciones";
import { alcancesConcedibles, operacionesOfrecibles } from "@/server/permisos/ofrecibles";
import {
  API_SCOPES,
  crearLlave,
  listarLlaves,
  MAX_LLAVES,
  normalizarScopes,
} from "@/server/api-v1/llaves";

export const dynamic = "force-dynamic";

/**
 * Ajustes → API: las llaves de la API pública v1 de esta organización.
 * Solo existe con `API_V1=on`; si no, es un 404, igual que si la ruta no
 * existiera.
 */

export const GET = withApiSettingsAuth(async (session) => {
  const ofrecibles = await operacionesOfrecibles(session.organizationId, IDS_DE_OPERACION);
  return Response.json({
    keys: await listarLlaves(session.organizationId),
    max: MAX_LLAVES,
    /** 143 — Lo que quien mira puede elegir al crear una llave. */
    grupos: gruposDeOperaciones(ofrecibles, (op) => alcanceDePersona(session, op)),
  });
});

const postSchema = z.object({
  name: z.string().trim().min(1).max(80),
  scopes: z.array(z.enum(API_SCOPES)).max(API_SCOPES.length).default(["read"]),
  channel: z.enum(CANALES).default("api"),
}).refine((b) => b.channel !== "mcp" || !expandirAlcances(b.scopes).includes("messages.send"), {
  path: ["scopes"],
  message: "El MCP no le escribe al cliente: «send» solo va en llaves de la API",
});

export const POST = withApiSettingsAuth(async (session, req: Request) => {
  const body = await parseBody(req, postSchema);
  if (!body.ok) return body.response;
  if (session.efectivos && normalizarScopes(body.data.scopes).some((s) => !alcanceDePersona(session, s))) {
    return apiError(403, "forbidden", "No puedes delegar alcances que no tienes");
  }
  // Un módulo apagado no deja permisos latentes en la llave.
  const scopes = await alcancesConcedibles(session.organizationId, normalizarScopes(body.data.scopes));
  if (!scopes.length) return apiError(422, "sin_permisos", "Lo elegido pertenece a módulos apagados en esta instancia");
  const r = await crearLlave({
    organizationId: session.organizationId,
    userId: session.userId,
    name: body.data.name,
    scopes,
    channel: body.data.channel,
  });
  if ("error" in r) {
    return apiError(409, "limite", `Este negocio ya tiene ${MAX_LLAVES} llaves; revoca una antes de crear otra`);
  }
  // El valor completo sale UNA vez, aquí. Después solo quedan prefijo y últimos 4.
  return Response.json({ key: r.llave, secret: r.valor }, { status: 201 });
});
