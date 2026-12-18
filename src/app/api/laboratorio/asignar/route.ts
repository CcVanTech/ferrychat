import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { asignarSegmento } from "@/server/laboratorio";

export const dynamic = "force-dynamic";

const cuerpo = z.strictObject({ contactId: z.string().min(1).max(64), segmentId: z.string().min(1).max(64).nullable() });

export const POST = withAuth(async (session, request: Request) => {
  const parsed = await parseBody(request, cuerpo);
  if (!parsed.ok) return parsed.response;
  const r = await asignarSegmento(session.organizationId, parsed.data.contactId, parsed.data.segmentId);
  if (r === "no_existe") return apiError(404, "not_found", "No existe el cliente o el segmento");
  return Response.json({ ok: true });
});
