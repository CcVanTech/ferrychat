/**
 * 050 — Notas internas: el DTO y lo puro de intercalarlas en el hilo.
 */

export type NotaDto = {
  id: string;
  conversationId: string;
  texto: string;
  createdAt: string;
  /** `null` si la cuenta de quien la escribió ya no existe. */
  autor: { id: string; nombre: string } | null;
  /** Calculado para quien pide: el autor o quien configura. */
  puedeBorrar: boolean;
};

export const NOTA_MAX = 4096;

/** Pura: quién puede borrar una nota. */
export function puedeBorrarNota(
  autorId: string | null,
  usuarioId: string,
  configura: boolean
): boolean {
  return configura || (autorId !== null && autorId === usuarioId);
}

/**
 * Pura: reparte las notas entre los mensajes por hora. `antes[i]` son las
 * notas que van justo antes del mensaje `i`; `alFinal`, las posteriores al
 * último mensaje. Con la misma hora, la nota va después del mensaje (se
 * escribió leyéndolo).
 */
export function intercalarNotas<N extends { createdAt: string }>(
  mensajes: readonly { createdAt: string }[],
  notas: readonly N[],
  /** 113 — Con más historia arriba, lo anterior al primer mensaje cargado no
   * se amontona en la cabecera: se omite hasta que se cargue esa parte. */
  opciones?: { hayAnteriores?: boolean }
): { antes: N[][]; alFinal: N[]; omitidas: N[] } {
  const ordenadas = [...notas].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const antes: N[][] = mensajes.map(() => []);
  const alFinal: N[] = [];
  const omitidas: N[] = [];
  const primero = mensajes[0];
  const tiempoPrimero = primero ? Date.parse(primero.createdAt) : null;
  let j = 0;
  for (const nota of ordenadas) {
    const t = Date.parse(nota.createdAt);
    if (
      opciones?.hayAnteriores &&
      tiempoPrimero !== null &&
      t < tiempoPrimero
    ) {
      omitidas.push(nota);
      continue;
    }
    while (j < mensajes.length && Date.parse(mensajes[j]!.createdAt) <= t) j++;
    if (j < mensajes.length) antes[j]!.push(nota);
    else alFinal.push(nota);
  }
  return { antes, alFinal, omitidas };
}
