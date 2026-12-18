"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Check, LayoutList, List, Package, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Stepper } from "@/components/ui/stepper";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import type { AvisoCambio } from "@/lib/pedidos-catalogo";
import { BotonActualizarInventario } from "./boton-actualizar-inventario";
import {
  alternarSeleccion, guardarVistaCajon, leerVistaCajon, seleccionVigente, textoFranjaAvisos, textoSeleccion,
  type VistaCajon,
} from "@/lib/pedidos-renglones";

/**
 * 082 — Renglones del cajón de pedido («Nuevo pedido» y detalle de un borrador):
 * vistas Cómoda (con miniatura) y Lista (compacta, sin imágenes), selección
 * múltiple, chip ×N y avisos de cambios. Los dos paneles le pasan filas ya
 * resueltas y callbacks; aquí no hay red ni reglas de negocio.
 */

export type FilaRenglon = {
  /** Estable por artículo: sirve de `key`, de selección y de editor abierto. */
  id: string;
  nombre: string;
  sku: string;
  unidad: string;
  cantidad: number;
  /** Tope de cantidad (stock); ausente = sin tope conocido. */
  max?: number;
  /** Precio unitario en centavos; `null` = sin precio. */
  precioMinor: number | null;
  imagenUrl?: string | null;
  icono?: string | null;
  imageFit?: string | null;
  imageBg?: string | null;
  iconoCategoria?: string | null;
  /** Hay un cambio de precio por aplicar (punto ámbar). */
  precioPendiente?: boolean;
};

/** Vista elegida, guardada por navegador. Cómoda hasta leer el almacenamiento (ya montado). */
export function useVistaCajon(): [VistaCajon, (v: VistaCajon) => void] {
  const [vista, setVista] = useState<VistaCajon>("comoda");
  useEffect(() => { setVista(leerVistaCajon(window.localStorage)); }, []);
  const cambiar = (v: VistaCajon) => {
    setVista(v);
    guardarVistaCajon(window.localStorage, v);
  };
  return [vista, cambiar];
}

/** Selección de renglones; ignora los ids que ya no existen. */
export function useSeleccionRenglones(ids: ReadonlyArray<string>) {
  const [cruda, setCruda] = useState<Set<string>>(new Set());
  const clave = ids.join("\u0000");
  const sel = useMemo(() => seleccionVigente(cruda, ids), [cruda, clave]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    sel,
    alternar: (id: string) => setCruda(alternarSeleccion(sel, id)),
    limpiar: () => setCruda(new Set()),
  };
}

const money = (dinero: (c: number) => string, c: number) => dinero(c);

function Casilla({ fila, marcada, onAlternar, deshabilitada, className }: {
  fila: FilaRenglon; marcada: boolean; onAlternar: () => void; deshabilitada?: boolean; className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={marcada}
      aria-label={`${marcada ? "Quitar selección de" : "Seleccionar"} ${fila.nombre}`}
      title="Seleccionar para quitar"
      disabled={deshabilitada}
      onClick={onAlternar}
      className={cn(
        "relative grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border-[1.5px] before:absolute before:-inset-[13px] before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50",
        marcada ? "border-primary bg-primary text-primary-foreground" : "border-border-strong bg-background text-transparent hover:bg-accent",
        className,
      )}
    >
      {marcada && <Check className="h-3 w-3" strokeWidth={3.2} aria-hidden />}
    </button>
  );
}

function Importes({ fila, dinero, compacto }: { fila: FilaRenglon; dinero: (c: number) => string; compacto?: boolean }) {
  const total = fila.precioMinor === null ? null : fila.precioMinor * fila.cantidad;
  return (
    <div className="flex min-w-0 flex-col items-end gap-px">
      {fila.precioMinor !== null && fila.cantidad > 1 && (
        <span className={cn("whitespace-nowrap tabular-nums text-text-3", compacto ? "text-[10px]" : "text-[11px]")}>{money(dinero, fila.precioMinor)} c/u</span>
      )}
      <span className={cn("whitespace-nowrap font-bold tabular-nums", compacto ? "text-[13px]" : "text-sm")}>
        {total === null ? "Sin precio" : dinero(total)}
        {fila.precioPendiente && (
          <span role="img" aria-label="Precio por actualizar" title="Precio por actualizar"
            className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-warning-text align-middle" />
        )}
      </span>
    </div>
  );
}

const FONDO_SELECCION = "bg-[color-mix(in_srgb,var(--accent-tint)_55%,var(--bg))]";

function StepperFila({ fila, onCantidad, deshabilitado }: { fila: FilaRenglon; onCantidad: (n: number) => void; deshabilitado?: boolean }) {
  return (
    <Stepper compacto valor={fila.cantidad} min={1} max={fila.max} etiqueta={`Cantidad de ${fila.nombre}`}
      deshabilitado={deshabilitado} onCambio={onCantidad} />
  );
}

function Tope({ fila }: { fila: FilaRenglon }) {
  if (fila.max === undefined || fila.cantidad < fila.max) return null;
  return <span className="whitespace-nowrap text-[11px] font-semibold text-warning-text">Máx. {fila.max}</span>;
}

function FilaComoda({ fila, dinero, marcada, onAlternar, onCantidad, deshabilitado }: {
  fila: FilaRenglon; dinero: (c: number) => string; marcada: boolean; onAlternar: () => void;
  onCantidad: (n: number) => void; deshabilitado?: boolean;
}) {
  return (
    <li
      data-fila={fila.id}
      onClick={(e) => { if (!(e.target as HTMLElement).closest("button, input, [role='group']")) onAlternar(); }}
      className={cn("flex cursor-pointer flex-col gap-2 rounded-2xl border p-3", marcada ? FONDO_SELECCION : "bg-card")}
    >
      <div className="flex items-start gap-2.5">
        <MiniaturaArticulo nombre={fila.nombre} imagenUrl={fila.imagenUrl} icono={fila.iconoCategoria}
          apariencia={{ icon: fila.icono ?? null, imageFit: fila.imageFit ?? null, imageBg: fila.imageBg ?? null }}
          tamano="xs" className="shrink-0 rounded-[10px]" />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 break-words text-sm font-semibold leading-snug">{fila.nombre}</p>
          <p className="mt-0.5 truncate text-xs text-text-3"><span className="font-mono text-[11px]">{fila.sku}</span> · {fila.unidad}</p>
        </div>
        <Casilla fila={fila} marcada={marcada} onAlternar={onAlternar} deshabilitada={deshabilitado} className="mt-2.5" />
      </div>
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <StepperFila fila={fila} onCantidad={onCantidad} deshabilitado={deshabilitado} />
          <Tope fila={fila} />
        </div>
        <Importes fila={fila} dinero={dinero} />
      </div>
    </li>
  );
}

function FilaLista({ fila, dinero, marcada, abierta, onAlternar, onEditor, onCantidad, deshabilitado }: {
  fila: FilaRenglon; dinero: (c: number) => string; marcada: boolean; abierta: boolean; onAlternar: () => void;
  onEditor: () => void; onCantidad: (n: number) => void; deshabilitado?: boolean;
}) {
  const uds = `${fila.cantidad} ${fila.unidad}${fila.cantidad === 1 ? "" : "s"}`;
  return (
    <li
      data-fila={fila.id}
      onClick={(e) => { if (!(e.target as HTMLElement).closest("button, input, [data-editor]")) onAlternar(); }}
      className={cn("cursor-pointer", marcada && FONDO_SELECCION)}
    >
      <div className="flex min-h-[44px] items-center gap-2 px-2.5 py-1.5">
        <Casilla fila={fila} marcada={marcada} onAlternar={onAlternar} deshabilitada={deshabilitado} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold leading-tight" title={fila.nombre}>{fila.nombre}</p>
          <p className="mt-px truncate text-[11px] text-text-3"><span className="font-mono">{fila.sku}</span> · {fila.unidad}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            data-editar-cantidad
            aria-expanded={abierta}
            aria-label={`Cambiar cantidad de ${fila.nombre}: ${uds}`}
            title="Cambiar cantidad"
            disabled={deshabilitado}
            onClick={onEditor}
            className={cn(
              "relative inline-flex h-[30px] min-w-[44px] items-center justify-center whitespace-nowrap rounded-full border px-2 text-xs font-bold tabular-nums before:absolute before:-inset-[7px] before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
              abierta ? "border-ring bg-brand-tint text-brand-ink" : "border-border-strong bg-background hover:bg-accent",
            )}
          >
            ×{fila.cantidad}
          </button>
          <Importes fila={fila} dinero={dinero} compacto />
        </div>
      </div>
      {abierta && (
        <div data-editor className="flex items-center justify-between gap-2 pb-2 pl-9 pr-2.5">
          {fila.max !== undefined && fila.cantidad >= fila.max ? <Tope fila={fila} /> : <span />}
          <StepperFila fila={fila} onCantidad={onCantidad} deshabilitado={deshabilitado} />
        </div>
      )}
    </li>
  );
}

/**
 * Encabezado «Artículos» fijo + lista de renglones. `children` va bajo la
 * lista (enlace a Inventario). La barra de selección y la franja de avisos
 * van fuera del scroll: ver `BarraSeleccion` y `FranjaAvisos`.
 */
export function RenglonesPedido({
  idTitulo, className, filas, dinero, vista, onVista, seleccion, onAlternar, onCantidad, deshabilitado,
  avisos, onActualizarTodo, onAgregar, agregarDeshabilitado, onRecargar, vacio, children,
}: {
  idTitulo: string;
  /** Relleno de la sección (arriba, no en el contenedor con scroll: el `sticky` se pega a su borde). */
  className?: string;
  filas: ReadonlyArray<FilaRenglon>;
  dinero: (c: number) => string;
  vista: VistaCajon;
  onVista: (v: VistaCajon) => void;
  seleccion: ReadonlySet<string>;
  onAlternar: (id: string) => void;
  onCantidad: (id: string, n: number) => void;
  deshabilitado?: boolean;
  avisos: ReadonlyArray<AvisoCambio>;
  onActualizarTodo: () => void;
  onAgregar: () => void;
  agregarDeshabilitado?: boolean;
  /** «Actualizar inventario»: recarga stock y precios (lanza si falla). Sin ella no hay botón. */
  onRecargar?: () => Promise<void>;
  /** Contenido cuando no hay renglones. */
  vacio: ReactNode;
  children?: ReactNode;
}) {
  const [editor, setEditor] = useState<string | null>(null);
  const [detalleAbierto, setDetalleAbierto] = useState(false);
  const lista = useRef<HTMLUListElement>(null);
  const editorEfectivo = editor && filas.some((f) => f.id === editor) ? editor : null;
  const n = avisos.length;
  const verDetalle = detalleAbierto && n > 0;

  // Al abrir el editor de una fila, el foco pasa a su campo (con el valor seleccionado).
  useEffect(() => {
    if (!editorEfectivo) return;
    const fila = Array.from(lista.current?.querySelectorAll<HTMLElement>("[data-fila]") ?? []).find((el) => el.dataset.fila === editorEfectivo);
    fila?.querySelector<HTMLInputElement>("[data-editor] input")?.focus();
  }, [editorEfectivo]);

  const enLista = vista === "lista";
  const cambiarVista = (v: VistaCajon) => { setEditor(null); onVista(v); };

  return (
    <section aria-labelledby={idTitulo} className={className}>
      <div className="sticky top-0 z-[6] -mx-4 mb-2 border-b bg-background px-4 py-2">
        <div className="flex items-center justify-between gap-2">
          <h4 id={idTitulo} className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground"><Package aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />Artículos</h4>
          <div className="flex min-w-0 items-center gap-1.5">
            {n > 0 && (
              <button
                type="button"
                aria-expanded={verDetalle}
                aria-label={`${n} ${n === 1 ? "cambio" : "cambios"} sin aplicar. Revisar`}
                title="Revisar cambios"
                onClick={() => setDetalleAbierto((v) => !v)}
                className="relative inline-flex h-[26px] shrink-0 items-center gap-0.5 rounded-full border border-warning-soft bg-warning-tint px-1.5 text-[11px] font-bold text-warning-text before:absolute before:-inset-x-[5px] before:-inset-y-[9px] before:content-[''] hover:border-warning-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <AlertTriangle className="h-3 w-3" aria-hidden /><span aria-hidden>{n}</span>
              </button>
            )}
            {onRecargar && <BotonActualizarInventario onRecargar={onRecargar} />}
            <div role="group" aria-label="Vista de la lista" className="inline-flex shrink-0 items-center gap-0.5 rounded-full border bg-background p-0.5">
              {([
                ["comoda", "Vista cómoda (con imagen)", LayoutList],
                ["lista", "Vista lista (compacta, sin imagen)", List],
              ] as const).map(([v, etiqueta, Icono]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={vista === v}
                  aria-label={etiqueta}
                  title={etiqueta}
                  onClick={() => cambiarVista(v)}
                  className={cn(
                    "relative grid h-7 w-7 place-items-center rounded-full before:absolute before:-inset-x-1.5 before:-inset-y-2 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    vista === v ? "bg-brand-tint text-brand-ink" : "text-text-3 hover:bg-accent",
                  )}
                >
                  <Icono className="h-[15px] w-[15px]" aria-hidden />
                </button>
              ))}
            </div>
            <Button type="button" variant="outline" size="sm" aria-label="Buscar en catálogo" disabled={agregarDeshabilitado}
              onClick={onAgregar} className="relative h-8 shrink-0 gap-1 rounded-full px-2.5 text-[12.5px] before:absolute before:-inset-1.5 before:content-['']">
              <Search className="h-3.5 w-3.5" aria-hidden /> Agregar
            </Button>
          </div>
        </div>
      </div>

      {verDetalle && (
        <div role="region" aria-label="Cambios por aplicar"
          className="mb-2 flex flex-col items-start gap-1.5 rounded-xl border border-warning-soft bg-[color-mix(in_srgb,var(--warning-tint)_55%,var(--bg))] px-2.5 py-2 text-xs text-text-2">
          <ul className="flex w-full flex-col gap-1">
            {avisos.map((a) => (
              <li key={a.clave} className="flex items-start gap-1.5">
                <span aria-hidden className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warning-text" />
                <span className="min-w-0 break-words">{a.texto}</span>
              </li>
            ))}
          </ul>
          <Button type="button" size="sm" variant="outline" className="h-7 rounded-full px-2.5 text-[11.5px] font-bold" disabled={deshabilitado} onClick={onActualizarTodo}>
            Actualizar ({n})
          </Button>
        </div>
      )}

      {filas.length === 0 ? vacio : (
        <ul ref={lista} aria-label="Artículos en el pedido"
          className={enLista ? "divide-y overflow-hidden rounded-xl border bg-card" : "space-y-2"}>
          {filas.map((f) => enLista ? (
            <FilaLista key={f.id} fila={f} dinero={dinero} marcada={seleccion.has(f.id)} abierta={editorEfectivo === f.id}
              onAlternar={() => onAlternar(f.id)} onEditor={() => setEditor(editorEfectivo === f.id ? null : f.id)}
              onCantidad={(c) => onCantidad(f.id, c)} deshabilitado={deshabilitado} />
          ) : (
            <FilaComoda key={f.id} fila={f} dinero={dinero} marcada={seleccion.has(f.id)}
              onAlternar={() => onAlternar(f.id)} onCantidad={(c) => onCantidad(f.id, c)} deshabilitado={deshabilitado} />
          ))}
        </ul>
      )}
      {children}
    </section>
  );
}

/** Barra fija sobre el pie mientras haya renglones seleccionados. */
export function BarraSeleccion({ cantidad, onQuitar, deshabilitado, motivoBloqueo }: {
  cantidad: number; onQuitar: () => void; deshabilitado?: boolean;
  /** Si no se puede quitar lo seleccionado, por qué (se lee junto al botón). */
  motivoBloqueo?: string;
}) {
  if (cantidad === 0) return null;
  return (
    <div className="flex shrink-0 items-center justify-between gap-2.5 border-t bg-brand-tint px-4 py-1.5 text-[12.5px] font-semibold text-brand-ink">
      <span role="status" className="whitespace-nowrap">{textoSeleccion(cantidad)}</span>
      {motivoBloqueo && <span className="min-w-0 flex-1 text-right text-[11px] font-medium text-text-2">{motivoBloqueo}</span>}
      <Button type="button" size="sm" variant="outline" disabled={deshabilitado || !!motivoBloqueo}
        className="h-7 shrink-0 rounded-full border-danger-soft px-2.5 text-[11.5px] font-bold text-danger-text hover:bg-danger-tint active:bg-danger-soft"
        onClick={onQuitar}>
        Quitar
      </Button>
    </div>
  );
}

/** Franja ámbar del pie: resume los cambios y ofrece «Actualizar». */
export function FranjaAvisos({ avisos, onActualizar, deshabilitado }: {
  avisos: ReadonlyArray<AvisoCambio>; onActualizar: () => void; deshabilitado?: boolean;
}) {
  if (avisos.length === 0) return null;
  const texto = textoFranjaAvisos(avisos);
  return (
    <div role="status" className="-mx-4 -mt-3 mb-2.5 flex items-center justify-between gap-2 border-b border-warning-soft bg-warning-tint px-4 py-1.5 text-xs font-semibold text-warning-text">
      <span className="inline-flex min-w-0 items-center gap-1.5 truncate"><AlertTriangle className="h-[13px] w-[13px] shrink-0" aria-hidden />{texto}</span>
      <Button type="button" size="sm" variant="outline" aria-label={`Actualizar: ${texto}`} disabled={deshabilitado}
        className="relative h-7 shrink-0 rounded-full px-2.5 text-[11.5px] font-bold before:absolute before:-inset-1.5 before:content-['']" onClick={onActualizar}>
        Actualizar
      </Button>
    </div>
  );
}
