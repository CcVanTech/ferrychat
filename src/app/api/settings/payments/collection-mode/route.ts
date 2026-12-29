import { constancia } from "@/server/actividad/constancia";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { ajusteModalidadDeCobroSchema } from "@/lib/modalidades-cobro";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import {
  guardarModalidadPredeterminada, leerModalidadPredeterminada,
} from "@/server/orders/modalidades-cobro";

export const dynamic = "force-dynamic";

const PROHIBIDO = "No puedes configurar la modalidad de cobro.";

export const GET = withAuth(async (session) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!session.efectivos && !canConfigure(session.role)) return apiError(403, "forbidden", PROHIBIDO);
  return Response.json({ modalidadPredeterminada: await leerModalidadPredeterminada(session.organizationId) });
});

export const PUT = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!session.efectivos && !canConfigure(session.role)) return apiError(403, "forbidden", PROHIBIDO);
  const parsed = await parseBody(request, ajusteModalidadDeCobroSchema);
  if (!parsed.ok) return parsed.response;
  return Response.json({
    modalidadPredeterminada: await guardarModalidadPredeterminada(
      session.organizationId, parsed.data.modalidadPredeterminada, constancia(session, "ajustes.cambiados", { despues: { seccion: "cobro" } })),
  });
});
