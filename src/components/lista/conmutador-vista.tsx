"use client";

import { useRef, type KeyboardEvent } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";

/**
 * Conmutador de vista de los listados (Pedidos, Envíos, Inventario, Movimientos). Un solo control:
 *  - Píldora de 38 px de alto con SOLO iconos (el nombre va en `aria-label` y en el tooltip).
 *  - La opción activa lleva un círculo con el tinte de marca y el icono en color de marca; la inactiva,
 *    icono gris oscuro. Cambio de color suave; sin transición con `prefers-reduced-motion`.
 *  - Área táctil de 44 × 44 px por botón (el círculo visible mide 32 px).
 *
 * Patrón de grupo de radios (WAI-ARIA): `role="radiogroup"`, un `role="radio"` por opción con `aria-checked`.
 * Tab entra una sola vez, en la opción activa; ←/→ (también ↑/↓) pasan a la siguiente y la activan, con
 * vuelta al principio o al final; Inicio y Fin van a la primera y a la última.
 */
export type OpcionDeVista<V extends string> = readonly [V, string, LucideIcon];

export function ConmutadorVista<V extends string>({ opciones, valor, onCambio, etiqueta = "Vista del listado", className }: {
  opciones: ReadonlyArray<OpcionDeVista<V>>;
  valor: V;
  onCambio: (siguiente: V) => void;
  /** Nombre accesible del grupo. */
  etiqueta?: string;
  className?: string;
}) {
  const botones = useRef<Array<HTMLButtonElement | null>>([]);
  const indiceActivo = opciones.findIndex(([opcion]) => opcion === valor);
  // Sin opción activa válida (p. ej. una vista que la pantalla no ofrece), Tab entra por la primera.
  const entrada = indiceActivo >= 0 ? indiceActivo : 0;

  function alTeclear(e: KeyboardEvent<HTMLButtonElement>, indice: number) {
    const n = opciones.length;
    let destino: number | null = null;
    switch (e.key) {
      case "ArrowRight":
      case "ArrowDown":
        destino = (indice + 1) % n;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        destino = (indice - 1 + n) % n;
        break;
      case "Home":
        destino = 0;
        break;
      case "End":
        destino = n - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    const siguiente = opciones[destino];
    botones.current[destino]?.focus();
    if (siguiente && siguiente[0] !== valor) onCambio(siguiente[0]);
  }

  return (
    <div
      role="radiogroup"
      aria-label={etiqueta}
      className={cn("inline-flex h-[38px] shrink-0 items-center rounded-full border bg-background", className)}
    >
      {opciones.map(([opcion, nombre, Icono], indice) => {
        const marcada = opcion === valor;
        return (
          <Tooltip key={opcion} texto={nombre}>
            {(descrito) => (
              <button
                ref={(el) => { botones.current[indice] = el; }}
                type="button"
                role="radio"
                aria-checked={marcada}
                aria-label={nombre}
                aria-describedby={descrito}
                tabIndex={indice === entrada ? 0 : -1}
                onClick={() => onCambio(opcion)}
                onKeyDown={(e) => alTeclear(e, indice)}
                className="relative -my-1 grid h-11 w-11 shrink-0 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <span
                  aria-hidden
                  className={cn(
                    "grid h-8 w-8 place-items-center rounded-full transition-colors motion-reduce:transition-none",
                    marcada ? "bg-brand-tint text-brand-ink" : "text-text-2 hover:bg-secondary",
                  )}
                >
                  <Icono className="h-[18px] w-[18px]" aria-hidden />
                </span>
              </button>
            )}
          </Tooltip>
        );
      })}
    </div>
  );
}
