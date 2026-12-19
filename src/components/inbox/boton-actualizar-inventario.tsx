"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";
import { correrRecarga, type ResultadoRecarga } from "@/lib/recarga-inventario";

const ETIQUETA = "Actualizar inventario";

/**
 * «Actualizar inventario»: recarga a mano el stock y los precios. `onRecargar`
 * invalida la caché y vuelve a pedir el catálogo; si falla debe lanzar (así se
 * muestra «No se pudo actualizar el inventario»). Gira mientras carga y queda
 * deshabilitado y `aria-busy`. El resultado se anuncia en una región viva.
 */
export function BotonActualizarInventario({ onRecargar, className }: {
  onRecargar: () => Promise<void>;
  className?: string;
}) {
  const [cargando, setCargando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoRecarga | null>(null);
  const cerrojo = useRef(false);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Solo se limpia el aviso pendiente al desmontar. No se usa un flag «vivo»: en desarrollo
  // (StrictMode) el efecto se monta, se limpia y se vuelve a montar, y un flag puesto a false
  // en la limpieza dejaba el botón ocupado para siempre.
  useEffect(() => () => { if (temporizador.current) clearTimeout(temporizador.current); }, []);

  async function pulsar() {
    if (cerrojo.current) return;
    cerrojo.current = true;
    if (temporizador.current) clearTimeout(temporizador.current);
    setResultado(null);
    try {
      await correrRecarga(onRecargar, {
        empezar: () => setCargando(true),
        terminar: (r) => {
          cerrojo.current = false;
          setCargando(false);
          setResultado(r);
          temporizador.current = setTimeout(() => setResultado(null), 4000);
        },
      });
    } finally {
      cerrojo.current = false;
    }
  }

  return (
    <>
      <Tooltip texto={ETIQUETA}>
        {(d) => (
          <button type="button" aria-label={ETIQUETA} aria-describedby={d} aria-busy={cargando} disabled={cargando}
            onClick={() => void pulsar()}
            className={cn(
              "relative grid h-9 w-9 shrink-0 place-items-center rounded-full text-text-2 before:absolute before:-inset-1 before:content-[''] hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent",
              className,
            )}>
            <RefreshCw className={cn("h-4 w-4", cargando && "animate-spin motion-reduce:animate-none")} aria-hidden />
          </button>
        )}
      </Tooltip>
      <span role="status" className={resultado === "error" ? "min-w-0 truncate text-[11px] text-danger-text" : "sr-only"}>
        {resultado === "ok" ? "Inventario actualizado" : resultado === "error" ? "No se pudo actualizar el inventario" : ""}
      </span>
    </>
  );
}
