import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { constancia } from "@/server/actividad/constancia";
import { CalendarSettingsError, upsertSettings } from "@/server/agenda/settings";
import { businessTimezone } from "@/server/analytics/period";

export const dynamic = "force-dynamic";

const PROHIBIDO = "No puedes configurar los ajustes del negocio.";

export const GET = withAuth(async (session) => {
  if (!session.efectivos && !canConfigure(session.role)) return apiError(403, "forbidden", PROHIBIDO);
  return Response.json({ timezone: await businessTimezone(session.organizationId) });
});

/** La zona del negocio, con o sin agenda: la usan pedidos, envíos, resultados y Actividad. */
export const PUT = withAuth(async (session, req: Request) => {
  if (!session.efectivos && !canConfigure(session.role)) return apiError(403, "forbidden", PROHIBIDO);
  const body = await parseBody(req, z.object({ timezone: z.string().min(1).max(64) }));
  if (!body.ok) return body.response;
  try {
    const { timezone } = await upsertSettings(
      session.organizationId,
      { timezone: body.data.timezone },
      constancia(session, "ajustes.cambiados", { despues: { seccion: "zona" } })
    );
    return Response.json({ timezone });
  } catch (err) {
    if (err instanceof CalendarSettingsError) return apiError(422, "invalid", err.message);
    throw err;
  }
});
