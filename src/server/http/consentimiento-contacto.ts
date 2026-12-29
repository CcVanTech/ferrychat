import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import type { SessionContext } from "@/lib/auth/session";
import { leerConsentimiento, registrarConsentimiento, registroConsentimientoSchema } from "@/server/consentimiento-contacto";
import { permisosConsentimiento } from "@/server/permisos/consentimiento";

type Contexto = { params: Promise<{ id: string }> };
const parametros = z.object({ id: z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/) });
const sinPermiso = () => apiError(403, "forbidden", "No tienes permiso para esta operación");
const sinContacto = () => apiError(404, "not_found", "Contacto no encontrado");
const idInvalido = () => apiError(422, "invalid_params", "Identificador inválido");

export async function GET(sesion: SessionContext, _req: Request, ctx: Contexto) {
  if (!(await permisosConsentimiento(sesion)).ver) return sinPermiso();
  const ruta = parametros.safeParse(await ctx.params);
  if (!ruta.success) return idInvalido();
  const historial = await leerConsentimiento(sesion.organizationId, ruta.data.id);
  return historial ? Response.json(historial, { headers: { "Cache-Control": "no-store" } }) : sinContacto();
}

export async function POST(sesion: SessionContext, req: Request, ctx: Contexto) {
  if (!(await permisosConsentimiento(sesion)).editar) return sinPermiso();
  const ruta = parametros.safeParse(await ctx.params);
  if (!ruta.success) return idInvalido();
  const body = await parseBody(req, registroConsentimientoSchema);
  if (!body.ok) return body.response;
  const registro = await registrarConsentimiento(sesion.organizationId, ruta.data.id, sesion.userId, body.data);
  switch (registro.resultado) {
    case "no_encontrado": return sinContacto();
    case "fecha_invalida": return apiError(422, "fecha_invalida", "La fecha y hora del hecho no pueden ser futuras");
    case "clave_en_uso": return apiError(409, "clave_en_uso", "Esta solicitud ya se usó con otro registro");
    case "creado": return Response.json({ id: registro.id }, { status: 201 });
    case "repetido": return Response.json({ id: registro.id });
  }
}
