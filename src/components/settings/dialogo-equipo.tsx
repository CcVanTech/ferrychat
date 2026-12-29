"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { cn } from "@/lib/utils";

/** 123 — Diálogo centrado para crear en Equipo; en teléfono, a pantalla completa. */
export function DialogoEquipo({
  titulo, ocupado = false, onCerrar, cerrable = true, ancho = false, pie, children,
}: {
  titulo: string;
  ocupado?: boolean;
  onCerrar: () => void;
  /** `false` mientras se muestra algo que no se puede volver a consultar. */
  cerrable?: boolean;
  /** Más ancho (dos columnas). */
  ancho?: boolean;
  /** Pie fijo, siempre visible. */
  pie?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const encabezado = useRef<HTMLHeadingElement>(null);

  // Un botón que se deshabilita o desaparece suelta el foco: se recupera para
  // que Escape y el atrapado de Tab sigan funcionando.
  useEffect(() => {
    if (!ocupado && document.activeElement === document.body) encabezado.current?.focus();
  });

  return (
    <DialogoModal
      pantallaCompletaMovil
      scrollEnPanel={false}
      className={cn("flex flex-col", ancho ? "sm:max-w-2xl" : "sm:max-w-md")}
      etiquetadoPor={id}
      focoInicial="[data-titulo]"
      onCerrar={() => { if (cerrable) onCerrar(); }}
      cerrarConFondo={false}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b px-5 py-3">
        <h3 id={id} ref={encabezado} data-titulo tabIndex={-1} className="text-base font-bold tracking-tight focus:outline-none">
          {titulo}
        </h3>
        {cerrable && (
          <Button variant="ghost" className="h-9 w-9 shrink-0 p-0" aria-label="Cerrar" onClick={onCerrar}>
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 text-sm">{children}</div>
      {pie && <div className="shrink-0 border-t px-5 py-3">{pie}</div>}
    </DialogoModal>
  );
}
