import { canConfigure } from "@/lib/auth/roles";

/**
 * Qué más puede hacer un Miembro. Responder chats, crear pedidos y registrar
 * abonos son de todos; lo demás lo enciende el propietario en Ajustes.
 * Puro: lo usan el servidor (para negar) y la pantalla (para ocultar).
 */
export const PERMISOS_MIEMBRO = [
  ["anularAbonos", "Anular abonos"],
  ["inventario", "Cambiar precios e inventario"],
  ["codigos", "Crear códigos de descuento"],
  ["resultados", "Ver resultados y ventas"],
  ["ajustes", "Entrar a Ajustes"],
] as const;

export type ClavePermiso = (typeof PERMISOS_MIEMBRO)[number][0];
export type PermisosMiembro = Record<ClavePermiso, boolean>;

export const PERMISOS_POR_DEFECTO: PermisosMiembro = {
  anularAbonos: false, inventario: false, codigos: false, resultados: false, ajustes: false,
};

/** Lee lo guardado; lo desconocido o torcido cae en «no». */
export function leerPermisos(guardado: unknown): PermisosMiembro {
  const g = typeof guardado === "object" && guardado !== null ? (guardado as Record<string, unknown>) : {};
  return Object.fromEntries(PERMISOS_MIEMBRO.map(([k]) => [k, g[k] === true])) as PermisosMiembro;
}

/** El propietario y el administrador pueden todo; el Miembro, lo que se le encendió. */
export function puede(role: string | null | undefined, permisos: PermisosMiembro, clave: ClavePermiso): boolean {
  return canConfigure(role) || permisos[clave];
}

export const MENSAJE_SIN_PERMISO = "No tienes permiso para esto. Pídeselo al propietario.";
