import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { borrarNota, NotaError } from "@/server/notas";
import { permite } from "@/server/permisos/politica";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; noteId: string }> };

/** 050 — Borrar una nota: quien la escribió o quien administra. */
export const DELETE = withAuth(async (session, _req: Request, ctx: Params) => {
  const { id, noteId } = await ctx.params;
  const configura = permite(session, "negocio.configurar", canConfigure(session.role));
  if (!configura && !permite(session, "conversaciones.responder")) {
    return apiError(403, "forbidden", "No tienes permiso para borrar notas");
  }
  try {
    await borrarNota({ ...session, configura }, id, noteId);
    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof NotaError) return apiError(err.status, err.code, err.message);
    throw err;
  }
});
