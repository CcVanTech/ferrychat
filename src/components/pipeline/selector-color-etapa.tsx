"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  TONOS_ETAPA,
  nombreDeTono,
  type TonoEtapa,
} from "@/lib/pipeline-colores";

/** Muestra por tono: solo tokens de tema, nunca hex. */
export const PUNTO_TONO: Record<TonoEtapa, string> = {
  neutral: "bg-text-3",
  brand: "bg-brand",
  warning: "bg-warning",
  success: "bg-success",
  danger: "bg-danger",
};

/** Borde interior sutil que separa el color del fondo en claro y oscuro. */
const BORDE_MUESTRA =
  "border border-[color-mix(in_srgb,var(--bg-raised)_45%,transparent)]";

const ANCHO_MENU = 192;
const MARGEN = 8;
const SEPARACION = 6;

type Posicion = { top: number; left: number };

/**
 * 138 — Selector de color de una etapa: botón cuadrado con el color actual que
 * abre un menú de cinco muestras con su nombre. El menú va en portal a
 * `document.body` (para que ningún `overflow` del diálogo lo recorte), alineado
 * a la izquierda del botón y se voltea hacia arriba si no cabe abajo. Teclado
 * (flechas, Inicio/Fin, Escape devuelve el foco al botón), clic fuera cierra y
 * en móvil respeta el área táctil de 44 px.
 */
export function SelectorColorEtapa({
  tono,
  deshabilitado = false,
  onElegir,
}: {
  tono: TonoEtapa;
  deshabilitado?: boolean;
  onElegir: (tono: TonoEtapa) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [posicion, setPosicion] = useState<Posicion | null>(null);
  const idMenu = useId();
  const boton = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const opciones = useRef<Array<HTMLButtonElement | null>>([]);
  const enfoqueInicial = useRef(false);
  const devolverFoco = useRef(false);
  const nombre = nombreDeTono(tono);

  const posicionar = useCallback(() => {
    const b = boton.current;
    if (!b) return;
    const r = b.getBoundingClientRect();
    const alto = menu.current?.offsetHeight ?? TONOS_ETAPA.length * 36 + 8;
    let left = r.left;
    if (left + ANCHO_MENU > window.innerWidth - MARGEN) {
      left = window.innerWidth - MARGEN - ANCHO_MENU;
    }
    if (left < MARGEN) left = MARGEN;
    let top = r.bottom + SEPARACION;
    if (top + alto > window.innerHeight - MARGEN) {
      const arriba = r.top - SEPARACION - alto;
      top =
        arriba >= MARGEN
          ? arriba
          : Math.max(MARGEN, window.innerHeight - MARGEN - alto);
    }
    setPosicion({ top, left });
  }, []);

  useEffect(() => {
    if (!abierto) return;
    // Espera a que el menú esté posicionado (visible) para poder enfocarlo.
    if (!posicion || enfoqueInicial.current) return;
    enfoqueInicial.current = true;
    const indice = TONOS_ETAPA.findIndex((t) => t.id === tono);
    opciones.current[Math.max(0, indice)]?.focus();
  }, [abierto, posicion, tono]);

  useEffect(() => {
    if (abierto) return;
    enfoqueInicial.current = false;
    // Al elegir, el botón queda `disabled` mientras guarda: recupera el foco
    // en cuanto vuelve a estar disponible.
    if (deshabilitado || !devolverFoco.current) return;
    devolverFoco.current = false;
    boton.current?.focus();
  }, [abierto, deshabilitado]);

  useEffect(() => {
    if (!abierto) return;

    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // En captura: el diálogo padre escucha Escape en burbuja y no debe
        // cerrarse cuando el que se cierra es el menú.
        e.stopPropagation();
        setAbierto(false);
        boton.current?.focus();
      }
    };
    const alTocar = (e: PointerEvent) => {
      const objetivo = e.target as Node;
      if (boton.current?.contains(objetivo) || menu.current?.contains(objetivo)) {
        return;
      }
      setAbierto(false);
    };
    document.addEventListener("keydown", alTeclear, true);
    document.addEventListener("pointerdown", alTocar);
    return () => {
      document.removeEventListener("keydown", alTeclear, true);
      document.removeEventListener("pointerdown", alTocar);
    };
  }, [abierto, tono]);

  useLayoutEffect(() => {
    if (!abierto) return;
    posicionar();
    const alMover = () => posicionar();
    window.addEventListener("scroll", alMover, true);
    window.addEventListener("resize", alMover);
    return () => {
      window.removeEventListener("scroll", alMover, true);
      window.removeEventListener("resize", alMover);
    };
  }, [abierto, posicionar]);

  function cerrarConFoco() {
    setAbierto(false);
    boton.current?.focus();
  }

  function elegir(valor: TonoEtapa) {
    setPosicion(null);
    setAbierto(false);
    devolverFoco.current = true;
    boton.current?.focus();
    onElegir(valor);
  }

  function teclasMenu(e: React.KeyboardEvent<HTMLDivElement>) {
    const actuales = opciones.current.filter((x): x is HTMLButtonElement =>
      Boolean(x)
    );
    if (actuales.length === 0) return;
    const i = actuales.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      actuales[(i + 1 + actuales.length) % actuales.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      actuales[(i - 1 + actuales.length) % actuales.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      actuales[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      actuales[actuales.length - 1]?.focus();
    } else if (e.key === "Escape") {
      e.stopPropagation();
      cerrarConFoco();
    } else if (e.key === "Tab") {
      cerrarConFoco();
    }
  }

  return (
    <div className="relative shrink-0">
      <button
        ref={boton}
        type="button"
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? idMenu : undefined}
        aria-label={`Color de la etapa: ${nombre}`}
        disabled={deshabilitado}
        onClick={() => {
          devolverFoco.current = false;
          if (abierto) {
            setAbierto(false);
          } else {
            setPosicion(null);
            setAbierto(true);
          }
        }}
        onKeyDown={(e) => {
          if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !abierto) {
            e.preventDefault();
            devolverFoco.current = false;
            setPosicion(null);
            setAbierto(true);
          } else if (e.key === "Escape" && abierto) {
            e.stopPropagation();
            cerrarConFoco();
          }
        }}
        className={cn(
          "relative grid h-7 w-7 shrink-0 place-items-center rounded-[8px] transition-[box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-raised)] disabled:opacity-50 max-sm:h-11 max-sm:w-11 max-sm:rounded-[10px]",
          BORDE_MUESTRA,
          PUNTO_TONO[tono],
          !abierto &&
            "hover:ring-2 hover:ring-[color-mix(in_srgb,var(--ring)_35%,transparent)]",
          abierto && "ring-2 ring-ring ring-offset-2 ring-offset-[var(--bg-raised)]"
        )}
      />
      {abierto &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menu}
            id={idMenu}
            role="menu"
            aria-label="Elegir color de la etapa"
            onKeyDown={teclasMenu}
            style={{
              position: "fixed",
              top: posicion?.top ?? 0,
              left: posicion?.left ?? 0,
              width: ANCHO_MENU,
              visibility: posicion ? undefined : "hidden",
            }}
            className="z-[100] rounded-xl border bg-popover p-1 shadow-pop"
          >
            {TONOS_ETAPA.map((t, i) => {
              const activa = t.id === tono;
              return (
                <button
                  key={t.id}
                  ref={(el) => {
                    opciones.current[i] = el;
                  }}
                  type="button"
                  role="menuitemradio"
                  aria-checked={activa}
                  onClick={() => elegir(t.id)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-[13px] transition-colors focus-visible:outline-none max-sm:min-h-11",
                    activa
                      ? "bg-brand-tint text-brand-ink hover:bg-brand-tint focus-visible:bg-brand-tint"
                      : "hover:bg-accent focus-visible:bg-accent"
                  )}
                >
                  <span
                    aria-hidden
                    className={cn("h-4 w-4 shrink-0 rounded-[4px]", BORDE_MUESTRA, PUNTO_TONO[t.id])}
                  />
                  <span className="flex-1 truncate">{t.nombre}</span>
                  {activa && (
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  )}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
}
