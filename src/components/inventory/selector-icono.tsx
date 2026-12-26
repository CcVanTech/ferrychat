"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";
import { CLASES_PALETA, paletaDe, type PaletaMonograma } from "@/lib/monograma";
import {
  ETIQUETAS_ICONO, GRUPOS_ICONO, esClaveIcono, iconoDeCategoria, type ClaveIcono,
} from "@/lib/inventario-iconos";

/**
 * 081 — Mosaico de una categoría: su ícono (o un hueco neutro sin él) sobre el
 * color estable de su nombre. Decorativo: el nombre va siempre al lado.
 */
export function MosaicoCategoria({
  icono, nombre, className, tamanoIcono = "h-5 w-5", paleta,
}: {
  icono: string | null | undefined; nombre: string; className?: string; tamanoIcono?: string;
  /** Color fijo (el fondo elegido de un artículo); por defecto, el estable del nombre. */
  paleta?: PaletaMonograma;
}) {
  const Icono = iconoDeCategoria(icono);
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-md border",
        Icono ? CLASES_PALETA[paleta ?? paletaDe(nombre)] : "border-dashed border-border bg-secondary text-text-3",
        className
      )}
    >
      {Icono && <Icono className={tamanoIcono} strokeWidth={1.75} />}
    </span>
  );
}

/** «Sin ícono» primero y luego los grupos: el orden en el que se navega con flechas. */
const OPCION =
  "grid h-11 w-11 place-items-center rounded-md border text-text-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft";

/**
 * 081 — Selector de ícono: `radiogroup` con una opción por clave, agrupadas por
 * rubro. Flechas/Inicio/Fin mueven y eligen; Espacio o Enter eligen. Solo la
 * opción marcada entra en el orden de tabulación.
 */
export function SelectorIcono({
  valor, onCambio, nombre, deshabilitado, ariaLabelledBy, ariaLabel = "Ícono de la categoría",
  textoSin = "Sin ícono", descripcionSin = "Sin ícono: los artículos sin foto usarán sus iniciales.",
  paleta, onElegir, permitirSinIcono = true,
}: {
  valor: string | null;
  /** Solo al ELEGIR con clic, Enter o Espacio (no al moverse con las flechas): p. ej. para cerrar el selector. */
  onElegir?: (clave: ClaveIcono | null) => void;
  onCambio: (clave: ClaveIcono | null) => void;
  /** Nombre de la categoría o del artículo: da color a la vista previa. */
  nombre: string;
  deshabilitado?: boolean;
  ariaLabelledBy?: string;
  /** Nombre accesible del grupo cuando no hay `ariaLabelledBy`. */
  ariaLabel?: string;
  /** Texto (y nombre accesible) de la opción «ninguno»: en el artículo es «Usar el de la categoría». */
  textoSin?: string;
  /** Qué pasa sin ícono, bajo la vista previa. */
  descripcionSin?: string;
  /** Color del mosaico de la vista previa (p. ej. el fondo elegido); por defecto, el estable del nombre. */
  paleta?: PaletaMonograma;
  /**
   * 096 — `false` oculta la opción «ninguno» para quien ya ofrece «Sin ícono»
   * en un control aparte (p. ej. el ícono de familia). Por defecto `true`:
   * Categorías y artículos no cambian.
   */
  permitirSinIcono?: boolean;
}) {
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const actual: ClaveIcono | null = esClaveIcono(valor) ? valor : null;
  const opciones: ReadonlyArray<ClaveIcono | null> = permitirSinIcono
    ? [null, ...GRUPOS_ICONO.flatMap((g) => g.claves)]
    : GRUPOS_ICONO.flatMap((g) => g.claves);

  function mover(desde: ClaveIcono | null, delta: number | "inicio" | "fin") {
    const i = opciones.indexOf(desde);
    const j = delta === "inicio" ? 0 : delta === "fin" ? opciones.length - 1
      : i < 0 ? (delta > 0 ? 0 : opciones.length - 1)
      : (i + delta + opciones.length) % opciones.length;
    const siguiente = opciones[j] ?? null;
    onCambio(siguiente);
    refs.current.get(siguiente ?? "")?.focus();
  }

  function alTeclear(e: React.KeyboardEvent, clave: ClaveIcono | null) {
    const mapa: Record<string, number | "inicio" | "fin"> = {
      ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: "inicio", End: "fin",
    };
    const delta = mapa[e.key];
    if (delta === undefined || deshabilitado) return;
    e.preventDefault();
    mover(clave, delta);
  }

  const registrar = (clave: string) => (el: HTMLButtonElement | null) => {
    if (el) refs.current.set(clave, el); else refs.current.delete(clave);
  };

  return (
    <div role="radiogroup" aria-labelledby={ariaLabelledBy} aria-label={ariaLabelledBy ? undefined : ariaLabel} className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {permitirSinIcono && (
          <button
            type="button" role="radio" aria-checked={actual === null} aria-label={textoSin} disabled={deshabilitado}
            ref={registrar("")} tabIndex={actual === null ? 0 : -1}
            onClick={() => { onCambio(null); onElegir?.(null); }} onKeyDown={(e) => alTeclear(e, null)}
            className={cn(OPCION, "w-auto px-3 text-[13px] font-semibold", actual === null && "border-primary bg-brand-tint text-brand-text ring-1 ring-primary")}
          >
            {textoSin}
          </button>
        )}
        <MosaicoCategoria icono={actual} nombre={nombre || "Categoría"} className="h-12 w-12" paleta={paleta} tamanoIcono="h-6 w-6" />
        <span className="min-w-0 flex-1 text-xs text-text-3" aria-live="polite">
          {actual ? ETIQUETAS_ICONO[actual] : descripcionSin}
        </span>
      </div>
      {GRUPOS_ICONO.map((grupo, indiceGrupo) => (
        <div key={grupo.titulo}>
          <p className="kicker mb-1.5">{grupo.titulo}</p>
          <div className="flex flex-wrap gap-1.5">
            {grupo.claves.map((clave) => {
              const Icono = iconoDeCategoria(clave)!;
              const marcada = actual === clave;
              const primerTab = !permitirSinIcono && actual === null && indiceGrupo === 0 && grupo.claves[0] === clave;
              return (
                <button
                  key={clave} type="button" role="radio" aria-checked={marcada}
                  aria-label={ETIQUETAS_ICONO[clave]} title={ETIQUETAS_ICONO[clave]}
                  disabled={deshabilitado} ref={registrar(clave)} tabIndex={marcada || primerTab ? 0 : -1}
                  onClick={() => { onCambio(clave); onElegir?.(clave); }} onKeyDown={(e) => alTeclear(e, clave)}
                  className={cn(OPCION, marcada && "border-primary bg-brand-tint text-brand-text ring-1 ring-primary")}
                >
                  <Icono className="h-5 w-5" strokeWidth={1.75} aria-hidden />
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
