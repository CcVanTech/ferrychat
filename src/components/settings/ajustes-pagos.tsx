"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { CasillaSeleccion } from "@/components/ui/casilla";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { pagosSchema, type AjustesDePagos } from "@/lib/negocio-ajustes";

const CAMPOS = [
  { id: "bank", label: "Banco", max: 80 },
  { id: "accountType", label: "Tipo de cuenta", max: 40 },
  { id: "accountNumber", label: "Número de cuenta", max: 40 },
  { id: "holder", label: "Titular", max: 120 },
  { id: "holderId", label: "Identificación del titular", max: 30 },
] as const;

export function AjustesPagos({ inicial }: { inicial: AjustesDePagos }) {
  const [ajustes, setAjustes] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const enVuelo = useRef(false);
  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (enVuelo.current) return;
    const parsed = pagosSchema.safeParse(ajustes);
    setAviso("");
    if (!parsed.success) { setError("Revisa las formas de pago y los datos de transferencia."); return; }
    enVuelo.current = true;
    setOcupado(true);
    setError("");
    try {
      const r = await fetch("/api/settings/payments", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data),
      });
      const data = await r.json();
      if (!r.ok) { setError(data.error?.message ?? "No se pudieron guardar los ajustes."); return; }
      setAjustes(data.payments as AjustesDePagos);
      setAviso("Ajustes de pagos guardados.");
    } catch {
      setError("No se pudieron guardar los ajustes. Vuelve a intentar.");
    } finally {
      enVuelo.current = false;
      setOcupado(false);
    }
  }

  function cambiarDato(campo: keyof AjustesDePagos["transfer"], valor: string) {
    setAjustes((a) => ({ ...a, transfer: { ...a.transfer, [campo]: valor } }));
  }

  return (
    <div className="w-full max-w-2xl space-y-5">
      <header>
        <p className="kicker">Negocio</p>
        <h1 className="mt-1 text-xl font-semibold">Pagos</h1>
        <p className="mt-1 text-sm text-text-2">Elige cómo registra abonos el equipo. No se procesa ningún pago desde aquí.</p>
      </header>
      <form onSubmit={(e) => void guardar(e)} className="space-y-4">
        <fieldset disabled={ocupado} className="min-w-0 rounded-2xl border bg-card p-4">
          <legend className="px-1 text-sm font-semibold">Formas de pago activas</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {ajustes.methods.map((m) => (
              <label key={m.key} className="flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm [overflow-wrap:anywhere]">
                <CasillaSeleccion checked={m.active} etiqueta={m.label} onChange={() => setAjustes((a) => ({
                  ...a, methods: a.methods.map((x) => x.key === m.key ? { ...x, active: !x.active } : x),
                }))} />
                {m.label}
              </label>
            ))}
          </div>
          {!ajustes.methods.some((m) => m.active) && <p className="mt-2 text-sm text-warning-text">Sin formas activas no se podrán registrar abonos.</p>}
        </fieldset>
        <fieldset disabled={ocupado} className="min-w-0 rounded-2xl border bg-card p-4">
          <legend className="px-1 text-sm font-semibold">Datos de transferencia</legend>
          <p className="mb-3 text-xs text-text-2">Se guardan, pero aún no se usan al cobrar: no aparecen en el pedido ni en los mensajes.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {CAMPOS.map(({ id, label, max }) => (
              <label key={id} className="min-w-0 text-sm font-medium">{label}
                <Input className="mt-1" maxLength={max} value={ajustes.transfer[id]} onChange={(e) => cambiarDato(id, e.target.value)} />
              </label>
            ))}
            <label className="min-w-0 text-sm font-medium sm:col-span-2">Nota
              <Textarea className="mt-1" rows={2} maxLength={300} value={ajustes.transfer.note} onChange={(e) => cambiarDato("note", e.target.value)} />
            </label>
          </div>
        </fieldset>
        {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
        {aviso && <p role="status" className="text-sm text-success-text">{aviso}</p>}
        <Button type="submit" className="min-h-11" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar cambios"}</Button>
      </form>
    </div>
  );
}
