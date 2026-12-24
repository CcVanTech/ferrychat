"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { hashDeDetalle, leerParametroHash } from "@/lib/listado";
import { Tooltip } from "@/components/ui/tooltip";
import {
  CAJON_ANCHO_INICIAL, CAJON_MARGEN, anchoAlArrastrar, anchoAlArrastrarApretado,
  anchoEfectivoDeCajon, anchoEfectivoDeCajonApretado, anchoEfectivoDeCajonEn,
  anchoEfectivoDeCajonEnApretado, guardarAnchoCajonEn, limitarAnchoCajon,
  limitarAnchoCajonApretado, moverCajonConTecla, moverCajonConTeclaApretado,
  rangoDeAnchoCajon, rangoDeCajon,
} from "@/lib/cajon-ancho";

const DURACION_ANIMACION_MS = 200;
const FOCALIZABLES =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function almacenLocal(): Pick<Storage, "getItem" | "setItem"> | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function ranuraDom(): HTMLElement | null {
  return typeof document === "undefined" ? null : document.querySelector<HTMLElement>("[data-cajon-ranura]");
}

// El panel vive en una ranura del AppShell (tarjeta hermana de <main>). El
// contador evita repetir la animación al cambiar de un elemento a otro y la
// anchura de la ranura la anima el CSS a partir de data-abierto.
const ABIERTOS = new Set<string>();
function sincronizarRanura() {
  const slot = ranuraDom();
  if (!slot) return;
  slot.dataset.abierto = ABIERTOS.size > 0 ? "true" : "false";
  if (ABIERTOS.size === 0) delete slot.dataset.arrastrando;
}

/**
 * 080 / 120 — Cajón lateral de detalle.
 *
 * En escritorio (≥ 1024 px) es una tarjeta hermana del contenido en la
 * ranura del AppShell, con portal (mismo árbol React al cruzar el breakpoint:
 * no se pierde el estado de los formularios), alto de la tarjeta vecina,
 * divisor en el hueco y apertura/cierre animados (la ranura se abre y el
 * contenido del panel conserva su ancho fijo). Por debajo de 1024 px sigue
 * siendo exactamente el cajón fijo con velo de siempre.
 */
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
  onSalida,
}: {
  sinCabecera?: boolean;
  sinDesplazamiento?: boolean;
  abierto: boolean;
  titulo: ReactNode;
  kicker: string;
  onCerrar: () => void;
  children: ReactNode;
  pie?: ReactNode;
  acciones?: ReactNode;
  retorno: React.RefObject<HTMLElement | null>;
  sinRellenoVertical?: boolean;
  /** Se llama cuando termina la animación de salida (el panel ya no está). */
  onSalida?: () => void;
}) {
  const idPropio = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const cerrarRef = useRef<HTMLButtonElement>(null);
  const separadorRef = useRef<HTMLDivElement>(null);
  const alCerrar = useRef(onCerrar);
  alCerrar.current = onCerrar;
  const onSalidaRef = useRef(onSalida);
  onSalidaRef.current = onSalida;

  const [esEscritorio, setEsEscritorio] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches
  );
  const [renderizado, setRenderizado] = useState(abierto);
  const ultimosHijos = useRef<ReactNode>(children);
  const ultimoPie = useRef<ReactNode>(pie);
  const ultimoTitulo = useRef<ReactNode>(titulo);
  const ultimoKicker = useRef<string>(kicker);
  const ultimasAcciones = useRef<ReactNode>(acciones);
  if (abierto) {
    ultimosHijos.current = children;
    ultimoPie.current = pie;
    ultimoTitulo.current = titulo;
    ultimoKicker.current = kicker;
    ultimasAcciones.current = acciones;
  }

  useLayoutEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const actualizar = () => setEsEscritorio(mq.matches);
    actualizar();
    mq.addEventListener("change", actualizar);
    return () => mq.removeEventListener("change", actualizar);
  }, []);

  // Apertura inmediata; al cerrar se mantiene montado lo justo para ver la salida.
  useEffect(() => {
    if (abierto) {
      setRenderizado(true);
      return;
    }
    if (!renderizado) return;
    // Sin animación (móvil/tableta o movimiento reducido) la salida es inmediata:
    // el panel y su velo no se quedan 200 ms tapando los toques.
    const anima = esEscritorio && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!anima) {
      setRenderizado(false);
      onSalidaRef.current?.();
      return;
    }
    const t = setTimeout(() => {
      setRenderizado(false);
      onSalidaRef.current?.();
    }, DURACION_ANIMACION_MS);
    return () => clearTimeout(t);
  }, [abierto, renderizado, esEscritorio]);

  useLayoutEffect(() => {
    if (abierto) ABIERTOS.add(idPropio);
    else ABIERTOS.delete(idPropio);
    sincronizarRanura();
  }, [abierto, idPropio]);

  useLayoutEffect(
    () => () => {
      ABIERTOS.delete(idPropio);
      sincronizarRanura();
    },
    [idPropio]
  );

  // Ancho ajustable: límites calculados con el ancho REAL de la fila de
  // contenido (sin menú lateral ni márgenes), no con la ventana.
  const [ancho, setAncho] = useState(CAJON_ANCHO_INICIAL);
  const [rango, setRango] = useState(() => rangoDeCajon(1024, CAJON_MARGEN));
  const [arrastrando, setArrastrando] = useState(false);
  const anchoRef = useRef(CAJON_ANCHO_INICIAL);
  const sinAnimTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const arrastre = useRef<{
    pointerId: number; startX: number; startAncho: number; ultimo: number;
  } | null>(null);

  const medirEntorno = useCallback(() => {
    const slot = ranuraDom();
    const fila = slot?.parentElement;
    if (esEscritorio && fila) {
      const huecoCss = Number.parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue("--hueco")
      );
      return { disponible: fila.clientWidth, hueco: Number.isFinite(huecoCss) ? huecoCss : 12 };
    }
    return { disponible: typeof window === "undefined" ? 1440 : window.innerWidth, hueco: CAJON_MARGEN };
  }, [esEscritorio]);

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
    delete ranuraDom()?.dataset.arrastrando;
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

  const corregirAncho = useCallback(() => {
    const { disponible, hueco } = medirEntorno();
    const limites = esEscritorio ? rangoDeAnchoCajon(disponible, hueco) : rangoDeCajon(disponible, hueco);
    setRango((prev) => (prev.min === limites.min && prev.max === limites.max ? prev : limites));
    if (arrastre.current) return;
    const almacen = almacenLocal();
    const efectivo = almacen
      ? (esEscritorio ? anchoEfectivoDeCajonEnApretado(almacen, disponible, hueco) : anchoEfectivoDeCajonEn(almacen, disponible, hueco))
      : (esEscritorio ? anchoEfectivoDeCajonApretado(null, disponible, hueco) : anchoEfectivoDeCajon(null, disponible, hueco));
    anchoRef.current = efectivo;
    setAncho(efectivo);
    document.documentElement.style.setProperty("--cajon-ancho", `${efectivo}px`);
  }, [medirEntorno]);

  useEffect(() => {
    corregirAncho();
    window.addEventListener("resize", corregirAncho);
    let observador: ResizeObserver | undefined;
    const fila = ranuraDom()?.parentElement;
    if (fila && typeof ResizeObserver !== "undefined") {
      observador = new ResizeObserver(corregirAncho);
      observador.observe(fila);
    }
    return () => {
      window.removeEventListener("resize", corregirAncho);
      observador?.disconnect();
    };
  }, [corregirAncho]);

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

  useEffect(() => {
    if (!abierto && arrastre.current) terminarArrastre(false);
  }, [abierto, terminarArrastre]);
  useEffect(() => () => {
    if (sinAnimTimer.current) clearTimeout(sinAnimTimer.current);
    if (arrastre.current) {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      delete ranuraDom()?.dataset.arrastrando;
      try { separadorRef.current?.releasePointerCapture?.(arrastre.current.pointerId); } catch { /* ya no existe */ }
      arrastre.current = null;
    }
  }, []);

  function iniciarArrastre(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    const { disponible, hueco } = medirEntorno();
    setRango(esEscritorio ? rangoDeAnchoCajon(disponible, hueco) : rangoDeCajon(disponible, hueco));
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* sin captura: sigue el puntero */ }
    arrastre.current = {
      pointerId: e.pointerId, startX: e.clientX, startAncho: anchoRef.current, ultimo: anchoRef.current,
    };
    const slot = ranuraDom();
    if (slot) slot.dataset.arrastrando = "true";
    setArrastrando(true);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
  }

  function moverArrastre(e: ReactPointerEvent<HTMLDivElement>) {
    const actual = arrastre.current;
    if (!actual || actual.pointerId !== e.pointerId) return;
    const { disponible, hueco } = medirEntorno();
    const siguiente = esEscritorio
      ? anchoAlArrastrarApretado(actual.startAncho, e.clientX - actual.startX, disponible, hueco)
      : anchoAlArrastrar(actual.startAncho, e.clientX - actual.startX, disponible, hueco);
    if (siguiente === actual.ultimo) return;
    actual.ultimo = siguiente;
    anchoRef.current = siguiente;
    document.documentElement.style.setProperty("--cajon-ancho", `${siguiente}px`);
    separadorRef.current?.setAttribute("aria-valuenow", String(siguiente));
  }

  function cambiarAnchoInmediato(valor: number) {
    const slot = ranuraDom();
    if (slot) slot.dataset.arrastrando = "true";
    aplicarAncho(valor);
    if (sinAnimTimer.current) clearTimeout(sinAnimTimer.current);
    sinAnimTimer.current = setTimeout(() => {
      sinAnimTimer.current = null;
      if (!arrastre.current) delete ranuraDom()?.dataset.arrastrando;
    }, 350);
  }

  function restablecerAncho() {
    const { disponible, hueco } = medirEntorno();
    setRango(esEscritorio ? rangoDeAnchoCajon(disponible, hueco) : rangoDeCajon(disponible, hueco));
    cambiarAnchoInmediato(esEscritorio
      ? limitarAnchoCajonApretado(CAJON_ANCHO_INICIAL, disponible, hueco)
      : limitarAnchoCajon(CAJON_ANCHO_INICIAL, disponible, hueco));
  }

  function teclasSeparador(e: ReactKeyboardEvent<HTMLDivElement>) {
    const { disponible, hueco } = medirEntorno();
    const siguiente = esEscritorio
      ? moverCajonConTeclaApretado(anchoRef.current, e.key, disponible, hueco)
      : moverCajonConTecla(anchoRef.current, e.key, disponible, hueco);
    if (siguiente === null) return;
    e.preventDefault();
    e.stopPropagation();
    setRango(esEscritorio ? rangoDeAnchoCajon(disponible, hueco) : rangoDeCajon(disponible, hueco));
    cambiarAnchoInmediato(siguiente);
  }

  // Foco al abrir; de vuelta al disparador al cerrar.
  useEffect(() => {
    if (!abierto) return;
    const disparador = retorno.current;
    const detalleId = disparador?.getAttribute("data-detalle-id") ?? null;
    cerrarRef.current?.focus();
    return () => {
      const destino =
        disparador && disparador.isConnected
          ? disparador
          : detalleId
            ? document.querySelector<HTMLElement>(`[data-detalle-id="${CSS.escape(detalleId)}"]`)
            : null;
      destino?.focus();
      if (destino && document.activeElement !== destino) {
        destino.closest("li")?.querySelector<HTMLElement>('input[type="checkbox"]')?.focus();
      }
    };
  }, [abierto, retorno]);

  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Un diálogo modal abierto encima (p. ej. Privacidad y datos) consume su Escape.
        if (document.querySelector('[role="dialog"][aria-modal="true"]:not([data-cajon])')) return;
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

  if (!(abierto || renderizado)) return null;

  const contenido = abierto ? children : ultimosHijos.current;
  const pieVisible = abierto ? pie : ultimoPie.current;
  const tituloVisible = abierto ? titulo : ultimoTitulo.current;
  const kickerVisible = abierto ? kicker : ultimoKicker.current;
  const accionesVisibles = abierto ? acciones : ultimasAcciones.current;

  const panel = (
    <div
      data-cajon-raiz
      data-panel-abierto={abierto ? "true" : "false"}
      className="pointer-events-none absolute inset-0 flex justify-end overflow-hidden lg:overflow-visible"
    >
      <div
        aria-hidden
        data-cajon-fondo
        onClick={() => onCerrar()}
        className="pointer-events-auto absolute inset-0 bg-overlay lg:hidden"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal={esEscritorio ? undefined : true}
        aria-label={typeof tituloVisible === "string" ? tituloVisible : kickerVisible}
        data-cajon
        className={cn(
          "pointer-events-auto relative flex h-full w-full min-w-0 flex-col overflow-hidden bg-background shadow-lg",
          "max-lg:ml-auto max-lg:border-l sm:max-lg:max-w-[420px]",
          "lg:tarjeta"
        )}
      >
        <div className="cajon-panel flex h-full w-full min-w-0 flex-col max-lg:w-full lg:ml-auto lg:w-[var(--cajon-ancho)] lg:shrink-0">
          {!sinCabecera && (
            <div className="flex flex-none items-start justify-between gap-3 border-b px-[18px] pb-3.5 pt-4">
              <div className="min-w-0">
                <p className="kicker">{kickerVisible}</p>
                <h2 className="mt-0.5 flex flex-wrap items-center gap-2 break-words text-[19px] font-semibold leading-tight text-foreground">
                  {tituloVisible}
                </h2>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {accionesVisibles}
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
            {contenido}
          </div>
          {pieVisible && (
            <div className="flex flex-none flex-wrap gap-2 border-t px-[18px] py-3">{pieVisible}</div>
          )}
        </div>
      </div>
      <div className="pointer-events-auto absolute inset-y-0 left-[calc(-1*var(--hueco))] z-20 hidden w-[var(--hueco)] lg:flex">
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
    </div>
  );

  const destino = ranuraDom();
  return destino ? createPortal(panel, destino) : panel;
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
