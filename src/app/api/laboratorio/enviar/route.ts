import { z } from "zod";
import { parseBody, withAuth } from "@/lib/api";
import { enviarSimulado } from "@/server/laboratorio";

export const dynamic = "force-dynamic";

const cuerpo = z.strictObject({
  segmentId: z.string().min(1).max(64).nullable(),
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(1000),
  templateId: z.string().min(1).max(64).nullable(),
  contactIds: z.array(z.string().min(1).max(64)).min(1).max(1000),
});

/** SIMULADO: guarda el envío y el texto de cada cliente; no manda nada a WhatsApp. */
export const POST = withAuth(async (session, request: Request) => {
  const parsed = await parseBody(request, cuerpo);
  if (!parsed.ok) return parsed.response;
  return Response.json(await enviarSimulado(session.organizationId, session.userId, parsed.data), { status: 201 });
});
