/**
 * 129 — Una escritura de contraseña a la vez. Better Auth verifica la actual y
 * después escribe sin condición: un restablecimiento que caiga en medio se
 * perdería. La app es un solo proceso, así que basta una fila en memoria (en
 * `globalThis`: `next dev` evalúa el módulo una vez por ruta).
 */
const global_ = globalThis as unknown as { __ferrychatTurnoDeContrasena?: Promise<unknown> };

export function conTurnoDeContrasena<T>(tarea: () => Promise<T>): Promise<T> {
  const turno = (global_.__ferrychatTurnoDeContrasena ?? Promise.resolve()).then(tarea);
  global_.__ferrychatTurnoDeContrasena = turno.catch(() => undefined);
  return turno;
}
