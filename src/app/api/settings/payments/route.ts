import { constancia } from "@/server/actividad/constancia";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { pagosSchema } from "@/lib/negocio-ajustes";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { guardarAjustesDePagos, leerAjustesDePagos } from "@/server/orders/pagos";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!session.efectivos && !canConfigure(session.role)) return apiError(403, "forbidden", "No puedes configurar las formas de pago.");
  return Response.json({ payments: await leerAjustesDePagos(session.organizationId) });
});

export const PUT = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!session.efectivos && !canConfigure(session.role)) return apiError(403, "forbidden", "No puedes configurar las formas de pago.");
  const parsed = await parseBody(request, pagosSchema);
  if (!parsed.ok) return parsed.response;
  return Response.json({ payments: await guardarAjustesDePagos(session.organizationId, parsed.data, constancia(session, "ajustes.cambiados", { despues: { seccion: "pagos" } })) });
});
