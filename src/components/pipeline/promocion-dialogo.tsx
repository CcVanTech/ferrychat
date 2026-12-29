"use client";

import { ZONA_POR_DEFECTO } from "@/lib/region";
import { useEffect, useId, useRef, useState } from "react";
import { Tag, X, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoFecha } from "@/components/ui/campo-fecha";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { CURRENCY_OPTIONS, formatMoneyCents, parseMoneyToCents } from "@/lib/money";
import type { FamiliaDto } from "@/lib/familias";
import {
  parsearPorcentajeABps, textoPorcentajeDeBps, type PromoDto, type TipoPromo,
} from "@/lib/promos";
import type { PromoAnalisisConfig, RespuestaAnalisisPromocion } from "@/lib/promos-analisis";

export type ProductoPromo = { id: string; sku: string; name: string; active: boolean; familyId?: string | null };
export type CategoriaPromo = { id: string; name: string; itemCount: number };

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

type CampoInvalido = "codigo" | "porcentaje" | "monto" | "minimo" | "maxUsos" | "limiteCliente" | "vigencia" | "alcance" | "zona";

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

const NOMBRES_ZONA: Record<string, string> = {
  "America/Mexico_City": "Ciudad de México",
  "America/Cancun": "Cancún",
  "America/Merida": "Mérida",
  "America/Monterrey": "Monterrey",
  "America/Tijuana": "Tijuana",
  "America/Guayaquil": "Guayaquil",
  "America/Bogota": "Bogotá",
  "America/Lima": "Lima",
  "America/Argentina/Buenos_Aires": "Buenos Aires",
  "America/Santiago": "Santiago",
  "America/Sao_Paulo": "São Paulo",
  "Europe/Madrid": "Madrid",
  "UTC": "UTC",
};

function nombreZona(zona: string): string {
  const limpia = zona.trim();
  if (!limpia) return "Sin zona";
  if (NOMBRES_ZONA[limpia]) return NOMBRES_ZONA[limpia]!;
  const partes = limpia.split("/");
  const ciudad = partes[partes.length - 1]?.replace(/_/g, " ") ?? limpia;
  return ciudad;
}

function ListasSeleccion({
  prefijo, titulo, productos, filasFamilias, categorias,
  itemIds, familyIds, categoryIds, onItem, onFamilia, onCategoria,
}: {
  prefijo: string;
  titulo: string;
  productos: ProductoPromo[];
  filasFamilias: Array<{ familia: FamiliaDto; nivel: number }>;
  categorias: CategoriaPromo[];
  itemIds: string[];
  familyIds: string[];
  categoryIds: string[];
  onItem: (id: string) => void;
  onFamilia: (id: string) => void;
  onCategoria: (id: string) => void;
}) {
  const idBase = useId();
  const [busqueda, setBusqueda] = useState("");
  const q = busqueda.trim().toLowerCase();
  const cobertura = (texto: string) => !q || texto.toLowerCase().includes(q);
  const cats = categorias.filter((c) => cobertura(`${c.name}`));
  const fams = filasFamilias.filter(({ familia }) => cobertura(familia.name));
  const items = productos.filter((p) => cobertura(`${p.sku} ${p.name}`));
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor={`${idBase}-buscar`}>{titulo}</Label>
        <Input id={`${idBase}-buscar`} className="h-11 w-full sm:h-9" placeholder="Buscar categoría, familia o producto"
          value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-text-2">Categorías ({categoryIds.length})</p>
          <ul className="mt-1.5 max-h-40 overflow-y-auto overscroll-contain rounded-md border bg-background p-1" aria-label={`${prefijo} categorías`}>
            {cats.length === 0 && <li className="px-2 py-1 text-xs text-text-3">{categorias.length === 0 ? "No hay categorías." : "Sin coincidencias."}</li>}
            {cats.map((c) => (
              <li key={c.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-[13px] hover:bg-accent sm:min-h-8">
                  <input type="checkbox" className="h-4 w-4 shrink-0 accent-[var(--accent)]" checked={categoryIds.includes(c.id)}
                    onChange={() => onCategoria(c.id)} />
                  <span className="min-w-0 flex-1 truncate text-foreground">{c.name}</span>
                  <span className="shrink-0 text-[11px] text-text-3">{c.itemCount}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-text-2">Familias ({familyIds.length})</p>
          <ul className="mt-1.5 max-h-40 overflow-y-auto overscroll-contain rounded-md border bg-background p-1" aria-label={`${prefijo} familias`}>
            {fams.length === 0 && <li className="px-2 py-1 text-xs text-text-3">{filasFamilias.length === 0 ? "No hay familias." : "Sin coincidencias."}</li>}
            {fams.map(({ familia, nivel }) => (
              <li key={familia.id} style={{ marginInlineStart: Math.min(nivel, 4) * 10 }}>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-[13px] hover:bg-accent sm:min-h-8">
                  <input type="checkbox" className="h-4 w-4 shrink-0 accent-[var(--accent)]" checked={familyIds.includes(familia.id)}
                    onChange={() => onFamilia(familia.id)} />
                  <span className="min-w-0 flex-1 truncate text-foreground">{familia.name}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-text-2">Productos ({itemIds.length})</p>
          <ul className="mt-1.5 max-h-40 overflow-y-auto overscroll-contain rounded-md border bg-background p-1" aria-label={`${prefijo} productos`}>
            {items.length === 0 && <li className="px-2 py-1 text-xs text-text-3">{productos.length === 0 ? "No hay productos." : "Sin coincidencias."}</li>}
            {items.map((p) => (
              <li key={p.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded px-1.5 py-0.5 text-[13px] hover:bg-accent sm:min-h-8">
                  <input type="checkbox" className="h-4 w-4 shrink-0 accent-[var(--accent)]" checked={itemIds.includes(p.id)}
                    onChange={() => onItem(p.id)} />
                  <span className="min-w-0 flex-1 truncate text-foreground">{p.name}</span>
                  <span className="shrink-0 font-mono text-[11px] text-text-3">{p.sku}{!p.active ? " · inactivo" : ""}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

const AYUDA = "text-[11px] leading-snug text-text-3";
const ERROR = "text-[11px] leading-snug text-danger-text";
const CONTEXTO = "h-11 w-full sm:h-9";

export function PromocionDialogo({
  promo, currency, zona, productos, filasFamilias, categorias, puedeAnalizarCostos = false, onCerrar, onGuardada,
}: {
  promo: PromoDto | null;
  currency: string;
  zona: string;
  productos: ProductoPromo[];
  filasFamilias: Array<{ familia: FamiliaDto; nivel: number }>;
  categorias: CategoriaPromo[];
  puedeAnalizarCostos?: boolean;
  onCerrar: () => void;
  onGuardada: (aviso: string) => void | Promise<void>;
}) {
  const idBase = useId();
  const idTitulo = `${idBase}-titulo`;
  const [form, setForm] = useState<FormPromo>(() => (promo ? formDesdePromo(promo, currency) : formularioVacio(currency, zona)));
  const inicial = useRef(JSON.stringify(form));
  const [errores, setErrores] = useState<Partial<Record<CampoInvalido, string>>>({});
  const [errorServidor, setErrorServidor] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [confirmarDescartar, setConfirmarDescartar] = useState(false);
  const [mostrarExclusiones, setMostrarExclusiones] = useState(
    (form.exclusionItemIds.length + form.exclusionFamilyIds.length + form.exclusionCategoryIds.length) > 0,
  );
  const [cambiarZona, setCambiarZona] = useState(false);
  const [analisis, setAnalisis] = useState<RespuestaAnalisisPromocion | null>(null);
  const [analisisCargando, setAnalisisCargando] = useState(false);
  const [analisisError, setAnalisisError] = useState("");

  const sucio = JSON.stringify(form) !== inicial.current;
  const editando = Boolean(form.id);
  const exclusionesActivas = form.exclusionItemIds.length + form.exclusionFamilyIds.length + form.exclusionCategoryIds.length;

  const ids: Record<CampoInvalido, string> = {
    codigo: `${idBase}-code`, porcentaje: `${idBase}-percent`, monto: `${idBase}-fixed`,
    minimo: `${idBase}-minimo`, maxUsos: `${idBase}-max`, limiteCliente: `${idBase}-por-cliente`,
    vigencia: `${idBase}-desde`, alcance: `${idBase}-alcance`, zona: `${idBase}-tz`,
  };
  const focoInicial = form.origin === "codigo" ? `#${ids.codigo}` : `#${idBase}-description`;

  const analisisPayload: PromoAnalisisConfig | null = (() => {
    if (!puedeAnalizarCostos) return null;
    if (!form.appliesToAll && form.itemIds.length === 0 && form.familyIds.length === 0 && form.categoryIds.length === 0) return null;
    let minimo: number | null = null;
    if (form.minimum.trim()) {
      minimo = parseMoneyToCents(form.minimum);
      if (minimo === null || minimo < 0) return null;
    }
    if (form.kind === "percent") {
      const bps = parsearPorcentajeABps(form.percent);
      if (bps === null) return null;
      return {
        kind: "percent", percentBps: bps, appliesToAll: form.appliesToAll,
        itemIds: form.appliesToAll ? [] : form.itemIds,
        familyIds: form.appliesToAll ? [] : form.familyIds,
        categoryIds: form.appliesToAll ? [] : form.categoryIds,
        excludeItemIds: form.exclusionItemIds,
        excludeFamilyIds: form.exclusionFamilyIds,
        excludeCategoryIds: form.exclusionCategoryIds,
        minimumEligibleMinor: minimo,
      };
    }
    const fijo = parseMoneyToCents(form.fixed);
    if (fijo === null || fijo <= 0) return null;
    return {
      kind: "fixed", fixedValueMinor: fijo, currency: form.currency, fixedScope: form.fixedScope,
      appliesToAll: form.appliesToAll,
      itemIds: form.appliesToAll ? [] : form.itemIds,
      familyIds: form.appliesToAll ? [] : form.familyIds,
      categoryIds: form.appliesToAll ? [] : form.categoryIds,
      excludeItemIds: form.exclusionItemIds,
      excludeFamilyIds: form.exclusionFamilyIds,
      excludeCategoryIds: form.exclusionCategoryIds,
      minimumEligibleMinor: minimo,
    };
  })();
  const claveAnalisis = analisisPayload ? JSON.stringify(analisisPayload) : "";

  useEffect(() => {
    if (!puedeAnalizarCostos) {
      setAnalisis(null); setAnalisisError(""); setAnalisisCargando(false);
      return;
    }
    if (!claveAnalisis) {
      setAnalisis(null); setAnalisisError(""); setAnalisisCargando(false);
      return;
    }
    let vigente = true;
    const controlador = new AbortController();
    setAnalisisCargando(true);
    setAnalisisError("");
    const temporizador = setTimeout(async () => {
      try {
        const config = JSON.parse(claveAnalisis) as PromoAnalisisConfig;
        let siguiente: number | null = 1;
        let pagina = 1;
        let primera: RespuestaAnalisisPromocion | null = null;
        let avisos: RespuestaAnalisisPromocion["avisos"] = [];
        let excluidos: RespuestaAnalisisPromocion["excluidosIndividuales"] = [];
        let vueltas = 0;
        while (siguiente !== null && vueltas < 50) {
          const r = await fetch(`/api/promos/analisis?pagina=${pagina}&porPagina=200`, {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify(config), signal: controlador.signal,
          });
          if (!r.ok) throw new Error(String(r.status));
          const data = await r.json() as RespuestaAnalisisPromocion;
          if (!primera) { primera = data; excluidos = data.excluidosIndividuales; }
          avisos = avisos.concat(data.avisos);
          siguiente = data.siguiente;
          if (siguiente !== null) pagina = siguiente;
          vueltas++;
        }
        if (!vigente || !primera) return;
        setAnalisis({ ...primera, avisos, excluidosIndividuales: excluidos, siguiente: null });
      } catch (error) {
        if (!vigente || (error as Error)?.name === "AbortError") return;
        setAnalisis(null);
        setAnalisisError("No se pudo analizar el catálogo con los costos actuales. Puedes guardar la promoción igualmente.");
      } finally {
        if (vigente) setAnalisisCargando(false);
      }
    }, 350);
    return () => { vigente = false; clearTimeout(temporizador); controlador.abort(); };
  }, [puedeAnalizarCostos, claveAnalisis]);

  function pedirCerrar() {
    if (guardando) return;
    if (sucio) setConfirmarDescartar(true);
    else onCerrar();
  }

  function cambiar(cambio: Partial<FormPromo>) {
    setForm((actual) => ({ ...actual, ...cambio }));
    setErrorServidor("");
  }

  function cambiarOrigen(origen: OrigenPromo) {
    setForm((actual) => {
      if (actual.id || origen === actual.origin) return actual;
      return {
        ...actual, origin: origen,
        code: origen === "automatica" ? "" : actual.code,
        perCustomerLimit: origen === "automatica" ? "" : (actual.perCustomerLimit || "1"),
        network: origen === "automatica" ? "" : actual.network,
      };
    });
    setErrores((e) => ({ ...e, codigo: undefined }));
    setErrorServidor("");
  }

  function alternar(campo: "itemIds" | "familyIds" | "categoryIds" | "exclusionItemIds" | "exclusionFamilyIds" | "exclusionCategoryIds", id: string) {
    setForm((actual) => {
      const lista = actual[campo];
      const siguiente = lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id];
      const actualizado = { ...actual, [campo]: siguiente };
      if (campo === "itemIds" || campo === "familyIds" || campo === "categoryIds") actualizado.appliesToAll = false;
      return actualizado;
    });
    setErrores((e) => ({ ...e, alcance: undefined }));
    setErrorServidor("");
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (guardando) return;
    const nuevos: Partial<Record<CampoInvalido, string>> = {};
    const esNueva = !form.id;
    const code = form.code.trim().toUpperCase();
    const error = (campo: CampoInvalido, mensaje: string) => { if (!nuevos[campo]) nuevos[campo] = mensaje; };

    if (form.origin === "codigo" && !code) error("codigo", "Escribe el código.");
    if (esNueva && (!form.validFrom || !form.validTo)) error("vigencia", "Elige fecha de inicio y de fin para la promoción nueva.");
    else if (form.validFrom && form.validTo && form.validFrom > form.validTo) error("vigencia", "La vigencia no puede terminar antes de empezar.");
    if (!form.timeZone.trim()) error("zona", "Escribe la zona horaria (IANA).");

    let percentBps: number | null = null;
    let fixedMinor: number | null = null;
    if (form.kind === "percent") {
      percentBps = parsearPorcentajeABps(form.percent);
      if (percentBps === null) error("porcentaje", "Mayor que 0 y no mayor a 100 % (hasta 2 decimales).");
    } else {
      fixedMinor = parseMoneyToCents(form.fixed);
      if (fixedMinor === null || fixedMinor <= 0) error("monto", "Escribe un monto fijo mayor que cero.");
    }
    let minimo: number | null = null;
    if (form.minimum.trim()) {
      minimo = parseMoneyToCents(form.minimum);
      if (minimo === null || minimo < 0) error("minimo", "Monto inválido; usa un número mayor o igual a cero.");
    }
    if (form.maxUses.trim() && (!/^\d+$/.test(form.maxUses.trim()) || Number(form.maxUses) < 1)) {
      error("maxUsos", "Entero mayor que cero, o vacío para sin límite.");
    }
    if (form.perCustomerLimit.trim() && !/^\d+$/.test(form.perCustomerLimit.trim())) {
      error("limiteCliente", "Entero mayor o igual que cero, o vacío para sin límite.");
    }
    if (!form.appliesToAll && form.itemIds.length === 0 && form.familyIds.length === 0 && form.categoryIds.length === 0) {
      error("alcance", "Elige al menos una categoría, familia o producto, o marca «Todo el catálogo».");
    }
    const primero = (Object.keys(ids) as CampoInvalido[]).find((campo) => nuevos[campo]);
    if (primero) {
      setErrores(nuevos);
      setErrorServidor("");
      requestAnimationFrame(() => document.getElementById(ids[primero])?.focus());
      return;
    }
    setErrores({});
    setErrorServidor("");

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
      timeZone: form.timeZone.trim(),
      maxUses: form.maxUses.trim() ? Number(form.maxUses) : null,
      perCustomerLimit: form.perCustomerLimit.trim() ? Number(form.perCustomerLimit) : null,
      minimumEligibleMinor: minimo,
    };
    if (form.origin === "codigo") body.code = code;
    if (form.kind === "percent") {
      body.percentBps = percentBps;
      body.fixedValueMinor = null;
      body.currency = null;
      body.fixedScope = null;
    } else {
      body.fixedValueMinor = fixedMinor;
      body.currency = form.currency;
      body.percentBps = null;
      body.fixedScope = form.fixedScope;
    }
    setGuardando(true);
    const r = await fetch(form.id ? `/api/promos/${encodeURIComponent(form.id)}` : "/api/promos", {
      method: form.id ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    setGuardando(false);
    const enfocarGuardar = () => requestAnimationFrame(() => document.getElementById(`${idBase}-guardar`)?.focus());
    if (!r) { setErrorServidor("No se pudo guardar la promoción. Revisa tu conexión."); enfocarGuardar(); return; }
    if (!r.ok) {
      const data = await r.json().catch(() => null);
      if (r.status === 403) setErrorServidor("No tienes permiso para administrar promociones.");
      else setErrorServidor(leerErrorPromo(data) ?? "No se pudo guardar la promoción.");
      enfocarGuardar();
      return;
    }
    const esAutomatica = form.origin === "automatica";
    const aviso = form.id
      ? (esAutomatica ? "Promoción automática guardada." : "Código guardado.")
      : (esAutomatica ? "Promoción automática creada." : `Código ${code} creado.`);
    await onGuardada(aviso);
  }

  const errorDe = (campo: CampoInvalido) => errores[campo]
    ? <p id={`${ids[campo]}-err`} role="alert" className={ERROR}>{errores[campo]}</p> : null;
  const desc = (campo: CampoInvalido) => (errores[campo] ? `${ids[campo]}-err` : undefined);

  return (
    <>
      <DialogoModal
        pantallaCompletaMovil
        scrollEnPanel={false}
        etiquetadoPor={idTitulo}
        onCerrar={pedirCerrar}
        focoInicial={focoInicial}
        className="flex flex-col sm:max-w-[744px]"
      >
        <form onSubmit={(e) => void guardar(e)} className="flex min-h-0 flex-1 flex-col" aria-busy={guardando} noValidate>
          <header className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-3 sm:px-6 sm:py-4">
            <h3 id={idTitulo} className="min-w-0 break-words text-base font-semibold text-foreground">
              {editando
                ? (form.origin === "automatica" ? "Editar promoción automática" : `Editar código ${form.code || ""}`)
                : (form.origin === "automatica" ? "Nueva promoción automática" : "Nuevo código de descuento")}
            </h3>
            <button type="button" aria-label="Cerrar" disabled={guardando} onClick={pedirCerrar}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-text-3 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <X className="h-4 w-4" aria-hidden />
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 py-5 sm:px-6 sm:py-6"
            style={{ scrollPaddingBottom: "5rem" }}>
            <div className="divide-y divide-border/60">
              {/* 1 · Tipo */}
              <section className="space-y-3 pb-7" aria-labelledby={`${idBase}-sec-tipo`}>
                <h4 id={`${idBase}-sec-tipo`} className="text-base font-semibold text-foreground">Tipo de promoción</h4>
                {editando ? (
                  <div className="flex flex-wrap items-center gap-2 text-[13px] text-text-2">
                    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[13px] font-semibold",
                      form.origin === "automatica" ? "border-info-soft text-info-text" : "border-border-strong text-text-2")}>
                      {form.origin === "automatica" ? <Zap className="h-3.5 w-3.5" aria-hidden /> : <Tag className="h-3.5 w-3.5" aria-hidden />}
                      {form.origin === "automatica" ? "Automática" : "Código"}
                    </span>
                    <span>
                      {form.origin === "automatica"
                        ? "Se aplica sola cuando da el mejor precio; su tipo no cambia."
                        : "El cliente escribe este código en el pedido; su tipo no cambia."}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <button type="button" aria-pressed={form.origin === "codigo"} onClick={() => cambiarOrigen("codigo")}
                        className={cn("min-h-11 rounded-xl border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          form.origin === "codigo" ? "border-primary bg-brand-tint" : "border-border-strong hover:bg-accent")}>
                        <span className={cn("flex items-center gap-1.5 text-[13px] font-semibold",
                          form.origin === "codigo" ? "text-brand-text" : "text-foreground")}>
                          <Tag className="h-4 w-4" aria-hidden /> Código de descuento
                        </span>
                        <span className="mt-1 block text-[11px] leading-snug text-text-2">El cliente lo escribe al armar el pedido. Sin código, no se aplica.</span>
                      </button>
                      <button type="button" aria-pressed={form.origin === "automatica"} onClick={() => cambiarOrigen("automatica")}
                        className={cn("min-h-11 rounded-xl border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          form.origin === "automatica" ? "border-primary bg-brand-tint" : "border-border-strong hover:bg-accent")}>
                        <span className={cn("flex items-center gap-1.5 text-[13px] font-semibold",
                          form.origin === "automatica" ? "text-brand-text" : "text-foreground")}>
                          <Zap className="h-4 w-4" aria-hidden /> Promoción automática
                        </span>
                        <span className="mt-1 block text-[11px] leading-snug text-text-2">Se aplica sola en el mejor precio, sin que el cliente escriba nada.</span>
                      </button>
                    </div>
                    {form.origin === "automatica" && (
                      <p className={AYUDA}>Sin código visible: se guarda una clave interna que nunca se muestra ni se teclea.</p>
                    )}
                  </>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  {form.origin === "codigo" && (
                    <div className="space-y-1.5">
                      <Label htmlFor={ids.codigo}>Código *</Label>
                      <Input id={ids.codigo} className={cn(CONTEXTO, "font-mono uppercase")} maxLength={30} required
                        disabled={form.codigoInmutable} aria-invalid={Boolean(errores.codigo)} aria-describedby={desc("codigo")}
                        value={form.code} onChange={(e) => cambiar({ code: e.target.value.toUpperCase() })} placeholder="OBRA10" />
                      {errorDe("codigo")}
                      <p className={AYUDA}>
                        {form.codigoInmutable ? "Tiene canjes históricos: ya no se puede cambiar." : "Mayúsculas, sin espacios; 2–30 letras, números, _ o -."}
                      </p>
                    </div>
                  )}
                  <div className={cn("space-y-1.5", form.origin === "automatica" && "sm:col-span-2")}>
                    <Label htmlFor={`${idBase}-description`}>{form.origin === "automatica" ? "Nombre de la promoción" : "Descripción"}</Label>
                    <Input id={`${idBase}-description`} className={CONTEXTO} maxLength={200} value={form.description}
                      onChange={(e) => cambiar({ description: e.target.value })}
                      placeholder={form.origin === "automatica" ? "Ej. Promo pinturas" : "Opcional para el equipo"} />
                    {form.origin === "automatica" && <p className={AYUDA}>Si lo dejas vacío se verá «Promoción automática».</p>}
                  </div>
                  {form.origin === "codigo" && (
                    <div className="space-y-1.5">
                      <Label htmlFor={`${idBase}-network`}>Red social donde se publicó</Label>
                      <Input id={`${idBase}-network`} className={CONTEXTO} maxLength={40} value={form.network}
                        onChange={(e) => cambiar({ network: e.target.value })} placeholder="Instagram, WhatsApp…" />
                      <p className={AYUDA}>Solo trazabilidad; no restringe el código.</p>
                    </div>
                  )}
                </div>
              </section>

              {/* 2 · Descuento */}
              <section className="space-y-4 py-7" aria-labelledby={`${idBase}-sec-descuento`}>
                <h4 id={`${idBase}-sec-descuento`} className="text-base font-semibold text-foreground">Descuento</h4>
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-text-2">Tipo de descuento *</p>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de descuento">
                    {(["percent", "fixed"] as const).map((tipo) => (
                      <button key={tipo} type="button" aria-pressed={form.kind === tipo} onClick={() => cambiar({ kind: tipo })}
                        className={cn("min-h-11 rounded-full border px-4 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-9",
                          form.kind === tipo ? "border-primary bg-brand-tint text-brand-text" : "border-border-strong text-text-2 hover:bg-accent")}>
                        {tipo === "percent" ? "Porcentaje %" : "Monto fijo"}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {form.kind === "percent" ? (
                    <div className="space-y-1.5">
                      <Label htmlFor={ids.porcentaje}>Porcentaje *</Label>
                      <Input id={ids.porcentaje} className={CONTEXTO} inputMode="decimal" value={form.percent}
                        aria-invalid={Boolean(errores.porcentaje)} aria-describedby={desc("porcentaje")}
                        onChange={(e) => cambiar({ percent: e.target.value })} placeholder="10" />
                      {errorDe("porcentaje")}
                      <p className={AYUDA}>Mayor que 0 y hasta 100 % (2 decimales); se redondea a la unidad menor con mitades hacia arriba.</p>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor={ids.monto}>Monto fijo *</Label>
                        <Input id={ids.monto} className={CONTEXTO} inputMode="decimal" value={form.fixed}
                          aria-invalid={Boolean(errores.monto)} aria-describedby={desc("monto")}
                          onChange={(e) => cambiar({ fixed: e.target.value })} placeholder="500.00" />
                        {errorDe("monto")}
                        <p className={AYUDA}>Si supera la base elegible, la deja en cero.</p>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor={`${idBase}-currency`}>Moneda del monto *</Label>
                        <Select id={`${idBase}-currency`} className="w-full" value={form.currency}
                          onChange={(e) => cambiar({ currency: e.target.value })}>
                          {CURRENCY_OPTIONS.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}
                        </Select>
                        <p className={AYUDA}>Solo aplica a pedidos en esta moneda; no hay conversión.</p>
                      </div>
                    </>
                  )}
                </div>
                {form.kind === "fixed" && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-text-2">Alcance del monto fijo *</p>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Alcance del monto fijo">
                      {(["global", "linea"] as const).map((alcance) => (
                        <button key={alcance} type="button" aria-pressed={form.fixedScope === alcance}
                          onClick={() => cambiar({ fixedScope: alcance })}
                          className={cn("min-h-11 rounded-full border px-4 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-9",
                            form.fixedScope === alcance ? "border-primary bg-brand-tint text-brand-text" : "border-border-strong text-text-2 hover:bg-accent")}>
                          {alcance === "global" ? "Por pedido (una vez)" : "Por línea (cada artículo)"}
                        </button>
                      ))}
                    </div>
                    <p className={AYUDA}>
                      Por pedido: un solo monto repartido entre los artículos elegibles. Por línea: el monto en cada artículo elegible, sin multiplicar por cantidad.
                    </p>
                  </div>
                )}
              </section>

              {/* 3 · A qué se aplica */}
              <section className="space-y-4 py-7" aria-labelledby={`${idBase}-sec-alcance`}>
                <h4 id={`${idBase}-sec-alcance`} className="text-base font-semibold text-foreground">A qué se aplica</h4>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[13px] font-medium text-foreground sm:min-h-0">
                  <Switch checked={form.appliesToAll} onCheckedChange={(v) => cambiar({ appliesToAll: v })}
                    label="Todo el catálogo" size="sm" />
                  Todo el catálogo (incluye artículos futuros)
                </label>
                <fieldset id={ids.alcance} tabIndex={-1} aria-describedby={desc("alcance")}
                  className="space-y-4 focus:outline-none">
                  {!form.appliesToAll && (
                    <ListasSeleccion
                      prefijo="incluir" titulo="Incluir en la promoción"
                      productos={productos} filasFamilias={filasFamilias} categorias={categorias}
                      itemIds={form.itemIds} familyIds={form.familyIds} categoryIds={form.categoryIds}
                      onItem={(id) => alternar("itemIds", id)}
                      onFamilia={(id) => alternar("familyIds", id)}
                      onCategoria={(id) => alternar("categoryIds", id)}
                    />
                  )}
                  {errorDe("alcance")}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" variant="outline" className="min-h-11 px-4 sm:min-h-0 sm:h-9"
                        onClick={() => setMostrarExclusiones((v) => !v)} aria-expanded={mostrarExclusiones}>
                        {mostrarExclusiones ? "Ocultar exclusiones" : exclusionesActivas > 0 ? `Exclusiones (${exclusionesActivas})` : "Agregar exclusiones"}
                      </Button>
                      <p className={`${AYUDA} max-w-md`}>Una exclusión prevalece sobre el alcance de esta promoción.</p>
                    </div>
                    {mostrarExclusiones && (
                      <ListasSeleccion
                        prefijo="excluir" titulo="Excluir de la promoción"
                        productos={productos} filasFamilias={filasFamilias} categorias={categorias}
                        itemIds={form.exclusionItemIds} familyIds={form.exclusionFamilyIds} categoryIds={form.exclusionCategoryIds}
                        onItem={(id) => alternar("exclusionItemIds", id)}
                        onFamilia={(id) => alternar("exclusionFamilyIds", id)}
                        onCategoria={(id) => alternar("exclusionCategoryIds", id)}
                      />
                    )}
                  </div>
                  {puedeAnalizarCostos && (
                    <div className="space-y-2" aria-live="polite">
                      {analisisCargando && <p role="status" className={AYUDA}>Analizando costos con los datos actuales…</p>}
                      {analisisError && <p role="alert" className={ERROR}>{analisisError}</p>}
                      {analisis?.sinEstimacion && <p className={AYUDA}>{analisis.sinEstimacion}</p>}
                      {analisis && !analisis.sinEstimacion && (() => {
                        const moneda = form.kind === "fixed" ? form.currency : currency;
                        const dinero = (minor: number) => formatMoneyCents(minor, moneda) ?? "";
                        const totalAvisos = analisis.totalPerdida + analisis.totalMargenCero;
                        return (
                          <>
                            {totalAvisos > 0 ? (
                              <div className="space-y-2 rounded-xl border border-warning-soft bg-warning-tint p-3">
                                <p className="text-sm font-semibold text-warning-text">Artículos para revisar antes de guardar ({totalAvisos})</p>
                                <p className="text-[11px] leading-snug text-warning-text">
                                  Antes de IVA, con los precios y costos actuales. Es una estimación: no garantiza el resultado de todos los pedidos ni de otras promociones que compitan.
                                </p>
                                {analisis.supuestos.length > 0 && (
                                  <ul className="list-disc space-y-1 pl-4 text-[11px] leading-snug text-warning-text">
                                    {analisis.supuestos.map((s) => <li key={s}>{s}</li>)}
                                  </ul>
                                )}
                                <ul className="max-h-64 space-y-2 overflow-y-auto overscroll-contain pr-1" aria-label="Artículos con posible pérdida o margen cero">
                                  {analisis.avisos.map((a) => (
                                    <li key={a.id} className="rounded-lg border border-warning-soft bg-background p-2.5">
                                      <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div className="min-w-0">
                                          <p className="break-words text-[13px] font-medium text-foreground">
                                            {a.name} <span className="font-mono text-[11px] text-text-3">{a.sku}{!a.active ? " · inactivo" : ""}</span>
                                          </p>
                                          <p className="text-[11px] font-semibold text-warning-text">
                                            {a.severity === "perdida" ? "Quedaría por debajo del costo" : "Quedaría en margen cero"}
                                            {a.estimated && " · Estimación"}
                                          </p>
                                          <p className="mt-0.5 text-[11px] leading-snug text-text-2">
                                            Precio {dinero(a.priceMinor)} · Costo {dinero(a.costMinor)} · Con la oferta {dinero(a.netBaseMinor)} · Diferencia {dinero(a.differenceMinor)}
                                          </p>
                                          {a.priceBelowCostWithoutDiscount && (
                                            <p className="mt-0.5 text-[11px] leading-snug text-warning-text">
                                              Su precio normal ya está por debajo del costo: excluirlo de esta oferta no corrige ese precio.
                                            </p>
                                          )}
                                        </div>
                                        <Button type="button" variant="outline" className="min-h-11 shrink-0 px-3 text-xs sm:min-h-0 sm:h-8"
                                          onClick={() => alternar("exclusionItemIds", a.id)}>
                                          Excluir de esta oferta
                                        </Button>
                                      </div>
                                    </li>
                                  ))}
                                </ul>
                                <p className="text-[11px] leading-snug text-warning-text">
                                  Excluir de esta oferta no arregla un precio normal que ya se vende a pérdida.
                                </p>
                              </div>
                            ) : (
                              <p className={AYUDA}>Sin artículos por debajo del costo ni en margen cero con esta promoción y los datos actuales.</p>
                            )}
                            {analisis.totalSinCosto > 0 && (
                              <p className={AYUDA}>
                                {analisis.totalSinCosto} {analisis.totalSinCosto === 1 ? "artículo elegible no tiene costo capturado" : "artículos elegibles no tienen costo capturado"}: no se estiman ni se bloquean.
                              </p>
                            )}
                            {analisis.excluidosIndividuales.length > 0 && (
                              <div className="space-y-1.5 rounded-lg border bg-subtle p-2.5">
                                <p className="text-xs font-semibold text-text-2">Excluidos individualmente de esta oferta ({analisis.excluidosIndividuales.length})</p>
                                <ul className="space-y-1">
                                  {analisis.excluidosIndividuales.map((e) => (
                                    <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                                      <span className="min-w-0 break-words text-text-2">{e.name} <span className="font-mono text-[11px] text-text-3">{e.sku}</span></span>
                                      <Button type="button" variant="outline" className="min-h-11 px-3 text-xs sm:min-h-0 sm:h-8"
                                        onClick={() => alternar("exclusionItemIds", e.id)}>Reincluir</Button>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  )}
                </fieldset>
              </section>

              {/* 4 · Vigencia */}
              <section className="space-y-4 py-7" aria-labelledby={`${idBase}-sec-vigencia`}>
                <h4 id={`${idBase}-sec-vigencia`} className="text-base font-semibold text-foreground">Vigencia</h4>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor={ids.vigencia}>{editando ? "Desde" : "Desde *"}</Label>
                    <CampoFecha id={ids.vigencia} className="w-full" value={form.validFrom} required={!editando}
                      aria-invalid={Boolean(errores.vigencia)} aria-describedby={desc("vigencia")}
                      onChange={(iso) => cambiar({ validFrom: iso })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`${idBase}-hasta`}>{editando ? "Hasta (incluido)" : "Hasta (incluido) *"}</Label>
                    <CampoFecha id={`${idBase}-hasta`} className="w-full" value={form.validTo} required={!editando}
                      min={form.validFrom || undefined} onChange={(iso) => cambiar({ validTo: iso })} />
                  </div>
                </div>
                {errorDe("vigencia")}
                <p className={AYUDA}>
                  {editando
                    ? "Las promociones anteriores pueden quedar abiertas de un lado; con ambas fechas se acota su vigencia."
                    : "El inicio y el último día se incluyen completos, en la zona horaria indicada."}
                </p>
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-text-2">Zona horaria</p>
                  {cambiarZona ? (
                    <div className="flex flex-wrap items-start gap-2">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <Input id={ids.zona} className={CONTEXTO} maxLength={64} value={form.timeZone}
                          aria-invalid={Boolean(errores.zona)} aria-describedby={desc("zona")}
                          onChange={(e) => cambiar({ timeZone: e.target.value })} placeholder={ZONA_POR_DEFECTO} />
                        {errorDe("zona")}
                      </div>
                      <Button type="button" variant="ghost" className="min-h-11 sm:min-h-0 sm:h-9"
                        onClick={() => setCambiarZona(false)}>Listo</Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-medium text-foreground" title={form.timeZone}>{nombreZona(form.timeZone)}</span>
                      <Button type="button" variant="ghost" className="min-h-11 px-2 text-[13px] sm:min-h-0 sm:h-9"
                        onClick={() => setCambiarZona(true)}>Cambiar</Button>
                    </div>
                  )}
                  <p className={AYUDA}>Días locales de la zona configurada del negocio.</p>
                </div>
              </section>

              {/* 5 · Límites */}
              <section className="space-y-4 py-7" aria-labelledby={`${idBase}-sec-limites`}>
                <h4 id={`${idBase}-sec-limites`} className="text-base font-semibold text-foreground">Límites</h4>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor={ids.maxUsos}>Cupo total</Label>
                    <Input id={ids.maxUsos} className={CONTEXTO} inputMode="numeric" placeholder="sin límite"
                      aria-invalid={Boolean(errores.maxUsos)} aria-describedby={desc("maxUsos")}
                      value={form.maxUses} onChange={(e) => cambiar({ maxUses: e.target.value.replace(/\D/g, "") })} />
                    {errorDe("maxUsos")}
                    <p className={AYUDA}>Todos los clientes.</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={ids.limiteCliente}>Límite por cliente</Label>
                    <Input id={ids.limiteCliente} className={CONTEXTO} inputMode="numeric"
                      placeholder={form.origin === "automatica" ? "sin límite" : "1"}
                      aria-invalid={Boolean(errores.limiteCliente)} aria-describedby={desc("limiteCliente")}
                      value={form.perCustomerLimit}
                      onChange={(e) => cambiar({ perCustomerLimit: e.target.value.replace(/\D/g, "") })} />
                    {errorDe("limiteCliente")}
                    <p className={AYUDA}>
                      {form.origin === "automatica"
                        ? "Vacío = sin límite (por defecto en automáticas)."
                        : editando && !form.perCustomerLimit
                          ? "Vacío = sin límite (se conserva así si no lo cambias)."
                          : "Por defecto, 1 uso por cliente; vacío = sin límite."}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={ids.minimo}>Compra mínima elegible</Label>
                    <Input id={ids.minimo} className={CONTEXTO} inputMode="decimal" placeholder="sin mínimo"
                      aria-invalid={Boolean(errores.minimo)} aria-describedby={desc("minimo")}
                      value={form.minimum} onChange={(e) => cambiar({ minimum: e.target.value })} />
                    {errorDe("minimo")}
                    <p className={AYUDA}>Antes de descontar, en la moneda del pedido ({form.currency}).</p>
                  </div>
                </div>
              </section>

              {/* 6 · Estado */}
              <section className="space-y-3 pt-7" aria-labelledby={`${idBase}-sec-estado`}>
                <h4 id={`${idBase}-sec-estado`} className="text-base font-semibold text-foreground">Estado</h4>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[13px] font-semibold text-foreground sm:min-h-0">
                  <Switch checked={form.active} onCheckedChange={(v) => cambiar({ active: v })}
                    label={form.origin === "automatica" ? "Promoción activa" : "Código activo"} size="sm" />
                  {form.origin === "automatica" ? "Promoción activa" : "Código activo"}
                </label>
                <p className={AYUDA}>Una promoción pausada no se aplica ni se puede teclear.</p>
              </section>
            </div>
          </div>

          <footer className="shrink-0 border-t bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-4">
            {errorServidor && (
              <p role="alert" className="mb-3 rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] text-danger-text">{errorServidor}</p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" variant="ghost" className="min-h-11 px-4 sm:min-h-0 sm:h-9" disabled={guardando} onClick={pedirCerrar}>Cancelar</Button>
              <Button id={`${idBase}-guardar`} type="submit" className="min-h-11 px-5 sm:min-h-0 sm:h-9" disabled={guardando}>
                {guardando ? "Guardando…" : form.id ? "Guardar promoción" : form.origin === "automatica" ? "Crear promoción automática" : "Crear código"}
              </Button>
            </div>
          </footer>
        </form>
      </DialogoModal>

      {confirmarDescartar && (
        <ConfirmDialog capa="z-[90]" titulo="¿Descartar cambios?" etiquetaConfirmar="Descartar cambios"
          destructivo onCancelar={() => setConfirmarDescartar(false)}
          onConfirmar={() => { setConfirmarDescartar(false); onCerrar(); }}>
          <p>Los cambios sin guardar de esta promoción se perderán.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
