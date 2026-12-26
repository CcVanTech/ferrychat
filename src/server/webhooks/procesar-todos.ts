/**
 * 047 — Un elemento que falla no puede dejar sin procesar a los que vienen
 * detrás en el mismo payload: se procesan todos y al final se lanza el primer
 * fallo, para que el evento se reintente. Lo ya guardado no se duplica.
 */
export async function procesarTodos<T>(
  elementos: Iterable<T>,
  procesar: (elemento: T) => Promise<unknown>
): Promise<void> {
  const fallos: unknown[] = [];
  for (const elemento of elementos) {
    try {
      await procesar(elemento);
    } catch (err) {
      fallos.push(err);
    }
  }
  if (fallos.length) throw fallos[0];
}
