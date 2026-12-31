import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import { pedidosConSaldoPorContacto } from "@/server/contactos-saldo";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { leerCursorDeSaldos, saldosPendientes } from "@/server/orders/pagos";

export const dynamic = "force-dynamic";
const filtro = z.strictObject({ contactId: z.string().min(1).max(100).optional(), countOnly: z.literal("1").optional(), porContacto: z.literal("1").optional(), cursor: z.string().min(1).max(300).optional() });

export const GET = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  const parsed = filtro.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return apiError(422, "invalid_query", "Filtro de saldos inválido.");
  // 134 — Lista de chats y Pipeline: todos los contactos con saldo, de una vez.
  if (parsed.data.porContacto) {
    return Response.json({ contactos: await pedidosConSaldoPorContacto(session.organizationId) });
  }
  const cursor = parsed.data.cursor ? leerCursorDeSaldos(parsed.data.cursor) : undefined;
  if (cursor === null) return apiError(422, "invalid_query", "Cursor inválido.");
  return Response.json(await saldosPendientes(session.organizationId, parsed.data.contactId, parsed.data.countOnly === "1", { cursor }));
});
