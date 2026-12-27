import { actorDe } from "@/server/actividad/constancia";
import { apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { guardarFamilia, listarFamilias } from "@/server/orders/familias";
import { conFamilias, crearFamiliaSchema, soloAdminFamilias } from "@/server/orders/familias-http";

export const dynamic = "force-dynamic";

export const GET = conFamilias(async (session) =>
  Response.json({ families: await listarFamilias(session.organizationId) }),
);

export const POST = conFamilias(async (session, request: Request) => {
  if (!session.efectivos && !canConfigure(session.role)) return soloAdminFamilias();
  const parsed = await parseBody(request, crearFamiliaSchema);
  if (!parsed.ok) return parsed.response;
  const resultado = await guardarFamilia({
    organizationId: session.organizationId, nombre: parsed.data.name,
    parentId: parsed.data.parentId, icon: parsed.data.icon,
  }, actorDe(session));
  if (resultado.status === "existe") return apiError(409, "familia_existe", "Ya existe una familia con ese nombre en este nivel");
  if (resultado.status !== "ok") return apiError(422, "padre_invalido", "La familia superior no es válida");
  return Response.json({ family: resultado.family }, { status: 201 });
});
