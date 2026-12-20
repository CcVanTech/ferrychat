"use client";

import { useId } from "react";
import { Select } from "@/components/ui/select";
import { ETIQUETA_ORIGEN, ORIGENES_CONTACTO, esOrigenContacto, type OrigenContacto } from "@/lib/origen-contacto";

/**
 * 087 — «Origen del cliente» en la ficha del contacto.
 * // PROVISIONAL PROV-04: lista cerrada (ver `src/lib/origen-contacto.ts`).
 * Se prellena al crear el contacto; aquí se corrige a mano y esa decisión manda.
 */
export function OrigenContacto({ valor, onCambio, deshabilitado }: {
  valor: OrigenContacto | null;
  onCambio: (origen: OrigenContacto | null) => void;
  deshabilitado?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3 border-b px-4 py-2.5">
      <label htmlFor={id} className="text-[13px] font-semibold text-foreground">Origen del cliente</label>
      <Select id={id} size="xs" className="w-40 shrink-0" value={valor ?? ""} disabled={deshabilitado}
        onChange={(e) => onCambio(esOrigenContacto(e.target.value) ? e.target.value : null)}>
        <option value="">Sin dato</option>
        {ORIGENES_CONTACTO.map((o) => <option key={o} value={o}>{ETIQUETA_ORIGEN[o]}</option>)}
      </Select>
    </div>
  );
}
