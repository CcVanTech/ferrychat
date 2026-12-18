"use client";

import { useCallback, useEffect, useState } from "react";
import { Mensaje } from "./mensaje";
import { Clientes } from "./clientes";
import { Segmentos } from "./segmentos";
import type { DatosLab } from "./tipos";

/** Laboratorio: segmentos de clientes y un mensaje personalizado por WhatsApp (siempre SIMULADO en esta versión). */
export function Laboratorio() {
  const [datos, setDatos] = useState<DatosLab | null>(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [segmentoId, setSegmentoId] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());

  const cargar = useCallback(async () => {
    const r = await fetch("/api/laboratorio").catch(() => null);
    if (!r?.ok) { setError("No se pudo cargar el Laboratorio. Recarga la página."); return; }
    setError("");
    setDatos((await r.json()) as DatosLab);
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const segmento = datos?.segmentos.find((s) => s.id === segmentoId) ?? null;
  const clientes = (datos?.clientes ?? []).filter((c) => !segmentoId || c.segmentId === segmentoId);
  // Al cambiar de segmento se marcan todos sus clientes: lo normal es escribirles a todos.
  useEffect(() => { setMarcados(new Set(clientes.map((c) => c.id))); }, [segmentoId, datos?.clientes.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const cambiado = async (texto: string) => { setAviso(texto); await cargar(); };
  const marcar = (ids: string[], si: boolean) =>
    setMarcados((m) => { const s = new Set(m); ids.forEach((id) => (si ? s.add(id) : s.delete(id))); return s; });
  const elegidos = clientes.filter((c) => marcados.has(c.id));

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <p role="note" className="shrink-0 border-b border-warning-soft bg-warning-tint px-4 py-2 text-[13px] font-bold text-warning-text">
        SIMULADO · Por ahora nada se envía a WhatsApp: el envío queda registrado para revisar cómo saldría.
      </p>
      {aviso && <p role="status" className="shrink-0 border-b bg-success-tint px-4 py-2 text-[13px] font-semibold text-success-text">✓ {aviso}</p>}
      {error && <p role="alert" className="p-4 text-sm text-danger-text">{error}</p>}
      {!datos && !error && <p role="status" className="p-4 text-sm text-text-3">Cargando Laboratorio…</p>}
      {datos && (
        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-3 overflow-auto p-3 lg:grid-cols-[270px_minmax(0,1fr)_400px]">
          <Segmentos segmentos={datos.segmentos} elegido={segmentoId} onElegir={setSegmentoId} total={datos.clientes.length} onCambio={cambiado} />
          <Clientes titulo={segmento?.name ?? "Todos los clientes"} clientes={clientes} segmentos={datos.segmentos} marcados={marcados} onMarcar={marcar} onCambio={cambiado} />
          <Mensaje elegidos={elegidos} segmentId={segmentoId} segmentoNombre={segmento?.name ?? ""} plantillas={datos.plantillas} historial={datos.historial} onEnviado={cambiado} />
        </div>
      )}
    </div>
  );
}
