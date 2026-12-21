"use client";

import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MAX_DESCRIPCION_ARTICULO } from "@/lib/inventario-ficha";
import { ElegirFotoNueva, subirFotoDeArticulo } from "@/components/inventory/foto-articulo";
import { parseMoneyToCents } from "@/lib/money";
import { SelectorFamilia } from "@/components/inventory/selector-familia";
import { SIN_FAMILIA, type IndiceFamilias } from "@/lib/familias";
import {
  codigoDeError, mensajeErrorCategoriaArticulo, opcionesCategoriaArticulo, type CategoriaDto,
} from "@/lib/inventario-categorias-ui";

/**
 * Alta de un artículo en diálogo modal. Se abre desde «Agregar artículo» de la
 * cabecera o del estado vacío. Va a `document.body` por portal: la pantalla
 * tiene contenedores con overflow y el diálogo no debe quedar recortado.
 */

const FORM_VACIO = {
  sku: "", name: "", description: "", unit: "pieza", price: "", taxPercent: "", stock: "0", minimumStock: "0",
};

export function CrearArticuloDialog({
  currency,
  categorias = null,
  familias = null,
  onCerrar,
  onCreado,
}: {
  currency: string;
  /** 081 — `null` si no se pudieron cargar: el selector no se muestra. */
  categorias?: readonly CategoriaDto[] | null;
  familias?: IndiceFamilias | null;
  onCerrar: () => void;
  /** `aviso`: algo que decirle al usuario tras crear (p. ej. la foto no se pudo subir). */
  onCreado: (aviso?: string) => void;
}) {
  const [form, setForm] = useState(FORM_VACIO);
  const [categoryId, setCategoryId] = useState("");
  const [familyId, setFamilyId] = useState("");
  const [foto, setFoto] = useState<Blob | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titulo = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !guardando) onCerrar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCerrar, guardando]);

  async function guardar(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const priceMinor = parseMoneyToCents(form.price);
    const taxPercent = form.taxPercent.trim() ? Number(form.taxPercent) : null;
    const stock = Number(form.stock);
    const minimumStock = Number(form.minimumStock);
    if (priceMinor === null || (taxPercent !== null && (!Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100))) {
      setError("Revisa el precio y el porcentaje de IVA.");
      return;
    }
    setGuardando(true);
    setError(null);
    const response = await fetch("/api/inventory", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sku: form.sku, name: form.name, description: form.description, unit: form.unit, priceMinor,
        taxRateBps: taxPercent === null ? null : Math.round(taxPercent * 100),
        stock, minimumStock,
        ...(categorias && categoryId ? { categoryId } : {}),
        ...(familias && familyId ? { familyId } : {}),
      }),
    }).catch(() => null);
    if (!response?.ok) {
      setGuardando(false);
      const code = await codigoDeError(response);
      setError(
        (code === "familia_invalida" ? "La familia ya no está disponible. Elige otra o deja el artículo sin familia." : mensajeErrorCategoriaArticulo(code))
          ?? (response?.status === 409 ? "Ese SKU ya existe." : "No se pudo guardar el artículo.")
      );
      return;
    }
    // La foto se sube con el id nuevo; si falla, el artículo ya quedó creado.
    let aviso: string | undefined;
    if (foto) {
      const id = ((await response.json().catch(() => null)) as { item?: { id?: string } } | null)?.item?.id;
      const subida = id ? await subirFotoDeArticulo(id, foto) : null;
      if (!subida?.ok) aviso = "El artículo se creó, pero la foto no se pudo subir. Agrégala desde su ficha.";
    }
    setGuardando(false);
    onCreado(aviso);
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titulo}
      onClick={() => { if (!guardando) onCerrar(); }}
    >
      <form
        onSubmit={guardar}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-lg border bg-popover p-5 shadow-pop"
      >
        <div>
          <h2 id={titulo} className="text-[16px] font-bold text-foreground">Agregar artículo</h2>
          <p className="mt-1 text-sm text-text-3">El SKU identifica el artículo en pedidos e importaciones; no se puede repetir.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="articulo-sku">SKU</Label>
            <Input id="articulo-sku" required autoFocus maxLength={80} value={form.sku} disabled={guardando}
              onChange={(e) => setForm({ ...form, sku: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="articulo-nombre">Nombre</Label>
            <Input id="articulo-nombre" required maxLength={160} value={form.name} disabled={guardando}
              onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="articulo-descripcion">Descripción (opcional)</Label>
            <Textarea id="articulo-descripcion" rows={2} maxLength={MAX_DESCRIPCION_ARTICULO}
              value={form.description} disabled={guardando}
              onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="articulo-unidad">Unidad</Label>
            <Input id="articulo-unidad" required maxLength={32} value={form.unit} disabled={guardando}
              onChange={(e) => setForm({ ...form, unit: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="articulo-precio">Precio ({currency})</Label>
            <Input id="articulo-precio" required inputMode="decimal" placeholder="0.00" value={form.price} disabled={guardando}
              onChange={(e) => setForm({ ...form, price: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="articulo-iva">IVA % (opcional)</Label>
            <Input id="articulo-iva" inputMode="decimal" min="0" max="100" step="0.01" value={form.taxPercent} disabled={guardando}
              onChange={(e) => setForm({ ...form, taxPercent: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="articulo-existencia">Existencia inicial</Label>
            <Input id="articulo-existencia" required type="number" min="0" step="1" value={form.stock} disabled={guardando}
              onChange={(e) => setForm({ ...form, stock: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="articulo-minimo">Stock mínimo</Label>
            <Input id="articulo-minimo" required type="number" min="0" step="1" value={form.minimumStock} disabled={guardando}
              onChange={(e) => setForm({ ...form, minimumStock: e.target.value })} />
          </div>
          <ElegirFotoNueva foto={foto} onChange={setFoto} disabled={guardando} nombre={form.name} />
          {categorias && (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="articulo-categoria">Categoría (opcional)</Label>
              <Select id="articulo-categoria" value={categoryId} disabled={guardando}
                onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Sin categoría</option>
                {opcionesCategoriaArticulo(categorias, null).map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
              </Select>
            </div>
          )}
          {familias && (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="articulo-familia">Familia (opcional)</Label>
              <SelectorFamilia id="articulo-familia" indice={familias} value={familyId}
                onCambio={setFamilyId} disabled={guardando} opciones={[{ valor: "", etiqueta: SIN_FAMILIA }]} />
            </div>
          )}
        </div>
        {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" disabled={guardando} onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" disabled={guardando}>{guardando ? "Guardando…" : "Guardar artículo"}</Button>
        </div>
      </form>
    </div>,
    document.body
  );
}
