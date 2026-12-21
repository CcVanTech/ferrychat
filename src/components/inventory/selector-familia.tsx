"use client";

import { useId, useMemo } from "react";
import { Select } from "@/components/ui/select";
import type { IndiceFamilias } from "@/lib/familias";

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
    id: familia.id, ruta: indice.nombreRuta(familia.id),
  })), [indice]);
  const ruta = indice.nombreRuta(value);
  const falta = !opciones.some((o) => o.valor === value) && (!ruta || excluir?.has(value));
  return (
    <>
      <Select id={id} size={size} value={value} onChange={(e) => onCambio(e.target.value)}
        disabled={disabled} required={required} aria-describedby={ruta ? descripcion : undefined}>
        {opciones.map((o) => <option key={o.valor} value={o.valor} disabled={o.deshabilitada}>{o.etiqueta}</option>)}
        {falta && <option value={value} disabled>Familia no disponible</option>}
        {familias.filter((f) => !excluir?.has(f.id)).map((f) => <option key={f.id} value={f.id}>{f.ruta}</option>)}
      </Select>
      {ruta && <p id={descripcion} className="mt-1 break-words text-xs text-text-2">{ruta}</p>}
    </>
  );
}
