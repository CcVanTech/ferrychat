import { withAuth } from "@/lib/api";
import { rechazoDeOtroOrigen } from "@/server/http/origen";
import { restablecerContrasenaDePersona } from "@/server/permisos/cuentas";
import { actorDeSesion, conErroresDePermisos } from "@/server/permisos/http";

export const dynamic = "force-dynamic";

/** 129 — Contraseña temporal para otra persona, mostrada una sola vez (solo Propietario). */
export const POST = withAuth(conErroresDePermisos(async (session, req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const ajeno = rechazoDeOtroOrigen(req);
  if (ajeno) return ajeno;
  const nueva = await restablecerContrasenaDePersona(actorDeSesion(session), (await ctx.params).id);
  return Response.json(nueva, { headers: { "Cache-Control": "no-store" } });
}));
