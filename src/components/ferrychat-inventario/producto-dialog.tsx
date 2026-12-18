"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { ControlesImagen } from "@/components/inventory/apariencia-articulo";
import { Button } from "@/components/ui/button";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { AparienciaEdicion } from "@/lib/inventario-edicion";
import { familiaDe } from "@/lib/familias";
import { formatMoneyCents, parseMoneyToCents } from "@/lib/money";
import { enviar, pvp, SELECT, type Producto } from "./comunes";
import type { Datos } from "./inventario";

const UNIDADES = ["unidad", "saco", "caneca", "galón", "litro", "kg", "metro", "rollo", "caja", "pieza"];
const ETIQUETA = "block text-xs font-semibold text-text-2";

export function ProductoDialog({
  producto, datos, currency, puedeAdministrar, ivaPorDefecto = 1500, onCerrar, onGuardado, onFoto,
}: {
  /** IVA que propone un producto nuevo (Ajustes › Pagos e impuestos). */
  ivaPorDefecto?: number;
  /** `null` = producto nuevo. */
  producto: Producto | null;
  datos: Datos;
  currency: string;
  puedeAdministrar: boolean;
  onCerrar: () => void;
  onGuardado: (aviso: string) => void;
  onFoto: () => void;
}) {
  const [v, setV] = useState(() => ({
    sku: producto?.sku ?? "",
    name: producto?.name ?? "",
    unit: producto?.unit ?? "unidad",
    precio: producto ? (producto.priceMinor / 100).toFixed(2) : "",
    stock: String(producto?.stock ?? 0),
    minimo: String(producto?.minimumStock ?? 0),
    grava: producto ? producto.taxRateBps !== null : true,
    tarifa: String((producto?.taxRateBps ?? ivaPorDefecto) / 100),
    familia: familiaDe(datos.familias, producto?.familyId) ?? "",
    sub: datos.familias.find((x) => x.id === producto?.familyId)?.parentId ? producto!.familyId! : "",
    categoria: producto?.categoryId ?? "",
    descripcion: producto?.description ?? "",
    activo: producto?.active ?? true,
  }));
  const [imagen, setImagen] = useState(() => ({
    icon: (producto?.icon ?? null) as AparienciaEdicion["icon"],
    imageFit: (producto?.imageFit ?? "cover") as AparienciaEdicion["imageFit"],
    imageBg: (producto?.imageBg ?? "auto") as AparienciaEdicion["imageBg"],
  }));
  const [verImagen, setVerImagen] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [confirmando, setConfirmando] = useState(false);

  const precio = parseMoneyToCents(v.precio);
  const tarifa = Math.round(Number(v.tarifa.replace(",", ".")) * 100);
  const bps = v.grava ? tarifa : null;
  const entero = (t: string) => (/^\d+$/.test(t.trim()) ? Number(t) : null);
  const completo = v.sku.trim() && v.name.trim() && v.unit.trim() && precio !== null &&
    entero(v.stock) !== null && entero(v.minimo) !== null && (!v.grava || (tarifa >= 0 && tarifa <= 10000));

  async function guardar() {
    setOcupado(true); setError("");
    const comun = {
      sku: v.sku.trim(), name: v.name.trim(), priceMinor: precio, taxRateBps: bps,
      minimumStock: entero(v.minimo), categoryId: v.categoria || null,
      familyId: v.sub || v.familia || null, description: v.descripcion.trim() || null,
    };
    const fallo = producto
      ? await enviar(`/api/inventory/${producto.id}`, "PATCH", {
          ...comun, icon: imagen.icon, imageFit: imagen.imageFit, imageBg: imagen.imageBg,
          ...(puedeAdministrar && v.activo !== producto.active ? { active: v.activo } : {}),
        })
      : await enviar("/api/inventory", "POST", { ...comun, unit: v.unit.trim(), stock: entero(v.stock) });
    setOcupado(false);
    if (fallo) { setError(fallo); return; }
    onGuardado(producto ? "Producto guardado" : `«${comun.name}» creado`);
  }

  async function eliminar() {
    setOcupado(true); setError("");
    const fallo = await enviar(`/api/inventory/${producto!.id}`, "DELETE");
    setOcupado(false); setConfirmando(false);
    if (fallo) { setError(fallo); return; }
    onGuardado("Producto eliminado");
  }

  const campo = (etiqueta: string, clave: "sku" | "name" | "precio" | "minimo" | "tarifa", extra: object = {}) => (
    <label className={ETIQUETA}>
      {etiqueta}
      <Input className="mt-1" value={v[clave]} onChange={(e) => setV({ ...v, [clave]: e.target.value })} {...extra} />
    </label>
  );
  const unidades = UNIDADES.includes(v.unit) ? UNIDADES : [v.unit, ...UNIDADES];

  return (
    <DialogoModal etiquetadoPor="producto-titulo" onCerrar={onCerrar} cerrarConFondo={false}
      className="max-h-[92vh] w-[min(720px,95vw)] overflow-y-auto rounded-xl border bg-background p-4 shadow-pop">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="producto-titulo" className="text-lg font-bold">{producto ? "Editar producto" : "Nuevo producto"}</h2>
        <button type="button" aria-label="Cerrar" onClick={onCerrar} className="rounded-md p-2 text-text-2 hover:bg-accent"><X className="h-4 w-4" /></button>
      </div>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (completo) void guardar(); }}>
        <div className="grid grid-cols-2 gap-3">
          {campo("Código SKU *", "sku", { maxLength: 80 })}
          <label className={ETIQUETA}>Unidad *
            <select className={`${SELECT} mt-1 w-full`} value={v.unit} disabled={Boolean(producto)} onChange={(e) => setV({ ...v, unit: e.target.value })}>
              {unidades.map((u) => <option key={u}>{u}</option>)}
            </select>
          </label>
        </div>
        {campo("Nombre *", "name", { maxLength: 160 })}
        <div className="grid grid-cols-3 gap-3">
          {campo("Precio sin IVA *", "precio", { inputMode: "decimal" })}
          <label className={ETIQUETA}>{producto ? "Stock actual 🔒" : "Stock inicial"}
            <Input className="mt-1" inputMode="numeric" value={v.stock} disabled={Boolean(producto)} onChange={(e) => setV({ ...v, stock: e.target.value })} />
          </label>
          {campo("Stock mínimo", "minimo", { inputMode: "numeric" })}
          <label className={ETIQUETA}>IVA
            <span className="mt-1 flex h-9 items-center gap-2 text-[13px] font-normal"><input type="checkbox" checked={v.grava} onChange={(e) => setV({ ...v, grava: e.target.checked })} /> Grava IVA</span>
          </label>
          {campo("Tarifa %", "tarifa", { inputMode: "decimal", disabled: !v.grava })}
          <label className={ETIQUETA}>PVP con IVA
            <Input className="mt-1" disabled value={precio === null ? "" : formatMoneyCents(pvp(precio, bps), currency) ?? ""} />
          </label>
          <label className={ETIQUETA}>Familia
            <select className={`${SELECT} mt-1 w-full`} value={v.familia} onChange={(e) => setV({ ...v, familia: e.target.value, sub: "" })}>
              <option value="">Sin familia</option>
              {datos.familias.filter((x) => !x.parentId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          <label className={ETIQUETA}>Subfamilia
            <select className={`${SELECT} mt-1 w-full`} value={v.sub} disabled={!v.familia} onChange={(e) => setV({ ...v, sub: e.target.value })}>
              <option value="">Sin subfamilia</option>
              {datos.familias.filter((x) => x.parentId === v.familia).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          <label className={ETIQUETA}>Categoría
            <select className={`${SELECT} mt-1 w-full`} value={v.categoria} onChange={(e) => setV({ ...v, categoria: e.target.value })}>
              <option value="">Sin categoría</option>
              {datos.categorias.filter((c) => c.active || c.id === v.categoria).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        </div>
        <label className={ETIQUETA}>Descripción
          <Textarea className="mt-1" rows={2} maxLength={1000} value={v.descripcion} onChange={(e) => setV({ ...v, descripcion: e.target.value })} />
        </label>
        {producto && verImagen && (
          <div className="rounded-lg border p-3">
            <ControlesImagen item={producto} valor={imagen} onCambio={(c) => setImagen((i) => ({ ...i, ...c }))} onFotoCambio={onFoto} onFase={(fase) => setSubiendo(fase !== null)} subiendo={subiendo} />
          </div>
        )}
        {error && <p role="alert" className="text-[13px] text-danger-text">{error}</p>}
        {confirmando && (
          <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-danger-soft bg-danger-tint p-2 text-[13px] text-danger-text">
            <span>¿Eliminar este producto? No se puede deshacer.</span>
            <Button type="button" variant="outline" className="h-8 px-3" disabled={ocupado} onClick={() => void eliminar()}>Sí, eliminar</Button>
            <Button type="button" variant="ghost" className="h-8 px-3" onClick={() => setConfirmando(false)}>No</Button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {producto && (
            <>
              <Button type="button" variant="outline" className="h-9" aria-expanded={verImagen} onClick={() => setVerImagen((x) => !x)}>Foto / icono</Button>
              {puedeAdministrar && (
                <Button type="button" variant="outline" className="h-9" aria-pressed={v.activo} onClick={() => setV({ ...v, activo: !v.activo })}>
                  {v.activo ? "Activo" : "Inactivo"}
                </Button>
              )}
            </>
          )}
          <span className="ml-auto flex gap-2">
            {producto && puedeAdministrar && <Button type="button" variant="outline" className="h-9" onClick={() => setConfirmando(true)}>Eliminar…</Button>}
            <Button type="button" variant="outline" className="h-9" onClick={onCerrar}>Cancelar</Button>
            <Button type="submit" className="h-9" disabled={!completo || ocupado || subiendo}>{ocupado ? "Guardando…" : producto ? "Guardar cambios" : "Crear producto"}</Button>
          </span>
        </div>
      </form>
    </DialogoModal>
  );
}
