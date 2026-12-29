"use client";

import { useId, useMemo } from "react";
import { Select } from "@/components/ui/select";
import { IconoFamilia } from "@/components/inventory/icono-familia";
import type { IndiceFamilias } from "@/lib/familias";
import { etiquetaOpcionFamilia, tipoIconoFamilia } from "@/lib/familias-icono";

/** El menú y el texto que queda visible muestran toda la ruta, incluso en móvil. */
export function SelectorFamilia({
  id, indice, value, onCambio, opciones = [], excluir, disabled, size, required,
}: {
  id: string;
  indice: IndiceFamilias;
  value: string;
  onCambio: (id: string) => void;
  opciones?: readonly { valor: string; etiqueta: string; deshabilitada?: boolean }[];
  excluir?: ReadonlySet<string>;
  disabled?: boolean;
  size?: "xs" | "default";
  required?: boolean;
}) {
  const descripcion = useId();
  const familias = useMemo(() => indice.filas().map(({ familia }) => ({
    id: familia.id,
    ruta: indice.nombreRuta(familia.id),
    icono: familia.icon ?? null,
  })), [indice]);
  const ruta = indice.nombreRuta(value);
  const iconoSeleccionado = ruta ? indice.porId.get(value)?.icon ?? null : null;
  const tipoSeleccionado = ruta ? tipoIconoFamilia(iconoSeleccionado) : null;
  // El emoji ya va dentro de la etiqueta de la opción; los iconos de lista (y el
  // fallback de familia sin ícono) se dibujan al lado del control nativo.
  const mostrarIconoAlLado = Boolean(ruta) && tipoSeleccionado !== "emoji";
  const falta = !opciones.some((o) => o.valor === value) && (!ruta || excluir?.has(value));
  return (
    <>
      <div className="flex min-w-0 items-center gap-1.5">
        {mostrarIconoAlLado && <IconoFamilia icono={iconoSeleccionado} className="shrink-0" />}
        <Select id={id} size={size} value={value} onChange={(e) => onCambio(e.target.value)}
          disabled={disabled} required={required} aria-describedby={ruta ? descripcion : undefined}
          className="min-w-0 flex-1">
          {opciones.map((o) => <option key={o.valor} value={o.valor} disabled={o.deshabilitada}>{o.etiqueta}</option>)}
          {falta && <option value={value} disabled>Familia no disponible</option>}
          {familias.filter((f) => !excluir?.has(f.id)).map((f) => (
            <option key={f.id} value={f.id}>{etiquetaOpcionFamilia(f.icono, f.ruta)}</option>
          ))}
        </Select>
      </div>
      {ruta && <p id={descripcion} className="mt-1 break-words text-xs text-text-2">{ruta}</p>}
    </>
  );
}
