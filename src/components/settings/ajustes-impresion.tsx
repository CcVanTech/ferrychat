"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { SelectorDeFormato, SelectorDeDensidad } from "@/components/orders/selectores-etiqueta";
import { ajustesDeFormato, opcionesPorDefecto, planearHojas, type EtiquetasPorHoja, type FormatoDeEtiqueta } from "@/lib/etiquetas";
import { impresionSchema, type AjustesDeImpresion } from "@/lib/negocio-ajustes";

/** 092 — Ajustes › Impresión: formato y densidad con que se abre la vista de etiquetas. */
export function AjustesImpresion({ inicial }: { inicial: AjustesDeImpresion }) {
  const [ajustes, setAjustes] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const enVuelo = useRef(false);
  const { formato, porHoja } = opcionesPorDefecto(ajustes);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (enVuelo.current) return;
    const parsed = impresionSchema.safeParse(ajustes);
    setAviso("");
    if (!parsed.success) { setError("Revisa el formato de impresión."); return; }
    enVuelo.current = true;
    setOcupado(true);
    setError("");
    try {
      const r = await fetch("/api/settings/printing", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data),
      });
      const data = await r.json();
      if (!r.ok) { setError(data.error?.message ?? "No se pudo guardar la impresión."); return; }
      setAjustes(data.printing as AjustesDeImpresion);
      setAviso("Ajustes de impresión guardados.");
    } catch {
      setError("No se pudo guardar. Vuelve a intentar.");
    } finally {
      enVuelo.current = false;
      setOcupado(false);
    }
  }

  const elegirFormato = (f: FormatoDeEtiqueta) => setAjustes((a) => ({ ...a, ...ajustesDeFormato(f) }));
  const elegirDensidad = (n: EtiquetasPorHoja) => setAjustes((a) => ({ ...a, labelsPerSheet: n }));

  return (
    <div className="w-full max-w-2xl space-y-5">
      <header>
        <p className="kicker">Negocio</p>
        <h1 className="mt-1 text-xl font-semibold">Impresión</h1>
        <p className="mt-1 text-sm text-text-2">
          Con qué formato se abre la vista de etiquetas. En cada impresión se puede cambiar. Las etiquetas se imprimen con el diálogo del navegador; no se conecta ninguna impresora.
        </p>
      </header>
      <form onSubmit={(e) => void guardar(e)} className="space-y-4">
        <fieldset disabled={ocupado} className="min-w-0 space-y-3 rounded-2xl border bg-card p-4">
          <legend className="px-1 text-sm font-semibold">Formato por defecto</legend>
          <SelectorDeFormato valor={formato} onCambio={elegirFormato} deshabilitado={ocupado} />
          {formato === "a4" ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-text-2">Etiquetas por hoja</p>
              <SelectorDeDensidad valor={porHoja} onCambio={elegirDensidad} deshabilitado={ocupado} />
              <p className="text-xs text-text-2">
                Con {porHoja} por hoja, 10 pedidos usan {planearHojas(10, porHoja).hojas} {planearHojas(10, porHoja).hojas === 1 ? "hoja" : "hojas"}.
              </p>
            </div>
          ) : (
            <p className="text-xs text-text-2">Una etiqueta por página, de 10 × 15 cm.</p>
          )}
        </fieldset>
        {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
        {aviso && <p role="status" className="text-sm text-success-text">{aviso}</p>}
        <Button type="submit" className="min-h-11" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar cambios"}</Button>
      </form>
    </div>
  );
}
