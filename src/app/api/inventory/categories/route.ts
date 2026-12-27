import { actorDe } from "@/server/actividad/constancia";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { crearCategoria, listarCategorias } from "@/server/orders/categorias";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  return Response.json(await listarCategorias(session.organizationId));
});

// El ícono llega como texto: la lista cerrada la valida el servicio y responde `icono_invalido`.
const crearSchema = z.object({
  name: z.string().min(1).max(200),
  icon: z.string().max(64).nullable().optional(),
}).strict();

export const POST = withAuth(async (session, request: Request) => {
  if (!pedidosEnabled()) return pedidosDisabledResponse();
  if (!session.efectivos && !canConfigure(session.role)) return apiError(403, "forbidden", "Solo un administrador puede crear categorías");
  const parsed = await parseBody(request, crearSchema);
  if (!parsed.ok) return parsed.response;
  const resultado = await crearCategoria({ organizationId: session.organizationId, ...parsed.data }, actorDe(session));
  if (resultado.status === "nombre_invalido") return apiError(422, "invalid_body", resultado.message);
  if (resultado.status === "icono_invalido") return apiError(422, "icono_invalido", "El ícono no está en la lista");
  if (resultado.status === "existe") return apiError(409, "categoria_existe", "Ya existe una categoría con ese nombre");
  return Response.json({ category: resultado.category }, { status: 201 });
});
