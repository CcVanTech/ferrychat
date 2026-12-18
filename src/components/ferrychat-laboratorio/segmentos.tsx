"use client";

import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { COLORES_SEGMENTO } from "@/lib/laboratorio";
import { cn } from "@/lib/utils";
import { COLOR_HEX, llamar, type SegmentoDto } from "./tipos";

type Edicion = { id: string | null; name: string; description: string; color: string };

export function Segmentos({ segmentos, elegido, onElegir, total, onCambio }: {
  segmentos: SegmentoDto[]; elegido: string | null; onElegir: (id: string | null) => void; total: number;
  onCambio: (aviso: string) => Promise<void>;
}) {
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [error, setError] = useState("");

  async function guardar() {
    if (!edicion) return;
    const cuerpo = { name: edicion.name, description: edicion.description || null, color: edicion.color };
    const fallo = edicion.id
      ? await llamar(`/api/laboratorio/segmentos/${edicion.id}`, "PATCH", cuerpo)
      : await llamar("/api/laboratorio/segmentos", "POST", cuerpo);
    if (fallo) { setError(fallo); return; }
    setEdicion(null); setError("");
    await onCambio(edicion.id ? "Segmento actualizado" : `Segmento «${edicion.name.trim()}» creado`);
  }
  async function borrar(s: SegmentoDto) {
    if (!window.confirm(`¿Eliminar «${s.name}»? Sus ${s.count} clientes quedan sin segmento; no se borra ninguno.`)) return;
    const fallo = await llamar(`/api/laboratorio/segmentos/${s.id}`, "DELETE");
    if (fallo) { setError(fallo); return; }
    if (elegido === s.id) onElegir(null);
    await onCambio(`Segmento «${s.name}» eliminado`);
  }

  return (
    <section aria-label="Segmentos" className="flex min-h-0 flex-col rounded-lg border bg-card p-3">
      <h3 className="mb-2 text-sm font-bold">1. Segmentos</h3>
      <ul className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
        <li>
          <button type="button" aria-pressed={elegido === null} onClick={() => onElegir(null)}
            className={cn("w-full rounded-lg border px-3 py-2 text-left text-[13px]", elegido === null ? "border-brand bg-brand-tint text-brand-ink" : "hover:bg-accent")}>
            <strong>Todos los clientes</strong> <span className="text-text-3">{total}</span>
          </button>
        </li>
        {segmentos.map((s) => (
          <li key={s.id} className={cn("flex items-start gap-1 rounded-lg border px-3 py-2 text-[13px]", elegido === s.id ? "border-brand bg-brand-tint" : "hover:bg-accent")}>
            <button type="button" aria-pressed={elegido === s.id} onClick={() => onElegir(s.id)} className="min-w-0 flex-1 text-left">
              <span className="flex items-center justify-between gap-2">
                <strong className="flex min-w-0 items-center gap-2 break-words">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLOR_HEX[s.color] }} aria-hidden />{s.name}
                </strong>
                <span className="rounded-full border px-2 text-xs font-semibold">{s.count}</span>
              </span>
              {s.description && <span className="block text-xs text-text-2">{s.description}</span>}
            </button>
            <button type="button" aria-label={`Editar ${s.name}`} className="grid h-7 w-7 place-items-center rounded-md text-text-3 hover:bg-accent"
              onClick={() => setEdicion({ id: s.id, name: s.name, description: s.description ?? "", color: s.color })}><Pencil className="h-3.5 w-3.5" /></button>
            <button type="button" aria-label={`Eliminar ${s.name}`} className="grid h-7 w-7 place-items-center rounded-md text-text-3 hover:bg-accent hover:text-danger-text"
              onClick={() => void borrar(s)}><Trash2 className="h-3.5 w-3.5" /></button>
          </li>
        ))}
        {segmentos.length === 0 && <li className="py-2 text-sm text-text-3">Todavía no hay segmentos. Crea el primero.</li>}
      </ul>
      {error && <p role="alert" className="mt-2 text-[13px] text-danger-text">{error}</p>}
      {edicion ? (
        <div className="mt-2 space-y-2 rounded-lg border p-2">
          <Input value={edicion.name} maxLength={40} placeholder="Nombre (ej. Comprador decidido)" aria-label="Nombre del segmento"
            onChange={(e) => setEdicion({ ...edicion, name: e.target.value })} />
          <Input value={edicion.description} maxLength={200} placeholder="Qué clientes entran aquí" aria-label="Descripción"
            onChange={(e) => setEdicion({ ...edicion, description: e.target.value })} />
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Color">
            {COLORES_SEGMENTO.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={edicion.color === c} aria-label={c}
                onClick={() => setEdicion({ ...edicion, color: c })}
                className={cn("h-6 w-6 rounded-full border-2", edicion.color === c ? "border-foreground" : "border-transparent")} style={{ background: COLOR_HEX[c] }} />
            ))}
          </div>
          <div className="flex gap-2">
            <Button className="h-8" disabled={!edicion.name.trim()} onClick={() => void guardar()}>Guardar</Button>
            <Button variant="outline" className="h-8" onClick={() => { setEdicion(null); setError(""); }}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" className="mt-2 h-9" onClick={() => setEdicion({ id: null, name: "", description: "", color: "indigo" })}>＋ Nuevo segmento</Button>
      )}
    </section>
  );
}
