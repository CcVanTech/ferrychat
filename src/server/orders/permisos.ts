import { canConfigure } from "@/lib/auth/roles";
import type { ArticuloPatch } from "@/server/orders/articulo-patch";

/**
 * Permisos de Inventario. Desactivar, reactivar y eliminar artículos son solo
 * de quien configura (owner o admin, `canConfigure`); editar precio/IVA/mínimo,
 * ajustar existencia y crear siguen abiertos a cualquier miembro.
 * Puro: la ruta solo pregunta, la regla vive aquí.
 */

export const MENSAJE_SOLO_ADMIN_ELIMINAR = "Solo un administrador puede eliminar artículos";
export const MENSAJE_SOLO_ADMIN_ACTIVO = "Solo un administrador puede desactivar o reactivar artículos";
export const MENSAJE_SOLO_ADMIN_COSTO = "Solo un administrador puede editar costos";

/** ¿Este PATCH ya validado exige administrador? Sí si trae la clave `active` (aunque venga con más campos). */
export function requiereAdminParaPatch(patch: ArticuloPatch): boolean {
  return patch.active !== undefined;
}

export function requiereAdminParaEliminar(): boolean {
  return true;
}

/** Mensaje de rechazo para un PATCH, o `null` si el rol puede aplicarlo entero. */
export function rechazoDePatch(role: string | null | undefined, patch: ArticuloPatch): string | null {
  if (!canConfigure(role)) {
    if (requiereAdminParaPatch(patch)) return MENSAJE_SOLO_ADMIN_ACTIVO;
    if (patch.costMinor !== undefined) return MENSAJE_SOLO_ADMIN_COSTO;
  }
  return null;
}

/**
 * Importar CSV (vista previa y aplicar) es solo de quien configura: la importación
 * escribe `activo`, así que un miembro podría desactivar/reactivar en masa.
 * Exportar y descargar el respaldo son lectura y siguen abiertos.
 */
export const MENSAJE_SOLO_ADMIN_IMPORTAR = "Solo un administrador puede importar inventario";

export function requiereAdminParaImportar(): boolean {
  return true;
}

/** Mensaje de rechazo para importar, o `null` si el rol puede. */
export function rechazoDeImportar(role: string | null | undefined): string | null {
  return requiereAdminParaImportar() && !canConfigure(role) ? MENSAJE_SOLO_ADMIN_IMPORTAR : null;
}

/** Mensaje de rechazo para un DELETE, o `null` si el rol puede eliminar. */
export function rechazoDeEliminar(role: string | null | undefined): string | null {
  return requiereAdminParaEliminar() && !canConfigure(role) ? MENSAJE_SOLO_ADMIN_ELIMINAR : null;
}
