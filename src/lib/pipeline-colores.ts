import type { StageDto } from "@/lib/types";

/**
 * Color de una columna del Pipeline con tokens de tema (nada de hex).
 *
 * 138 — El color puede guardarse en `pipeline_stage.color` (mismos tonos de
 * tema). Si la etapa no tiene color propio, se deriva como siempre del tipo y
 * de la posición: las abiertas alternan `brand`/`warning` para distinguirse
 * entre sí, y ganada/perdida llevan su color fijo (verde/rojo), que es el que
 * el dueño asocia al desenlace. El `brand` es el acento del negocio
 * (white-label), así que el ciclo se adapta a su marca.
 *
 * Se devuelve un TONO (significado), no una clase: el componente lo traduce a
 * tokens, y las pruebas afirman el significado sin depender de Tailwind.
 */

/** Tonos válidos para una etapa; en este orden se muestran en el selector. */
export const CLAVES_TONO = [
  "neutral",
  "brand",
  "warning",
  "success",
  "danger",
] as const;

export type TonoEtapa = (typeof CLAVES_TONO)[number];

/** Nombre visible de cada tono (español, sin nombrar la marca). */
export const TONOS_ETAPA: readonly { id: TonoEtapa; nombre: string }[] = [
  { id: "neutral", nombre: "Neutro" },
  { id: "brand", nombre: "Azul" },
  { id: "warning", nombre: "Ámbar" },
  { id: "success", nombre: "Verde" },
  { id: "danger", nombre: "Rojo" },
];

/** Un valor guardado o recibido solo es tono si pertenece a la lista cerrada. */
export function esTonoEtapa(valor: unknown): valor is TonoEtapa {
  return (
    typeof valor === "string" &&
    (CLAVES_TONO as readonly string[]).includes(valor)
  );
}

export function nombreDeTono(tono: TonoEtapa): string {
  return TONOS_ETAPA.find((t) => t.id === tono)?.nombre ?? tono;
}

const CICLO_ABIERTAS: readonly TonoEtapa[] = ["brand", "warning"];

export function tonoDeEtapa(
  stage: Pick<StageDto, "kind" | "color">,
  position: number
): TonoEtapa {
  // 138 — Un color guardado válido manda sobre la derivación.
  if (esTonoEtapa(stage.color)) return stage.color;
  if (stage.kind === "won") return "success";
  if (stage.kind === "lost") return "danger";
  // `%` con negativo puede dar negativo: se normaliza para que la posición
  // nunca rompa el ciclo (defensivo; hoy las posiciones arrancan en 0).
  const i = ((position % CICLO_ABIERTAS.length) + CICLO_ABIERTAS.length) % CICLO_ABIERTAS.length;
  return CICLO_ABIERTAS[i]!;
}
