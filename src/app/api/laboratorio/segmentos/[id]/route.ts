import { apiError, parseBody, withAuth } from "@/lib/api";
import { borrarSegmento, editarSegmento } from "@/server/laboratorio";
import { cuerpoSegmento } from "@/server/laboratorio-cuerpo";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withAuth(async (session, request: Request, { params }: Ctx) => {
  const parsed = await parseBody(request, cuerpoSegmento);
  if (!parsed.ok) return parsed.response;
  const r = await editarSegmento(session.organizationId, (await params).id, parsed.data);
  if (r === "no_existe") return apiError(404, "not_found", "No existe ese segmento");
  if (r === "existe") return apiError(409, "segmento_repetido", "Ya hay un segmento con ese nombre");
  return Response.json({ ok: true });
});

export const DELETE = withAuth(async (session, _request: Request, { params }: Ctx) => {
  const r = await borrarSegmento(session.organizationId, (await params).id);
  if (r === "no_existe") return apiError(404, "not_found", "No existe ese segmento");
  return Response.json({ ok: true });
});
