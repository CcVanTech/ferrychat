"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SELECT } from "@/components/ferrychat-inventario/comunes";
import { llamar, type ClienteLab, type SegmentoDto } from "./tipos";

export function Clientes({ titulo, clientes, segmentos, marcados, onMarcar, onCambio }: {
  titulo: string; clientes: ClienteLab[]; segmentos: SegmentoDto[]; marcados: ReadonlySet<string>;
  onMarcar: (ids: string[], marcar: boolean) => void; onCambio: (aviso: string) => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const texto = q.trim().toLowerCase();
  const visibles = clientes.filter((c) => !texto || [c.name, c.phone, c.city].some((v) => v?.toLowerCase().includes(texto)));

  async function mover(c: ClienteLab, segmentId: string) {
    const fallo = await llamar("/api/laboratorio/asignar", "POST", { contactId: c.id, segmentId: segmentId || null });
    if (fallo) { setError(fallo); return; }
    setError("");
    await onCambio(`${c.name}: segmento actualizado`);
  }

  return (
    <section aria-label="Clientes" className="flex min-h-0 flex-col rounded-lg border bg-card">
      <div className="flex items-center justify-between gap-2 border-b p-3">
        <h3 className="text-sm font-bold">2. Clientes de «{titulo}»</h3>
        <span className="text-xs font-bold tabular-nums text-text-2">{clientes.length} · {marcados.size} elegidos</span>
      </div>
      <div className="flex gap-2 p-3">
        <Input value={q} placeholder="Buscar por nombre, teléfono o ciudad…" aria-label="Buscar cliente" onChange={(e) => setQ(e.target.value)} />
        <Button variant="outline" className="h-9" onClick={() => onMarcar(visibles.map((c) => c.id), true)}>Todos</Button>
        <Button variant="outline" className="h-9" onClick={() => onMarcar(visibles.map((c) => c.id), false)}>Ninguno</Button>
      </div>
      {error && <p role="alert" className="px-3 text-[13px] text-danger-text">{error}</p>}
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {visibles.map((c) => (
          <li key={c.id} className="flex items-center gap-2.5 border-t px-3 py-2 text-[13px]">
            <input type="checkbox" aria-label={`Elegir a ${c.name}`} checked={marcados.has(c.id)} onChange={(e) => onMarcar([c.id], e.target.checked)} />
            <span className="min-w-0 flex-1">
              <strong className="block truncate">{c.name}</strong>
              <span className="text-xs text-text-2">{c.phone ?? "sin teléfono"}{c.city ? ` · ${c.city}` : ""}</span>
            </span>
            <select className={cn(SELECT, "h-8 w-32")} aria-label={`Segmento de ${c.name}`} value={c.segmentId ?? ""} onChange={(e) => void mover(c, e.target.value)}>
              <option value="">Sin segmento</option>
              {segmentos.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <span className={cn("whitespace-nowrap rounded-full border px-2 text-xs font-semibold",
              c.dentro ? "border-success-soft bg-success-tint text-success-text" : "border-warning-soft bg-warning-tint text-warning-text")}>
              {c.dentro ? "Dentro de 24 h · texto libre" : "Fuera de 24 h · plantilla"}
            </span>
          </li>
        ))}
        {visibles.length === 0 && <li className="p-4 text-sm text-text-3">No hay clientes con esa búsqueda o en este segmento.</li>}
      </ul>
    </section>
  );
}
