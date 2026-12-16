import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { crearFamilia, listarFamilias, type ResultadoFamilia } from "@/server/orders/familias";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { respuestaDeFamilia } from "@/server/orders/familias-respuesta";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  return Response.json({ families: await listarFamilias(session.organizationId) });
});

const cuerpo = z.strictObject({
  name: z.string().trim().min(1).max(60),
  parentId: z.string().min(1).max(64).nullable(),
});

export const POST = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Solo un administrador puede crear familias");
  const parsed = await parseBody(request, cuerpo);
  if (!parsed.ok) return parsed.response;
  const r: ResultadoFamilia = await crearFamilia(session.organizationId, parsed.data.name, parsed.data.parentId);
  return respuestaDeFamilia(session.organizationId, r, 201);
});
