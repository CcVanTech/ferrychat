"use client";

import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { DialogoCategoria, DialogoEliminarCategoria } from "@/components/inventory/dialogos-categoria";
import { crearCategoria } from "@/components/inventory/acciones-categoria";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { arbolDeFamilias, contarEnFamilia } from "@/lib/familias";
import { mensajeErrorCategoria } from "@/lib/inventario-categorias-ui";
import { estadoDeStock } from "@/lib/inventario";
import { formatMoneyCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { DialogoFamilia, type Accion } from "./dialogo-familia";
import { enviar, pvp, SELECT } from "./comunes";
import type { Datos } from "./inventario";

const ICONO = "grid h-7 w-7 shrink-0 place-items-center rounded-md text-text-3 hover:bg-accent hover:text-danger-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const COLUMNA = "flex min-h-0 flex-col rounded-lg border bg-card p-3";
const TITULO = "mb-2 text-sm font-bold text-foreground";
const ESTADO = { normal: "Hay", bajo: "Pocas unidades", agotado: "Agotado" } as const;
const TONO = {
  normal: "border-success-soft bg-success-tint text-success-text",
  bajo: "border-warning-soft bg-warning-tint text-warning-text",
  agotado: "border-danger-soft bg-danger-tint text-danger-text",
} as const;

/** Fila elegible de una columna: la selección se resalta en verde. */
function Fila({ marcada, onElegir, children, acciones }: {
  marcada: boolean; onElegir: () => void; children: React.ReactNode; acciones?: React.ReactNode;
}) {
  return (
    <li className={cn("flex items-center gap-1 rounded-md border px-2 py-1.5 text-[13px]", marcada ? "border-brand bg-brand-tint text-brand-ink" : "hover:bg-accent")}>
      <button type="button" aria-pressed={marcada} onClick={onElegir} className="min-w-0 flex-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {children}
      </button>
      {acciones}
    </li>
  );
}

export function Organizacion({
  datos, currency, puedeAdministrar, onCambio,
}: { datos: Datos; currency: string; puedeAdministrar: boolean; onCambio: (aviso: string) => Promise<void> }) {
  const [familiaId, setFamiliaId] = useState<string | null>(null);
  const [subId, setSubId] = useState<string | null>(null);
  const [categoriaId, setCategoriaId] = useState<string | null>(null);
  const [accion, setAccion] = useState<Accion | null>(null);
  const [catAccion, setCatAccion] = useState<{ tipo: "editar" | "eliminar"; id: string } | null>(null);
  const [nuevaFamilia, setNuevaFamilia] = useState("");
  const [nuevaSub, setNuevaSub] = useState("");
  const [subMadre, setSubMadre] = useState("");
  const [nuevaCat, setNuevaCat] = useState("");
  const [error, setError] = useState("");

  const arbol = arbolDeFamilias(datos.familias);
  const familia = familiaId ? arbol.find((f) => f.id === familiaId) : undefined;
  const subfamilias = arbol.flatMap((f) => f.hijas.map((h) => ({ ...h, madre: f.name }))).filter((h) => !familiaId || h.parentId === familiaId);
  const dinero = (c: number) => formatMoneyCents(c, currency) ?? "";

  // Un ítem entra si cumple lo elegido en las tres columnas anteriores.
  const items = datos.items.filter((i) => {
    if (subId) { if (i.familyId !== subId) return false; }
    else if (familiaId && !contarEnFamilia(datos.familias, [i], familiaId)) return false;
    return !categoriaId || i.categoryId === categoriaId;
  });

  const ruta = (familyId: string | null) => {
    const f = datos.familias.find((x) => x.id === familyId);
    const madre = datos.familias.find((x) => x.id === f?.parentId);
    return [madre?.name ?? f?.name ?? "Sin familia", madre ? f?.name : null].filter(Boolean).join(" / ");
  };

  const elegirFamilia = (id: string | null) => { setFamiliaId(id); setSubId(null); };
  async function agregar(url: string, body: unknown, texto: string, limpiar: () => void) {
    setError("");
    const fallo = await enviar(url, "POST", body);
    if (fallo) { setError(fallo); return; }
    limpiar();
    await onCambio(texto);
  }
  async function agregarCategoria() {
    setError("");
    const r = await crearCategoria({ name: nuevaCat, icon: null });
    if (!r.ok) { setError(mensajeErrorCategoria(r.status, r.code)); return; }
    setNuevaCat("");
    await onCambio(`Categoría «${nuevaCat.trim()}» creada`);
  }

  const caja = (valor: string, cambiar: (v: string) => void, placeholder: string, agregarFn: () => void, extra?: React.ReactNode) => puedeAdministrar && (
    <div className="mb-2 space-y-1.5">
      {extra}
      <div className="flex gap-1.5">
        <Input value={valor} maxLength={60} placeholder={placeholder} aria-label={placeholder}
          onChange={(e) => cambiar(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && valor.trim()) agregarFn(); }} />
        <Button className="h-9 px-3" disabled={!valor.trim()} onClick={agregarFn}>Agregar</Button>
      </div>
    </div>
  );
  const borrar = (etiqueta: string, onClick: () => void) => (
    <button type="button" className={ICONO} aria-label={`Eliminar ${etiqueta}`} onClick={onClick}><Trash2 className="h-3.5 w-3.5" /></button>
  );
  const editar = (etiqueta: string, onClick: () => void) => (
    <button type="button" className={cn(ICONO, "hover:text-foreground")} aria-label={`Editar ${etiqueta}`} onClick={onClick}><Pencil className="h-3.5 w-3.5" /></button>
  );
  const categoria = catAccion ? datos.categorias.find((c) => c.id === catAccion.id) : undefined;
  const lista = "min-h-0 flex-1 space-y-1 overflow-y-auto";

  return (
    <div>
      {error && <p role="alert" className="mb-2 text-sm text-danger-text">{error}</p>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <section aria-label="Familias" className={COLUMNA}>
          <h3 className={TITULO}>1. Familias</h3>
          {caja(nuevaFamilia, setNuevaFamilia, "Nueva familia",
            () => void agregar("/api/inventory/families", { name: nuevaFamilia, parentId: null }, `Familia «${nuevaFamilia.trim()}» creada`, () => setNuevaFamilia("")))}
          <ul className={lista}>
            <Fila marcada={!familiaId} onElegir={() => elegirFamilia(null)}>
              <strong>Todas las familias</strong> <span className="text-text-3">{datos.items.length} prod.</span>
            </Fila>
            {arbol.map((f) => (
              <Fila key={f.id} marcada={familiaId === f.id} onElegir={() => elegirFamilia(f.id)}
                acciones={puedeAdministrar && <>{editar(f.name, () => setAccion({ tipo: "editar", familia: f }))}{borrar(f.name, () => setAccion({ tipo: "eliminar", familia: f }))}</>}>
                <strong>{f.name}</strong> <span className="text-text-3">{contarEnFamilia(datos.familias, datos.items, f.id)} prod.</span>
              </Fila>
            ))}
            {arbol.length === 0 && <li className="py-3 text-sm text-text-3">Todavía no hay familias.</li>}
          </ul>
        </section>

        <section aria-label="Subfamilias" className={COLUMNA}>
          <h3 className={TITULO}>2. Subfamilias</h3>
          {caja(nuevaSub, setNuevaSub, "Nueva subfamilia",
            () => void agregar("/api/inventory/families", { name: nuevaSub, parentId: subMadre || familiaId }, `Subfamilia «${nuevaSub.trim()}» creada`, () => setNuevaSub("")),
            <select className={`${SELECT} w-full`} aria-label="Familia" value={subMadre || familiaId || ""} onChange={(e) => setSubMadre(e.target.value)}>
              <option value="" disabled>Familia…</option>
              {arbol.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>)}
          <ul className={lista}>
            {subfamilias.map((s) => (
              <Fila key={s.id} marcada={subId === s.id} onElegir={() => { setSubId(s.id); setFamiliaId(s.parentId); }}
                acciones={puedeAdministrar && <>{editar(s.name, () => setAccion({ tipo: "editar", familia: s }))}{borrar(s.name, () => setAccion({ tipo: "eliminar", familia: s }))}</>}>
                <strong>{s.name}</strong> <span className="block text-xs text-text-3">{s.madre}</span>
              </Fila>
            ))}
            {subfamilias.length === 0 && <li className="py-3 text-sm text-text-3">{familia ? `«${familia.name}» no tiene subfamilias.` : "Todavía no hay subfamilias."}</li>}
          </ul>
        </section>

        <section aria-label="Categorías" className={COLUMNA}>
          <h3 className={TITULO}>3. Categorías</h3>
          {caja(nuevaCat, setNuevaCat, "Nueva categoría", () => void agregarCategoria())}
          <ul className={lista}>
            <Fila marcada={!categoriaId} onElegir={() => setCategoriaId(null)}><strong>Todas las categorías</strong></Fila>
            {datos.categorias.map((c) => (
              <Fila key={c.id} marcada={categoriaId === c.id} onElegir={() => setCategoriaId(c.id)}
                acciones={puedeAdministrar && <>{editar(c.name, () => setCatAccion({ tipo: "editar", id: c.id }))}{borrar(c.name, () => setCatAccion({ tipo: "eliminar", id: c.id }))}</>}>
                <strong>{c.name}</strong> <span className="text-text-3">{c.itemCount}</span>
              </Fila>
            ))}
          </ul>
        </section>

        <section aria-label="Ítems" className={COLUMNA}>
          <h3 className={TITULO}>4. Ítems ({items.length})</h3>
          <ul className={lista}>
            {items.map((i) => {
              const e = i.active ? estadoDeStock(i) : null;
              const cat = datos.categorias.find((c) => c.id === i.categoryId)?.name;
              return (
                <li key={i.id} className="rounded-md border px-2 py-1.5 text-[13px]">
                  <p className="flex items-start justify-between gap-2">
                    <strong className="min-w-0 truncate">{i.name}</strong>
                    {e && <span className={cn("shrink-0 rounded-full border px-2 text-xs font-semibold", TONO[e])}>{ESTADO[e]}</span>}
                  </p>
                  <p className="text-xs text-text-3">SKU {i.sku} · {i.stock} u. · {dinero(pvp(i.priceMinor, i.taxRateBps))}</p>
                  <p className="text-xs text-text-2">{ruta(i.familyId)}{cat ? ` · ${cat}` : ""}</p>
                </li>
              );
            })}
            {items.length === 0 && <li className="py-3 text-sm text-text-3">No hay ítems con esa selección.</li>}
          </ul>
          <Button variant="outline" className="mt-2 h-8" onClick={() => { elegirFamilia(null); setCategoriaId(null); }}>Todos ({datos.items.length})</Button>
        </section>
      </div>

      {accion && (
        <DialogoFamilia accion={accion} datos={datos} onCerrar={() => setAccion(null)}
          onHecho={(t) => { setAccion(null); setFamiliaId(null); setSubId(null); void onCambio(t); }} />
      )}
      {catAccion?.tipo === "editar" && categoria && (
        <DialogoCategoria categoria={categoria} onCerrar={() => setCatAccion(null)}
          onGuardada={(m) => { setCatAccion(null); void onCambio(m); }} />
      )}
      {catAccion?.tipo === "eliminar" && categoria && (
        <DialogoEliminarCategoria categoria={categoria} categorias={datos.categorias} onCerrar={() => setCatAccion(null)}
          onActualizar={() => void onCambio("")} onEliminada={(m) => { setCatAccion(null); setCategoriaId(null); void onCambio(m); }} />
      )}
    </div>
  );
}
