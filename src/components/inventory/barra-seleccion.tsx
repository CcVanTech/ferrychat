"use client";

import { Button } from "@/components/ui/button";
import { textoSeleccionados } from "@/lib/inventario-seleccion";

/** Barra sobre la tabla con la selección múltiple; la pantalla la muestra con al menos uno elegido. */
export function BarraSeleccion({
  cantidad,
  ocupado,
  onDesactivar,
  onExportar,
  onEliminar,
  onCancelar,
}: {
  cantidad: number;
  ocupado: boolean;
  onDesactivar: () => void;
  onExportar: () => void;
  onEliminar: () => void;
  onCancelar: () => void;
}) {
  return (
    <div role="toolbar" aria-label="Acciones de la selección"
      className="mt-2 flex shrink-0 flex-wrap items-center gap-2 rounded-xl border bg-subtle px-3 py-2">
      <p aria-live="polite" className="mr-auto text-[13px] font-semibold text-foreground">
        {textoSeleccionados(cantidad)}
      </p>
      <Button size="sm" variant="outline" disabled={ocupado} onClick={onDesactivar}>Desactivar</Button>
      <Button size="sm" variant="outline" disabled={ocupado} onClick={onExportar}>Exportar selección</Button>
      <Button size="sm" variant="destructive" disabled={ocupado} onClick={onEliminar}>Eliminar…</Button>
      <Button size="sm" variant="ghost" disabled={ocupado} onClick={onCancelar}>Cancelar</Button>
    </div>
  );
}
