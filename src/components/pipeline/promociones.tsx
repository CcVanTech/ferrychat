"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { Check, Copy, Pencil, Percent, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoFecha } from "@/components/ui/campo-fecha";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useZonaNegocio } from "@/components/zona-negocio";
import { formatearFecha } from "@/lib/fechas";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { EmptyState } from "@/components/ui/empty-state";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";
import { formatMoneyCents, parseMoneyToCents, CURRENCY_OPTIONS } from "@/lib/money";
import { indexarFamilias, type FamiliaDto } from "@/lib/familias";
import {
  etiquetaDescuentoPromo, parsearPorcentajeABps, textoAlcancePromo, textoPorcentajeDeBps,
  type PromoDto, type TipoPromo,
} from "@/lib/promos";

type ProductoPromo = {
  id: string; sku: string; name: string; active: boolean;
  familyId?: string | null;
};

type FormPromo = {
  id: string | null;
  code: string;
  description: string;
  network: string;
  kind: TipoPromo;
  percent: string;
  fixed: string;
  currency: string;
  appliesToAll: boolean;
  itemIds: string[];
  familyIds: string[];
  validFrom: string;
  validTo: string;
  timeZone: string;
  maxUses: string;
  active: boolean;
};

const ETIQUETA = "block text-xs font-semibold text-text-2";
const AYUDA = "mt-1 text-[11px] leading-snug text-text-3";

function formularioVacio(currency: string): FormPromo {
  return {
    id: null, code: "", description: "", network: "", kind: "percent",
    percent: "10", fixed: "", currency, appliesToAll: true, itemIds: [], familyIds: [],
    validFrom: "", validTo: "", timeZone: "UTC", maxUses: "", active: true,
  };
}

function formDesdePromo(p: PromoDto, currency: string): FormPromo {
  return {
    id: p.id,
    code: p.code,
    description: p.description ?? "",
    network: p.network ?? "",
    kind: p.kind,
    percent: p.kind === "percent" ? textoPorcentajeDeBps(p.percentBps).replace(" %", "") : "10",
    fixed: p.kind === "fixed" && p.fixedValueMinor !== null ? (p.fixedValueMinor / 100).toFixed(2) : "",
    currency: p.currency ?? currency,
    appliesToAll: p.appliesToAll,
    itemIds: [...p.itemIds],
    familyIds: [...p.familyIds],
    validFrom: p.validFrom ?? "",
    validTo: p.validTo ?? "",
    timeZone: p.timeZone || "UTC",
    maxUses: p.maxUses === null ? "" : String(p.maxUses),
    active: p.active,
  };
}

function leerErrorPromo(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const error = (data as { error?: { message?: unknown } }).error;
  return typeof error?.message === "string" ? error.message : null;
}

/**
 * Pipeline › Promociones (094): administración de códigos de descuento.
 * Solo dueño/administrador crea, edita, pausa o elimina; el resto consulta
 * (el servidor aplica la misma regla aunque se llame directo a la API).
 */
export function Promociones({ currency, puedeAdministrar }: { currency: string; puedeAdministrar: boolean }) {
  const idBase = useId();
  const zona = useZonaNegocio();
  const hoy = new Date();
  const [promos, setPromos] = useState<PromoDto[] | null>(null);
  const [productos, setProductos] = useState<ProductoPromo[]>([]);
  const [familias, setFamilias] = useState<FamiliaDto[]>([]);
  const [cargando, setCargando] = useState(true);
  const [fallo, setFallo] = useState("");
  const [aviso, setAviso] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [soloActivas, setSoloActivas] = useState(false);
  const [form, setForm] = useState<FormPromo | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [errorForm, setErrorForm] = useState("");
  const [errorLista, setErrorLista] = useState("");
  const [busquedaProducto, setBusquedaProducto] = useState("");
  const [copiado, setCopiado] = useState("");
  const [eliminando, setEliminando] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const [rPromos, rItems, rFamilias] = await Promise.all([
      fetch("/api/promos", { cache: "no-store" }).catch(() => null),
      fetch("/api/inventory", { cache: "no-store" }).catch(() => null),
      fetch("/api/inventory/families", { cache: "no-store" }).catch(() => null),
    ]);
    if (!rPromos?.ok) {
      setFallo("No se pudieron cargar los códigos de descuento.");
      setCargando(false);
      return;
    }
    const datos = await rPromos.json() as { promos?: PromoDto[] };
    setPromos(Array.isArray(datos.promos) ? datos.promos : []);
    if (rItems?.ok) {
      const items = (await rItems.json()) as { items?: ProductoPromo[] };
      setProductos(Array.isArray(items.items) ? items.items : []);
    }
    if (rFamilias?.ok) {
      const fams = (await rFamilias.json()) as { families?: FamiliaDto[] };
      setFamilias(Array.isArray(fams.families) ? fams.families : []);
    }
    setFallo("");
    setCargando(false);
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  const indice = useMemo(() => indexarFamilias(familias), [familias]);
  const filasFamilias = useMemo(() => indice.filas(), [indice]);
  const dinero = useCallback((minor: number, moneda: string | null) =>
    formatMoneyCents(minor, moneda ?? currency) ?? "", [currency]);

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return (promos ?? []).filter((p) => {
      if (soloActivas && !p.active) return false;
      if (!q) return true;
      return `${p.code} ${p.description ?? ""} ${p.network ?? ""}`.toLowerCase().includes(q);
    });
  }, [promos, busqueda, soloActivas]);

  const productosFiltrados = useMemo(() => {
    const q = busquedaProducto.trim().toLowerCase();
    if (!q) return productos;
    return productos.filter((p) => `${p.sku} ${p.name}`.toLowerCase().includes(q));
  }, [productos, busquedaProducto]);

  function abrirNuevo() {
    setErrorForm("");
    setBusquedaProducto("");
    setForm(formularioVacio(currency));
  }

  function abrirEdicion(p: PromoDto) {
    setErrorForm("");
    setBusquedaProducto("");
    setForm(formDesdePromo(p, currency));
  }

  function cambiar(cambio: Partial<FormPromo>) {
    setForm((actual) => (actual ? { ...actual, ...cambio } : actual));
    setErrorForm("");
  }

  function alternarItem(id: string) {
    setForm((actual) => {
      if (!actual) return actual;
      const itemIds = actual.itemIds.includes(id)
        ? actual.itemIds.filter((x) => x !== id)
        : [...actual.itemIds, id];
      return { ...actual, itemIds, appliesToAll: false };
    });
    setErrorForm("");
  }

  function alternarFamilia(id: string) {
    setForm((actual) => {
      if (!actual) return actual;
      const familyIds = actual.familyIds.includes(id)
        ? actual.familyIds.filter((x) => x !== id)
        : [...actual.familyIds, id];
      return { ...actual, familyIds, appliesToAll: false };
    });
    setErrorForm("");
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!form || guardando) return;
    const code = form.code.trim().toUpperCase();
    if (!code) { setErrorForm("Escribe el código."); return; }
    const body: Record<string, unknown> = {
      code,
      description: form.description.trim() || null,
      network: form.network.trim() || null,
      kind: form.kind,
      appliesToAll: form.appliesToAll,
      itemIds: form.appliesToAll ? [] : form.itemIds,
      familyIds: form.appliesToAll ? [] : form.familyIds,
      active: form.active,
      validFrom: form.validFrom || null,
      validTo: form.validTo || null,
      timeZone: form.timeZone.trim() || "UTC",
      maxUses: form.maxUses.trim() ? Number(form.maxUses) : null,
    };
    if (form.kind === "percent") {
      const bps = parsearPorcentajeABps(form.percent);
      if (bps === null) { setErrorForm("Escribe un porcentaje mayor que 0 y no mayor a 100 % (hasta 2 decimales)."); return; }
      body.percentBps = bps;
      body.fixedValueMinor = null;
      body.currency = null;
    } else {
      const minor = parseMoneyToCents(form.fixed);
      if (minor === null || minor <= 0) { setErrorForm("Escribe un monto fijo mayor que cero."); return; }
      body.fixedValueMinor = minor;
      body.currency = form.currency;
      body.percentBps = null;
    }
    if (!form.appliesToAll && form.itemIds.length === 0 && form.familyIds.length === 0) {
      setErrorForm("Elige al menos un producto o una familia, o marca «Todo el catálogo»."); return;
    }
    if (form.validFrom && form.validTo && form.validFrom > form.validTo) {
      setErrorForm("La vigencia no puede terminar antes de empezar."); return;
    }
    if (form.maxUses.trim() && (!/^\d+$/.test(form.maxUses.trim()) || Number(form.maxUses) < 1)) {
      setErrorForm("El límite de usos debe ser un entero mayor que cero, o déjalo vacío para sin límite."); return;
    }
    setGuardando(true);
    setErrorForm("");
    const r = await fetch(form.id ? `/api/promos/${encodeURIComponent(form.id)}` : "/api/promos", {
      method: form.id ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    setGuardando(false);
    if (!r) { setErrorForm("No se pudo guardar el código. Revisa tu conexión."); return; }
    if (!r.ok) {
      const data = await r.json().catch(() => null);
      if (r.status === 403) setErrorForm("Solo el dueño o un administrador puede administrar códigos.");
      else if (r.status === 422) setErrorForm(leerErrorPromo(data) ?? "Revisa los datos del código.");
      else setErrorForm(leerErrorPromo(data) ?? "No se pudo guardar el código.");
      return;
    }
    const guardada = form.id ? "Código guardado." : `Código ${code} creado.`;
    setForm(null);
    setAviso(guardada);
    setErrorLista("");
    await cargar();
  }

  async function cambiarActivo(p: PromoDto) {
    setErrorLista("");
    setAviso("");
    const r = await fetch(`/api/promos/${encodeURIComponent(p.id)}`, {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ active: !p.active }),
    }).catch(() => null);
    if (!r?.ok) {
      const data = r ? await r.json().catch(() => null) : null;
      setErrorLista(leerErrorPromo(data) ?? "No se pudo cambiar el estado del código.");
      return;
    }
    setAviso(p.active ? "Código pausado." : "Código reactivado.");
    await cargar();
  }

  async function eliminar(p: PromoDto) {
    setErrorLista("");
    setAviso("");
    const r = await fetch(`/api/promos/${encodeURIComponent(p.id)}`, { method: "DELETE" }).catch(() => null);
    setEliminando(null);
    if (!r?.ok) {
      const data = r ? await r.json().catch(() => null) : null;
      setErrorLista(leerErrorPromo(data) ?? "No se pudo eliminar el código.");
      return;
    }
    setAviso("Código eliminado.");
    if (form?.id === p.id) setForm(null);
    await cargar();
  }

  async function copiar(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiado(code);
      setTimeout(() => setCopiado(""), 1500);
    } catch {
      /* sin portapapeles: el código sigue visible */
    }
  }

  const formId = `${idBase}-form`;

  return (
    <div className={cn("grid gap-5", form ? "xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]" : "grid-cols-1")}>
      <section aria-labelledby={`${idBase}-lista`} className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 id={`${idBase}-lista`} className="text-base font-semibold text-foreground">Códigos de descuento</h3>
            <p className="text-sm text-text-2">Un código por pedido, sobre el subtotal antes de IVA; nunca se combina ni se aplica solo.</p>
          </div>
          {puedeAdministrar && (
            <Button className="h-9" onClick={abrirNuevo}><Plus className="h-4 w-4" aria-hidden /> Nuevo código</Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input aria-label="Buscar código, red o descripción" placeholder="Buscar código, red o descripción"
            className="h-9 w-full sm:w-64" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          <button type="button" aria-pressed={!soloActivas} onClick={() => setSoloActivas(false)}
            className={cn("h-9 rounded-full px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              !soloActivas ? "bg-brand-tint text-brand-text" : "text-text-2 hover:bg-accent")}>Todos</button>
          <button type="button" aria-pressed={soloActivas} onClick={() => setSoloActivas(true)}
            className={cn("h-9 rounded-full px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              soloActivas ? "bg-brand-tint text-brand-text" : "text-text-2 hover:bg-accent")}>Activos</button>
        </div>
        {!puedeAdministrar && (
          <p className="text-xs text-text-3">Solo el dueño o un administrador puede crear, editar, pausar o eliminar códigos.</p>
        )}
        {aviso && <p role="status" className="text-[13px] font-semibold text-success-text">✓ {aviso}</p>}
        {errorLista && <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] text-danger-text">{errorLista}</p>}
        {fallo && (
          <p role="alert" className="text-sm text-danger-text">{fallo}{" "}
            <button type="button" className="underline" onClick={() => void cargar()}>Reintentar</button>
          </p>
        )}
        {cargando ? (
          <p role="status" className="py-6 text-sm text-text-3">Cargando códigos…</p>
        ) : promos && promos.length === 0 ? (
          <EmptyState icon={Percent} title="Todavía no hay códigos de descuento"
            description={puedeAdministrar ? "Crea un código con su descuento, alcance y vigencia." : "Cuando el equipo publique uno aparecerá aquí."} />
        ) : visibles.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-3">No hay códigos con este filtro.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
              <caption className="sr-only">Códigos de descuento del negocio</caption>
              <thead>
                <tr className="border-b text-[11px] font-semibold uppercase tracking-wide text-text-2">
                  <th scope="col" className="px-3 py-2">Código</th>
                  <th scope="col" className="px-3 py-2">Red</th>
                  <th scope="col" className="px-3 py-2">Descuento</th>
                  <th scope="col" className="px-3 py-2">Aplica a</th>
                  <th scope="col" className="px-3 py-2 text-right">Usos</th>
                  <th scope="col" className="px-3 py-2">Vigencia</th>
                  <th scope="col" className="px-3 py-2">Estado</th>
                  {puedeAdministrar && <th scope="col" className="px-3 py-2"><span className="sr-only">Acciones</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {visibles.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2 align-top">
                      <span className="flex items-center gap-1.5">
                        <strong className="font-mono text-foreground">{p.code}</strong>
                        <button type="button" aria-label={`Copiar ${p.code}`} title="Copiar código"
                          className="grid h-7 w-7 place-items-center rounded-md text-text-3 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          onClick={() => void copiar(p.code)}>
                          {copiado === p.code ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
                        </button>
                      </span>
                      {p.description && <p className="max-w-[16rem] break-words text-xs text-text-3">{p.description}</p>}
                    </td>
                    <td className="px-3 py-2 align-top text-text-2">{p.network || "—"}</td>
                    <td className="px-3 py-2 align-top font-semibold tabular-nums text-foreground">
                      {etiquetaDescuentoPromo(p, dinero)}
                    </td>
                    <td className="max-w-[16rem] px-3 py-2 align-top text-text-2">
                      <span className="break-words">{textoAlcancePromo(p, familias)}</span>
                    </td>
                    <td className="px-3 py-2 text-right align-top tabular-nums text-text-2">{p.uses} / {p.maxUses ?? "sin límite"}</td>
                    <td className="px-3 py-2 align-top text-xs text-text-2">
                      <span className="block whitespace-nowrap">
                        {p.validFrom ? formatearFecha(p.validFrom, { zona, hoy }) : "…"} → {p.validTo ? formatearFecha(p.validTo, { zona, hoy }) : "sin fin"}
                      </span>
                      <span className="block text-text-3">{p.timeZone}</span>
                    </td>
                    <td className="px-3 py-2 align-top">
                      <Chip tono={p.active ? "success" : "neutral"}>{p.active ? "Activo" : "Pausado"}</Chip>
                    </td>
                    {puedeAdministrar && (
                      <td className="px-3 py-2 align-top">
                        <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                          <Button variant="ghost" className="h-8 px-2" aria-label={`Editar ${p.code}`} title="Editar"
                            onClick={() => abrirEdicion(p)}><Pencil className="h-4 w-4" aria-hidden /></Button>
                          <Button variant="outline" className="h-8 px-2.5" aria-label={`${p.active ? "Pausar" : "Reactivar"} ${p.code}`}
                            onClick={() => void cambiarActivo(p)}>{p.active ? "Pausar" : "Reactivar"}</Button>
                          {eliminando === p.id ? (
                            <span className="flex items-center gap-1">
                              <Button variant="destructive" className="h-8 px-2.5" onClick={() => void eliminar(p)}>¿Eliminar?</Button>
                              <Button variant="ghost" className="h-8 px-2" onClick={() => setEliminando(null)}>No</Button>
                            </span>
                          ) : (
                            <Button variant="ghost" className="h-8 px-2" aria-label={`Eliminar ${p.code}`}
                              title={p.hasHistory ? "Tiene canjes históricos; se conserva el código" : "Eliminar código"}
                              disabled={p.hasHistory} onClick={() => setEliminando(p.id)}>
                              <Trash2 className="h-4 w-4" aria-hidden />
                            </Button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {form && (
        <section aria-labelledby={formId} className="min-w-0 self-start rounded-xl border bg-card p-4">
          <h3 id={formId} className="text-base font-semibold text-foreground">
            {form.id ? `Editar código ${form.code || ""}` : "Nuevo código de descuento"}
          </h3>
          <form onSubmit={(e) => void guardar(e)} className="mt-3 space-y-3" aria-busy={guardando}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor={`${idBase}-code`}>Código *</Label>
                <Input id={`${idBase}-code`} className="mt-1 font-mono uppercase" maxLength={30} required
                  value={form.code} onChange={(e) => cambiar({ code: e.target.value.toUpperCase() })} placeholder="OBRA10" />
                <p className={AYUDA}>Se guarda en mayúsculas y sin espacios; 2–30 letras, números, _ o -.</p>
              </div>
              <div>
                <Label htmlFor={`${idBase}-network`}>Red social donde se publicó</Label>
                <Input id={`${idBase}-network`} className="mt-1" maxLength={40} value={form.network}
                  onChange={(e) => cambiar({ network: e.target.value })} placeholder="Instagram, WhatsApp…" />
                <p className={AYUDA}>Solo trazabilidad: no restringe el código ni cambia el origen del cliente.</p>
              </div>
            </div>
            <div>
              <Label htmlFor={`${idBase}-description`}>Descripción</Label>
              <Input id={`${idBase}-description`} className="mt-1" maxLength={200} value={form.description}
                onChange={(e) => cambiar({ description: e.target.value })} placeholder="Opcional para el equipo" />
            </div>
            <fieldset>
              <legend className={ETIQUETA}>Tipo de descuento *</legend>
              <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Tipo de descuento">
                <button type="button" aria-pressed={form.kind === "percent"} onClick={() => cambiar({ kind: "percent" })}
                  className={cn("h-9 rounded-full border px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    form.kind === "percent" ? "border-primary bg-brand-tint text-brand-text" : "border-border-strong text-text-2 hover:bg-accent")}>
                  Porcentaje %
                </button>
                <button type="button" aria-pressed={form.kind === "fixed"} onClick={() => cambiar({ kind: "fixed" })}
                  className={cn("h-9 rounded-full border px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    form.kind === "fixed" ? "border-primary bg-brand-tint text-brand-text" : "border-border-strong text-text-2 hover:bg-accent")}>
                  Monto fijo
                </button>
              </div>
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              {form.kind === "percent" ? (
                <div>
                  <Label htmlFor={`${idBase}-percent`}>Porcentaje *</Label>
                  <Input id={`${idBase}-percent`} className="mt-1" inputMode="decimal" value={form.percent}
                    onChange={(e) => cambiar({ percent: e.target.value })} placeholder="10" />
                  <p className={AYUDA}>Mayor que 0 y hasta 100 % (máximo 2 decimales). Se redondea a la unidad menor con mitades hacia arriba.</p>
                </div>
              ) : (
                <>
                  <div>
                    <Label htmlFor={`${idBase}-fixed`}>Monto fijo *</Label>
                    <Input id={`${idBase}-fixed`} className="mt-1" inputMode="decimal" value={form.fixed}
                      onChange={(e) => cambiar({ fixed: e.target.value })} placeholder="500.00" />
                    <p className={AYUDA}>En unidades menores de la moneda elegida; si supera la base elegible, la deja en cero.</p>
                  </div>
                  <div>
                    <Label htmlFor={`${idBase}-currency`}>Moneda del monto *</Label>
                    <Select id={`${idBase}-currency`} className="mt-1" value={form.currency}
                      onChange={(e) => cambiar({ currency: e.target.value })}>
                      {CURRENCY_OPTIONS.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}
                    </Select>
                    <p className={AYUDA}>Solo aplica a pedidos en esta misma moneda; no hay conversión.</p>
                  </div>
                </>
              )}
            </div>
            <fieldset>
              <legend className={ETIQUETA}>Aplica a *</legend>
              <label className="mt-1 flex items-center gap-2 text-[13px] font-medium text-foreground">
                <Switch checked={form.appliesToAll} onCheckedChange={(v) => cambiar({ appliesToAll: v })}
                  label="Todo el catálogo" size="sm" />
                Todo el catálogo (incluye artículos futuros)
              </label>
              {!form.appliesToAll && (
                <div className="mt-2 space-y-3 rounded-lg border bg-subtle p-3">
                  <div>
                    <Label htmlFor={`${idBase}-buscar-producto`}>Productos seleccionados ({form.itemIds.length})</Label>
                    <Input id={`${idBase}-buscar-producto`} className="mt-1 h-9" placeholder="Buscar por SKU o nombre"
                      value={busquedaProducto} onChange={(e) => setBusquedaProducto(e.target.value)} />
                    <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto rounded-md border bg-background p-1">
                      {productosFiltrados.length === 0 && <li className="px-2 py-1 text-xs text-text-3">Sin productos con esa búsqueda.</li>}
                      {productosFiltrados.map((p) => (
                        <li key={p.id}>
                          <label className="flex min-h-8 cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-[13px] hover:bg-accent">
                            <input type="checkbox" className="accent-[var(--accent)]" checked={form.itemIds.includes(p.id)}
                              onChange={() => alternarItem(p.id)} />
                            <span className="min-w-0 flex-1 truncate text-foreground">{p.name}</span>
                            <span className="shrink-0 font-mono text-[11px] text-text-3">{p.sku}{!p.active ? " · inactivo" : ""}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-text-2">Familias y nodos seleccionados ({form.familyIds.length})</p>
                    <p className={AYUDA}>Marcar un nodo cubre el nodo y toda su descendencia actual, a cualquier profundidad.</p>
                    <ul className="mt-1 max-h-48 space-y-0.5 overflow-y-auto rounded-md border bg-background p-1" aria-label="Familias y subfamilias">
                      {filasFamilias.length === 0 && <li className="px-2 py-1 text-xs text-text-3">No hay familias en el catálogo.</li>}
                      {filasFamilias.map(({ familia, nivel }) => (
                        <li key={familia.id} style={{ marginInlineStart: Math.min(nivel, 8) * 14 }}>
                          <label className="flex min-h-8 cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-[13px] hover:bg-accent">
                            <input type="checkbox" className="accent-[var(--accent)]" checked={form.familyIds.includes(familia.id)}
                              onChange={() => alternarFamilia(familia.id)} />
                            <span className="min-w-0 flex-1 truncate text-foreground">{familia.name}</span>
                            <span className="shrink-0 text-[11px] text-text-3">{familia.itemCount} directos</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor={`${idBase}-desde`}>Desde</Label>
                <CampoFecha id={`${idBase}-desde`} className="mt-1" value={form.validFrom}
                  onChange={(iso) => cambiar({ validFrom: iso })} />
              </div>
              <div>
                <Label htmlFor={`${idBase}-hasta`}>Hasta (incluido)</Label>
                <CampoFecha id={`${idBase}-hasta`} className="mt-1" value={form.validTo} min={form.validFrom || undefined}
                  onChange={(iso) => cambiar({ validTo: iso })} />
              </div>
              <div>
                <Label htmlFor={`${idBase}-max`}>Límite de usos</Label>
                <Input id={`${idBase}-max`} className="mt-1" inputMode="numeric" placeholder="sin límite"
                  value={form.maxUses} onChange={(e) => cambiar({ maxUses: e.target.value.replace(/\D/g, "") })} />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor={`${idBase}-tz`}>Zona horaria (IANA)</Label>
                <Input id={`${idBase}-tz`} className="mt-1" maxLength={64} value={form.timeZone}
                  onChange={(e) => cambiar({ timeZone: e.target.value })} placeholder="UTC" />
                <p className={AYUDA}>Los días de vigencia son locales en esta zona (inicio incluido, fin excluido). Por omisión, UTC.</p>
              </div>
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
                  <Switch checked={form.active} onCheckedChange={(v) => cambiar({ active: v })} label="Código activo" size="sm" />
                  Código activo
                </label>
              </div>
            </div>
            {errorForm && <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] text-danger-text">{errorForm}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" className="h-9" disabled={guardando}>{guardando ? "Guardando…" : form.id ? "Guardar código" : "Crear código"}</Button>
              <Button type="button" variant="ghost" className="h-9" disabled={guardando} onClick={() => setForm(null)}>Cancelar</Button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
