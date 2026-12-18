"use client";

import { useCallback, useEffect, useState } from "react";
import { MovimientosGlobal } from "@/components/inventory/movimientos";
import type { CategoriaDto } from "@/lib/inventario-categorias-ui";
import type { Familia } from "@/lib/familias";
import type { PromoDto } from "@/server/promos";
import { estadoDeStock } from "@/lib/inventario";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Alertas, AjusteDialog } from "./alertas";
import { Articulos } from "./articulos";
import { Organizacion } from "./organizacion";
import { ProductoDialog } from "./producto-dialog";
import type { Producto } from "./comunes";

const PESTANAS = [
  ["articulos", "Inventario"], ["organizacion", "Organización"], ["movimientos", "Movimiento"], ["alertas", "Alerta"],
] as const;
type Pestana = (typeof PESTANAS)[number][0];

export type Datos = {
  items: Producto[];
  categorias: CategoriaDto[];
  sinCategoria: number;
  familias: Familia[];
  promos: PromoDto[];
};

const leer = async <T,>(url: string): Promise<T | null> => {
  const r = await fetch(url).catch(() => null);
  return r?.ok ? ((await r.json()) as T) : null;
};

/** Inventario como la maqueta aprobada: Artículos, Organización, Movimientos y Alertas. */
export function Inventario({ currency, puedeAdministrar }: { currency: string; puedeAdministrar: boolean }) {
  const [pestana, setPestana] = useState<Pestana>("articulos");
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [editando, setEditando] = useState<Producto | "nuevo" | null>(null);
  const [ajustando, setAjustando] = useState(false);
  const [version, setVersion] = useState(0);
  const [iva, setIva] = useState(1500);
  useEffect(() => {
    void fetch("/api/settings/business").then((r) => (r.ok ? r.json() : null)).then((n: { defaultTaxBps: number } | null) => n && setIva(n.defaultTaxBps)).catch(() => {});
  }, []);

  const cargar = useCallback(async () => {
    const [i, c, f, pr] = await Promise.all([
      leer<{ items: Producto[] }>("/api/inventory"),
      leer<{ categories: CategoriaDto[]; uncategorized: number }>("/api/inventory/categories"),
      leer<{ families: Familia[] }>("/api/inventory/families"),
      leer<{ promos: PromoDto[] }>("/api/promos"),
    ]);
    if (!i || !c || !f || !pr) { setError("No se pudo cargar el inventario. Recarga la página."); return; }
    setError("");
    setDatos({ items: i.items, categorias: c.categories, sinCategoria: c.uncategorized, familias: f.families, promos: pr.promos });
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const alertas = datos?.items.filter((x) => x.active && estadoDeStock(x) !== "normal").length ?? 0;
  useEffect(() => {
    if (datos) window.dispatchEvent(new CustomEvent("ferrychat:stock", { detail: alertas }));
  }, [datos, alertas]);

  /** Algo cambió: aviso y vuelta a leer. */
  const cambiado = useCallback(async (texto: string) => {
    setAviso(texto);
    setVersion((v) => v + 1);
    await cargar();
  }, [cargar]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div role="tablist" aria-label="Secciones del inventario" className="grid shrink-0 grid-cols-4 border-b">
        {PESTANAS.map(([id, etiqueta]) => (
          <button
            key={id} type="button" role="tab" aria-selected={pestana === id}
            onClick={() => { setPestana(id); setAviso(""); }}
            className={cn(
              "flex h-12 items-center justify-center gap-2 border-b-[3px] text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              pestana === id ? "border-brand text-brand-ink" : "border-transparent text-text-2 hover:text-foreground"
            )}
          >
            {etiqueta}
            {id === "alertas" && alertas > 0 && (
              <span className="rounded-full border border-danger-soft bg-danger-tint px-2 text-xs text-danger-text">{alertas}</span>
            )}
          </button>
        ))}
      </div>
      {aviso && <p role="status" className="shrink-0 border-b bg-success-tint px-4 py-2 text-[13px] font-semibold text-success-text">✓ {aviso}</p>}
      <div role="tabpanel" className="min-h-0 flex-1 overflow-auto p-4">
        {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
        {!datos && !error && <p role="status" className="text-sm text-text-3">Cargando inventario…</p>}
        {datos && pestana === "articulos" && (
          <Articulos
            datos={datos} currency={currency} puedeAdministrar={puedeAdministrar}
            onEditar={setEditando} onNuevo={() => setEditando("nuevo")} onCambio={cambiado}
          />
        )}
        {datos && pestana === "organizacion" && (
          <Organizacion datos={datos} currency={currency} puedeAdministrar={puedeAdministrar} onCambio={cambiado} />
        )}
        {pestana === "movimientos" && (
          <div className="space-y-3">
            <div className="flex justify-end">
              <Button className="h-9" onClick={() => setAjustando(true)}>+ Ajuste / conteo</Button>
            </div>
            <MovimientosGlobal key={version} />
          </div>
        )}
        {datos && pestana === "alertas" && <Alertas datos={datos} onCambio={cambiado} />}
      </div>
      {datos && editando && (
        <ProductoDialog
          producto={editando === "nuevo" ? null : datos.items.find((x) => x.id === editando.id) ?? editando}
          datos={datos} currency={currency} puedeAdministrar={puedeAdministrar} ivaPorDefecto={iva}
          onCerrar={() => setEditando(null)}
          onFoto={() => void cargar()}
          onGuardado={(texto) => { setEditando(null); void cambiado(texto); }}
        />
      )}
      {datos && ajustando && (
        <AjusteDialog
          items={datos.items} onCerrar={() => setAjustando(false)}
          onHecho={(texto) => { setAjustando(false); void cambiado(texto); }}
        />
      )}
    </div>
  );
}
