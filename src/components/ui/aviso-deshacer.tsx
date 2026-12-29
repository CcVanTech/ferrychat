"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Cuánto dura el aviso «Deshacer» tras cancelar. */
export const DURACION_DESHACER_MS = 10_000;

/**
 * 080 — Aviso con acción tras cancelar. `role="status"` (cortés, no roba el
 * foco ni interrumpe), sin modal: el resto de la interfaz sigue operable.
 * Se descarta con la X o, pasado el tiempo, solo; en ese caso no hace nada.
 * El plazo se cuenta desde que aparece y el aviso se reinicia si cambia
 * `clave` (otra cancelación).
 */
export function AvisoDeshacer({
  clave, mensaje, ocupado, onDeshacer, onCerrar, pausable = false,
}: {
  clave: string;
  mensaje: string;
  ocupado: boolean;
  onDeshacer: () => void;
  onCerrar: () => void;
  /**
   * Spec 100 — El plazo se pausa con el puntero o el foco encima y sigue con lo
   * que quedaba; botones de 44 px y por encima de un pie fijo.
   */
  pausable?: boolean;
}) {
  const alCerrar = useRef(onCerrar);
  alCerrar.current = onCerrar;
  const [encima, setEncima] = useState(false);
  const [conFoco, setConFoco] = useState(false);
  const restante = useRef(DURACION_DESHACER_MS);
  const claveDelPlazo = useRef(clave);
  const pausado = pausable && (encima || conFoco);

  useEffect(() => {
    if (claveDelPlazo.current !== clave) {
      claveDelPlazo.current = clave;
      restante.current = DURACION_DESHACER_MS;
    }
    if (pausado) return;
    const desde = Date.now();
    const t = setTimeout(() => alCerrar.current(), restante.current);
    return () => {
      clearTimeout(t);
      restante.current = Math.max(0, restante.current - (Date.now() - desde));
    };
  }, [clave, pausado]);

  return (
    <div className={cn("pointer-events-none fixed inset-x-0 z-[65] flex justify-center px-4", pausable ? "bottom-20" : "bottom-4")}>
      <div
        role="status"
        aria-live="polite"
        onPointerEnter={() => setEncima(true)}
        onPointerLeave={() => setEncima(false)}
        onFocus={() => setConFoco(true)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setConFoco(false); }}
        className={cn(
          "pointer-events-auto flex max-w-md items-center gap-3 rounded-lg border bg-card px-4 py-2.5 text-sm shadow-lg",
          pausable && "[&_button]:min-h-11 [&_button]:min-w-11 [&_button]:shrink-0",
        )}
      >
        <span className="text-foreground">{mensaje}</span>
        <Button size="sm" variant="outline" disabled={ocupado} onClick={onDeshacer}>Deshacer</Button>
        <button
          type="button"
          aria-label="Descartar aviso"
          onClick={onCerrar}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-text-3 hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
