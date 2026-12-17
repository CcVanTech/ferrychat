"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil } from "lucide-react";
import { chip, enviar, SELECT, TD, TH } from "@/components/ferrychat-inventario/comunes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ETIQUETA_ORIGEN, ORIGENES } from "@/lib/direccion";
import { etiquetaDescuento, textoAplicaA, type TipoPromo } from "@/lib/promos";
import { formatMoneyCents, parseMoneyToCents } from "@/lib/money";
import type { PromoDto } from "@/server/promos";
import type { Familia } from "@/lib/familias";
import { SelectorFamilias } from "./selector-familias";
import { SelectorProductos } from "./selector-productos";

type Producto = { id: string; name: string; sku: string };
const ETIQUETA = "block text-xs font-semibold text-text-2";
const VACIO = { code: "", description: "", network: "", kind: "percent" as TipoPromo, valor: "10", appliesToAll: true, itemIds: [] as string[], familyIds: [] as string[], modo: "productos" as "productos" | "familias", validFrom: "", validTo: "", maxUses: "", active: true };

const cargarPromos = async () => {
  const r = await fetch("/api/promos").catch(() => null);
  return r?.ok ? ((await r.json()) as { promos: PromoDto[] }).promos : null;
};

/** Pipeline › Promociones: lista de códigos y su formulario. */
export function Promociones({ currency, puedeAdministrar }: { currency: string; puedeAdministrar: boolean }) {
  const [promos, setPromos] = useState<PromoDto[] | null>(null);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [familias, setFamilias] = useState<Familia[]>([]);
  const [edicion, setEdicion] = useState<{ id: string | null; f: typeof VACIO } | null>(null);
  const [texto, setTexto] = useState("");
  const [soloActivas, setSoloActivas] = useState(true);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [copiado, setCopiado] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const dinero = useCallback((c: number) => formatMoneyCents(c, currency) ?? "", [currency]);

  useEffect(() => {
    void cargarPromos().then(setPromos);
    void fetch("/api/inventory/families").then((r) => (r.ok ? r.json() : null)).then((d: { families: Familia[] } | null) => d && setFamilias(d.families)).catch(() => {});
    void fetch("/api/inventory").then((r) => (r.ok ? r.json() : null)).then((d: { items: Producto[] } | null) => d && setProductos(d.items)).catch(() => {});
  }, []);

  const visibles = useMemo(
    () => (promos ?? []).filter((p) => (!soloActivas || p.active) && (!texto || `${p.code} ${p.network ?? ""} ${p.description ?? ""}`.toLowerCase().includes(texto.toLowerCase()))),
    [promos, texto, soloActivas]
  );

  const abrir = (p: PromoDto | null) => {
    setError(""); setConfirmando(false);
    setEdicion(p ? {
      id: p.id,
      f: { code: p.code, description: p.description ?? "", network: p.network ?? "", kind: p.kind,
        valor: p.kind === "percent" ? String(p.valueMinor / 100) : (p.valueMinor / 100).toFixed(2),
        appliesToAll: p.appliesToAll, itemIds: p.itemIds, familyIds: p.familyIds, modo: p.itemIds.length === 0 && p.familyIds.length > 0 ? "familias" : "productos", validFrom: p.validFrom ?? "", validTo: p.validTo ?? "",
        maxUses: p.maxUses === null ? "" : String(p.maxUses), active: p.active },
    } : { id: null, f: VACIO });
  };

  async function guardar() {
    if (!edicion) return;
    const f = edicion.f;
    const valueMinor = f.kind === "percent" ? Math.round(Number(f.valor.replace(",", ".")) * 100) : parseMoneyToCents(f.valor);
    if (!valueMinor || valueMinor <= 0) { setError("Escribe el valor del descuento."); return; }
    const cuerpo = {
      code: f.code, description: f.description || null, network: f.network || null, kind: f.kind, valueMinor,
      appliesToAll: f.appliesToAll, itemIds: f.appliesToAll ? [] : f.itemIds, familyIds: f.appliesToAll ? [] : f.familyIds, validFrom: f.validFrom || null, validTo: f.validTo || null,
      maxUses: f.maxUses ? Number(f.maxUses) : null, active: f.active,
    };
    setError("");
    const fallo = await enviar(edicion.id ? `/api/promos/${edicion.id}` : "/api/promos", edicion.id ? "PATCH" : "POST", cuerpo);
    if (fallo) { setError(fallo); return; }
    setPromos(await cargarPromos());
    setAviso(edicion.id ? "Código guardado." : `Código ${f.code.toUpperCase()} creado.`);
    setEdicion(null);
  }

  async function alternar(p: PromoDto) {
    const fallo = await enviar(`/api/promos/${p.id}`, "PATCH", {
      code: p.code, description: p.description, network: p.network, kind: p.kind, valueMinor: p.valueMinor,
      appliesToAll: p.appliesToAll, itemIds: p.itemIds, familyIds: p.familyIds, validFrom: p.validFrom, validTo: p.validTo, maxUses: p.maxUses, active: !p.active,
    });
    if (fallo) { setError(fallo); return; }
    setPromos(await cargarPromos());
  }

  async function eliminar() {
    if (!edicion?.id) return;
    const fallo = await enviar(`/api/promos/${edicion.id}`, "DELETE");
    if (fallo) { setError(fallo); return; }
    setPromos(await cargarPromos());
    setAviso("Código eliminado. Los pedidos que lo usaron conservan su descuento.");
    setEdicion(null);
  }

  const copiar = async (code: string) => {
    try { await navigator.clipboard.writeText(code); setCopiado(code); setTimeout(() => setCopiado(""), 1500); } catch { /* sin permiso */ }
  };
  const set = (cambio: Partial<typeof VACIO>) => setEdicion((e) => (e ? { ...e, f: { ...e.f, ...cambio } } : e));
  const f = edicion?.f;

  return (
    <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
      <section aria-label="Códigos de descuento" className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-bold">Códigos de descuento</h3>
          <Input aria-label="Código o red social" placeholder="Código o red social" className="h-9 w-48" value={texto} onChange={(e) => setTexto(e.target.value)} />
          <button type="button" aria-pressed={soloActivas} className={chip(soloActivas)} onClick={() => setSoloActivas(true)}>Activas</button>
          <button type="button" aria-pressed={!soloActivas} className={chip(!soloActivas)} onClick={() => setSoloActivas(false)}>Todas</button>
          {puedeAdministrar && <Button className="ml-auto h-9" onClick={() => abrir(null)}>＋ Nuevo código</Button>}
        </div>
        {aviso && <p role="status" className="text-[13px] font-semibold text-success-text">✓ {aviso}</p>}
        {promos === null ? <p role="status" className="text-sm text-text-3">Cargando códigos…</p> : visibles.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-3">{promos.length === 0 ? "Todavía no hay códigos." : "No hay códigos con este filtro."}</p>
        ) : (
          <table className="w-full border-collapse">
            <thead><tr>{["Código", "Red", "Descuento", "Usos", "Vence", "Estado"].map((h) => <th key={h} className={TH}>{h}</th>)}<th className={TH}><span className="sr-only">Editar</span></th></tr></thead>
            <tbody>
              {visibles.map((p) => (
                <tr key={p.id}>
                  <td className={TD}>
                    <b>{p.code}</b>{" "}
                    <button type="button" aria-label={`Copiar ${p.code}`} title="Copiar código" className="text-text-3 hover:text-foreground" onClick={() => void copiar(p.code)}>{copiado === p.code ? "✓" : "⧉"}</button>
                  </td>
                  <td className={TD}>{p.network ?? "—"}</td>
                  <td className={TD}>{etiquetaDescuento(p.kind, p.valueMinor, dinero)}<br /><span className="text-xs text-text-3">{textoAplicaA(p, familias)}</span></td>
                  <td className={`${TD} tabular-nums`}>{p.uses} / {p.maxUses ?? "sin límite"}</td>
                  <td className={TD}>{p.validTo ? new Date(`${p.validTo}T12:00:00`).toLocaleDateString("es-EC", { day: "numeric", month: "short" }).replace(/\./g, "") : "—"}</td>
                  <td className={TD}>
                    <button type="button" disabled={!puedeAdministrar} aria-label={`${p.active ? "Pausar" : "Activar"} ${p.code}`} onClick={() => void alternar(p)}
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${p.active ? "border-success-soft bg-success-tint text-success-text" : "border-warning-soft bg-warning-tint text-warning-text"}`}>
                      {p.active ? "Activo" : "Pausado"}
                    </button>
                  </td>
                  <td className={TD}>
                    {puedeAdministrar && <button type="button" aria-label={`Editar ${p.code}`} onClick={() => abrir(p)} className="grid h-8 w-8 place-items-center rounded-md border text-brand-ink hover:bg-accent"><Pencil className="h-4 w-4" /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="text-xs text-text-3">Un código por pedido; el descuento se resta antes del IVA.</p>
      </section>
      {edicion && f && (
        <section aria-label="Editar código" className="space-y-2 rounded-lg bg-subtle p-3">
          <b className="text-sm">{edicion.id ? `Editar código · ${f.code}` : "Nuevo código"}</b>
          <div className="grid grid-cols-2 gap-2">
            <label className={ETIQUETA}>Código *<Input className="mt-1" maxLength={30} value={f.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} /></label>
            <label className={ETIQUETA}>Red social
              <select aria-label="Red social" className={`${SELECT} mt-1 w-full`} value={f.network} onChange={(e) => set({ network: e.target.value })}>
                <option value="">Ninguna</option>{ORIGENES.map((o) => <option key={o} value={ETIQUETA_ORIGEN[o]}>{ETIQUETA_ORIGEN[o]}</option>)}
              </select>
            </label>
          </div>
          <label className={ETIQUETA}>Descripción<Input className="mt-1" maxLength={200} value={f.description} onChange={(e) => set({ description: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-2">
            <div><span className={ETIQUETA}>Tipo de descuento</span>
              <div className="mt-1 flex gap-1.5">
                <button type="button" aria-pressed={f.kind === "percent"} className={chip(f.kind === "percent")} onClick={() => set({ kind: "percent" })}>Porcentaje %</button>
                <button type="button" aria-pressed={f.kind === "fixed"} className={chip(f.kind === "fixed")} onClick={() => set({ kind: "fixed" })}>Dólares $</button>
              </div>
            </div>
            <label className={ETIQUETA}>Valor *<Input className="mt-1" inputMode="decimal" value={f.valor} onChange={(e) => set({ valor: e.target.value })} /></label>
          </div>
          <div><span className={ETIQUETA}>Aplica a</span>
            <div className="mt-1 flex gap-1.5">
              <button type="button" aria-pressed={f.appliesToAll} className={chip(f.appliesToAll)} onClick={() => set({ appliesToAll: true })}>Todo el catálogo</button>
              <button type="button" aria-pressed={!f.appliesToAll && f.modo === "productos"} className={chip(!f.appliesToAll && f.modo === "productos")} onClick={() => set({ appliesToAll: false, modo: "productos" })}>Elegir productos…</button>
              <button type="button" aria-pressed={!f.appliesToAll && f.modo === "familias"} className={chip(!f.appliesToAll && f.modo === "familias")} onClick={() => set({ appliesToAll: false, modo: "familias" })}>Familia / subfamilia</button>
            </div>
          </div>
          {!f.appliesToAll && f.modo === "familias" && <SelectorFamilias familias={familias} elegidas={f.familyIds} onCambio={(ids) => set({ familyIds: ids })} />}
          {!f.appliesToAll && f.modo === "productos" && <SelectorProductos productos={productos} elegidos={f.itemIds} onCambio={(ids) => set({ itemIds: ids })} />}
          <div className="grid grid-cols-3 gap-2">
            <label className={ETIQUETA}>Desde<Input className="mt-1" type="date" value={f.validFrom} onChange={(e) => set({ validFrom: e.target.value })} /></label>
            <label className={ETIQUETA}>Hasta<Input className="mt-1" type="date" value={f.validTo} onChange={(e) => set({ validTo: e.target.value })} /></label>
            <label className={ETIQUETA}>Límite de usos<Input className="mt-1" inputMode="numeric" placeholder="sin límite" value={f.maxUses} onChange={(e) => set({ maxUses: e.target.value.replace(/\D/g, "") })} /></label>
          </div>
          {error && <p role="alert" className="text-[13px] text-danger-text">{error}</p>}
          {confirmando && (
            <p role="alert" className="flex flex-wrap items-center gap-2 rounded-md border border-danger-soft bg-danger-tint p-2 text-[13px] text-danger-text">
              ¿Eliminar este código? <Button variant="outline" className="h-8 px-3" onClick={() => void eliminar()}>Sí, eliminar</Button><Button variant="ghost" className="h-8 px-3" onClick={() => setConfirmando(false)}>No</Button>
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button className="h-9" disabled={!f.code.trim() || (!f.appliesToAll && (f.modo === "familias" ? f.familyIds.length === 0 : f.itemIds.length === 0))} onClick={() => void guardar()}>Guardar código</Button>
            {edicion.id && <Button variant="outline" className="h-9" onClick={() => set({ active: !f.active })}>{f.active ? "Activo ✓" : "Pausado"}</Button>}
            <Button variant="ghost" className="h-9" onClick={() => setEdicion(null)}>Cancelar</Button>
            {edicion.id && <Button variant="outline" className="ml-auto h-9" onClick={() => setConfirmando(true)}>Eliminar…</Button>}
          </div>
        </section>
      )}
    </div>
  );
}
