/**
 * ¿El panel del contacto debe releer en vivo o ya tiene el estado fresco?
 *
 * Al abrir un contacto se hace una carga inicial y se anota con qué
 * `refreshKey` se pidió (`claveCargada`). Si cuando termina (`notesLoaded`) la
 * clave sigue igual, esa carga ya trajo el estado fresco y releer sería pedir
 * lo mismo dos veces. Si la clave cambió —un evento llegó durante o después de
 * la carga— sí se relee, y se anota la nueva clave para no repetirlo.
 *
 * Mientras la carga no termina no se decide nada: el evento queda pendiente y
 * se resuelve al terminar. Es pura (sin React) para poder probarla sin DOM.
 */
export function decidirRelectura(entrada: {
  notesLoaded: boolean;
  claveCargada: number | null;
  refreshKey: number;
}): { releer: boolean; claveCargada: number | null } {
  const { notesLoaded, claveCargada, refreshKey } = entrada;
  if (!notesLoaded || claveCargada === refreshKey) return { releer: false, claveCargada };
  return { releer: true, claveCargada: refreshKey };
}
