"use client";

import { MapPin, Plus, Zap } from "lucide-react";

export const TEXTO_PEDIR_DATOS =
  "Para coordinar la entrega, ¿me ayuda con la calle principal y secundaria, número o lote, sector, ciudad y una referencia?";

const BOTON =
  "inline-flex h-9 items-center gap-1.5 rounded-md border bg-background px-3 text-[13px] font-semibold text-brand-ink hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Accesos de venta encima de la caja de respuesta. Nada se envía solo. */
export function AccionesVenta({
  onOfrecer, onPedirDatos, onRapidas,
}: { onOfrecer?: () => void; onPedirDatos?: () => void; onRapidas?: () => void }) {
  if (!onOfrecer && !onPedirDatos && !onRapidas) return null;
  return (
    <div role="group" aria-label="Acciones de venta" className="flex shrink-0 flex-wrap gap-2 border-t px-4 pt-2">
      {onOfrecer && (
        <button type="button" className={BOTON} onClick={onOfrecer}><Plus className="h-4 w-4" aria-hidden />Ofrecer producto</button>
      )}
      {onPedirDatos && (
        <button type="button" className={BOTON} onClick={onPedirDatos}><MapPin className="h-4 w-4" aria-hidden />Pedir datos de entrega</button>
      )}
      {onRapidas && (
        <button type="button" className={BOTON} onClick={onRapidas}><Zap className="h-4 w-4" aria-hidden />Respuestas rápidas</button>
      )}
    </div>
  );
}
