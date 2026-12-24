"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { Check, Copy, Pencil, Percent, Plus, Tag, Trash2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useZonaNegocio } from "@/components/zona-negocio";
import { formatearFecha } from "@/lib/fechas";
import { EmptyState } from "@/components/ui/empty-state";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import { indexarFamilias, type FamiliaDto } from "@/lib/familias";
import {
  etiquetaDescuentoPromo, textoAlcancePromo, type PromoDto,
} from "@/lib/promos";
import {
  PromocionDialogo, type CategoriaPromo, type ProductoPromo,
} from "./promocion-dialogo";

const BOTON_ICONO = "h-11 w-11 p-0 sm:h-8 sm:w-8";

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

/**
 * Pipeline › Promociones (094/117): administración de promociones por código
 * y automáticas. Quien tenga el permiso efectivo `promociones.gestionar`
 * crea, edita, pausa o elimina en un diálogo modal; el resto consulta.
 */
export function Promociones({ currency, puedeAdministrar, puedeAnalizarCostos = false }: { currency: string; puedeAdministrar: boolean; puedeAnalizarCostos?: boolean }) {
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
  const [dialogo, setDialogo] = useState<{ promo: PromoDto | null } | null>(null);
  const [errorLista, setErrorLista] = useState("");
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

  function accionesDe(p: PromoDto, nombre: string) {
    if (!puedeAdministrar) return null;
    return (
      <div className="flex flex-wrap items-center gap-1">
        <Button variant="ghost" className={BOTON_ICONO} aria-label={`Editar ${nombre}`} title="Editar"
          onClick={() => setDialogo({ promo: p })}><Pencil className="h-4 w-4" aria-hidden /></Button>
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
    <div className="min-w-0 space-y-5">
      <section aria-labelledby={`${idBase}-lista`} className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id={`${idBase}-lista`} className="text-base font-semibold text-foreground">Promociones</h3>
            <p className="mt-1 text-sm leading-snug text-text-2">Códigos que el cliente escribe y promociones automáticas que se aplican solas, sobre el subtotal antes de IVA.</p>
          </div>
          {puedeAdministrar && (
            <Button className="h-11 shrink-0 sm:h-9" onClick={() => setDialogo({ promo: null })}>
              <Plus className="h-4 w-4" aria-hidden /> Nueva promoción
            </Button>
          )}
        </div>

        <div role="note" aria-labelledby={`${idBase}-politica`} className="rounded-xl border bg-subtle px-3.5 py-3 text-[13px] leading-snug text-text-2">
          <p id={`${idBase}-politica`} className="font-semibold text-foreground">Política de mejor precio (no acumulable)</p>
          <p className="mt-1">
            En cada artículo gana el descuento que más ahorra y las promociones no se acumulan. Si una automática empata con un código, gana la automática y el código no se consume. Se aplica un solo código por pedido; las exclusiones prevalecen sobre el alcance de esa promoción.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <InputBusqueda valor={busqueda} onCambio={setBusqueda} />
          <div className="flex items-center gap-1" role="group" aria-label="Filtrar por estado">
            <button type="button" aria-pressed={!soloActivas} onClick={() => setSoloActivas(false)}
              className={cn("min-h-11 rounded-full px-3.5 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-9",
                !soloActivas ? "bg-brand-tint text-brand-text" : "text-text-2 hover:bg-accent")}>Todas</button>
            <button type="button" aria-pressed={soloActivas} onClick={() => setSoloActivas(true)}
              className={cn("min-h-11 rounded-full px-3.5 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-9",
                soloActivas ? "bg-brand-tint text-brand-text" : "text-text-2 hover:bg-accent")}>Activas</button>
          </div>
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
            {/* Escritorio: tabla completa; el diálogo de alta/edición ya no la comprime. */}
            <div className="relative hidden overflow-x-auto rounded-xl border bg-card lg:block">
              <table className="w-full min-w-[880px] border-collapse text-left text-[13px]">
                <caption className="sr-only">Promociones del negocio</caption>
                <thead>
                  <tr className="border-b text-[11px] font-semibold uppercase tracking-wide text-text-2">
                    <th scope="col" className="px-3 py-2.5">Promoción</th>
                    <th scope="col" className="px-3 py-2.5">Tipo</th>
                    <th scope="col" className="px-3 py-2.5">Descuento</th>
                    <th scope="col" className="px-3 py-2.5">Aplica a</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Cupo</th>
                    <th scope="col" className="px-3 py-2.5">Vigencia</th>
                    <th scope="col" className="px-3 py-2.5">Estado</th>
                    {puedeAdministrar && <th scope="col" className="px-3 py-2.5"><span className="sr-only">Acciones</span></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {visibles.map((p) => {
                    const automatica = (p.origin ?? "codigo") === "automatica";
                    const nombre = nombrePromo(p);
                    const exclusion = textoExclusiones(p, familias, categorias);
                    return (
                      <tr key={p.id}>
                        <td className="px-3 py-3 align-top">
                          {automatica ? (
                            <strong className="block max-w-[16rem] break-words text-foreground">{nombre}</strong>
                          ) : (
                            <span className="flex items-center gap-1">
                              <strong className="font-mono text-foreground">{p.code}</strong>
                              <button type="button" aria-label={`Copiar ${p.code}`} title="Copiar código"
                                className="grid h-11 w-11 place-items-center rounded-md text-text-3 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-7 sm:w-7"
                                onClick={() => void copiar(p.code)}>
                                {copiado === p.code ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
                              </button>
                            </span>
                          )}
                          {automatica && p.description && <p className="max-w-[16rem] break-words text-xs text-text-3">Se aplica sola, sin código.</p>}
                          {!automatica && p.description && <p className="max-w-[16rem] break-words text-xs text-text-3">{p.description}</p>}
                          {!automatica && p.network && <p className="max-w-[16rem] break-words text-[11px] text-text-3">Red: {p.network}</p>}
                        </td>
                        <td className="px-3 py-3 align-top">
                          <Chip tono={automatica ? "info" : "neutral"} marca="icono" icono={automatica ? Zap : Tag}>
                            {automatica ? "Automática" : "Código"}
                          </Chip>
                        </td>
                        <td className="px-3 py-3 align-top font-semibold tabular-nums text-foreground">
                          {textoDescuento(p, dinero)}
                          {(p.minimumEligibleMinor ?? null) !== null && (
                            <span className="block text-[11px] font-normal text-text-3">
                              Mínimo {dinero(p.minimumEligibleMinor ?? 0, p.kind === "fixed" ? p.currency : currency)}
                            </span>
                          )}
                        </td>
                        <td className="max-w-[18rem] px-3 py-3 align-top text-text-2">
                          <span className="break-words">{textoAlcanceCompleto(p, familias, categorias)}</span>
                          {exclusion && <span className="mt-0.5 block break-words text-[11px] text-text-3">Excluye: {exclusion}</span>}
                        </td>
                        <td className="px-3 py-3 text-right align-top tabular-nums text-text-2">
                          <span className="block">{p.uses} / {p.maxUses ?? "sin límite"}</span>
                          <span className="block text-[11px] text-text-3">
                            {p.perCustomerLimit === null || p.perCustomerLimit === undefined ? "por cliente: sin límite" : `por cliente: ${p.perCustomerLimit}`}
                          </span>
                        </td>
                        <td className="px-3 py-3 align-top text-xs text-text-2">
                          <span className="block whitespace-nowrap">
                            {p.validFrom ? formatearFecha(p.validFrom, { zona, hoy }) : "…"} → {p.validTo ? formatearFecha(p.validTo, { zona, hoy }) : "sin fin"}
                          </span>
                          <span className="block text-text-3">{p.timeZone}</span>
                        </td>
                        <td className="px-3 py-3 align-top">
                          <Chip tono={p.active ? "success" : "neutral"}>{p.active ? "Activa" : "Pausada"}</Chip>
                        </td>
                        {puedeAdministrar && (
                          <td className="px-3 py-3 align-top">
                            <div className="flex justify-end whitespace-nowrap">{accionesDe(p, nombre)}</div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Móvil: tarjeta compacta por promoción con todos sus datos y acciones. */}
            <ul className="grid auto-rows-fr gap-3 lg:hidden" aria-label="Promociones">
              {visibles.map((p) => {
                const automatica = (p.origin ?? "codigo") === "automatica";
                const nombre = nombrePromo(p);
                const exclusion = textoExclusiones(p, familias, categorias);
                return (
                  <li key={p.id} className="flex h-full w-full min-w-0 flex-col rounded-xl border bg-card p-3.5">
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
                        {automatica ? (
                          <p className="text-xs text-text-3">{p.description ? "Se aplica sola, sin código." : "Promoción automática sin nombre visible."}</p>
                        ) : (
                          <>
                            {p.description && <p className="break-words text-xs text-text-3">{p.description}</p>}
                            {p.network && <p className="text-[11px] text-text-3">Red: {p.network}</p>}
                          </>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <Chip tono={automatica ? "info" : "neutral"} marca="icono" icono={automatica ? Zap : Tag}>
                          {automatica ? "Automática" : "Código"}
                        </Chip>
                        <Chip tono={p.active ? "success" : "neutral"}>{p.active ? "Activa" : "Pausada"}</Chip>
                      </div>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-[12px]">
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
                            {p.perCustomerLimit === null || p.perCustomerLimit === undefined ? "por cliente: sin límite" : `por cliente: ${p.perCustomerLimit}`}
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
                      <div className="mt-3 flex flex-1 items-end">
                        <div className="flex w-full justify-end border-t pt-2.5">{accionesDe(p, nombre)}</div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {dialogo && (
        <PromocionDialogo
          key={dialogo.promo?.id ?? "nueva"}
          promo={dialogo.promo}
          currency={currency}
          zona={zona}
          productos={productos}
          filasFamilias={filasFamilias}
          categorias={categorias}
          puedeAnalizarCostos={puedeAnalizarCostos}
          onCerrar={() => setDialogo(null)}
          onGuardada={async (mensaje) => {
            setDialogo(null);
            setAviso(mensaje);
            setErrorLista("");
            await cargar();
          }}
        />
      )}
    </div>
  );
}

function InputBusqueda({ valor, onCambio }: { valor: string; onCambio: (v: string) => void }) {
  return (
    <input
      type="search"
      aria-label="Buscar promoción, código, nombre o red"
      placeholder="Buscar promoción, código o nombre"
      value={valor}
      onChange={(e) => onCambio(e.target.value)}
      className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-sm placeholder:text-text-3 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft sm:h-9 sm:w-64"
    />
  );
}
