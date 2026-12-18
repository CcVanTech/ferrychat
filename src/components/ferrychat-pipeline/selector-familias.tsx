"use client";

import { arbolDeFamilias, type Familia } from "@/lib/familias";

/** Familias y subfamilias de Inventario › Organización. Marcar una familia incluye todas sus subfamilias. */
export function SelectorFamilias({ familias, elegidas, onCambio }: {
  familias: Familia[];
  elegidas: string[];
  onCambio: (ids: string[]) => void;
}) {
  const alternar = (id: string, marcado: boolean) => onCambio(marcado ? [...elegidas, id] : elegidas.filter((x) => x !== id));
  const arbol = arbolDeFamilias(familias);
  if (arbol.length === 0) return <p className="text-[13px] text-text-3">Todavía no hay familias: créalas en Inventario › Organización.</p>;
  return (
    <ul aria-label="Familias" className="max-h-44 overflow-y-auto rounded-md border bg-background p-2 text-[13px]">
      {arbol.map((f) => {
        const completa = elegidas.includes(f.id);
        return (
          <li key={f.id} className="py-0.5">
            <label className="flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={completa} onChange={(e) => alternar(f.id, e.target.checked)} />
              {f.name}{f.hijas.length > 0 && <span className="text-xs font-normal text-text-3">{f.hijas.length === 1 ? "incluye su subfamilia" : `incluye sus ${f.hijas.length} subfamilias`}</span>}
            </label>
            {f.hijas.length > 0 && (
              <ul className="ml-6">
                {f.hijas.map((h) => (
                  <li key={h.id}>
                    <label className={`flex items-center gap-2 py-0.5 ${completa ? "text-text-3" : ""}`}>
                      <input type="checkbox" disabled={completa} checked={completa || elegidas.includes(h.id)} onChange={(e) => alternar(h.id, e.target.checked)} />
                      {h.name}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
