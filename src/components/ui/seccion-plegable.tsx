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
  titulo, icono, resumen, defaultOpen = false, clave, children, className, avisoPlegada,
}: {
  titulo: string;
  icono?: ReactNode;
  resumen?: ReactNode;
  defaultOpen?: boolean;
  clave?: string;
  children: ReactNode;
  className?: string;
  /** Contenido que sigue visible aunque la sección esté plegada (pendientes accionables). */
  avisoPlegada?: ReactNode;
}) {
  const idCuerpo = useId();
  const [abierto, setAbierto] = useState(defaultOpen);
  useEffect(() => {
    const guardado = leerPlegado(clave);
    if (guardado !== null) setAbierto(guardado);
  }, [clave]);

  function alternar() {
    const siguiente = !abierto;
    setAbierto(siguiente);
    guardarPlegado(clave, siguiente);
  }

  return (
    <section className={className}>
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls={idCuerpo}
        onClick={alternar}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg px-1 text-left text-sm font-semibold text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {icono && <span className="shrink-0 text-muted-foreground" aria-hidden>{icono}</span>}
        <span className="shrink-0">{titulo}</span>
        {resumen != null && (
          <span className="ml-auto min-w-0 truncate text-xs font-normal text-muted-foreground">{resumen}</span>
        )}
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", resumen == null && "ml-auto", abierto && "rotate-180")}
          aria-hidden
        />
      </button>
      {!abierto && avisoPlegada}
      <div id={idCuerpo} inert={!abierto} hidden={!abierto}>{children}</div>
    </section>
  );
}
