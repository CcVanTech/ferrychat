"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Pestañas accesibles (patrón WAI-ARIA): `tablist` + `tab` + `tabpanel`, con
 * tabulación móvil (solo la pestaña activa entra en el orden de Tab) y
 * flechas ← → / Inicio / Fin que mueven y activan. Las pestañas se reparten el
 * ancho por igual y no cambian de grosor al activarse: sin saltos de layout.
 *
 * Los paneles ya visitados siguen montados (solo ocultos) para que un
 * formulario a medias no pierda lo escrito al cambiar de pestaña; el resto se
 * monta la primera vez que se abre.
 */

export type VariantePestanas = "pildora" | "subrayada";

export function clasePestana(variante: VariantePestanas, marcada: boolean): string {
  if (variante === "subrayada") {
    return cn(
      "relative inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 truncate border-b-[3px] px-3 text-[13px] font-semibold leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      marcada ? "border-primary text-foreground" : "border-transparent text-text-3 hover:text-foreground"
    );
  }
  return cn(
    "inline-flex h-9 max-sm:h-11 min-w-0 items-center justify-center truncate rounded-full px-2 text-[13px] font-semibold leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft",
    marcada ? "bg-card text-foreground shadow-sm" : "text-text-3 hover:text-foreground"
  );
}

export type PestanaDef<Id extends string> = {
  id: Id; etiqueta: string; contenido: ReactNode;
  /** Punto de alerta (8 px) con «, requiere acción» para lectores de pantalla. */
  alerta?: boolean;
  /** Espacio del panel (por defecto `pt-4`); «Editar» deja el pie pegado al borde inferior. */
  clasePanel?: string;
};

export function Pestanas<Id extends string>({
  pestanas, activa, onCambio, etiqueta, className, variante = "pildora", acciones,
}: {
  /**
   * Acciones a la derecha de las pestañas, en la MISMA fila (solo `subrayada`):
   * las pestañas se alinean a la izquierda con su ancho natural. La fila lleva
   * z-30 para que un menú que se abra hacia abajo flote sobre el panel.
   */
  acciones?: ReactNode;
  pestanas: ReadonlyArray<PestanaDef<Id>>;
  activa: Id;
  onCambio: (id: Id) => void;
  /** Nombre accesible de la lista de pestañas. */
  etiqueta: string;
  className?: string;
  /** `pildora` (por defecto, igual que siempre) o `subrayada` (subrayado de 3 px, 44 px de alto). */
  variante?: VariantePestanas;
}) {
  const base = useId();
  const refs = useRef(new Map<Id, HTMLButtonElement>());
  const [visitadas, setVisitadas] = useState<ReadonlySet<Id>>(() => new Set([activa]));
  if (!visitadas.has(activa)) setVisitadas(new Set([...visitadas, activa]));

  const idTab = (id: Id) => `${base}-tab-${id}`;
  const idPanel = (id: Id) => `${base}-panel-${id}`;

  function alTeclear(e: React.KeyboardEvent, id: Id) {
    const i = pestanas.findIndex((p) => p.id === id);
    const destino =
      e.key === "ArrowRight" ? (i + 1) % pestanas.length
      : e.key === "ArrowLeft" ? (i - 1 + pestanas.length) % pestanas.length
      : e.key === "Home" ? 0
      : e.key === "End" ? pestanas.length - 1
      : -1;
    if (destino < 0) return;
    e.preventDefault();
    const siguiente = pestanas[destino]!;
    onCambio(siguiente.id);
    refs.current.get(siguiente.id)?.focus();
  }

  return (
    <div className={className}>
      <div className={acciones ? "relative z-30 flex items-center border-b border-border bg-background pl-2 pr-1.5 max-xl:bg-popover" : undefined}>
      <div
        role="tablist"
        aria-label={etiqueta}
        className={
          acciones ? "flex min-w-0 flex-1 items-center gap-1"
          : variante === "subrayada" ? "grid border-b border-border" : "grid gap-1 rounded-full border bg-muted p-1"
        }
        style={acciones ? undefined : { gridTemplateColumns: `repeat(${pestanas.length}, minmax(0, 1fr))` }}
      >
        {pestanas.map((p) => {
          const marcada = p.id === activa;
          return (
            <button
              key={p.id}
              ref={(el) => { if (el) refs.current.set(p.id, el); else refs.current.delete(p.id); }}
              id={idTab(p.id)}
              type="button"
              role="tab"
              aria-selected={marcada}
              aria-controls={idPanel(p.id)}
              tabIndex={marcada ? 0 : -1}
              onClick={() => onCambio(p.id)}
              onKeyDown={(e) => alTeclear(e, p.id)}
              className={clasePestana(variante, marcada)}
            >
              {p.etiqueta}
              {p.alerta && (
                <>
                  <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-danger" />
                  <span className="sr-only">, requiere acción</span>
                </>
              )}
            </button>
          );
        })}
      </div>
      {acciones && <div className="flex shrink-0 items-center">{acciones}</div>}
      </div>
      {pestanas.map((p) => (
        <div
          key={p.id}
          id={idPanel(p.id)}
          role="tabpanel"
          aria-labelledby={idTab(p.id)}
          hidden={p.id !== activa}
          className={p.clasePanel ?? "pt-4"}
        >
          {visitadas.has(p.id) || p.id === activa ? p.contenido : null}
        </div>
      ))}
    </div>
  );
}
