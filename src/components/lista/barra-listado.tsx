"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SkeletonDato } from "@/components/ui/skeleton";
import { Select } from "@/components/ui/select";
import { Tooltip } from "@/components/ui/tooltip";

/**
 * 080 — Barra de búsqueda de los listados (Pedidos, Inventario).
 *
 * Campo con lupa y botón de limpiar, un `select` de filtro configurable y el
 * contador «n de total». El texto se entrega con debounce (150 ms) para que
 * escribir no refiltre en cada tecla; `/` enfoca el campo desde cualquier lado
 * (salvo mientras se escribe en otro campo) y `Esc` limpia y suelta el foco.
 */

export type OpcionFiltro = { valor: string; etiqueta: string };

/** Selector extra de la barra (misma forma y accesibilidad que el de estado). */
export type FiltroExtraListado = {
  /** Nombre accesible del selector («Filtrar por entrega»). */
  etiqueta: string;
  valor: string;
  opciones: readonly OpcionFiltro[];
  onCambio: (valor: string) => void;
};

const DEBOUNCE_MS = 150;

function esEditable(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return (
    el.isContentEditable ||
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT"
  );
}

export function BarraListado({
  placeholder,
  ariaLabel,
  valor,
  onCambio,
  filtros,
  filtro,
  onFiltro,
  etiquetaFiltro,
  filtrosExtra,
  conteo,
  fecha,
  className,
  variante = "estandar",
  botonFiltros,
  buscadorLibre = false,
  conmutador,
  claseConmutador,
  filaEstrecha,
  reemplazo,
}: {
  placeholder: string;
  /** Nombre accesible del campo si no debe ser el placeholder (aditivo). */
  ariaLabel?: string;
  valor: string;
  onCambio: (texto: string) => void;
  /** Sin estas cuatro no hay `select` de filtro (Inventario filtra en su panel). */
  filtros?: readonly OpcionFiltro[];
  filtro?: string;
  onFiltro?: (valor: string) => void;
  etiquetaFiltro?: string;
  /** Selectores extra (p. ej. tipo de entrega), con la misma forma que el de estado. */
  filtrosExtra?: readonly FiltroExtraListado[];
  /** Sin esto no hay contador «n de total» (Inventario lo muestra junto a sus chips). */
  conteo?: { visibles: number; total: number; sinDatos?: boolean };
  /** Filtro de fecha u otro control extra, junto al select de estado. */
  fecha?: ReactNode;
  className?: string;
  /**
   * `"contenedor"`: la forma depende del ANCHO DEL CONTENIDO (container query `barra-pedidos`,
   * ver `globals.css`), no de la ventana. Ancho: buscador y controles en una fila. Estrecho:
   * buscador a todo el ancho y `botonFiltros` a su derecha; los controles se ocultan.
   */
  variante?: "estandar" | "contenedor";
  /** Solo con `variante="contenedor"`: el botón que abre los filtros cuando no caben en la fila. */
  botonFiltros?: ReactNode;
  /** Solo con `variante="contenedor"`: el buscador crece sin tope (`flex: 1 1 0`, mínimo 240 px) en la fila ancha. */
  buscadorLibre?: boolean;
  /**
   * El conmutador de vista del listado. Una sola instancia: con `variante="contenedor"` va al extremo derecho
   * de la fila ancha y, en la estrecha, a la derecha de la segunda fila; con `"estandar"`, al final de la fila.
   */
  conmutador?: ReactNode;
  /** Clase del contenedor del conmutador (p. ej. para ocultarlo por el ancho de la pestaña: sin hueco ni foco). */
  claseConmutador?: string;
  /** Solo con `variante="contenedor"`: segunda fila de la forma estrecha (p. ej. «Con saldo» y los chips activos), a la izquierda del conmutador. */
  filaEstrecha?: ReactNode;
  /**
   * Ranura (p. ej. la barra de lote) que SUSTITUYE a la barra mientras exista: ocupa su mismo sitio sin cambiarle el alto
   * (la barra sigue maquetada, solo `visibility: hidden`, así que no recibe foco ni se lee) y el conmutador de vista
   * no se mueve. El texto del buscador y los filtros se conservan: nada se desmonta.
   */
  reemplazo?: ReactNode;
}) {
  const contenedor = variante === "contenedor";
  const reemplazado = reemplazo != null && reemplazo !== false;
  const [texto, setTexto] = useState(valor);
  const inputRef = useRef<HTMLInputElement>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alCambiar = useRef(onCambio);
  alCambiar.current = onCambio;

  // Un cambio externo (p. ej. «Limpiar búsqueda» del estado vacío) manda.
  useEffect(() => { setTexto(valor); }, [valor]);
  useEffect(() => () => {
    if (temporizador.current) clearTimeout(temporizador.current);
  }, []);

  function programar(siguiente: string) {
    setTexto(siguiente);
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => alCambiar.current(siguiente), DEBOUNCE_MS);
  }

  function limpiar() {
    if (temporizador.current) clearTimeout(temporizador.current);
    setTexto("");
    alCambiar.current("");
  }

  const sustituida = useRef(reemplazado);
  sustituida.current = reemplazado;
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (esEditable(e.target)) return;
      // Con la ranura activa el buscador no está disponible: «/» no hace nada.
      if (sustituida.current) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, []);

  return (
    <div data-reemplazada={reemplazado ? "true" : undefined}
      className={cn("relative flex items-center", contenedor ? "bl-cont-raiz" : "flex-wrap gap-2.5",
        reemplazado && "[&>:not(.bl-conmutador):not(.bl-reemplazo)]:invisible", className)}>
      {/* Primero en el DOM (orden de Tab: la ranura, luego el conmutador); no ocupa sitio (absoluta) y deja pasar el puntero
          hacia el conmutador: solo sus controles lo reciben (ver `.barra-lote` en globals.css). */}
      {reemplazado && <div className="bl-reemplazo pointer-events-none absolute inset-x-0 top-1/2 z-10 -translate-y-1/2">{reemplazo}</div>}
      <div className={cn("flex h-[38px] min-w-0 items-center rounded-md border border-input bg-background focus-within:border-brand focus-within:ring-[3px] focus-within:ring-brand-soft",
        contenedor ? cn("bl-cont-buscar", buscadorLibre && "bl-cont-libre") : "flex-1 basis-[240px] sm:max-w-[340px]")}>
        <Search className="ml-2.5 h-[15px] w-[15px] shrink-0 text-text-3" aria-hidden />
        <input
          ref={inputRef}
          type="search"
          role="searchbox"
          value={texto}
          placeholder={placeholder}
          aria-label={ariaLabel ?? placeholder}
          autoComplete="off"
          onChange={(e) => programar(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            if (texto) {
              e.preventDefault();
              limpiar();
            } else {
              inputRef.current?.blur();
            }
          }}
          className="h-full max-sm:h-11 min-w-0 flex-1 appearance-none border-0 bg-transparent px-2 text-[13.5px] text-foreground placeholder:text-text-3 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {texto && (
          <Tooltip texto="Limpiar búsqueda">
            {(descrito) => (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                aria-describedby={descrito}
                onClick={() => { limpiar(); inputRef.current?.focus(); }}
                className="mr-1 grid h-[30px] w-[30px] shrink-0 place-items-center rounded-md text-text-3 hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
          </Tooltip>
        )}
      </div>
      {contenedor && botonFiltros}
      <div className={cn("min-w-0 flex-wrap items-center gap-2.5", contenedor ? "bl-cont-controles" : "flex")}>
        {fecha}
        {filtros && onFiltro && (
          <Select
            aria-label={etiquetaFiltro}
            value={filtro}
            onChange={(e) => onFiltro(e.target.value)}
            size="sm"
            className="max-w-full [&>select]:min-h-11 md:[&>select]:min-h-0"
          >
            {filtros.map((o) => (
              <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
            ))}
          </Select>
        )}
        {filtrosExtra?.map((f) => (
          <Select
            key={f.etiqueta}
            aria-label={f.etiqueta}
            value={f.valor}
            onChange={(e) => f.onCambio(e.target.value)}
            size="sm"
            className="max-w-full [&>select]:min-h-11 md:[&>select]:min-h-0"
          >
            {f.opciones.map((o) => (
              <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
            ))}
          </Select>
        ))}
        {conteo && (
          <p role="status" aria-live="polite" className="inline-flex min-h-4 items-center whitespace-nowrap text-[13px] font-semibold tabular-nums text-text-2">
            {conteo.sinDatos ? <SkeletonDato ancho="w-[68px]" /> : <>{conteo.visibles} de {conteo.total}</>}
          </p>
        )}
      </div>
      {contenedor && (
        <>
          {/* Forma estrecha: salto de fila, «Con saldo» y chips a la izquierda y el contador junto al conmutador. */}
          <span aria-hidden className="bp-solo-estrecha h-0 basis-full" />
          {filaEstrecha && (
            <div className="bp-solo-estrecha min-w-0 flex-[1_1_0] flex-wrap items-center gap-x-2">{filaEstrecha}</div>
          )}
          {conteo && (
            <p role="status" aria-live="polite" className="bp-solo-estrecha ml-auto inline-flex min-h-4 items-center whitespace-nowrap text-[12.5px] font-semibold tabular-nums text-text-3">
              {conteo.sinDatos ? <SkeletonDato ancho="w-[64px]" /> : <>{conteo.visibles} de {conteo.total}</>}
            </p>
          )}
        </>
      )}
      {conmutador && <div className={cn("bl-conmutador ml-auto flex shrink-0 items-center gap-2", claseConmutador)}>{conmutador}</div>}

    </div>
  );
}
