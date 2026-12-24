"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { hashDeDetalle, leerParametroHash } from "@/lib/listado";
import { Tooltip } from "@/components/ui/tooltip";
import {
  CAJON_ANCHO_INICIAL, anchoAlArrastrar, anchoEfectivoDeCajon, anchoEfectivoDeCajonEn,
  guardarAnchoCajonEn, limitarAnchoCajon, moverCajonConTecla, rangoDeCajon,
} from "@/lib/cajon-ancho";

function almacenLocal(): Pick<Storage, "getItem" | "setItem"> | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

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
  const separadorRef = useRef<HTMLDivElement>(null);
  const alCerrar = useRef(onCerrar);
  alCerrar.current = onCerrar;

  // 119 — ancho ajustable: una sola variable CSS compartida por todos los cajones.
  const [ancho, setAncho] = useState(CAJON_ANCHO_INICIAL);
  const [rango, setRango] = useState(() => rangoDeCajon(1440));
  const [arrastrando, setArrastrando] = useState(false);
  const anchoRef = useRef(CAJON_ANCHO_INICIAL);
  const arrastre = useRef<{
    pointerId: number; startX: number; startAncho: number; ultimo: number;
  } | null>(null);

  const aplicarAncho = useCallback((valor: number, persistir = true) => {
    anchoRef.current = valor;
    setAncho(valor);
    document.documentElement.style.setProperty("--cajon-ancho", `${valor}px`);
    if (persistir) {
      const almacen = almacenLocal();
      if (almacen) guardarAnchoCajonEn(almacen, valor);
    }
  }, []);

  const terminarArrastre = useCallback((commit: boolean, pointerId?: number) => {
    const actual = arrastre.current;
    if (!actual || (pointerId !== undefined && actual.pointerId !== pointerId)) return;
    arrastre.current = null;
    setArrastrando(false);
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
    try {
      if (separadorRef.current?.hasPointerCapture?.(actual.pointerId)) {
        separadorRef.current.releasePointerCapture(actual.pointerId);
      }
    } catch {
      // el puntero ya no existe
    }
    if (commit) {
      aplicarAncho(actual.ultimo);
    } else {
      aplicarAncho(actual.startAncho, false);
    }
  }, [aplicarAncho]);

  // La variable existe aunque el cajón esté cerrado: al abrir ya mide lo recordado (sin 420→480).
  useEffect(() => {
    const corregir = () => {
      const ventana = window.innerWidth;
      const limites = rangoDeCajon(ventana);
      setRango(limites);
      const almacen = almacenLocal();
      // El recorte por ventana es solo EFECTIVO: nunca pisa la preferencia guardada.
      const efectivo = almacen
        ? anchoEfectivoDeCajonEn(almacen, ventana)
        : anchoEfectivoDeCajon(null, ventana);
      if (!arrastre.current) {
        anchoRef.current = efectivo;
        setAncho(efectivo);
        document.documentElement.style.setProperty("--cajon-ancho", `${efectivo}px`);
      }
    };
    corregir();
    window.addEventListener("resize", corregir);
    return () => window.removeEventListener("resize", corregir);
  }, []);

  // Escape a mitad del arrastre cancela y restaura; no cierra el cajón ni deja estado colgado.
  useEffect(() => {
    if (!arrastrando) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      terminarArrastre(false);
    };
    document.addEventListener("keydown", alTeclear, true);
    return () => document.removeEventListener("keydown", alTeclear, true);
  }, [arrastrando, terminarArrastre]);

  // Si el cajón se cierra a mitad del arrastre, se suelta todo.
  useEffect(() => {
    if (!abierto && arrastre.current) terminarArrastre(false);
  }, [abierto, terminarArrastre]);
  useEffect(() => () => {
    if (arrastre.current) {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      try { separadorRef.current?.releasePointerCapture?.(arrastre.current.pointerId); } catch { /* ya no existe */ }
      arrastre.current = null;
    }
  }, []);

  function iniciarArrastre(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    const limites = rangoDeCajon(window.innerWidth);
    setRango(limites);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* sin captura: sigue el puntero */ }
    arrastre.current = {
      pointerId: e.pointerId, startX: e.clientX, startAncho: anchoRef.current, ultimo: anchoRef.current,
    };
    setArrastrando(true);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
  }

  function moverArrastre(e: ReactPointerEvent<HTMLDivElement>) {
    const actual = arrastre.current;
    if (!actual || actual.pointerId !== e.pointerId) return;
    const siguiente = anchoAlArrastrar(actual.startAncho, e.clientX - actual.startX, window.innerWidth);
    if (siguiente === actual.ultimo) return;
    actual.ultimo = siguiente;
    anchoRef.current = siguiente;
    document.documentElement.style.setProperty("--cajon-ancho", `${siguiente}px`);
    separadorRef.current?.setAttribute("aria-valuenow", String(siguiente));
  }

  function restablecerAncho() {
    const limites = rangoDeCajon(window.innerWidth);
    setRango(limites);
    aplicarAncho(limitarAnchoCajon(CAJON_ANCHO_INICIAL, window.innerWidth));
  }

  function teclasSeparador(e: ReactKeyboardEvent<HTMLDivElement>) {
    const siguiente = moverCajonConTecla(anchoRef.current, e.key, window.innerWidth);
    if (siguiente === null) return;
    e.preventDefault();
    e.stopPropagation();
    setRango(rangoDeCajon(window.innerWidth));
    aplicarAncho(siguiente);
  }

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
          "cajon-panel pointer-events-auto relative flex h-full w-full min-w-0 flex-col bg-background shadow-lg",
          "sm:max-w-[420px] sm:border-l lg:w-[var(--cajon-ancho)] lg:max-w-none lg:rounded-2xl lg:border"
        )}
      >
        <div className="absolute inset-y-0 -left-3 z-20 hidden w-3 lg:flex">
          <Tooltip texto="Arrastra para ajustar · doble clic para restablecer" oculto={arrastrando} className="flex h-full w-full">
            {(descrito) => (
              <div
                ref={separadorRef}
                role="separator"
                aria-orientation="vertical"
                aria-label="Ancho del panel"
                aria-valuenow={ancho}
                aria-valuemin={rango.min}
                aria-valuemax={rango.max}
                aria-describedby={descrito}
                data-divisor-cajon
                tabIndex={0}
                onPointerDown={iniciarArrastre}
                onPointerMove={moverArrastre}
                onPointerUp={(e) => terminarArrastre(true, e.pointerId)}
                onPointerCancel={(e) => terminarArrastre(false, e.pointerId)}
                onLostPointerCapture={(e) => {
                  if (arrastre.current?.pointerId === e.pointerId) terminarArrastre(false, e.pointerId);
                }}
                onDoubleClick={(e) => { e.preventDefault(); restablecerAncho(); }}
                onKeyDown={teclasSeparador}
                className="group flex h-full w-full cursor-col-resize touch-none select-none items-center justify-center focus-visible:outline-none"
              >
                <span
                  aria-hidden
                  className={cn(
                    "h-12 w-[3px] rounded-full bg-text-3 opacity-70 transition-all duration-150 motion-reduce:transition-none",
                    "group-hover:bg-foreground group-hover:opacity-100 group-focus-visible:bg-foreground group-focus-visible:opacity-100",
                    arrastrando && "bg-foreground opacity-100"
                  )}
                />
              </div>
            )}
          </Tooltip>
        </div>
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
