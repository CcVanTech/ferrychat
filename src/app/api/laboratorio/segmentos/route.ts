import { apiError, parseBody, withAuth } from "@/lib/api";
import { crearSegmento } from "@/server/laboratorio";
import { cuerpoSegmento } from "@/server/laboratorio-cuerpo";

export const dynamic = "force-dynamic";

export const POST = withAuth(async (session, request: Request) => {
  const parsed = await parseBody(request, cuerpoSegmento);
  if (!parsed.ok) return parsed.response;
  const r = await crearSegmento(session.organizationId, parsed.data);
  if (r === "existe") return apiError(409, "segmento_repetido", "Ya hay un segmento con ese nombre");
  return Response.json({ ok: true }, { status: 201 });
});
