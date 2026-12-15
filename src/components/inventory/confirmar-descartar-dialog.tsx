"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { DialogoModal } from "@/components/ui/dialogo-modal";

/**
 * 081 (F3c) — «Hay cambios sin guardar». Aparece al cerrar el cajón o pasar a otro
 * artículo con la edición a medias. Esc = «Seguir editando» (la opción segura).
 */
export function ConfirmarDescartarDialog({ onSeguir, onDescartar }: { onSeguir: () => void; onDescartar: () => void }) {
  const tituloId = useId();
  const descId = useId();
  return (
    <DialogoModal role="alertdialog" etiquetadoPor={tituloId} onCerrar={onSeguir} cerrarConFondo={false}
      focoInicial="[data-seguir]" className="max-w-[420px] p-5">
      <h2 id={tituloId} className="text-[17px] font-semibold text-foreground">Hay cambios sin guardar</h2>
      <p id={descId} className="mt-2 text-sm text-text-2">
        Si sales ahora, se pierden los cambios que hiciste en este artículo.
      </p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="destructive" onClick={onDescartar}>Descartar cambios</Button>
        <Button size="sm" data-seguir onClick={onSeguir}>Seguir editando</Button>
      </div>
    </DialogoModal>
  );
}
