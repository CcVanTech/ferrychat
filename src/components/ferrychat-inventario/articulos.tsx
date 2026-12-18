"use client";

import { useMemo, useState } from "react";
import { Pencil } from "lucide-react";
import { EnlaceDescarga, ImportarInventarioDialog } from "@/components/inventory/importar-inventario-dialog";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { claveNombre, familiaDe, rutaDeFamilia } from "@/lib/familias";
import { estadoDeStock } from "@/lib/inventario";
import { formatMoneyCents } from "@/lib/money";
import { cubreLinea, etiquetaDescuento, expandirFamilias } from "@/lib/promos";
import { chip, enviar, EstadoStock, pvp, SELECT, TD, TH, type Producto } from "./comunes";
import type { Datos } from "./inventario";

const FILTROS = { texto: "", familia: "", sub: "", categoria: "", iva: "", bajo: false, activos: true };

/** El primer código activo que cubre el producto, como «TIKPINTA −15 %». */
function PromoDelProducto({ producto, promos, familias, dinero }: { producto: Producto; promos: Datos["promos"]; familias: Datos["familias"]; dinero: (c: number) => string }) {
  // Si lo cubren varios códigos se muestra el de mayor descuento (solo se aplica uno).
  const cubren = promos.filter((c) => c.active && cubreLinea({ ...c, familyIds: expandirFamilias(familias, c.familyIds) }, { itemId: producto.id, familyId: producto.familyId }));
  const x = cubren.sort((a, b) => b.valueMinor * (b.kind === "percent" ? producto.priceMinor / 10_000 : 1) - a.valueMinor * (a.kind === "percent" ? producto.priceMinor / 10_000 : 1))[0];
  if (!x) return <>—</>;
  return <span className="whitespace-nowrap rounded-full border border-warning-soft bg-warning-tint px-2.5 py-0.5 text-xs font-semibold text-warning-text">{x.code} −{etiquetaDescuento(x.kind, x.valueMinor, dinero)}</span>;
}

export function Articulos({
  datos, currency, puedeAdministrar, onEditar, onNuevo, onCambio,
}: {
  datos: Datos;
  currency: string;
  puedeAdministrar: boolean;
  onEditar: (p: Producto) => void;
  onNuevo: () => void;
  onCambio: (aviso: string) => Promise<void>;
}) {
  const [f, setF] = useState(FILTROS);
  const [tarjetas, setTarjetas] = useState(false);
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [importando, setImportando] = useState(false);
  const [error, setError] = useState("");
  const { familias, categorias, items } = datos;
  const dinero = (c: number) => formatMoneyCents(c, currency) ?? "";

  const visibles = useMemo(() => {
    const q = claveNombre(f.texto);
    return items.filter((p) =>
      p.active === f.activos &&
      (!q || claveNombre(`${p.name} ${p.sku}`).includes(q)) &&
      (!f.familia || familiaDe(familias, p.familyId) === f.familia) &&
      (!f.sub || p.familyId === f.sub) &&
      (!f.categoria || p.categoryId === f.categoria) &&
      (!f.iva || (p.taxRateBps !== null && p.taxRateBps > 0) === (f.iva === "con")) &&
      (!f.bajo || estadoDeStock(p) !== "normal")
    );
  }, [items, familias, f]);
  const elegidos = visibles.filter((p) => marcados.has(p.id));

  async function lote(cambios: Record<string, unknown>, texto: string) {
    setError("");
    const fallos = await Promise.all(elegidos.map((p) => enviar(`/api/inventory/${p.id}`, "PATCH", cambios)));
    const fallo = fallos.find(Boolean);
    if (fallo) setError(fallo);
    setMarcados(new Set());
    await onCambio(texto);
  }

  const marcar = (id: string) =>
    setMarcados((m) => { const s = new Set(m); if (s.has(id)) s.delete(id); else s.add(id); return s; });
  const editar = (p: Producto) => (
    <button
      type="button" aria-label={`Editar ${p.name}`} title={`Editar ${p.name}`} onClick={() => onEditar(p)}
      className="grid h-8 w-8 place-items-center rounded-md border text-brand-ink hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Pencil className="h-4 w-4" aria-hidden />
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Buscar por nombre o SKU" placeholder="Buscar por nombre o SKU" className="h-9 w-56"
          value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })}
        />
        <select aria-label="Familia" className={SELECT} value={f.familia} onChange={(e) => setF({ ...f, familia: e.target.value, sub: "" })}>
          <option value="">Familia</option>
          {familias.filter((x) => !x.parentId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <select aria-label="Subfamilia" className={SELECT} value={f.sub} onChange={(e) => setF({ ...f, sub: e.target.value })}>
          <option value="">Subfamilia</option>
          {familias.filter((x) => x.parentId && (!f.familia || x.parentId === f.familia)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <select aria-label="Categoría" className={SELECT} value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
          <option value="">Categoría</option>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button type="button" aria-pressed={f.bajo} className={chip(f.bajo)} onClick={() => setF({ ...f, bajo: !f.bajo })}>Solo stock bajo</button>
        <select aria-label="IVA" className={SELECT} value={f.iva} onChange={(e) => setF({ ...f, iva: e.target.value })}>
          <option value="">IVA: todos</option>
          <option value="con">Con IVA</option>
          <option value="sin">Sin IVA</option>
        </select>
        <span className="ml-auto flex flex-wrap gap-2">
          {puedeAdministrar && <Button variant="outline" className="h-9" onClick={() => setImportando(true)}>Importar CSV</Button>}
          <EnlaceDescarga href="/api/inventory/export.csv" className="h-9">Exportar</EnlaceDescarga>
          <Button className="h-9" onClick={onNuevo}>+ Nuevo producto</Button>
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={!tarjetas} className={chip(!tarjetas)} onClick={() => setTarjetas(false)}>Tabla</button>
        <button type="button" aria-pressed={tarjetas} className={chip(tarjetas)} onClick={() => setTarjetas(true)}>Tarjetas</button>
        <button type="button" aria-pressed={f.activos} className={chip(f.activos)} onClick={() => setF({ ...f, activos: true })}>Activos</button>
        <button type="button" aria-pressed={!f.activos} className={chip(!f.activos)} onClick={() => setF({ ...f, activos: false })}>Inactivos</button>
      </div>
      {error && <p role="alert" className="text-[13px] text-danger-text">{error}</p>}
      {visibles.length === 0 ? (
        <p className="py-8 text-center text-sm text-text-3">No hay artículos con estos filtros.</p>
      ) : tarjetas ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
          {visibles.map((p) => (
            <li key={p.id} className="space-y-2 rounded-lg border p-3">
              <div className="flex items-start justify-between gap-2">
                <MiniaturaArticulo nombre={p.name} imagenUrl={p.imageUrl} apariencia={{ icon: p.icon ?? null, imageFit: p.imageFit ?? null, imageBg: p.imageBg ?? null }} icono={p.category?.icon} tamano="sm" />
                {editar(p)}
              </div>
              <p className="text-[13px] font-semibold">{p.name}</p>
              <p className="text-xs text-text-3">{p.sku} · stock {p.stock}</p>
              <p className="flex items-center justify-between gap-2 text-[13px] font-bold">{dinero(pvp(p.priceMinor, p.taxRateBps))} <EstadoStock item={p} /></p>
            </li>
          ))}
        </ul>
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={TH}><span className="sr-only">Seleccionar</span></th>
              {["Producto", "Familia › Sub.", "Stock / mín.", "Precio sin IVA", "PVP c/IVA", "Promo", "Estado"].map((h) => <th key={h} className={TH}>{h}</th>)}
              <th className={TH}><span className="sr-only">Editar</span></th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((p) => (
              <tr key={p.id}>
                <td className={TD}><input type="checkbox" aria-label={`Seleccionar ${p.name}`} checked={marcados.has(p.id)} onChange={() => marcar(p.id)} /></td>
                <td className={TD}><span className="font-bold">{p.name}</span><br /><span className="text-xs text-text-3">{p.sku} · {p.unit}</span></td>
                <td className={TD}>{rutaDeFamilia(familias, p.familyId)}</td>
                <td className={`${TD} tabular-nums`}>{p.stock} / {p.minimumStock}</td>
                <td className={`${TD} tabular-nums`}>{dinero(p.priceMinor)}</td>
                <td className={`${TD} tabular-nums`}>{dinero(pvp(p.priceMinor, p.taxRateBps))}</td>
                <td className={TD}><PromoDelProducto producto={p} promos={datos.promos} familias={familias} dinero={dinero} /></td>
                <td className={TD}><EstadoStock item={p} /></td>
                <td className={TD}>{editar(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs text-text-2">
        <span>{visibles.length} {visibles.length === 1 ? "artículo" : "artículos"}</span>
        {elegidos.length > 0 && (
          <>
            <span className="font-semibold">· {elegidos.length} seleccionados:</span>
            {puedeAdministrar && (
              <Button variant="outline" className="h-8 px-3" onClick={() => void lote({ active: !f.activos }, f.activos ? "Artículos desactivados" : "Artículos activados")}>
                {f.activos ? "Desactivar" : "Activar"}
              </Button>
            )}
            <select aria-label="Cambiar categoría" className={SELECT} value="" onChange={(e) => e.target.value && void lote({ categoryId: e.target.value === "-" ? null : e.target.value }, "Categoría cambiada")}>
              <option value="">Cambiar categoría…</option>
              <option value="-">Sin categoría</option>
              {categorias.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </>
        )}
      </div>
      {importando && (
        <ImportarInventarioDialog currency={currency} onClose={() => setImportando(false)} onImported={() => void onCambio("Inventario importado")} />
      )}
    </div>
  );
}
