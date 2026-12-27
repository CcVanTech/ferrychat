/**
 * 100 — Quién ve Campañas. No es un permiso del catálogo a propósito: un permiso
 * se puede conceder a un perfil propio o por excepción, y aquí la regla es solo
 * propietario o perfil predefinido Admin. Sin política aplicada, el rol.
 */
export function puedeVerCampanas(rolBase: string, efectivos?: { perfil: string } | null): boolean {
  if (rolBase === "owner") return true;
  return efectivos ? efectivos.perfil === "admin" : rolBase === "admin";
}
