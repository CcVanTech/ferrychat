"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { MosaicoCategoria } from "@/components/inventory/selector-icono";
import { formatMoneyCents } from "@/lib/money";
import {
  codigoDeError, mensajeErrorCategoriaArticulo, opcionesCategoriaArticulo, type CategoriaDto,
} from "@/lib/inventario-categorias-ui";
import { formularioDe, textoIva, validarEdicion, type FormularioArticulo } from "@/lib/inventario-editar";

/**
 * Datos del artículo en el cajón: lectura o edición en línea de precio, mínimo e
 * IVA. SKU y existencia son fijos; la existencia solo cambia con «Ajustar
 * existencia» (queda en la trazabilidad). Escape cancela la edición y no cierra el cajón.
 */

export type ArticuloDatos = {
  id: string; sku: string; unit: string; priceMinor: number; taxRateBps: number | null;
  stock: number; minimumStock: number;
  /** 081 — categoría actual del artículo. */
  categoryId?: string | null;
  category?: { id: string; name: string; icon: string | null; active: boolean } | null;
};

export function DatosArticulo({
  item,
  currency,
  editando,
  onCancelar,
  onGuardado,
  categorias = null,
}: {
  /** 081 — `null` si no se pudieron cargar: se muestra la actual en lectura y no se edita. */
  categorias?: readonly CategoriaDto[] | null;
  item: ArticuloDatos;
  currency: string;
  editando: boolean;
  onCancelar: () => void;
  onGuardado: () => void;
}) {
  const [form, setForm] = useState<FormularioArticulo>(() => formularioDe(item));
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const precioRef = useRef<HTMLInputElement>(null);
  const categoriaActual = item.categoryId ?? "";
  const [categoryId, setCategoryId] = useState(categoriaActual);

  // Al entrar en edición el formulario parte de los valores vigentes y el foco va al precio.
  useEffect(() => {
    if (!editando) return;
    setForm(formularioDe(item));
    setCategoryId(categoriaActual);
    setMensaje("");
    precioRef.current?.focus();
    // Solo al entrar: un refresco de la lista no debe pisar lo que se está escribiendo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editando]);

  async function guardar(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const v = validarEdicion(form);
    if (!v.ok) {
      setMensaje(v.mensaje);
      return;
    }
    setGuardando(true);
    setMensaje("");
    const response = await fetch(`/api/inventory/${item.id}`, {
      method: "PATCH", headers: { "content-type": "application/json" },
      // Solo se manda la categoría si cambió (`null` la quita).
      body: JSON.stringify({
        ...v.datos,
        ...(categorias && categoryId !== categoriaActual ? { categoryId: categoryId || null } : {}),
      }),
    }).catch(() => null);
    setGuardando(false);
    if (!response?.ok) {
      setMensaje(mensajeErrorCategoriaArticulo(await codigoDeError(response)) ?? "No se pudo guardar. Intenta de nuevo.");
      return;
    }
    onGuardado();
  }

  if (!editando) {
    return (
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <div><dt className="kicker">SKU</dt><dd className="mt-0.5 break-all font-mono text-xs font-semibold text-foreground">{item.sku}</dd></div>
        <div><dt className="kicker">Precio</dt><dd className="mt-0.5 font-semibold text-foreground">{formatMoneyCents(item.priceMinor, currency)}</dd></div>
        <div><dt className="kicker">Existencia</dt><dd className="mt-0.5 font-semibold tabular-nums text-foreground">{item.stock} {item.unit}</dd></div>
        <div><dt className="kicker">Mínimo</dt><dd className="mt-0.5 font-semibold tabular-nums text-foreground">{item.minimumStock}</dd></div>
        <div><dt className="kicker">IVA</dt><dd className="mt-0.5 font-semibold text-foreground">{textoIva(item.taxRateBps)}</dd></div>
        <div className="col-span-2">
          <dt className="kicker">Categoría</dt>
          <dd className="mt-0.5 flex items-center gap-2 font-semibold text-foreground">
            {item.category ? (
              <>
                <MosaicoCategoria icono={item.category.icon} nombre={item.category.name} className="h-6 w-6" tamanoIcono="h-3.5 w-3.5" />
                <span className="min-w-0 truncate">{item.category.name}{!item.category.active && <span className="font-normal text-text-3"> (inactiva)</span>}</span>
              </>
            ) : <span className="font-normal text-text-3">Sin categoría</span>}
          </dd>
        </div>
      </dl>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={guardar}
      noValidate
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          // Solo cancela la edición; un segundo Escape cierra el cajón.
          e.stopPropagation();
          e.preventDefault();
          if (!guardando) onCancelar();
        }
      }}
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <div><dt className="kicker">SKU</dt><dd className="mt-0.5 break-all font-mono text-xs font-semibold text-foreground">{item.sku}</dd></div>
        <div><dt className="kicker">Existencia</dt><dd className="mt-0.5 font-semibold tabular-nums text-foreground">{item.stock} {item.unit}</dd></div>
      </dl>
      <p className="-mt-2 text-[11px] text-text-3">La existencia solo cambia con «Ajustar existencia».</p>
      <fieldset className="space-y-2">
        <legend className="kicker mb-1">Precios</legend>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="editar-precio">Precio ({currency})</Label>
            <Input id="editar-precio" ref={precioRef} inputMode="decimal" className="h-9 text-[13px] md:h-8" value={form.price} disabled={guardando}
              onChange={(e) => setForm({ ...form, price: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="editar-minimo">Mínimo</Label>
            <Input id="editar-minimo" type="number" min="0" step="1" className="h-9 text-[13px] md:h-8" value={form.minimumStock} disabled={guardando}
              onChange={(e) => setForm({ ...form, minimumStock: e.target.value })} />
          </div>
        </div>
        <p className="text-[11px] text-text-3">El precio nuevo aplica a los pedidos que se confirmen de aquí en adelante; los confirmados conservan el suyo.</p>
      </fieldset>
      {categorias && (
        <fieldset>
          <legend className="kicker mb-1">Categoría</legend>
          <div className="space-y-1.5">
            <Label htmlFor="editar-categoria">Categoría del artículo</Label>
            <Select id="editar-categoria" size="xs" value={categoryId} disabled={guardando}
              onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Sin categoría</option>
              {opcionesCategoriaArticulo(categorias, item.categoryId ?? null).map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
            </Select>
          </div>
        </fieldset>
      )}
      <fieldset>
        <legend className="kicker mb-1">Impuesto</legend>
        <div className="space-y-1.5">
          <Label htmlFor="editar-iva">IVA %</Label>
          <Input id="editar-iva" inputMode="decimal" placeholder="Sin IVA" className="h-9 text-[13px] md:h-8" value={form.taxPercent} disabled={guardando}
            onChange={(e) => setForm({ ...form, taxPercent: e.target.value })} />
        </div>
      </fieldset>
      <div className="flex items-center gap-2">
        <Button size="sm" type="submit" disabled={guardando}>{guardando ? "Guardando…" : "Guardar cambios"}</Button>
        <Button size="sm" type="button" variant="ghost" disabled={guardando} onClick={onCancelar}>Cancelar</Button>
      </div>
      <p role="status" className="min-h-[18px] text-[11px] text-destructive">{mensaje}</p>
    </form>
  );
}
