"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { empresaSchema, type AjustesDeEmpresa } from "@/lib/negocio-ajustes";

/** 092 — Ajustes › Empresa: el remitente que se imprime en las etiquetas de envío. */
export function AjustesEmpresa({ inicial }: { inicial: AjustesDeEmpresa }) {
  const [ajustes, setAjustes] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const enVuelo = useRef(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (enVuelo.current) return;
    const parsed = empresaSchema.safeParse(ajustes);
    setAviso("");
    if (!parsed.success) { setError("Revisa los datos: alguno es demasiado largo."); return; }
    enVuelo.current = true;
    setOcupado(true);
    setError("");
    try {
      const r = await fetch("/api/settings/company", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data),
      });
      const data = await r.json();
      if (!r.ok) { setError(data.error?.message ?? "No se pudieron guardar los datos de la empresa."); return; }
      setAjustes(data.company as AjustesDeEmpresa);
      setAviso("Datos de la empresa guardados.");
    } catch {
      setError("No se pudieron guardar los datos. Vuelve a intentar.");
    } finally {
      enVuelo.current = false;
      setOcupado(false);
    }
  }

  return (
    <div className="w-full max-w-2xl space-y-5">
      <header>
        <p className="kicker">Negocio</p>
        <h1 className="mt-1 text-xl font-semibold">Empresa</h1>
        <p className="mt-1 text-sm text-text-2">
          Es el remitente que se imprime en las etiquetas de envío. Si dejas el nombre vacío se usa el nombre de la marca.
        </p>
      </header>
      <form onSubmit={(e) => void guardar(e)} className="space-y-4">
        <fieldset disabled={ocupado} className="min-w-0 space-y-3 rounded-2xl border bg-card p-4">
          <legend className="px-1 text-sm font-semibold">Remitente</legend>
          <label className="block min-w-0 text-sm font-medium">Nombre comercial
            <Input className="mt-1" maxLength={120} value={ajustes.tradeName}
              onChange={(e) => setAjustes((a) => ({ ...a, tradeName: e.target.value }))} />
          </label>
          <label className="block min-w-0 text-sm font-medium">Dirección
            <Textarea className="mt-1" rows={3} maxLength={300} value={ajustes.address}
              onChange={(e) => setAjustes((a) => ({ ...a, address: e.target.value }))} />
          </label>
          <label className="block min-w-0 text-sm font-medium">Teléfono del remitente
            <Input className="mt-1" type="tel" inputMode="tel" maxLength={40} value={ajustes.senderPhone}
              onChange={(e) => setAjustes((a) => ({ ...a, senderPhone: e.target.value }))} />
          </label>
        </fieldset>
        {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
        {aviso && <p role="status" className="text-sm text-success-text">{aviso}</p>}
        <Button type="submit" className="min-h-11" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar cambios"}</Button>
      </form>
    </div>
  );
}
