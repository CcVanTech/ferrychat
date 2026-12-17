"use client";

import { useState } from "react";
import { Search, Settings2 } from "lucide-react";
import { chip, SELECT } from "@/components/ferrychat-inventario/comunes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ETIQUETA_ORIGEN, ORIGENES } from "@/lib/direccion";
import { formatMoneyCents, parseMoneyToCents } from "@/lib/money";
import type { StageDto } from "@/lib/types";

export type FiltrosTablero = { texto: string; prioridad: string; origen: string; pago: "" | "debe" | "aldia" };
export const SIN_FILTROS: FiltrosTablero = { texto: "", prioridad: "", origen: "", pago: "" };

/** Colores del borde de cada columna: ganada verde, perdida roja, las demás rotan. */
const COLORES_ETAPA = ["#6366f1", "#0ea5e9", "#f59e0b", "#a855f7", "#14b8a6", "#ec4899"];
export function colorDeEtapa(stage: StageDto, indiceAbierta: number): string {
  if (stage.kind === "won") return "#16a34a";
  if (stage.kind === "lost") return "#dc2626";
  return COLORES_ETAPA[indiceAbierta % COLORES_ETAPA.length] ?? "#6366f1";
}

type Totales = { enCurso: number; ganado: number; porCobrar: string };

/** Buscador, filtros, totales, Etapas y Nuevo trato (como la maqueta). */
export function BarraPipeline({ filtros, onFiltros, totales, currency, onEtapas, puedeEtapas, onNuevo }: {
  filtros: FiltrosTablero;
  onFiltros: (f: FiltrosTablero) => void;
  totales: Totales;
  currency: string;
  onEtapas: () => void;
  puedeEtapas: boolean;
  onNuevo: () => void;
}) {
  const set = (c: Partial<FiltrosTablero>) => onFiltros({ ...filtros, ...c });
  const conSaldo = filtros.pago === "debe";
  return (
    <header className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-text-3" />
        <Input aria-label="Buscar trato" className="h-9 w-52 pl-8" placeholder="Trato, cliente o teléfono" value={filtros.texto} onChange={(e) => set({ texto: e.target.value })} />
      </div>
      <select aria-label="Prioridad" className={`${SELECT} h-9 w-auto`} value={filtros.prioridad} onChange={(e) => set({ prioridad: e.target.value })}>
        <option value="">Prioridad</option><option value="alta">Alta</option><option value="media">Media</option><option value="baja">Baja</option><option value="sin">Sin prioridad</option>
      </select>
      <select aria-label="Origen" className={`${SELECT} h-9 w-auto`} value={filtros.origen} onChange={(e) => set({ origen: e.target.value })}>
        <option value="">Origen</option>{ORIGENES.map((o) => <option key={o} value={o}>{ETIQUETA_ORIGEN[o]}</option>)}
      </select>
      <select aria-label="Pago" className={`${SELECT} h-9 w-auto`} value={filtros.pago} onChange={(e) => set({ pago: e.target.value as FiltrosTablero["pago"] })}>
        <option value="">Pago</option><option value="debe">Con saldo</option><option value="aldia">Al día</option>
      </select>
      <button type="button" aria-pressed={conSaldo} className={chip(conSaldo)} onClick={() => set({ pago: conSaldo ? "" : "debe" })}>Con saldo</button>
      <p className="ml-auto text-xs text-text-2">
        En curso <b>{formatMoneyCents(totales.enCurso, currency)}</b> · Ganado <b>{formatMoneyCents(totales.ganado, currency)}</b> · Por cobrar <b>{totales.porCobrar}</b>
      </p>
      {puedeEtapas && <Button variant="outline" size="sm" onClick={onEtapas}><Settings2 className="h-4 w-4" /> Etapas</Button>}
      <Button size="sm" onClick={onNuevo}>＋ Nuevo trato</Button>
    </header>
  );
}

/** Alta de un trato: crea el contacto (con su teléfono) y su tarjeta en la etapa elegida. */
export function NuevoTrato({ stages, currency, onCerrar, onCreado }: {
  stages: StageDto[];
  currency: string;
  onCerrar: () => void;
  onCreado: () => void;
}) {
  const abiertas = stages.filter((s) => s.kind === "open");
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [etapa, setEtapa] = useState(abiertas[0]?.id ?? "");
  const [monto, setMonto] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  async function crear() {
    setError(""); setGuardando(true);
    const r = await fetch("/api/contacts", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: nombre.trim(), phone: telefono.replace(/\D/g, ""), stageId: etapa }),
    }).catch(() => null);
    const d = r ? ((await r.json().catch(() => null)) as { error?: { message?: string }; lead?: { id: string } } | null) : null;
    if (!r?.ok) { setGuardando(false); setError(d?.error?.message ?? "No se pudo crear el trato"); return; }
    const cents = monto.trim() ? parseMoneyToCents(monto) : null;
    if (d?.lead?.id && cents !== null && cents > 0) {
      await fetch(`/api/pipeline/leads/${d.lead.id}`, {
        method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ amountCents: cents }),
      }).catch(() => null);
    }
    onCreado();
  }

  return (
    <div role="dialog" aria-label="Nuevo trato" className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
      <div className="w-full max-w-sm space-y-3 rounded-xl border bg-background p-4 shadow-pop">
        <h3 className="text-[15px] font-bold">Nuevo trato</h3>
        <label className="block text-xs font-semibold text-text-2">Cliente *<Input className="mt-1" value={nombre} maxLength={120} onChange={(e) => setNombre(e.target.value)} /></label>
        <label className="block text-xs font-semibold text-text-2">Teléfono con código de país *<Input className="mt-1" inputMode="numeric" placeholder="5939XXXXXXXX" value={telefono} onChange={(e) => setTelefono(e.target.value)} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs font-semibold text-text-2">Etapa
            <select className={`${SELECT} mt-1 w-full`} value={etapa} onChange={(e) => setEtapa(e.target.value)}>
              {abiertas.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-text-2">Monto ({currency})<Input className="mt-1" inputMode="decimal" placeholder="opcional" value={monto} onChange={(e) => setMonto(e.target.value)} /></label>
        </div>
        {error && <p role="alert" className="text-[13px] text-danger-text">{error}</p>}
        <div className="flex gap-2">
          <Button disabled={guardando || !nombre.trim() || telefono.replace(/\D/g, "").length < 7} onClick={() => void crear()}>Crear trato</Button>
          <Button variant="ghost" onClick={onCerrar}>Cancelar</Button>
        </div>
      </div>
    </div>
  );
}
