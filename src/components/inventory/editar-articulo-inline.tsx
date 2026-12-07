"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { MosaicoCategoria } from "@/components/inventory/selector-icono";
import { formatMoneyCents } from "@/lib/money";
import {
  codigoDeError, mensajeErrorCategoriaArticulo, opcionesCategoriaArticulo, type CategoriaDto,
} from "@/lib/inventario-categorias-ui";
import { textoIva } from "@/lib/inventario-editar";
import { ControlesImagen } from "@/components/inventory/apariencia-articulo";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import type { Articulo } from "@/components/inventory/tipos-articulo";
import { cuerpoDeCambios, estadoInicial, hayCambios, type EstadoEdicion } from "@/lib/inventario-edicion";
import { fechaYHoraDePedido } from "@/lib/pedidos-fechas";

/**
 * Datos del artículo en el cajón. `DatosArticulo` es la lectura (pestaña
 * «Resumen»); `EditarArticulo` es todo lo que cambia el artículo (pestaña
 * «Editar»): datos, categoría, ícono, ajuste y fondo, con vista previa en vivo y
 * UN solo guardado. La foto se aplica al elegirla. La existencia solo cambia con
 * «Ajustar existencia» (queda en la trazabilidad).
 */

export type ArticuloDatos = {
  id: string; sku: string; unit: string; priceMinor: number; taxRateBps: number | null;
  stock: number; minimumStock: number;
  /** 081 — categoría actual del artículo. */
  categoryId?: string | null;
  category?: { id: string; name: string; icon: string | null; active: boolean } | null;
};

export function DatosArticulo({ item, currency }: { item: ArticuloDatos & { updatedAt: string }; currency: string }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
      <div><dt className="kicker">Precio</dt><dd className="mt-0.5 font-semibold text-foreground">{formatMoneyCents(item.priceMinor, currency)}</dd></div>
      <div><dt className="kicker">Existencia</dt><dd className="mt-0.5 font-semibold tabular-nums text-foreground">{item.stock} {item.unit}</dd></div>
      <div><dt className="kicker">IVA</dt><dd className="mt-0.5 font-semibold text-foreground">{textoIva(item.taxRateBps)}</dd></div>
      <div><dt className="kicker">Mínimo</dt><dd className="mt-0.5 font-semibold tabular-nums text-foreground">{item.minimumStock}</dd></div>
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
      <div className="col-span-2">
        <dt className="kicker">Actualizado</dt>
        <dd className="mt-0.5 text-text-2"><time dateTime={item.updatedAt}>{fechaYHoraDePedido(item.updatedAt, new Date())}</time></dd>
      </div>
    </dl>
  );
}

export function EditarArticulo({
  item,
  currency,
  onGuardado,
  onFotoCambio,
  categorias = null,
  precioRef,
}: {
  /** 081 — `null` si no se pudieron cargar: no se ofrece cambiar la categoría. */
  categorias?: readonly CategoriaDto[] | null;
  item: Articulo;
  currency: string;
  /** Tras guardar: recarga el catálogo (la pestaña se vuelve a montar con lo guardado). */
  onGuardado: () => void;
  /** Tras elegir, cambiar o quitar la foto (se aplica al instante). */
  onFotoCambio: () => void;
  /** El cajón lleva el foco al precio cuando se pide «Editar» desde el menú de la fila. */
  precioRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const inicial = estadoInicial(item);
  const [actual, setActual] = useState<EstadoEdicion>(inicial);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState(false);
  const conCategorias = Boolean(categorias);
  const sucio = hayCambios(inicial, actual, conCategorias);
  const { form } = actual;
  const setForm = (cambio: Partial<EstadoEdicion["form"]>) => { setActual((a) => ({ ...a, form: { ...a.form, ...cambio } })); setMensaje(""); };

  function descartar() {
    setActual(inicial);
    setMensaje("");
    setError(false);
  }

  async function guardar(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const c = cuerpoDeCambios(inicial, actual, conCategorias);
    if (!c.ok) { setMensaje(c.mensaje); setError(true); return; }
    if (!c.cuerpo) return;
    setGuardando(true);
    setMensaje("");
    setError(false);
    // Una sola llamada: o se guarda todo o no se guarda nada.
    const response = await fetch(`/api/inventory/${item.id}`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(c.cuerpo),
    }).catch(() => null);
    setGuardando(false);
    if (!response?.ok) {
      setMensaje(mensajeErrorCategoriaArticulo(await codigoDeError(response)) ?? "No se pudo guardar. Intenta de nuevo.");
      setError(true);
      return;
    }
    setMensaje("Cambios guardados.");
    onGuardado();
  }

  return (
    <form className="space-y-5" onSubmit={guardar} noValidate>
      {/* Vista previa en vivo: fija arriba mientras se desplaza el formulario. */}
      <div className="sticky top-0 z-10 -mx-[18px] flex items-center gap-3 border-b bg-background px-[18px] py-2">
        <MiniaturaArticulo nombre={item.name} imagenUrl={item.imageUrl} icono={item.category?.icon}
          apariencia={{ icon: actual.apariencia.icon, imageFit: actual.apariencia.imageFit, imageBg: actual.apariencia.imageBg }}
          tamano="sm" className="h-16 w-16 rounded-lg" />
        <div className="min-w-0">
          <p className="kicker">Vista previa</p>
          <p className="truncate text-sm font-semibold text-foreground">{item.name}</p>
          <p className="truncate font-mono text-xs text-text-3">{item.sku} · {item.unit}</p>
        </div>
      </div>

      <section aria-labelledby="editar-datos" className="space-y-3">
        <h3 id="editar-datos" className="kicker">Datos</h3>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="editar-precio">Precio ({currency})</Label>
            <Input id="editar-precio" ref={precioRef} inputMode="decimal" className="h-9 text-[13px] md:h-8" value={form.price} disabled={guardando}
              onChange={(e) => setForm({ price: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="editar-iva">IVA %</Label>
            <Input id="editar-iva" inputMode="decimal" placeholder="Sin IVA" className="h-9 text-[13px] md:h-8" value={form.taxPercent} disabled={guardando}
              onChange={(e) => setForm({ taxPercent: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="editar-minimo">Stock mínimo</Label>
            <Input id="editar-minimo" type="number" min="0" step="1" className="h-9 text-[13px] md:h-8" value={form.minimumStock} disabled={guardando}
              onChange={(e) => setForm({ minimumStock: e.target.value })} />
          </div>
          {categorias && (
            <div className="space-y-1.5">
              <Label htmlFor="editar-categoria">Categoría</Label>
              <Select id="editar-categoria" size="xs" value={actual.categoryId} disabled={guardando}
                onChange={(e) => { setActual((a) => ({ ...a, categoryId: e.target.value })); setMensaje(""); }}>
                <option value="">Sin categoría</option>
                {opcionesCategoriaArticulo(categorias, item.categoryId ?? null).map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
              </Select>
            </div>
          )}
        </div>
        <p className="text-[11px] text-text-3">
          El precio nuevo aplica a los pedidos que se confirmen de aquí en adelante; los confirmados conservan el suyo.
          La existencia solo cambia con «Ajustar existencia» (pestaña Resumen).
        </p>
      </section>

      <section aria-labelledby="editar-imagen" className="space-y-3">
        <h3 id="editar-imagen" className="kicker">Imagen</h3>
        <ControlesImagen
          item={item}
          valor={actual.apariencia}
          onCambio={(cambio) => { setActual((a) => ({ ...a, apariencia: { ...a.apariencia, ...cambio } })); setMensaje(""); }}
          deshabilitado={guardando}
          onFotoCambio={onFotoCambio}
        />
      </section>

      {/* Un único pie fijo: guardar y descartar solo cuando hay cambios. */}
      <div className="sticky bottom-0 z-10 -mx-[18px] space-y-1 border-t bg-background px-[18px] py-3">
        <p role="status" className={`min-h-[16px] text-[11px] ${error ? "text-danger-text" : "text-text-2"}`}>
          {mensaje || (sucio ? "Hay cambios sin guardar." : "")}
        </p>
        <div className="flex items-center gap-2">
          <Button size="sm" type="submit" className="min-h-9 flex-1" disabled={!sucio || guardando}>{guardando ? "Guardando…" : "Guardar"}</Button>
          <Button size="sm" type="button" variant="outline" className="min-h-9 flex-1" disabled={!sucio || guardando} onClick={descartar}>Descartar</Button>
        </div>
      </div>
    </form>
  );
}
