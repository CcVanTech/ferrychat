import { actorDe } from "@/server/actividad/constancia";
import { apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { eliminarFamilia, guardarFamilia } from "@/server/orders/familias";
import {
  borrarFamiliaSchema, conFamilias, editarFamiliaSchema, familiaNoEncontrada, soloAdminFamilias,
} from "@/server/orders/familias-http";
import { idFamiliaSchema } from "@/server/orders/familia-id";

type Contexto = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

export const PATCH = conFamilias(async (session, request: Request, contexto: Contexto) => {
  if (!session.efectivos && !canConfigure(session.role)) return soloAdminFamilias();
  const id = idFamiliaSchema.safeParse((await contexto.params).id);
  if (!id.success) return familiaNoEncontrada();
  const parsed = await parseBody(request, editarFamiliaSchema);
  if (!parsed.ok) return parsed.response;
  const resultado = await guardarFamilia({
    organizationId: session.organizationId, id: id.data, nombre: parsed.data.name,
    parentId: parsed.data.parentId, icon: parsed.data.icon,
  }, actorDe(session));
  switch (resultado.status) {
    case "not_found": return familiaNoEncontrada();
    case "padre_invalido": return apiError(422, resultado.status, "La familia superior no existe");
    case "ciclo": return apiError(422, resultado.status, "No puedes mover una familia debajo de sí misma ni de sus subfamilias");
    case "existe": return apiError(409, "familia_existe", "Ya existe una familia con ese nombre en este nivel");
    case "ok": return Response.json({ family: resultado.family });
  }
});

export const DELETE = conFamilias(async (session, request: Request, contexto: Contexto) => {
  if (!session.efectivos && !canConfigure(session.role)) return soloAdminFamilias();
  const id = idFamiliaSchema.safeParse((await contexto.params).id);
  if (!id.success) return familiaNoEncontrada();
  const parsed = await parseBody(request, borrarFamiliaSchema);
  if (!parsed.ok) return parsed.response;
  const resultado = await eliminarFamilia({ organizationId: session.organizationId, id: id.data, ...parsed.data }, actorDe(session));
  switch (resultado.status) {
    case "not_found": return familiaNoEncontrada();
    case "destino_invalido": return apiError(422, resultado.status, "Elige una familia fuera de la rama o «Sin familia»");
    case "conteo_cambio":
      return apiError(409, resultado.status, "La rama cambió. Revisa los conteos antes de confirmar.", {
        itemCount: resultado.itemCount, familyCount: resultado.familyCount,
      });
    case "ok": return Response.json({ deleted: true, moved: resultado.moved });
  }
});
