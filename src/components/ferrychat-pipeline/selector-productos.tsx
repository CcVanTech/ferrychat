"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { chip } from "@/components/ferrychat-inventario/comunes";
import { Input } from "@/components/ui/input";

export type ProductoElegible = { id: string; name: string; sku: string };

/** Lista de productos con buscador (nombre o SKU); lo marcado se conserva al cambiar el filtro. */
export function SelectorProductos({ productos, elegidos, onCambio }: {
  productos: ProductoElegible[];
  elegidos: string[];
  onCambio: (ids: string[]) => void;
}) {
  const [texto, setTexto] = useState("");
  const [verElegidos, setVerElegidos] = useState(false);
  const visibles = useMemo(() => {
    const q = texto.trim().toLowerCase();
    return productos.filter((p) =>
      (!verElegidos || elegidos.includes(p.id)) && (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)));
  }, [productos, texto, verElegidos, elegidos]);
  const alternar = (id: string, marcado: boolean) =>
    onCambio(marcado ? [...elegidos, id] : elegidos.filter((x) => x !== id));

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-text-3" />
        <Input
          className="pl-8" type="search" placeholder="Buscar por nombre o SKU" aria-label="Buscar productos"
          value={texto} onChange={(e) => setTexto(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
        <button type="button" aria-pressed={verElegidos} className={chip(verElegidos)} onClick={() => setVerElegidos(!verElegidos)}>
          {elegidos.length} seleccionados
        </button>
        {elegidos.length > 0 && (
          <button type="button" className="inline-flex items-center gap-1 text-xs text-text-2 underline" onClick={() => onCambio([])}>
            <X aria-hidden className="size-3" />Quitar todos
          </button>
        )}
        <span className="ml-auto text-xs text-text-3">{visibles.length} en la lista</span>
      </div>
      <ul className="max-h-40 overflow-y-auto rounded-md border bg-background p-2 text-[13px]">
        {visibles.length === 0 && <li className="text-text-3">Ningún producto coincide.</li>}
        {visibles.map((p) => (
          <li key={p.id}>
            <label className="flex items-center gap-2 py-0.5">
              <input type="checkbox" checked={elegidos.includes(p.id)} onChange={(e) => alternar(p.id, e.target.checked)} />
              {p.name} <span className="text-xs text-text-3">{p.sku}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
