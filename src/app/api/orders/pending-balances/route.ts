import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { saldosPendientes } from "@/server/orders/pagos";

export const dynamic = "force-dynamic";
const filtro = z.strictObject({ contactId: z.string().min(1).max(100).optional(), countOnly: z.literal("1").optional() });

export const GET = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = filtro.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return apiError(422, "invalid_query", "Filtro de saldos inválido.");
  return Response.json(await saldosPendientes(session.organizationId, parsed.data.contactId, parsed.data.countOnly === "1"));
});
