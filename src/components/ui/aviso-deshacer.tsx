"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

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
  clave, mensaje, ocupado, onDeshacer, onCerrar,
}: {
  clave: string;
  mensaje: string;
  ocupado: boolean;
  onDeshacer: () => void;
  onCerrar: () => void;
}) {
  const alCerrar = useRef(onCerrar);
  alCerrar.current = onCerrar;

  useEffect(() => {
    const t = setTimeout(() => alCerrar.current(), DURACION_DESHACER_MS);
    return () => clearTimeout(t);
  }, [clave]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[65] flex justify-center px-4">
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-auto flex max-w-md items-center gap-3 rounded-lg border bg-card px-4 py-2.5 text-sm shadow-lg"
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
