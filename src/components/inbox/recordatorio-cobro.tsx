"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const aLocal = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/** Recordatorio de cobro del pedido. Es una nota para el negocio: no envía nada. */
export function RecordatorioCobro({
  at, nota, onGuardar,
}: {
  at: string | null;
  nota: string | null;
  onGuardar: (at: string | null, nota: string | null) => Promise<string | null>;
}) {
  const [cuando, setCuando] = useState(() => aLocal(at));
  // Ajustes › Pagos: si hay días sugeridos y aún no hay recordatorio, se propone la fecha.
  useEffect(() => {
    if (at) return;
    void fetch("/api/settings/business").then((r) => (r.ok ? r.json() : null)).then((n: { reminderDays: number | null } | null) => {
      if (n?.reminderDays) setCuando((c) => c || aLocal(new Date(Date.now() + n.reminderDays! * 86_400_000).toISOString()));
    }).catch(() => {});
  }, [at]);
  const [texto, setTexto] = useState(nota ?? "");
  const [estado, setEstado] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function guardar(fecha: string | null) {
    setOcupado(true); setEstado("");
    const fallo = await onGuardar(fecha ? new Date(fecha).toISOString() : null, texto.trim() || null);
    setOcupado(false);
    if (!fecha && !fallo) { setCuando(""); setTexto(""); }
    setEstado(fallo ?? (fecha ? "Recordatorio guardado." : "Recordatorio quitado."));
  }

  return (
    <section aria-label="Recordatorio de cobro" className="space-y-2 rounded-xl border p-3">
      <h4 className="text-[13px] font-bold">Recordatorio de cobro</h4>
      <label className="block text-xs font-semibold text-text-2">
        Fecha y hora
        <Input type="datetime-local" className="mt-1" value={cuando} onChange={(e) => setCuando(e.target.value)} />
      </label>
      <label className="block text-xs font-semibold text-text-2">
        Nota
        <Input maxLength={200} className="mt-1" placeholder="Cobrar saldo" value={texto} onChange={(e) => setTexto(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-9 px-3" disabled={ocupado || !cuando} onClick={() => void guardar(cuando)}>Guardar</Button>
        {at && <Button type="button" variant="ghost" className="h-9 px-3" disabled={ocupado} onClick={() => void guardar(null)}>Quitar</Button>}
      </div>
      <p role="status" className="text-xs text-text-3">{estado || "Solo lo ve su negocio; no se envía ningún mensaje."}</p>
    </section>
  );
}
