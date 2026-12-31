"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

const PREFIJO = "seccion-plegable:";

/** Lee el estado guardado; `null` si no hay clave, no hay sessionStorage o no hay dato. */
export function leerPlegado(clave: string | undefined): boolean | null {
  if (!clave || typeof sessionStorage === "undefined") return null;
  try {
    const v = sessionStorage.getItem(PREFIJO + clave);
    return v === "1" ? true : v === "0" ? false : null;
  } catch { return null; }
}

export function guardarPlegado(clave: string | undefined, abierto: boolean): void {
  if (!clave || typeof sessionStorage === "undefined") return;
  try { sessionStorage.setItem(PREFIJO + clave, abierto ? "1" : "0"); } catch { /* modo privado */ }
}

/**
 * Sección con cabecera-botón: icono, título y, a la derecha, un resumen de una
 * línea (útil cuando está plegada). El cuerpo plegado es `inert` (sin foco ni
 * lectores) pero sigue montado para no perder lo escrito. Con `clave` recuerda
 * el estado durante la sesión de la pestaña; se lee tras montar para no
 * desajustar la hidratación.
 */
export function SeccionPlegable({
  titulo, icono, resumen, defaultOpen = false, clave, children, className, secundaria = false, alRas = false, resumenSoloPlegada = false, avisoPlegada,
  abierto: controlado, onAlternar, encabezado = false,
}: {
  titulo: string;
  icono?: ReactNode;
  resumen?: ReactNode;
  defaultOpen?: boolean;
  clave?: string;
  children: ReactNode;
  className?: string;
  /** Jerarquía baja: título más pequeño y sin peso, para lo que se consulta de paso. */
  secundaria?: boolean;
  /** Icono y flecha a ras del contenido vecino; el hover sigue sobresaliendo 4 px. */
  alRas?: boolean;
  /** El resumen solo se ve con la sección plegada: abierta, el contenido ya lo dice. */
  resumenSoloPlegada?: boolean;
  /** Contenido que sigue visible aunque la sección esté plegada (errores y pendientes). */
  avisoPlegada?: ReactNode;
  /** Controlada desde fuera (p. ej. «Expandir todo»); exige `onAlternar`. */
  abierto?: boolean;
  onAlternar?: (abierto: boolean) => void;
  /** Sección principal de la página: el botón va dentro de un `h2` y el título es más grande. */
  encabezado?: boolean;
}) {
  const idCuerpo = useId();
  const [propio, setAbierto] = useState(defaultOpen);
  const abierto = controlado ?? propio;
  useEffect(() => {
    const guardado = leerPlegado(clave);
    if (guardado !== null) setAbierto(guardado);
  }, [clave]);

  function alternar() {
    const siguiente = !abierto;
    setAbierto(siguiente);
    onAlternar?.(siguiente);
    guardarPlegado(clave, siguiente);
  }

  const verResumen = resumen != null && !(resumenSoloPlegada && abierto);

  const cabecera = (
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls={idCuerpo}
        onClick={alternar}
        className={cn("flex min-h-11 w-full items-center gap-2 rounded-lg px-1 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", secundaria ? "text-[13px] font-medium text-text-2" : "text-sm font-semibold text-foreground", alRas && "-mx-1 w-[calc(100%+0.5rem)]", encabezado && "text-lg font-bold tracking-tight")}
      >
        {icono && <span className="shrink-0 text-muted-foreground" aria-hidden>{icono}</span>}
        <span className="shrink-0">{titulo}</span>
        {verResumen && (
          <span className="ml-auto min-w-0 truncate text-xs font-normal text-muted-foreground">{resumen}</span>
        )}
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", !verResumen && "ml-auto", abierto && "rotate-180")}
          aria-hidden
        />
      </button>
  );

  return (
    <section className={className}>
      {encabezado ? <h2>{cabecera}</h2> : cabecera}
      {!abierto && avisoPlegada}
      <div id={idCuerpo} inert={!abierto} hidden={!abierto}>{children}</div>
    </section>
  );
}
