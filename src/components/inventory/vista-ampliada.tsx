"use client";

import { useId } from "react";
import { X } from "lucide-react";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import type { AparienciaArticulo } from "@/lib/inventario-apariencia";

/**
 * 081 (F3c) — La imagen del artículo en grande, con el ajuste y el fondo
 * elegidos (aunque aún no estén guardados). Esc, la X o un clic fuera lo cierran.
 */
export function VistaAmpliada({
  nombre, imagenUrl, icono, apariencia, onCerrar,
}: {
  nombre: string;
  imagenUrl?: string | null;
  icono?: string | null;
  apariencia: AparienciaArticulo;
  onCerrar: () => void;
}) {
  const tituloId = useId();
  return (
    <DialogoModal etiquetadoPor={tituloId} onCerrar={onCerrar} className="max-w-[560px] p-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id={tituloId} className="min-w-0 truncate text-sm font-semibold text-foreground">{nombre}</h2>
        <button
          type="button" aria-label="Cerrar vista ampliada" onClick={onCerrar}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-md border bg-background text-text-3 hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <MiniaturaArticulo nombre={nombre} imagenUrl={imagenUrl} icono={icono} apariencia={apariencia} tamano="lg"
        className="rounded-lg border-0 ring-1 ring-border" />
      <p className="mt-2 text-[11px] text-text-3">Así se ve en la tarjeta, con el ajuste y el fondo elegidos.</p>
    </DialogoModal>
  );
}
