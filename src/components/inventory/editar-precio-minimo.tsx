"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseMoneyToCents } from "@/lib/money";

/**
 * Edición de precio, IVA y mínimo desde el cajón del artículo. La existencia no
 * se edita aquí: tiene su propio bloque de ajustes con trazabilidad.
 */

export type ArticuloEditable = {
  id: string; priceMinor: number; taxRateBps: number | null; minimumStock: number;
};

function formularioDe(item: ArticuloEditable) {
  return {
    price: (item.priceMinor / 100).toFixed(2),
    taxPercent: item.taxRateBps === null ? "" : String(item.taxRateBps / 100),
    minimumStock: String(item.minimumStock),
  };
}

export function EditarPrecioMinimo({
  item,
  currency,
  onGuardado,
}: {
  item: ArticuloEditable;
  currency: string;
  onGuardado: () => void;
}) {
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState(() => formularioDe(item));
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");

  function abrir() {
    setForm(formularioDe(item));
    setMensaje("");
    setEditando(true);
  }

  async function guardar(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const priceMinor = parseMoneyToCents(form.price);
    const taxPercent = form.taxPercent.trim() ? Number(form.taxPercent) : null;
    const minimumStock = Number(form.minimumStock);
    if (priceMinor === null) { setMensaje("Revisa el precio."); return; }
    if (taxPercent !== null && (!Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100)) {
      setMensaje("El IVA debe estar entre 0 y 100."); return;
    }
    if (!Number.isInteger(minimumStock) || minimumStock < 0) {
      setMensaje("El mínimo debe ser un número entero, cero o mayor."); return;
    }
    setGuardando(true);
    setMensaje("");
    const response = await fetch(`/api/inventory/${item.id}`, {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        priceMinor,
        taxRateBps: taxPercent === null ? null : Math.round(taxPercent * 100),
        minimumStock,
      }),
    }).catch(() => null);
    setGuardando(false);
    if (!response?.ok) {
      setMensaje("No se pudo guardar. Intenta de nuevo.");
      return;
    }
    setEditando(false);
    onGuardado();
  }

  if (!editando) {
    return (
      <Button size="sm" variant="outline" onClick={abrir}>Editar precio, IVA y mínimo</Button>
    );
  }

  return (
    <form className="space-y-3" onSubmit={guardar} noValidate>
      <div className="grid grid-cols-3 gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="editar-precio">Precio ({currency})</Label>
          <Input id="editar-precio" inputMode="decimal" className="h-8 text-[13px]" value={form.price} disabled={guardando}
            onChange={(e) => setForm({ ...form, price: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="editar-iva">IVA %</Label>
          <Input id="editar-iva" inputMode="decimal" placeholder="Sin IVA" className="h-8 text-[13px]" value={form.taxPercent} disabled={guardando}
            onChange={(e) => setForm({ ...form, taxPercent: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="editar-minimo">Mínimo</Label>
          <Input id="editar-minimo" type="number" min="0" step="1" className="h-8 text-[13px]" value={form.minimumStock} disabled={guardando}
            onChange={(e) => setForm({ ...form, minimumStock: e.target.value })} />
        </div>
      </div>
      <p className="text-[11px] text-text-3">El precio nuevo aplica a los pedidos que se confirmen de aquí en adelante; los confirmados conservan el suyo.</p>
      <div className="flex items-center gap-2">
        <Button size="sm" type="submit" disabled={guardando}>{guardando ? "Guardando…" : "Guardar cambios"}</Button>
        <Button size="sm" type="button" variant="ghost" disabled={guardando} onClick={() => setEditando(false)}>Cancelar</Button>
      </div>
      <p role="status" className="min-h-[18px] text-[11px] text-text-2">{mensaje}</p>
    </form>
  );
}
