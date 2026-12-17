"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Código de descuento de un borrador: se aplica o se quita; el descuento se calcula al confirmar. */
export function CodigoDescuento({
  codigo, editable, onAplicar,
}: { codigo: string | null; editable: boolean; onAplicar: (code: string | null) => Promise<string | null> }) {
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function ir(code: string | null) {
    setOcupado(true); setError("");
    const fallo = await onAplicar(code);
    setOcupado(false);
    if (fallo) setError(fallo); else setTexto("");
  }

  if (codigo) {
    return (
      <p className="flex items-center justify-between gap-2 rounded-lg border border-success-soft bg-success-tint px-3 py-2 text-[13px] text-success-text">
        <span>✓ Código <b>{codigo}</b>{editable && " aplicado · el descuento se calcula al confirmar"}</span>
        {editable && <button type="button" className="underline" disabled={ocupado} onClick={() => void ir(null)}>Quitar</button>}
      </p>
    );
  }
  if (!editable) return null;
  return (
    <section aria-label="Código de descuento" className="space-y-1">
      <div className="flex gap-2">
        <Input aria-label="Código de descuento" placeholder="Código de descuento" maxLength={30} value={texto} onChange={(e) => setTexto(e.target.value.toUpperCase())}
          onKeyDown={(e) => { if (e.key === "Enter" && texto.trim()) void ir(texto); }} />
        <Button variant="outline" className="h-9" disabled={ocupado || !texto.trim()} onClick={() => void ir(texto)}>Aplicar</Button>
      </div>
      {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
    </section>
  );
}
