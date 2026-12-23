"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { hashDeDetalle, leerParametroHash } from "@/lib/listado";

/**
 * 080 — Cajón lateral de detalle (Pedidos, Inventario).
 *
 * `role="dialog"` + `aria-modal`; se cierra con la X, el fondo y `Esc`. Al
 * abrir lleva el foco al botón de cerrar y al cerrar lo devuelve al elemento
 * que lo abrió. En escritorio (≥ lg) es un panel de 420 px que empuja el
 * contenido —quien lo usa pone `lg:pr-[444px]` mientras está abierto—; en
 * tablet es un panel de hasta 420 px con fondo; en móvil, pantalla completa.
 * El foco queda atrapado solo cuando el fondo tapa la pantalla (< lg).
 */

const FOCALIZABLES =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function CajonDetalle({
  abierto,
  titulo,
  kicker,
  onCerrar,
  children,
  pie,
  acciones,
  retorno,
  sinRellenoVertical = false,
  sinCabecera = false,
  sinDesplazamiento = false,
}: {
  /**
   * El contenido trae su propia cabecera (p. ej. el detalle de pedido: «← Pedidos», folio y
   * estado): el cajón no dibuja la suya para no duplicarla. Quien lo usa debe darle una forma
   * de cerrar (`onCerrar`); `Esc` y el fondo siguen cerrando.
   */
  sinCabecera?: boolean;
  /**
   * El contenido administra su propio desplazamiento y pie (cabecera y pie fijos, medio con
   * scroll): el cuerpo del cajón ni rellena ni se desplaza.
   */
  sinDesplazamiento?: boolean;
  abierto: boolean;
  titulo: ReactNode;
  kicker: string;
  onCerrar: () => void;
  children: ReactNode;
  /** Acciones fijas al pie (opcional). */
  pie?: ReactNode;
  /** Controles junto a la X de la cabecera (opcional). */
  acciones?: ReactNode;
  /** Elemento al que vuelve el foco al cerrar. */
  retorno: React.RefObject<HTMLElement | null>;
  /**
   * El cuerpo no lleva padding arriba ni abajo: lo necesitan los bloques `sticky` (vista previa
   * y pie) para pegarse a los bordes del área de scroll sin dejar un hueco por el que se vea
   * el contenido. Quien lo usa pone su propio espacio dentro del contenido.
   */
  sinRellenoVertical?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const cerrarRef = useRef<HTMLButtonElement>(null);
  const alCerrar = useRef(onCerrar);
  alCerrar.current = onCerrar;

  // Foco al abrir; de vuelta al disparador al cerrar.
  useEffect(() => {
    if (!abierto) return;
    const disparador = retorno.current;
    const detalleId = disparador?.getAttribute("data-detalle-id") ?? null;
    cerrarRef.current?.focus();
    return () => {
      // Si la lista se repintó y el nodo ya no existe, se busca su gemelo.
      const destino =
        disparador && disparador.isConnected
          ? disparador
          : detalleId
            ? document.querySelector<HTMLElement>(`[data-detalle-id="${CSS.escape(detalleId)}"]`)
            : null;
      destino?.focus();
      // El disparador puede haberse ocultado (el «⋮» de una tarjeta con selección): el foco va a su casilla.
      if (destino && document.activeElement !== destino) {
        destino.closest("li")?.querySelector<HTMLElement>('input[type="checkbox"]')?.focus();
      }
    };
  }, [abierto, retorno]);

  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        alCerrar.current();
        return;
      }
      if (e.key !== "Tab") return;
      if (!window.matchMedia("(max-width: 1023px)").matches) return;
      const nodos = panelRef.current?.querySelectorAll<HTMLElement>(FOCALIZABLES);
      if (!nodos || nodos.length === 0) return;
      const primero = nodos[0]!;
      const ultimo = nodos[nodos.length - 1]!;
      const activo = document.activeElement;
      if (e.shiftKey && activo === primero) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && activo === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [abierto]);

  // Móvil: el fondo no debe desplazarse bajo el cajón.
  useEffect(() => {
    if (!abierto) return;
    const mq = window.matchMedia("(max-width: 1023px)");
    if (!mq.matches) return;
    const previo = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previo; };
  }, [abierto]);

  if (!abierto) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-[60] flex justify-end overflow-hidden lg:p-3">
      <div
        aria-hidden
        data-cajon-fondo
        onClick={() => onCerrar()}
        className="pointer-events-auto absolute inset-0 bg-overlay lg:hidden"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={typeof titulo === "string" ? titulo : kicker}
        data-cajon
        className={cn(
          "pointer-events-auto relative flex h-full w-full min-w-0 flex-col bg-background shadow-lg",
          "sm:max-w-[420px] sm:border-l lg:max-w-[420px] lg:rounded-2xl lg:border"
        )}
      >
        {!sinCabecera && (
          <div className="flex flex-none items-start justify-between gap-3 border-b px-[18px] pb-3.5 pt-4">
            <div className="min-w-0">
              <p className="kicker">{kicker}</p>
              <h2 className="mt-0.5 flex flex-wrap items-center gap-2 break-words text-[19px] font-semibold leading-tight text-foreground">
                {titulo}
              </h2>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {acciones}
              <button
                ref={cerrarRef}
                type="button"
                aria-label="Cerrar detalle"
                onClick={() => onCerrar()}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-md border bg-background text-text-3 hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>
        )}
        <div
          className={cn(
            "min-h-0 flex-1",
            sinDesplazamiento
              ? "flex flex-col overflow-hidden"
              : cn("overflow-y-auto overscroll-contain px-[18px]", !sinRellenoVertical && "pb-[22px] pt-4")
          )}
        >
          {children}
        </div>
        {pie && (
          <div className="flex flex-none flex-wrap gap-2 border-t px-[18px] py-3">{pie}</div>
        )}
      </div>
    </div>
  );
}

/**
 * Qué detalle está abierto, reflejado en el hash (`#pedido=…`, `#articulo=…`)
 * para poder compartir el enlace. Una sola función abre y otra cierra; el
 * disparador se recuerda para devolverle el foco.
 */
export function useDetalleHash(clave: string) {
  const [id, setId] = useState<string | null>(null);
  const retorno = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const leer = () => setId(leerParametroHash(window.location.hash, clave));
    leer();
    window.addEventListener("hashchange", leer);
    return () => window.removeEventListener("hashchange", leer);
  }, [clave]);

  const abrir = useCallback(
    (siguiente: string, disparador?: HTMLElement | null) => {
      retorno.current = disparador ?? (document.activeElement as HTMLElement | null);
      const url = new URL(window.location.href);
      url.hash = hashDeDetalle(clave, siguiente);
      window.history.replaceState(null, "", url);
      setId(siguiente);
    },
    [clave]
  );

  const cerrar = useCallback(() => {
    const url = new URL(window.location.href);
    url.hash = "";
    url.searchParams.delete(clave);
    window.history.replaceState(null, "", url);
    setId(null);
  }, [clave]);

  return { id, abrir, cerrar, retorno };
}
