"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { SELECT } from "@/components/ferrychat-inventario/comunes";
import { personalizar, resumenDeEnvio, VARIABLES } from "@/lib/laboratorio";
import { llamar, type ClienteLab, type EnvioPrevio, type PlantillaLab } from "./tipos";

const BASE = "¡Hola {primer_nombre}! Esta semana tenemos precio especial en {ciudad}. Responde este mensaje si quieres tu cotización.";

export function Mensaje({ elegidos, segmentId, segmentoNombre, plantillas, historial, onEnviado }: {
  elegidos: ClienteLab[]; segmentId: string | null; segmentoNombre: string; plantillas: PlantillaLab[];
  historial: EnvioPrevio[]; onEnviado: (aviso: string) => Promise<void>;
}) {
  const [titulo, setTitulo] = useState("Promoción de la semana");
  const [texto, setTexto] = useState(BASE);
  const [plantillaId, setPlantillaId] = useState("");
  const [previaId, setPreviaId] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const previa = elegidos.find((c) => c.id === previaId) ?? elegidos[0];
  const resumen = resumenDeEnvio(elegidos, Boolean(plantillaId));
  const puede = elegidos.length > 0 && texto.trim() && titulo.trim() && !ocupado;

  async function enviar() {
    setOcupado(true); setError("");
    const fallo = await llamar("/api/laboratorio/enviar", "POST", {
      segmentId, title: titulo, body: texto, templateId: plantillaId || null, contactIds: elegidos.map((c) => c.id),
    });
    setOcupado(false);
    if (fallo) { setError(fallo); return; }
    await onEnviado(`Envío SIMULADO a ${elegidos.length} clientes: no se mandó nada a WhatsApp`);
  }

  return (
    <section aria-label="Mensaje" className="flex min-h-0 flex-col gap-2 overflow-y-auto rounded-lg border bg-card p-3 text-[13px]">
      <h3 className="text-sm font-bold">3. Mensaje a los {elegidos.length} elegidos</h3>
      <p className="text-xs text-text-2">Un solo mensaje; se prepara por separado para cada cliente con su nombre.</p>
      <Input value={titulo} maxLength={80} aria-label="Título del envío" onChange={(e) => setTitulo(e.target.value)} />
      <Textarea value={texto} rows={4} maxLength={1000} aria-label="Texto del mensaje" onChange={(e) => setTexto(e.target.value)} />
      <div className="flex flex-wrap gap-1.5">
        {VARIABLES.map((v) => (
          <button key={v} type="button" className="rounded-full border px-2 py-0.5 text-xs font-semibold hover:bg-accent" onClick={() => setTexto((t) => `${t} ${v}`)}>{v}</button>
        ))}
      </div>
      <label className="text-xs font-bold text-text-2">Vista previa para
        <select className={`${SELECT} mt-1 w-full`} value={previa?.id ?? ""} disabled={elegidos.length === 0} onChange={(e) => setPreviaId(e.target.value)}>
          {elegidos.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <div className="rounded-xl border border-success-soft bg-success-tint px-3 py-2 text-success-text" aria-label="Vista previa">
        {previa ? personalizar(texto, previa, segmentoNombre) : "Elige al menos un cliente para ver cómo le llegaría."}
      </div>
      <div className="rounded-lg border p-2">
        <p className="font-bold">Quién lo recibe (reglas de WhatsApp)</p>
        <p className="mt-1"><span className="rounded-full border border-success-soft bg-success-tint px-2 text-xs font-bold text-success-text">{resumen.textoLibre}</span> dentro de 24 h → texto libre, como lo escribiste</p>
        <p className="mt-1"><span className="rounded-full border border-warning-soft bg-warning-tint px-2 text-xs font-bold text-warning-text">{resumen.plantilla + resumen.omitidos}</span> fuera de 24 h → solo con plantilla aprobada por Meta</p>
        <label className="mt-2 block text-xs font-bold text-text-2">Plantilla aprobada
          <select className={`${SELECT} mt-1 w-full`} value={plantillaId} onChange={(e) => setPlantillaId(e.target.value)}>
            <option value="">Sin plantilla</option>
            {plantillas.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        {resumen.omitidos > 0 && (
          <p role="status" className="mt-1 text-xs font-semibold text-warning-text">
            {resumen.omitidos} clientes fuera de 24 h NO recibirían nada sin plantilla.{plantillas.length === 0 ? " Aún no hay plantillas aprobadas (Ajustes › Plantillas)." : ""}
          </p>
        )}
      </div>
      {error && <p role="alert" className="text-danger-text">{error}</p>}
      <Button className="h-10" disabled={!puede} onClick={() => void enviar()}>Enviar a {elegidos.length} (simulado)</Button>
      <div className="border-t pt-2">
        <p className="text-xs font-bold text-text-2">Historial de envíos simulados</p>
        {historial.length === 0 && <p className="text-xs text-text-3">Todavía no hay envíos.</p>}
        {historial.map((h) => (
          <p key={h.id} className="text-xs text-text-2">«{h.title}» · {new Date(h.createdAt).toLocaleDateString("es-EC", { day: "numeric", month: "short" })} · {h.total} clientes{h.segmentName ? ` · ${h.segmentName}` : ""}</p>
        ))}
      </div>
    </section>
  );
}
