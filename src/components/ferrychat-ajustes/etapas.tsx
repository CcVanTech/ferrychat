"use client";

import { useCallback, useEffect, useState } from "react";
import { StageManager } from "@/components/pipeline/stage-manager";
import { Button } from "@/components/ui/button";
import type { StageDto } from "@/lib/types";

const TIPO = { open: "", won: " · ganado, etapa fija", lost: " · perdido, etapa fija" } as const;

/** Etapas del pipeline: la lista y, con un botón, renombrar, ordenar, agregar o borrar. */
export function Etapas() {
  const [etapas, setEtapas] = useState<StageDto[] | null>(null);
  const [editando, setEditando] = useState(false);
  const [error, setError] = useState("");
  const cargar = useCallback(async () => {
    const r = await fetch("/api/pipeline/stages").catch(() => null);
    if (!r?.ok) { setError("No se pudieron cargar las etapas."); return; }
    setEtapas(((await r.json()) as { stages: StageDto[] }).stages);
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  if (error) return <p role="alert" className="text-sm text-danger-text">{error}</p>;
  if (!etapas) return <p role="status" className="text-sm text-text-3">Cargando etapas…</p>;
  return (
    <section className="max-w-2xl space-y-3 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold">Etapas del pipeline</h3>
        <Button className="h-9" onClick={() => setEditando(true)}>Editar etapas</Button>
      </div>
      <ol className="divide-y text-[13px]">
        {[...etapas].sort((a, b) => a.position - b.position).map((s) => (
          <li key={s.id} className="py-2"><b>{s.name}</b><span className="text-text-3">{TIPO[s.kind as keyof typeof TIPO] ?? ""}</span></li>
        ))}
      </ol>
      <p className="text-xs text-text-3">Cambiar el nombre no borra el historial. Al borrar una etapa con tratos se pide a cuál moverlos.</p>
      {editando && <StageManager stages={etapas} onClose={() => { setEditando(false); void cargar(); }} onChanged={() => void cargar()} />}
    </section>
  );
}
