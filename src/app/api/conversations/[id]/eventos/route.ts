import { apiError, withAuth } from "@/lib/api";
import { eventosDeConversacion } from "@/server/inbox/eventos";
import { moduloAgenteActivado } from "@/server/agent/estado";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** 2.2 — Con el módulo sin activar, los eventos históricos no mencionan IA. */
export const GET = withAuth(async (session, _req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const agenteIa = await moduloAgenteActivado(session.organizationId);
  const eventos = await eventosDeConversacion(session.organizationId, id, { agenteIa });
  if (!eventos) return apiError(404, "not_found", "Conversación no encontrada");
  return Response.json({ eventos });
});
