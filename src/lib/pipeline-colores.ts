import type { StageDto } from "@/lib/types";

/**
 * Color de una columna del Pipeline, derivado SOLO del tipo de etapa y de su
 * posición: sin columna nueva en la base y con tokens de tema (nada de hex).
 *
 * - Ganada y perdida llevan su color fijo (verde/rojo), que es el que el dueño
 *   asocia al desenlace.
 * - Las abiertas alternan dos tonos por posición para distinguirse entre sí
 *   cuando hay varias una al lado de la otra. El `brand` es el acento del
 *   negocio (white-label), así que el ciclo se adapta a su marca.
 *
 * Se devuelve un TONO (significado), no una clase: el componente lo traduce a
 * tokens, y las pruebas afirman el significado sin depender de Tailwind.
 */

export type TonoEtapa = "brand" | "warning" | "success" | "danger";

const CICLO_ABIERTAS: readonly TonoEtapa[] = ["brand", "warning"];

export function tonoDeEtapa(
  stage: Pick<StageDto, "kind">,
  position: number
): TonoEtapa {
  if (stage.kind === "won") return "success";
  if (stage.kind === "lost") return "danger";
  // `%` con negativo puede dar negativo: se normaliza para que la posición
  // nunca rompa el ciclo (defensivo; hoy las posiciones arrancan en 0).
  const i = ((position % CICLO_ABIERTAS.length) + CICLO_ABIERTAS.length) % CICLO_ABIERTAS.length;
  return CICLO_ABIERTAS[i]!;
}
