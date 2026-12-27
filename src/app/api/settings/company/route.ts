import { constancia } from "@/server/actividad/constancia";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { empresaSchema } from "@/lib/negocio-ajustes";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { guardarAjustesDeEmpresa, leerAjustesDeEmpresa } from "@/server/orders/negocio";

export const dynamic = "force-dynamic";

const PROHIBIDO = "No puedes configurar los ajustes del negocio.";

export const GET = withAuth(async (session) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!session.efectivos && !canConfigure(session.role)) return apiError(403, "forbidden", PROHIBIDO);
  return Response.json({ company: await leerAjustesDeEmpresa(session.organizationId) });
});

export const PUT = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!session.efectivos && !canConfigure(session.role)) return apiError(403, "forbidden", PROHIBIDO);
  const parsed = await parseBody(request, empresaSchema);
  if (!parsed.ok) return parsed.response;
  return Response.json({ company: await guardarAjustesDeEmpresa(session.organizationId, parsed.data, constancia(session, "ajustes.cambiados", { despues: { seccion: "empresa" } })) });
});
