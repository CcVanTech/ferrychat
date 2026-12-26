"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoFecha } from "@/components/ui/campo-fecha";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SkeletonDato } from "@/components/ui/skeleton";
import { SelectorFamilia } from "@/components/inventory/selector-familia";
import { SIN_FAMILIA, type IndiceFamilias } from "@/lib/familias";
import { cn } from "@/lib/utils";
import { FiltroFechaSelector } from "@/components/lista/filtro-fecha";
import type { EstadoDeStock } from "@/lib/inventario";
import {
  ETIQUETA_SIN_CATEGORIA,
  ETIQUETA_DISPONIBILIDAD,
  ETIQUETA_ESTADO_ACTIVO,
  ETIQUETA_IVA,
  FILTRO_SIN_FAMILIA,
  precioAplicable,
  validarPrecio,
  type ChipFiltro,
  type ConteosInventario,
  type EstadoActivo,
  type FiltroIva,
  type FiltrosInventario,
} from "@/lib/inventario-filtros";
import type { FiltroFecha } from "@/lib/filtro-fechas";

/**
 * Panel de filtros de Artículos: Disponibilidad, Categoría (081), Estado, IVA, Precio y
 * Actualizado. A partir de 1100 px de área de contenido vive a la izquierda (aside con
 * scroll propio); debajo, el mismo contenido sale en una hoja inferior. Los
 * conteos vienen de los artículos ya cargados (`contarFacetas`).
 */

const FILA = "flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-1 text-[13px] text-foreground hover:bg-accent";
const CASILLA = "h-4 w-4 shrink-0 accent-primary";
const LEYENDA = "kicker mb-1.5 px-0";

type Cambio = (siguiente: FiltrosInventario) => void;

function alternar<T>(lista: readonly T[], valor: T): T[] {
  return lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor];
}

/** Faceta de una opción del filtro. `sinDatos`: primera carga, sin ceros falsos. */
function Conteo({ n, sinDatos = false }: { n: number; sinDatos?: boolean }) {
  return (
    <span className="ml-auto pl-2 text-xs tabular-nums text-text-3">
      {sinDatos ? <SkeletonDato ancho="w-7" /> : `(${n})`}
    </span>
  );
}

function textoDe(centavos: number | null): string {
  return centavos === null ? "" : (centavos / 100).toFixed(2);
}

function CamposPrecio({
  filtros, moneda, onCambio,
}: { filtros: FiltrosInventario; moneda: string; onCambio: Cambio }) {
  const id = useId();
  const [min, setMin] = useState(textoDe(filtros.precioMinMinor));
  const [max, setMax] = useState(textoDe(filtros.precioMaxMinor));
  const ultimo = useRef(filtros);
  ultimo.current = filtros;

  // Quitar el chip o «Limpiar filtros» cambia el filtro desde fuera: el borrador lo sigue.
  // Un borrador ilegible no toca el filtro, así que no dispara esto.
  useEffect(() => {
    setMin((actual) => (validarPrecio(actual, "").minMinor === filtros.precioMinMinor ? actual : textoDe(filtros.precioMinMinor)));
    setMax((actual) => (validarPrecio("", actual).maxMinor === filtros.precioMaxMinor ? actual : textoDe(filtros.precioMaxMinor)));
  }, [filtros.precioMinMinor, filtros.precioMaxMinor]);

  const v = validarPrecio(min, max);

  function escribir(nuevoMin: string, nuevoMax: string) {
    setMin(nuevoMin);
    setMax(nuevoMax);
    const r = validarPrecio(nuevoMin, nuevoMax);
    if (precioAplicable(r)) {
      onCambio({ ...ultimo.current, precioMinMinor: r.minMinor, precioMaxMinor: r.maxMinor });
    }
  }

  const campo = (clave: "min" | "max", etiqueta: string, valor: string, error: string | null) => (
    <div className="min-w-0 flex-1">
      <label htmlFor={`${id}-${clave}`} className="text-xs text-text-2">{etiqueta}</label>
      <Input
        id={`${id}-${clave}`}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        value={valor}
        aria-invalid={error || v.errorRango ? true : undefined}
        aria-describedby={error || v.errorRango ? `${id}-error` : undefined}
        className="mt-1 h-9 px-2 text-[13px] tabular-nums"
        onChange={(e) => (clave === "min" ? escribir(e.target.value, max) : escribir(min, e.target.value))}
      />
    </div>
  );

  const mensaje = v.errorMin ?? v.errorMax ?? v.errorRango;
  return (
    <>
      <div className="flex gap-2">
        {campo("min", "Mínimo", min, v.errorMin)}
        {campo("max", "Máximo", max, v.errorMax)}
      </div>
      <p id={`${id}-error`} role="alert" className={cn("mt-1 text-[11px] text-danger-text", !mensaje && "sr-only")}>
        {mensaje ?? ""}
      </p>
      <p className="mt-0.5 text-[11px] text-text-3">En {moneda}. Déjalo vacío para no limitar.</p>
    </>
  );
}

/** 081 — Lo que el panel necesita de una categoría. */
export type CategoriaDeFiltro = { id: string; name: string; active: boolean };

export function ContenidoFiltros({
  filtros, conteos, moneda, onCambio, onFecha, enHoja = false, categorias = null, familias = null, sinDatos = false,
  puedeVerCostos = false,
}: {
  /** 117 — «Se venden a pérdida» solo se ofrece a quien ve costos. */
  puedeVerCostos?: boolean;
  /** `null` = no se pudieron cargar: la sección «Categoría» no se muestra. */
  categorias?: readonly CategoriaDeFiltro[] | null;
  familias?: IndiceFamilias | null;
  filtros: FiltrosInventario;
  conteos: ConteosInventario;
  /** Primera carga sin datos: las facetas se sustituyen por un esqueleto (ni ceros al lector). */
  sinDatos?: boolean;
  moneda: string;
  onCambio: Cambio;
  onFecha: (fecha: FiltroFecha) => void;
  enHoja?: boolean;
}) {
  const nombreEstado = useId();
  const idFamilia = useId();
  const grupo = "min-w-0 border-0 p-0";
  return (
    <div className={cn("flex flex-col", enHoja ? "gap-5" : "gap-4")}>
      <fieldset className={grupo}>
        <legend className={LEYENDA}>Disponibilidad</legend>
        {(["normal", "bajo", "agotado"] as EstadoDeStock[]).map((d) => (
          <label key={d} className={FILA}>
            <input type="checkbox" className={CASILLA}
              checked={filtros.disponibilidad.includes(d)}
              onChange={() => onCambio({ ...filtros, disponibilidad: alternar(filtros.disponibilidad, d) })} />
            {ETIQUETA_DISPONIBILIDAD[d]}
            <Conteo n={conteos.disponibilidad[d]} sinDatos={sinDatos} />
          </label>
        ))}
      </fieldset>

      {categorias && categorias.length > 0 && (
        <fieldset className={grupo}>
          <legend className={LEYENDA}>Categoría</legend>
          <div className="max-h-56 overflow-y-auto overscroll-contain">
            {categorias.map((c) => (
              <label key={c.id} className={FILA}>
                <input type="checkbox" className={CASILLA}
                  checked={filtros.categorias.includes(c.id)}
                  onChange={() => onCambio({ ...filtros, categorias: alternar(filtros.categorias, c.id) })} />
                <span className="min-w-0 truncate">{c.name}{!c.active && <span className="text-text-3"> (inactiva)</span>}</span>
                <Conteo n={conteos.categoria[c.id] ?? 0} sinDatos={sinDatos} />
              </label>
            ))}
            <label className={FILA}>
              <input type="checkbox" className={CASILLA}
                checked={filtros.sinCategoria}
                onChange={() => onCambio({ ...filtros, sinCategoria: !filtros.sinCategoria })} />
              {ETIQUETA_SIN_CATEGORIA}
              <Conteo n={conteos.sinCategoria} sinDatos={sinDatos} />
            </label>
          </div>
        </fieldset>
      )}
      {familias && (
        <div className="min-w-0">
          <Label htmlFor={idFamilia} className={LEYENDA}>Familia y descendientes</Label>
          <SelectorFamilia id={idFamilia} indice={familias} value={filtros.familia}
            onCambio={(familia) => onCambio({ ...filtros, familia })}
            opciones={[{ valor: "", etiqueta: "Todas las familias" }, { valor: FILTRO_SIN_FAMILIA, etiqueta: SIN_FAMILIA }]} />
        </div>
      )}

      <fieldset className={grupo}>
        <legend className={LEYENDA}>Estado</legend>
        {(["activos", "inactivos", "todos"] as EstadoActivo[]).map((e) => (
          <label key={e} className={FILA}>
            <input type="radio" name={nombreEstado} className={CASILLA}
              checked={filtros.estado === e}
              onChange={() => onCambio({ ...filtros, estado: e })} />
            {ETIQUETA_ESTADO_ACTIVO[e]}
            <Conteo n={conteos.estado[e]} sinDatos={sinDatos} />
          </label>
        ))}
      </fieldset>

      <fieldset className={grupo}>
        <legend className={LEYENDA}>IVA</legend>
        {(["con", "sin"] as FiltroIva[]).map((v) => (
          <label key={v} className={FILA}>
            <input type="checkbox" className={CASILLA}
              checked={filtros.iva.includes(v)}
              onChange={() => onCambio({ ...filtros, iva: alternar(filtros.iva, v) })} />
            {ETIQUETA_IVA[v]}
            <Conteo n={conteos.iva[v]} sinDatos={sinDatos} />
          </label>
        ))}
      </fieldset>

      <fieldset className={grupo}>
        <legend className={LEYENDA}>Precio</legend>
        <CamposPrecio filtros={filtros} moneda={moneda} onCambio={onCambio} />
      </fieldset>

      {puedeVerCostos && (
        <fieldset className={grupo}>
          <legend className={LEYENDA}>Margen</legend>
          <label className={FILA}>
            <input type="checkbox" className={CASILLA}
              checked={filtros.perdida}
              onChange={() => onCambio({ ...filtros, perdida: !filtros.perdida })} />
            Se venden a pérdida
          </label>
          <p className="px-1 text-[11px] text-text-3">Artículos con costo registrado mayor que su precio.</p>
        </fieldset>
      )}

      <fieldset className={grupo}>
        <legend className={LEYENDA}>Actualizado</legend>
        <FiltroFechaSelector valor={filtros.fecha} onCambio={onFecha} enLinea />
      </fieldset>
      <label className={cn(grupo, "block")}>
        <span className={cn(LEYENDA, "block")}>Fecha de reposición</span>
        <CampoFecha className="mt-1" value={filtros.fechaReposicion ?? ""}
          onChange={(iso) => onCambio({ ...filtros, fechaReposicion: iso || null })} />
      </label>
    </div>
  );
}

/** Columna izquierda del área de contenido (≥ 1100 px de contenedor; ver `.inv-area` en `globals.css`). Debajo no se pinta. */
export function PanelFiltros({
  id, hayFiltros, onLimpiar, ...contenido
}: React.ComponentProps<typeof ContenidoFiltros> & { id: string; hayFiltros: boolean; onLimpiar: () => void }) {
  return (
    <aside id={id} aria-label="Filtros"
      className="inv-panel max-h-full w-64 shrink-0 self-start overflow-y-auto overscroll-contain rounded-xl border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Filtros</h2>
        {hayFiltros && (
          <button type="button" onClick={onLimpiar}
            className="rounded-sm text-xs font-semibold text-brand-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft">
            Limpiar filtros
          </button>
        )}
      </div>
      <ContenidoFiltros {...contenido} />
    </aside>
  );
}

/** Hoja inferior bajo 1100 px de área de contenido: portal a `body`, Escape y clic fuera cierran. */
export function HojaFiltros({
  resultados, hayFiltros, onLimpiar, onCerrar, ...contenido
}: React.ComponentProps<typeof ContenidoFiltros> & {
  resultados: number; hayFiltros: boolean; onLimpiar: () => void; onCerrar: () => void;
}) {
  const tituloId = useId();
  const hoja = useRef<HTMLDivElement>(null);
  const alCerrar = useRef(onCerrar);
  alCerrar.current = onCerrar;

  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    hoja.current?.focus();
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // El rango personalizado cierra con su propio Escape.
        if ((e.target as HTMLElement | null)?.closest('[aria-label="Elegir rango de fechas"]')) return;
        e.preventDefault();
        alCerrar.current();
        return;
      }
      if (e.key !== "Tab" || !hoja.current) return;
      const focales = [...hoja.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]'
      )];
      const primero = focales[0];
      const ultimo = focales[focales.length - 1];
      if (!primero || !ultimo) return;
      if (e.shiftKey && (document.activeElement === primero || document.activeElement === hoja.current)) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    };
    document.addEventListener("keydown", alTeclear);
    return () => {
      document.removeEventListener("keydown", alTeclear);
      document.body.style.overflow = overflow;
      previo?.focus?.();
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center">
      <div aria-hidden className="absolute inset-0 bg-overlay" onClick={onCerrar} />
      <div
        ref={hoja}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        tabIndex={-1}
        className="relative flex max-h-[88dvh] w-full max-w-lg flex-col rounded-t-2xl border bg-popover text-popover-foreground shadow-pop focus:outline-none"
      >
        <header className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-2">
          <h2 id={tituloId} className="text-base font-semibold">Filtros</h2>
          <div className="flex items-center gap-1">
            {hayFiltros && (
              <button type="button" onClick={onLimpiar}
                className="h-9 rounded-md px-2 text-[13px] font-semibold text-brand-ink hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft">
                Limpiar filtros
              </button>
            )}
            <button type="button" aria-label="Cerrar filtros" onClick={onCerrar}
              className="grid h-9 w-9 place-items-center rounded-md text-text-3 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft">
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
          <ContenidoFiltros {...contenido} enHoja />
        </div>
        <footer className="shrink-0 border-t p-3">
          <Button type="button" className="h-10 w-full" onClick={onCerrar}>
            {contenido.sinDatos
              ? <span className="inline-flex items-center gap-1.5">Ver <SkeletonDato ancho="w-5" /> resultados</span>
              : resultados === 1 ? "Ver 1 resultado" : `Ver ${resultados} resultados`}
          </Button>
        </footer>
      </div>
    </div>,
    document.body
  );
}

/** Fila de filtros activos: solo ocupa sitio si hay algo que quitar o limpiar. El contador vive en la barra. */
export function BarraChips({
  chips, onQuitar, onLimpiar, hayFiltros,
}: {
  chips: readonly ChipFiltro[];
  onQuitar: (id: string) => void;
  onLimpiar: () => void;
  hayFiltros: boolean;
}) {
  if (chips.length === 0 && !hayFiltros) return null;
  return (
    <div className="inv-fila inv-chips">
      {chips.length > 0 && (
        <ul aria-label="Filtros activos" className="contents">
          {chips.map((c) => (
            <li key={c.id} className="contents">
              <button type="button" onClick={() => onQuitar(c.id)} aria-label={`Quitar filtro: ${c.etiqueta}`} className="inv-pildora">
                {c.etiqueta}
                <X className="h-3.5 w-3.5 text-text-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {hayFiltros && (
        <button type="button" onClick={onLimpiar} className="inv-pildora border-transparent bg-transparent text-brand-ink hover:underline">
          Limpiar filtros
        </button>
      )}
    </div>
  );
}
