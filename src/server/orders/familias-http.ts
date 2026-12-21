import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import type { SessionContext } from "@/lib/auth/session";
import { normalizarNombreCategoria, NOMBRE_CATEGORIA_MAX } from "@/lib/inventario-categorias";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { idFamiliaSchema } from "@/server/orders/familia-id";

const nombre = z.string().max(200).transform((entrada) => {
  const name = entrada.replace(/\s+/g, " ").trim();
  return { name, nameKey: normalizarNombreCategoria(name) };
}).refine(({ name, nameKey }) => Boolean(nameKey) && !/[\p{Cc}\p{Cs}]/u.test(name) && [...name].length <= NOMBRE_CATEGORIA_MAX, {
  message: "Escribe un nombre de familia de 1 a 60 caracteres",
});
export const crearFamiliaSchema = z.object({ name: nombre, parentId: idFamiliaSchema.nullable().optional() }).strict();
export const editarFamiliaSchema = crearFamiliaSchema.partial().refine(
  (cambios) => Object.keys(cambios).length > 0, { message: "Indica al menos un campo a cambiar" },
);
export const borrarFamiliaSchema = z.object({
  moveTo: idFamiliaSchema.nullable(),
  itemCount: z.number().int().nonnegative(),
  familyCount: z.number().int().positive(),
}).strict();

export function conFamilias<Args extends unknown[]>(handler: (session: SessionContext, ...args: Args) => Promise<Response>) {
  const autenticado = withAuth(handler);
  return async (...args: Args) => pedidosEnabled() ? autenticado(...args) : pedidosDisabledResponse();
}

export const soloAdminFamilias = () => apiError(403, "forbidden", "Solo un administrador puede gestionar familias");
export const familiaNoEncontrada = () => apiError(404, "not_found", "La familia no existe");
