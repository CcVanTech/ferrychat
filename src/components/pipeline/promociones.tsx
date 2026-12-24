"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { Check, Copy, Pencil, Percent, Plus, Tag, Trash2, Zap } from "lucide-react";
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

type CategoriaPromo = { id: string; name: string; itemCount: number };

type OrigenPromo = "codigo" | "automatica";
type AlcanceFijo = "global" | "linea";

type FormPromo = {
  id: string | null;
  origin: OrigenPromo;
  code: string;
  codigoInmutable: boolean;
  description: string;
  network: string;
  kind: TipoPromo;
  percent: string;
  fixed: string;
  currency: string;
  fixedScope: AlcanceFijo;
  appliesToAll: boolean;
  itemIds: string[];
  familyIds: string[];
  categoryIds: string[];
  exclusionItemIds: string[];
  exclusionFamilyIds: string[];
  exclusionCategoryIds: string[];
  validFrom: string;
  validTo: string;
  timeZone: string;
  maxUses: string;
  perCustomerLimit: string;
  minimum: string;
  active: boolean;
};

const ETIQUETA = "block text-xs font-semibold text-text-2";
const AYUDA = "mt-1 text-[11px] leading-snug text-text-3";
const BOTON_ICONO = "h-11 w-11 p-0 sm:h-8 sm:w-8";

function formularioVacio(currency: string, timeZone: string): FormPromo {
  return {
    id: null, origin: "codigo", code: "", codigoInmutable: false, description: "", network: "",
    kind: "percent", percent: "10", fixed: "", currency, fixedScope: "global",
    appliesToAll: true, itemIds: [], familyIds: [], categoryIds: [],
    exclusionItemIds: [], exclusionFamilyIds: [], exclusionCategoryIds: [],
    validFrom: "", validTo: "", timeZone,
    maxUses: "", perCustomerLimit: "1", minimum: "", active: true,
  };
}

function formDesdePromo(p: PromoDto, currency: string): FormPromo {
  return {
    id: p.id,
    origin: p.origin ?? "codigo",
    code: p.code,
    codigoInmutable: p.hasHistory,
    description: p.description ?? "",
    network: p.network ?? "",
    kind: p.kind,
    percent: p.kind === "percent" ? textoPorcentajeDeBps(p.percentBps).replace(" %", "") : "10",
    fixed: p.kind === "fixed" && p.fixedValueMinor !== null ? (p.fixedValueMinor / 100).toFixed(2) : "",
    currency: p.currency ?? currency,
    fixedScope: p.fixedScope === "linea" ? "linea" : "global",
    appliesToAll: p.appliesToAll,
    itemIds: [...p.itemIds],
    familyIds: [...p.familyIds],
    categoryIds: [...(p.categoryIds ?? [])],
    exclusionItemIds: [...(p.exclusionItemIds ?? [])],
    exclusionFamilyIds: [...(p.exclusionFamilyIds ?? [])],
    exclusionCategoryIds: [...(p.exclusionCategoryIds ?? [])],
    validFrom: p.validFrom ?? "",
    validTo: p.validTo ?? "",
    timeZone: p.timeZone || "UTC",
    maxUses: p.maxUses === null ? "" : String(p.maxUses),
    perCustomerLimit: p.perCustomerLimit === null || p.perCustomerLimit === undefined ? "" : String(p.perCustomerLimit),
    minimum: p.minimumEligibleMinor === null || p.minimumEligibleMinor === undefined
      ? ""
      : (p.minimumEligibleMinor / 100).toFixed(2),
    active: p.active,
  };
}

function leerErrorPromo(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const error = (data as { error?: { message?: unknown } }).error;
  return typeof error?.message === "string" ? error.message : null;
}

function nombrePromo(p: PromoDto): string {
  if ((p.origin ?? "codigo") === "automatica") return p.description?.trim() || "Promoción automática";
  return p.code;
}

function textoDescuento(p: PromoDto, dinero: (minor: number, currency: string | null) => string): string {
  const base = etiquetaDescuentoPromo(p, dinero);
  if (p.kind !== "fixed") return base;
  return `${base} · fijo por ${p.fixedScope === "linea" ? "línea" : "pedido"}`;
}

function textoAlcanceCompleto(
  p: PromoDto,
  familias: readonly FamiliaDto[],
  categorias: readonly CategoriaPromo[],
): string {
  if (p.appliesToAll) return "Todo el catálogo";
  const partes: string[] = [];
  const cats = p.categoryIds ?? [];
  if (cats.length > 0) {
    const nombres = cats.map((id) => categorias.find((c) => c.id === id)?.name).filter((n): n is string => Boolean(n));
    partes.push(`${cats.length} ${cats.length === 1 ? "categoría" : "categorías"}${nombres.length ? `: ${nombres.join(", ")}` : ""}`);
  }
  if (p.familyIds.length > 0 || p.itemIds.length > 0) {
    partes.push(textoAlcancePromo(p, familias));
  }
  return partes.length ? partes.join(" · ") : "Sin artículos seleccionados";
}

function textoExclusiones(p: PromoDto, familias: readonly FamiliaDto[], categorias: readonly CategoriaPromo[]): string {
  const partes: string[] = [];
  const cats = p.exclusionCategoryIds ?? [];
  if (cats.length > 0) {
    const nombres = cats.map((id) => categorias.find((c) => c.id === id)?.name).filter((n): n is string => Boolean(n));
    partes.push(`${cats.length} ${cats.length === 1 ? "categoría" : "categorías"}${nombres.length ? `: ${nombres.join(", ")}` : ""}`);
  }
  if ((p.exclusionFamilyIds ?? []).length > 0) {
    const ids = p.exclusionFamilyIds ?? [];
    const nombres = ids.map((id) => familias.find((f) => f.id === id)?.name).filter((n): n is string => Boolean(n));
    partes.push(`${ids.length} ${ids.length === 1 ? "familia" : "familias"}${nombres.length ? `: ${nombres.join(", ")}` : ""}`);
  }
  if ((p.exclusionItemIds ?? []).length > 0) {
    const n = (p.exclusionItemIds ?? []).length;
    partes.push(`${n} ${n === 1 ? "producto" : "productos"}`);
  }
  return partes.join(" · ");
}

function ListasSeleccion({
  idBase, prefijo, productos, filasFamilias, categorias,
  itemIds, familyIds, categoryIds, onItem, onFamilia, onCategoria,
  busquedaProducto, onBuscarProducto, ayudaFamilias,
}: {
  idBase: string;
  prefijo: string;
  productos: ProductoPromo[];
  filasFamilias: Array<{ familia: FamiliaDto; nivel: number }>;
  categorias: CategoriaPromo[];
  itemIds: string[];
  familyIds: string[];
  categoryIds: string[];
  onItem: (id: string) => void;
  onFamilia: (id: string) => void;
  onCategoria: (id: string) => void;
  busquedaProducto: string;
  onBuscarProducto: (v: string) => void;
  ayudaFamilias?: string;
}) {
  const q = busquedaProducto.trim().toLowerCase();
  const productosFiltrados = q
    ? productos.filter((p) => `${p.sku} ${p.name}`.toLowerCase().includes(q))
    : productos;
  return (
    <div className="space-y-3">
      <div>
        <Label htmlFor={`${idBase}-${prefijo}-categorias`}>Categorías seleccionadas ({categoryIds.length})</Label>
        <ul id={`${idBase}-${prefijo}-categorias`} className="mt-1 max-h-32 space-y-0.5 overflow-y-auto rounded-md border bg-background p-1"
          aria-label="Categorías">
          {categorias.length === 0 && <li className="px-2 py-1 text-xs text-text-3">No hay categorías en el catálogo.</li>}
          {categorias.map((c) => (
            <li key={c.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-[13px] hover:bg-accent sm:min-h-8">
                <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={categoryIds.includes(c.id)}
                  onChange={() => onCategoria(c.id)} />
                <span className="min-w-0 flex-1 truncate text-foreground">{c.name}</span>
                <span className="shrink-0 text-[11px] text-text-3">{c.itemCount} directos</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="text-xs font-semibold text-text-2">Familias y nodos seleccionados ({familyIds.length})</p>
        <p className={AYUDA}>{ayudaFamilias ?? "Marcar un nodo cubre el nodo y toda su descendencia actual, a cualquier profundidad."}</p>
        <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto rounded-md border bg-background p-1" aria-label="Familias y subfamilias">
          {filasFamilias.length === 0 && <li className="px-2 py-1 text-xs text-text-3">No hay familias en el catálogo.</li>}
          {filasFamilias.map(({ familia, nivel }) => (
            <li key={familia.id} style={{ marginInlineStart: Math.min(nivel, 8) * 14 }}>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-[13px] hover:bg-accent sm:min-h-8">
                <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={familyIds.includes(familia.id)}
                  onChange={() => onFamilia(familia.id)} />
                <span className="min-w-0 flex-1 truncate text-foreground">{familia.name}</span>
                <span className="shrink-0 text-[11px] text-text-3">{familia.itemCount} directos</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <Label htmlFor={`${idBase}-${prefijo}-buscar-producto`}>Productos seleccionados ({itemIds.length})</Label>
        <Input id={`${idBase}-${prefijo}-buscar-producto`} className="mt-1 h-11 sm:h-9" placeholder="Buscar por SKU o nombre"
          value={busquedaProducto} onChange={(e) => onBuscarProducto(e.target.value)} />
        <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto rounded-md border bg-background p-1" aria-label="Productos">
          {productosFiltrados.length === 0 && <li className="px-2 py-1 text-xs text-text-3">Sin productos con esa búsqueda.</li>}
          {productosFiltrados.map((p) => (
            <li key={p.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-[13px] hover:bg-accent sm:min-h-8">
                <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={itemIds.includes(p.id)}
                  onChange={() => onItem(p.id)} />
                <span className="min-w-0 flex-1 truncate text-foreground">{p.name}</span>
                <span className="shrink-0 font-mono text-[11px] text-text-3">{p.sku}{!p.active ? " · inactivo" : ""}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * Pipeline › Promociones (094/117): administración de promociones por código
 * y automáticas. Quien tenga el permiso efectivo `promociones.gestionar`
 * crea, edita, pausa o elimina; el resto consulta (el servidor aplica la
 * misma regla aunque se llame directo a la API).
 */
export function Promociones({ currency, puedeAdministrar }: { currency: string; puedeAdministrar: boolean }) {
  const idBase = useId();
  const zona = useZonaNegocio();
  const hoy = new Date();
  const [promos, setPromos] = useState<PromoDto[] | null>(null);
  const [productos, setProductos] = useState<ProductoPromo[]>([]);
  const [familias, setFamilias] = useState<FamiliaDto[]>([]);
  const [categorias, setCategorias] = useState<CategoriaPromo[]>([]);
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
  const [busquedaExProducto, setBusquedaExProducto] = useState("");
  const [mostrarExclusiones, setMostrarExclusiones] = useState(false);
  const [copiado, setCopiado] = useState("");
  const [eliminando, setEliminando] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const [rPromos, rItems, rFamilias, rCategorias] = await Promise.all([
      fetch("/api/promos", { cache: "no-store" }).catch(() => null),
      fetch("/api/inventory", { cache: "no-store" }).catch(() => null),
      fetch("/api/inventory/families", { cache: "no-store" }).catch(() => null),
      fetch("/api/inventory/categories", { cache: "no-store" }).catch(() => null),
    ]);
    if (!rPromos?.ok) {
      setFallo("No se pudieron cargar las promociones.");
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
    if (rCategorias?.ok) {
      const cats = (await rCategorias.json()) as { categories?: CategoriaPromo[] };
      setCategorias(Array.isArray(cats.categories) ? cats.categories : []);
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
      const origen = (p.origin ?? "codigo") === "automatica" ? "automática automatica" : p.code;
      return `${origen} ${p.description ?? ""} ${p.network ?? ""}`.toLowerCase().includes(q);
    });
  }, [promos, busqueda, soloActivas]);

  function abrirNuevo() {
    setErrorForm("");
    setBusquedaProducto("");
    setBusquedaExProducto("");
    setMostrarExclusiones(false);
    setForm(formularioVacio(currency, zona));
  }

  function abrirEdicion(p: PromoDto) {
    setErrorForm("");
    setBusquedaProducto("");
    setBusquedaExProducto("");
    setMostrarExclusiones(
      (p.exclusionItemIds?.length ?? 0) + (p.exclusionFamilyIds?.length ?? 0) + (p.exclusionCategoryIds?.length ?? 0) > 0,
    );
    setForm(formDesdePromo(p, currency));
  }

  function cambiar(cambio: Partial<FormPromo>) {
    setForm((actual) => (actual ? { ...actual, ...cambio } : actual));
    setErrorForm("");
  }

  function cambiarOrigen(origen: OrigenPromo) {
    setForm((actual) => {
      if (!actual || actual.id) return actual;
      if (origen === actual.origin) return actual;
      return {
        ...actual,
        origin: origen,
        code: origen === "automatica" ? "" : actual.code,
        perCustomerLimit: origen === "automatica" ? "" : (actual.perCustomerLimit || "1"),
        network: origen === "automatica" ? "" : actual.network,
      };
    });
    setErrorForm("");
  }

  /** Alterna un id en uno de los seis arreglos de alcance/exclusión. */
  function alternar(campo: "itemIds" | "familyIds" | "categoryIds" | "exclusionItemIds" | "exclusionFamilyIds" | "exclusionCategoryIds", id: string) {
    setForm((actual) => {
      if (!actual) return actual;
      const lista = actual[campo];
      const siguiente = lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id];
      const actualizado = { ...actual, [campo]: siguiente };
      // Tocar un alcance concreto deja de significar «todo el catálogo».
      if (campo === "itemIds" || campo === "familyIds" || campo === "categoryIds") {
        actualizado.appliesToAll = false;
      }
      return actualizado;
    });
    setErrorForm("");
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!form || guardando) return;
    const esNueva = !form.id;
    const code = form.code.trim().toUpperCase();
    if (form.origin === "codigo" && !code) { setErrorForm("Escribe el código."); return; }
    if (esNueva && (!form.validFrom || !form.validTo)) {
      setErrorForm("Elige fecha de inicio y de fin para la promoción nueva."); return;
    }
    const body: Record<string, unknown> = {
      description: form.description.trim() || null,
      network: form.origin === "codigo" ? (form.network.trim() || null) : null,
      kind: form.kind,
      appliesToAll: form.appliesToAll,
      itemIds: form.appliesToAll ? [] : form.itemIds,
      familyIds: form.appliesToAll ? [] : form.familyIds,
      categoryIds: form.appliesToAll ? [] : form.categoryIds,
      excludeItemIds: form.exclusionItemIds,
      excludeFamilyIds: form.exclusionFamilyIds,
      excludeCategoryIds: form.exclusionCategoryIds,
      origin: form.origin,
      active: form.active,
      validFrom: form.validFrom || null,
      validTo: form.validTo || null,
      timeZone: form.timeZone.trim() || "UTC",
      maxUses: form.maxUses.trim() ? Number(form.maxUses) : null,
      perCustomerLimit: form.perCustomerLimit.trim() ? Number(form.perCustomerLimit) : null,
    };
    if (form.origin === "codigo") body.code = code;
    if (form.kind === "percent") {
      const bps = parsearPorcentajeABps(form.percent);
      if (bps === null) { setErrorForm("Escribe un porcentaje mayor que 0 y no mayor a 100 % (hasta 2 decimales)."); return; }
      body.percentBps = bps;
      body.fixedValueMinor = null;
      body.currency = null;
      body.fixedScope = null;
    } else {
      const minor = parseMoneyToCents(form.fixed);
      if (minor === null || minor <= 0) { setErrorForm("Escribe un monto fijo mayor que cero."); return; }
      body.fixedValueMinor = minor;
      body.currency = form.currency;
      body.percentBps = null;
      body.fixedScope = form.fixedScope;
    }
    if (form.minimum.trim()) {
      const min = parseMoneyToCents(form.minimum);
      if (min === null || min < 0) { setErrorForm("La compra mínima debe ser un monto válido mayor o igual a cero."); return; }
      body.minimumEligibleMinor = min;
    } else {
      body.minimumEligibleMinor = null;
    }
    if (!form.appliesToAll && form.itemIds.length === 0 && form.familyIds.length === 0 && form.categoryIds.length === 0) {
      setErrorForm("Elige al menos una categoría, familia o producto, o marca «Todo el catálogo»."); return;
    }
    if (form.validFrom && form.validTo && form.validFrom > form.validTo) {
      setErrorForm("La vigencia no puede terminar antes de empezar."); return;
    }
    if (form.maxUses.trim() && (!/^\d+$/.test(form.maxUses.trim()) || Number(form.maxUses) < 1)) {
      setErrorForm("El cupo total debe ser un entero mayor que cero, o déjalo vacío para sin límite."); return;
    }
    if (form.perCustomerLimit.trim() && !/^\d+$/.test(form.perCustomerLimit.trim())) {
      setErrorForm("El límite por cliente debe ser un entero mayor o igual que cero, o déjalo vacío para sin límite."); return;
    }
    setGuardando(true);
    setErrorForm("");
    const r = await fetch(form.id ? `/api/promos/${encodeURIComponent(form.id)}` : "/api/promos", {
      method: form.id ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    setGuardando(false);
    if (!r) { setErrorForm("No se pudo guardar la promoción. Revisa tu conexión."); return; }
    if (!r.ok) {
      const data = await r.json().catch(() => null);
      if (r.status === 403) setErrorForm("No tienes permiso para administrar promociones.");
      else if (r.status === 422) setErrorForm(leerErrorPromo(data) ?? "Revisa los datos de la promoción.");
      else setErrorForm(leerErrorPromo(data) ?? "No se pudo guardar la promoción.");
      return;
    }
    const esAutomatica = form.origin === "automatica";
    const guardada = form.id
      ? (esAutomatica ? "Promoción automática guardada." : "Código guardado.")
      : (esAutomatica ? "Promoción automática creada." : `Código ${code} creado.`);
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
      setErrorLista(leerErrorPromo(data) ?? "No se pudo cambiar el estado de la promoción.");
      return;
    }
    setAviso(p.active ? "Promoción pausada." : "Promoción reactivada.");
    await cargar();
  }

  async function eliminar(p: PromoDto) {
    setErrorLista("");
    setAviso("");
    const r = await fetch(`/api/promos/${encodeURIComponent(p.id)}`, { method: "DELETE" }).catch(() => null);
    setEliminando(null);
    if (!r?.ok) {
      const data = r ? await r.json().catch(() => null) : null;
      setErrorLista(leerErrorPromo(data) ?? "No se pudo eliminar la promoción.");
      return;
    }
    setAviso("Promoción eliminada.");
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
  const editandoHeredada = Boolean(form?.id);
  const exclusionesActivas = form
    ? form.exclusionItemIds.length + form.exclusionFamilyIds.length + form.exclusionCategoryIds.length
    : 0;

  function accionesDe(p: PromoDto, nombre: string) {
    if (!puedeAdministrar) return null;
    return (
      <div className="flex flex-wrap items-center gap-1">
        <Button variant="ghost" className={BOTON_ICONO} aria-label={`Editar ${nombre}`} title="Editar"
          onClick={() => abrirEdicion(p)}><Pencil className="h-4 w-4" aria-hidden /></Button>
        <Button variant="outline" className="min-h-11 px-2.5 sm:min-h-0 sm:h-8" aria-label={`${p.active ? "Pausar" : "Reactivar"} ${nombre}`}
          onClick={() => void cambiarActivo(p)}>{p.active ? "Pausar" : "Reactivar"}</Button>
        {eliminando === p.id ? (
          <span className="flex items-center gap-1">
            <Button variant="destructive" className="min-h-11 px-2.5 sm:min-h-0 sm:h-8" onClick={() => void eliminar(p)}>¿Eliminar?</Button>
            <Button variant="ghost" className="min-h-11 px-2 sm:min-h-0 sm:h-8" onClick={() => setEliminando(null)}>No</Button>
          </span>
        ) : (
          <Button variant="ghost" className={BOTON_ICONO} aria-label={`Eliminar ${nombre}`}
            title={p.hasHistory ? "Tiene canjes históricos; se conserva la promoción" : "Eliminar promoción"}
            disabled={p.hasHistory} onClick={() => setEliminando(p.id)}>
            <Trash2 className="h-4 w-4" aria-hidden />
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className={cn("grid gap-5", form ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,34rem)]" : "grid-cols-1")}>
      <section aria-labelledby={`${idBase}-lista`} className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 id={`${idBase}-lista`} className="text-base font-semibold text-foreground">Promociones</h3>
            <p className="text-sm text-text-2">Códigos que el cliente escribe y promociones automáticas que se aplican solas, sobre el subtotal antes de IVA.</p>
          </div>
          {puedeAdministrar && (
            <Button className="h-11 sm:h-9" onClick={abrirNuevo}><Plus className="h-4 w-4" aria-hidden /> Nueva promoción</Button>
          )}
        </div>
        <div role="note" aria-labelledby={`${idBase}-politica`} className="rounded-xl border bg-subtle px-3 py-2.5 text-[13px] leading-snug text-text-2">
          <p id={`${idBase}-politica`} className="font-semibold text-foreground">Política de mejor precio (no acumulable)</p>
          <p className="mt-0.5">
            En cada artículo gana el descuento que más ahorra y las promociones no se acumulan. Si una automática empata con un código, gana la automática y el código no se consume. Se aplica un solo código por pedido; las exclusiones prevalecen sobre el alcance de esa promoción.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input aria-label="Buscar promoción, código, nombre o red" placeholder="Buscar promoción, código o nombre"
            className="h-11 w-full sm:h-9 sm:w-64" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          <button type="button" aria-pressed={!soloActivas} onClick={() => setSoloActivas(false)}
            className={cn("min-h-11 rounded-full px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-9",
              !soloActivas ? "bg-brand-tint text-brand-text" : "text-text-2 hover:bg-accent")}>Todas</button>
          <button type="button" aria-pressed={soloActivas} onClick={() => setSoloActivas(true)}
            className={cn("min-h-11 rounded-full px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-9",
              soloActivas ? "bg-brand-tint text-brand-text" : "text-text-2 hover:bg-accent")}>Activas</button>
        </div>
        {!puedeAdministrar && (
          <p className="text-xs text-text-3">Solo quien tiene el permiso de gestionar promociones puede crear, editar, pausar o eliminar.</p>
        )}
        {aviso && <p role="status" className="text-[13px] font-semibold text-success-text">✓ {aviso}</p>}
        {errorLista && <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] text-danger-text">{errorLista}</p>}
        {fallo && (
          <p role="alert" className="text-sm text-danger-text">{fallo}{" "}
            <button type="button" className="min-h-11 underline sm:min-h-0" onClick={() => void cargar()}>Reintentar</button>
          </p>
        )}
        {cargando ? (
          <p role="status" className="py-6 text-sm text-text-3">Cargando promociones…</p>
        ) : promos && promos.length === 0 ? (
          <EmptyState icon={Percent} title="Todavía no hay promociones"
            description={puedeAdministrar ? "Crea una promoción automática o un código con su descuento, alcance y vigencia." : "Cuando el equipo publique una aparecerá aquí."} />
        ) : visibles.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-3">No hay promociones con este filtro.</p>
        ) : (
          <>
          <div className={cn("relative overflow-x-auto rounded-xl border bg-card", form ? "hidden" : "hidden lg:block")}>
            <table className="w-full min-w-[880px] border-collapse text-left text-[13px]">
              <caption className="sr-only">Promociones del negocio</caption>
              <thead>
                <tr className="border-b text-[11px] font-semibold uppercase tracking-wide text-text-2">
                  <th scope="col" className="px-3 py-2">Promoción</th>
                  <th scope="col" className="px-3 py-2">Tipo</th>
                  <th scope="col" className="px-3 py-2">Descuento</th>
                  <th scope="col" className="px-3 py-2">Aplica a</th>
                  <th scope="col" className="px-3 py-2 text-right">Cupo</th>
                  <th scope="col" className="px-3 py-2">Vigencia</th>
                  <th scope="col" className="px-3 py-2">Estado</th>
                  {puedeAdministrar && <th scope="col" className="px-3 py-2"><span className="sr-only">Acciones</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {visibles.map((p) => {
                  const automatica = (p.origin ?? "codigo") === "automatica";
                  const nombre = nombrePromo(p);
                  const exclusion = textoExclusiones(p, familias, categorias);
                  return (
                    <tr key={p.id}>
                      <td className="px-3 py-2 align-top">
                        {automatica ? (
                          <strong className="block max-w-[16rem] break-words text-foreground">{nombre}</strong>
                        ) : (
                          <span className="flex items-center gap-1.5">
                            <strong className="font-mono text-foreground">{p.code}</strong>
                            <button type="button" aria-label={`Copiar ${p.code}`} title="Copiar código"
                              className="grid h-11 w-11 place-items-center rounded-md text-text-3 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-7 sm:w-7"
                              onClick={() => void copiar(p.code)}>
                              {copiado === p.code ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
                            </button>
                          </span>
                        )}
                        {automatica && p.description && (
                          <p className="max-w-[16rem] break-words text-xs text-text-3">Se aplica sola, sin código.</p>
                        )}
                        {!automatica && p.description && (
                          <p className="max-w-[16rem] break-words text-xs text-text-3">{p.description}</p>
                        )}
                        {!automatica && p.network && (
                          <p className="max-w-[16rem] break-words text-[11px] text-text-3">Red: {p.network}</p>
                        )}
                      </td>
                      <td className="px-3 py-2 align-top">
                        <Chip tono={automatica ? "info" : "neutral"} marca="icono" icono={automatica ? Zap : Tag}>
                          {automatica ? "Automática" : "Código"}
                        </Chip>
                      </td>
                      <td className="px-3 py-2 align-top font-semibold tabular-nums text-foreground">
                        {textoDescuento(p, dinero)}
                        {(p.minimumEligibleMinor ?? null) !== null && (
                          <span className="block text-[11px] font-normal text-text-3">
                            Mínimo {dinero(p.minimumEligibleMinor ?? 0, p.kind === "fixed" ? p.currency : currency)}
                          </span>
                        )}
                      </td>
                      <td className="max-w-[18rem] px-3 py-2 align-top text-text-2">
                        <span className="break-words">{textoAlcanceCompleto(p, familias, categorias)}</span>
                        {exclusion && <span className="mt-0.5 block break-words text-[11px] text-text-3">Excluye: {exclusion}</span>}
                      </td>
                      <td className="px-3 py-2 text-right align-top tabular-nums text-text-2">
                        <span className="block">{p.uses} / {p.maxUses ?? "sin límite"}</span>
                        <span className="block text-[11px] text-text-3">
                          {p.perCustomerLimit === null || p.perCustomerLimit === undefined
                            ? "por cliente: sin límite"
                            : `por cliente: ${p.perCustomerLimit}`}
                        </span>
                      </td>
                      <td className="px-3 py-2 align-top text-xs text-text-2">
                        <span className="block whitespace-nowrap">
                          {p.validFrom ? formatearFecha(p.validFrom, { zona, hoy }) : "…"} → {p.validTo ? formatearFecha(p.validTo, { zona, hoy }) : "sin fin"}
                        </span>
                        <span className="block text-text-3">{p.timeZone}</span>
                      </td>
                      <td className="px-3 py-2 align-top">
                        <Chip tono={p.active ? "success" : "neutral"}>{p.active ? "Activa" : "Pausada"}</Chip>
                      </td>
                      {puedeAdministrar && (
                        <td className="px-3 py-2 align-top">
                          <div className="flex justify-end whitespace-nowrap">{accionesDe(p, nombre)}</div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Móvil (y escritorio con el formulario abierto): tarjetas compactas con todos los datos y acciones. */}
          <ul className={cn("grid gap-2", form ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-1" : "lg:hidden")} aria-label="Promociones">
            {visibles.map((p) => {
              const automatica = (p.origin ?? "codigo") === "automatica";
              const nombre = nombrePromo(p);
              const exclusion = textoExclusiones(p, familias, categorias);
              return (
                <li key={p.id} className="min-w-0 rounded-xl border bg-card p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {automatica ? (
                        <strong className="block break-words text-sm text-foreground">{nombre}</strong>
                      ) : (
                        <span className="flex items-center gap-1">
                          <strong className="font-mono text-foreground">{p.code}</strong>
                          <button type="button" aria-label={`Copiar ${p.code}`} title="Copiar código"
                            className="grid h-11 w-11 place-items-center rounded-md text-text-3 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:w-8"
                            onClick={() => void copiar(p.code)}>
                            {copiado === p.code ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
                          </button>
                        </span>
                      )}
                      {!automatica && p.description && <p className="break-words text-xs text-text-3">{p.description}</p>}
                      {automatica && <p className="text-xs text-text-3">{p.description ? "Se aplica sola, sin código." : "Promoción automática sin nombre visible."}</p>}
                      {!automatica && p.network && <p className="text-[11px] text-text-3">Red: {p.network}</p>}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <Chip tono={automatica ? "info" : "neutral"} marca="icono" icono={automatica ? Zap : Tag}>
                        {automatica ? "Automática" : "Código"}
                      </Chip>
                      <Chip tono={p.active ? "success" : "neutral"}>{p.active ? "Activa" : "Pausada"}</Chip>
                    </div>
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12px]">
                    <div>
                      <dt className="text-text-3">Descuento</dt>
                      <dd className="font-semibold tabular-nums text-foreground">
                        {textoDescuento(p, dinero)}
                        {(p.minimumEligibleMinor ?? null) !== null && (
                          <span className="block text-[11px] font-normal text-text-3">
                            Mínimo {dinero(p.minimumEligibleMinor ?? 0, p.kind === "fixed" ? p.currency : currency)}
                          </span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-3">Cupo</dt>
                      <dd className="tabular-nums text-text-2">
                        {p.uses} / {p.maxUses ?? "sin límite"}
                        <span className="block text-[11px] text-text-3">
                          {p.perCustomerLimit === null || p.perCustomerLimit === undefined
                            ? "por cliente: sin límite"
                            : `por cliente: ${p.perCustomerLimit}`}
                        </span>
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-text-3">Aplica a</dt>
                      <dd className="break-words text-text-2">
                        {textoAlcanceCompleto(p, familias, categorias)}
                        {exclusion && <span className="mt-0.5 block text-[11px] text-text-3">Excluye: {exclusion}</span>}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-text-3">Vigencia</dt>
                      <dd className="text-text-2">
                        {p.validFrom ? formatearFecha(p.validFrom, { zona, hoy }) : "…"} → {p.validTo ? formatearFecha(p.validTo, { zona, hoy }) : "sin fin"}
                        <span className="block text-[11px] text-text-3">{p.timeZone}</span>
                      </dd>
                    </div>
                  </dl>
                  {puedeAdministrar && (
                    <div className="mt-2 flex justify-end border-t pt-2">{accionesDe(p, nombre)}</div>
                  )}
                </li>
              );
            })}
          </ul>
          </>
        )}
      </section>

      {form && (
        <section aria-labelledby={formId} className="min-w-0 self-start rounded-xl border bg-card p-4">
          <h3 id={formId} className="text-base font-semibold text-foreground">
            {form.id
              ? (form.origin === "automatica" ? "Editar promoción automática" : `Editar código ${form.code || ""}`)
              : (form.origin === "automatica" ? "Nueva promoción automática" : "Nuevo código de descuento")}
          </h3>
          {editandoHeredada && (
            <p className="mt-1 rounded-lg border bg-subtle px-2.5 py-2 text-[11px] leading-snug text-text-3">
              Estás editando una promoción existente: sus condiciones actuales se conservan tal como están salvo los campos que cambies aquí.
            </p>
          )}
          <form onSubmit={(e) => void guardar(e)} className="mt-3 space-y-4" aria-busy={guardando}>
            <fieldset>
              <legend className={ETIQUETA}>Tipo de promoción *</legend>
              {form.id ? (
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-text-2">
                  <Chip tono={form.origin === "automatica" ? "info" : "neutral"} marca="icono" icono={form.origin === "automatica" ? Zap : Tag}>
                    {form.origin === "automatica" ? "Automática" : "Código"}
                  </Chip>
                  <span>
                    {form.origin === "automatica"
                      ? "Se aplica sola cuando da el mejor precio; no se puede cambiar su tipo."
                      : "El cliente escribe este código en el pedido; no se puede cambiar su tipo."}
                  </span>
                </div>
              ) : (
                <div className="mt-1 grid gap-2 sm:grid-cols-2">
                  <button type="button" aria-pressed={form.origin === "codigo"} onClick={() => cambiarOrigen("codigo")}
                    className={cn("min-h-11 rounded-xl border p-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      form.origin === "codigo" ? "border-primary bg-brand-tint" : "border-border-strong hover:bg-accent")}>
                    <span className={cn("flex items-center gap-1.5 text-[13px] font-semibold",
                      form.origin === "codigo" ? "text-brand-text" : "text-foreground")}>
                      <Tag className="h-4 w-4" aria-hidden /> Código de descuento
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-text-2">El cliente lo escribe al armar el pedido. Sin código, no se aplica.</span>
                  </button>
                  <button type="button" aria-pressed={form.origin === "automatica"} onClick={() => cambiarOrigen("automatica")}
                    className={cn("min-h-11 rounded-xl border p-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      form.origin === "automatica" ? "border-primary bg-brand-tint" : "border-border-strong hover:bg-accent")}>
                    <span className={cn("flex items-center gap-1.5 text-[13px] font-semibold",
                      form.origin === "automatica" ? "text-brand-text" : "text-foreground")}>
                      <Zap className="h-4 w-4" aria-hidden /> Promoción automática
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-text-2">Se aplica sola en el mejor precio, sin que el cliente escriba nada.</span>
                  </button>
                </div>
              )}
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-2">
              {form.origin === "codigo" ? (
                <div>
                  <Label htmlFor={`${idBase}-code`}>Código *</Label>
                  <Input id={`${idBase}-code`} className="mt-1 h-11 font-mono uppercase sm:h-9" maxLength={30} required
                    disabled={form.codigoInmutable}
                    value={form.code} onChange={(e) => cambiar({ code: e.target.value.toUpperCase() })} placeholder="OBRA10" />
                  <p className={AYUDA}>
                    {form.codigoInmutable
                      ? "Tiene canjes históricos: el código ya no se puede cambiar."
                      : "Se guarda en mayúsculas y sin espacios; 2–30 letras, números, _ o -."}
                  </p>
                </div>
              ) : (
                <div className="sm:col-span-2">
                  <p className="rounded-lg border bg-subtle px-2.5 py-2 text-[11px] leading-snug text-text-2">
                    Las promociones automáticas no tienen código visible: se guarda una clave interna que nunca se muestra ni se teclea.
                  </p>
                </div>
              )}
              <div>
                <Label htmlFor={`${idBase}-description`}>
                  {form.origin === "automatica" ? "Nombre de la promoción" : "Descripción"}
                </Label>
                <Input id={`${idBase}-description`} className="mt-1 h-11 sm:h-9" maxLength={200} value={form.description}
                  onChange={(e) => cambiar({ description: e.target.value })}
                  placeholder={form.origin === "automatica" ? "Ej. Promo pinturas" : "Opcional para el equipo"} />
                {form.origin === "automatica" && <p className={AYUDA}>Se muestra en la lista; si lo dejas vacío se verá «Promoción automática».</p>}
              </div>
              {form.origin === "codigo" && (
                <div>
                  <Label htmlFor={`${idBase}-network`}>Red social donde se publicó</Label>
                  <Input id={`${idBase}-network`} className="mt-1 h-11 sm:h-9" maxLength={40} value={form.network}
                    onChange={(e) => cambiar({ network: e.target.value })} placeholder="Instagram, WhatsApp…" />
                  <p className={AYUDA}>Solo trazabilidad: no restringe el código ni cambia el origen del cliente.</p>
                </div>
              )}
            </div>

            <fieldset>
              <legend className={ETIQUETA}>Tipo de descuento *</legend>
              <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Tipo de descuento">
                <button type="button" aria-pressed={form.kind === "percent"} onClick={() => cambiar({ kind: "percent" })}
                  className={cn("min-h-11 rounded-full border px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-9",
                    form.kind === "percent" ? "border-primary bg-brand-tint text-brand-text" : "border-border-strong text-text-2 hover:bg-accent")}>
                  Porcentaje %
                </button>
                <button type="button" aria-pressed={form.kind === "fixed"} onClick={() => cambiar({ kind: "fixed" })}
                  className={cn("min-h-11 rounded-full border px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-9",
                    form.kind === "fixed" ? "border-primary bg-brand-tint text-brand-text" : "border-border-strong text-text-2 hover:bg-accent")}>
                  Monto fijo
                </button>
              </div>
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              {form.kind === "percent" ? (
                <div>
                  <Label htmlFor={`${idBase}-percent`}>Porcentaje *</Label>
                  <Input id={`${idBase}-percent`} className="mt-1 h-11 sm:h-9" inputMode="decimal" value={form.percent}
                    onChange={(e) => cambiar({ percent: e.target.value })} placeholder="10" />
                  <p className={AYUDA}>Mayor que 0 y hasta 100 % (máximo 2 decimales). Se redondea a la unidad menor con mitades hacia arriba.</p>
                </div>
              ) : (
                <>
                  <div>
                    <Label htmlFor={`${idBase}-fixed`}>Monto fijo *</Label>
                    <Input id={`${idBase}-fixed`} className="mt-1 h-11 sm:h-9" inputMode="decimal" value={form.fixed}
                      onChange={(e) => cambiar({ fixed: e.target.value })} placeholder="500.00" />
                    <p className={AYUDA}>Si supera la base elegible, la deja en cero.</p>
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
            {form.kind === "fixed" && (
              <fieldset>
                <legend className={ETIQUETA}>Alcance del monto fijo *</legend>
                <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Alcance del monto fijo">
                  <button type="button" aria-pressed={form.fixedScope === "global"} onClick={() => cambiar({ fixedScope: "global" })}
                    className={cn("min-h-11 rounded-full border px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-9",
                      form.fixedScope === "global" ? "border-primary bg-brand-tint text-brand-text" : "border-border-strong text-text-2 hover:bg-accent")}>
                    Por pedido (una vez)
                  </button>
                  <button type="button" aria-pressed={form.fixedScope === "linea"} onClick={() => cambiar({ fixedScope: "linea" })}
                    className={cn("min-h-11 rounded-full border px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-9",
                      form.fixedScope === "linea" ? "border-primary bg-brand-tint text-brand-text" : "border-border-strong text-text-2 hover:bg-accent")}>
                    Por línea (cada artículo)
                  </button>
                </div>
                <p className={AYUDA}>
                  Por pedido: un solo monto para toda la promoción, repartido entre los artículos elegibles. Por línea: se descuenta el monto en cada artículo elegible (sin multiplicar por cantidad).
                </p>
              </fieldset>
            )}

            <fieldset>
              <legend className={ETIQUETA}>Alcance *</legend>
              <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-2 text-[13px] font-medium text-foreground sm:min-h-0">
                <Switch checked={form.appliesToAll} onCheckedChange={(v) => cambiar({ appliesToAll: v })}
                  label="Todo el catálogo" size="sm" />
                Todo el catálogo (incluye artículos futuros)
              </label>
              {!form.appliesToAll && (
                <div className="mt-2 space-y-3 rounded-lg border bg-subtle p-3">
                  <ListasSeleccion
                    idBase={idBase} prefijo="inc"
                    productos={productos} filasFamilias={filasFamilias} categorias={categorias}
                    itemIds={form.itemIds} familyIds={form.familyIds} categoryIds={form.categoryIds}
                    onItem={(id) => alternar("itemIds", id)}
                    onFamilia={(id) => alternar("familyIds", id)}
                    onCategoria={(id) => alternar("categoryIds", id)}
                    busquedaProducto={busquedaProducto} onBuscarProducto={setBusquedaProducto}
                  />
                </div>
              )}
            </fieldset>

            <fieldset>
              <legend className={ETIQUETA}>Exclusiones (opcional)</legend>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" className="min-h-11 px-3 sm:min-h-0 sm:h-9"
                  onClick={() => setMostrarExclusiones((v) => !v)}>
                  {mostrarExclusiones ? "Ocultar exclusiones" : exclusionesActivas > 0 ? `Editar exclusiones (${exclusionesActivas})` : "Agregar exclusiones"}
                </Button>
                <p className="text-[11px] leading-snug text-text-3">Una exclusión prevalece sobre el alcance de esta promoción aunque también coincida con él.</p>
              </div>
              {mostrarExclusiones && (
                <div className="mt-2 space-y-3 rounded-lg border bg-subtle p-3">
                  <ListasSeleccion
                    idBase={idBase} prefijo="exc"
                    productos={productos} filasFamilias={filasFamilias} categorias={categorias}
                    itemIds={form.exclusionItemIds} familyIds={form.exclusionFamilyIds} categoryIds={form.exclusionCategoryIds}
                    onItem={(id) => alternar("exclusionItemIds", id)}
                    onFamilia={(id) => alternar("exclusionFamilyIds", id)}
                    onCategoria={(id) => alternar("exclusionCategoryIds", id)}
                    busquedaProducto={busquedaExProducto} onBuscarProducto={setBusquedaExProducto}
                    ayudaFamilias="Excluir un nodo excluye el nodo y toda su descendencia actual."
                  />
                </div>
              )}
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor={`${idBase}-desde`}>{editandoHeredada ? "Desde" : "Desde *"}</Label>
                <CampoFecha id={`${idBase}-desde`} className="mt-1" value={form.validFrom} required={!editandoHeredada}
                  onChange={(iso) => cambiar({ validFrom: iso })} />
              </div>
              <div>
                <Label htmlFor={`${idBase}-hasta`}>{editandoHeredada ? "Hasta (incluido)" : "Hasta (incluido) *"}</Label>
                <CampoFecha id={`${idBase}-hasta`} className="mt-1" value={form.validTo} required={!editandoHeredada}
                  min={form.validFrom || undefined} onChange={(iso) => cambiar({ validTo: iso })} />
              </div>
            </div>
            <p className={AYUDA}>
              {editandoHeredada
                ? "Las promociones anteriores pueden quedar abiertas de un lado; si completas ambas fechas se acota su vigencia."
                : "Obligatorias: inicio y fin en la zona horaria indicada; el último día se incluye completo."}
            </p>
            <div>
              <Label htmlFor={`${idBase}-tz`}>Zona horaria (IANA)</Label>
              <Input id={`${idBase}-tz`} className="mt-1 h-11 sm:h-9" maxLength={64} value={form.timeZone}
                onChange={(e) => cambiar({ timeZone: e.target.value })} placeholder="UTC" />
              <p className={AYUDA}>Los días de vigencia son locales en esta zona: el inicio y el último día («Hasta») se incluyen completos. Por omisión, la zona configurada del negocio.</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor={`${idBase}-max`}>Cupo total</Label>
                <Input id={`${idBase}-max`} className="mt-1 h-11 sm:h-9" inputMode="numeric" placeholder="sin límite"
                  value={form.maxUses} onChange={(e) => cambiar({ maxUses: e.target.value.replace(/\D/g, "") })} />
                <p className={AYUDA}>Todos los clientes; vacío = sin límite.</p>
              </div>
              <div>
                <Label htmlFor={`${idBase}-por-cliente`}>Límite por cliente</Label>
                <Input id={`${idBase}-por-cliente`} className="mt-1 h-11 sm:h-9" inputMode="numeric"
                  placeholder={form.origin === "automatica" ? "sin límite" : "1"}
                  value={form.perCustomerLimit}
                  onChange={(e) => cambiar({ perCustomerLimit: e.target.value.replace(/\D/g, "") })} />
                <p className={AYUDA}>
                  {form.origin === "automatica"
                    ? "Vacío = sin límite por cliente (por defecto en automáticas)."
                    : editandoHeredada && !form.perCustomerLimit
                      ? "Vacío = sin límite por cliente (se conserva así si no lo cambias)."
                      : "Por defecto, 1 uso por cliente en códigos nuevos; vacío = sin límite."}
                </p>
              </div>
              <div>
                <Label htmlFor={`${idBase}-minimo`}>Compra mínima elegible</Label>
                <Input id={`${idBase}-minimo`} className="mt-1 h-11 sm:h-9" inputMode="decimal" placeholder="sin mínimo"
                  value={form.minimum} onChange={(e) => cambiar({ minimum: e.target.value })} />
                <p className={AYUDA}>Sobre la suma de artículos alcanzados antes de descontar, en la moneda del pedido ({form.currency}). Vacío = sin mínimo.</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Switch checked={form.active} onCheckedChange={(v) => cambiar({ active: v })}
                label={form.origin === "automatica" ? "Promoción activa" : "Código activo"} size="sm" />
              <span className="text-[13px] font-semibold text-foreground">
                {form.origin === "automatica" ? "Promoción activa" : "Código activo"}
              </span>
            </div>
            {errorForm && <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] text-danger-text">{errorForm}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" className="min-h-11 px-4 sm:min-h-0 sm:h-9" disabled={guardando}>
                {guardando ? "Guardando…" : form.id ? "Guardar promoción" : form.origin === "automatica" ? "Crear promoción automática" : "Crear código"}
              </Button>
              <Button type="button" variant="ghost" className="min-h-11 px-4 sm:min-h-0 sm:h-9" disabled={guardando} onClick={() => setForm(null)}>Cancelar</Button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
