import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { editarFamilia, eliminarFamilia } from "@/server/orders/familias";
import { respuestaDeFamilia } from "@/server/orders/familias-respuesta";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

const editar = z.strictObject({
  name: z.string().trim().min(1).max(60),
  parentId: z.string().min(1).max(64).nullable(),
});
const eliminar = z.strictObject({ moveTo: z.string().min(1).max(64).nullable() });
const soloAdmin = () => apiError(403, "forbidden", "Solo un administrador puede cambiar las familias");

export const PATCH = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!canConfigure(session.role)) return soloAdmin();
  const parsed = await parseBody(request, editar);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  const r = await editarFamilia(session.organizationId, id, parsed.data.name, parsed.data.parentId);
  return respuestaDeFamilia(session.organizationId, r);
});

export const DELETE = withAuth(async (session, request: Request, context: Context) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!canConfigure(session.role)) return soloAdmin();
  const parsed = await parseBody(request, eliminar);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  const r = await eliminarFamilia(session.organizationId, id, parsed.data.moveTo);
  return respuestaDeFamilia(session.organizationId, r);
});
