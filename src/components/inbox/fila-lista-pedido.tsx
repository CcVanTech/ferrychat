"use client";

import { Check, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";
import { iconoDeCategoria } from "@/lib/inventario-iconos";
import {
  cambioSinGuardar, enTope, etiquetaLapiz, textoCantidadFila, textoMaximo,
} from "@/lib/pedidos-fila-lista";
import { CasillaCatalogo, EditorCantidad } from "./catalogo-tarjeta";
import type { FilaRenglon } from "./renglones-pedido";

const FONDO_MARCADA = "bg-[color-mix(in_srgb,var(--accent-tint)_55%,var(--bg))]";

/** «Máx. N» en gris; al tope solo cambia a ámbar y negrita. Una copia invisible en negrita reserva el ancho. */
function Maximo({ max, alTope }: { max: number; alTope: boolean }) {
  const texto = textoMaximo(max);
  return (
    <span className="inline-flex shrink-0 flex-col whitespace-nowrap align-top">
      <span className={alTope ? "font-bold text-warning-text" : undefined}>{texto}</span>
      <span aria-hidden className="invisible h-0 overflow-hidden font-bold">{texto}</span>
    </span>
  );
}

/** Solo el ícono de la familia; su nombre sale en un tooltip (ratón o foco) y como texto accesible. */
function IconoFamilia({ nombre, clave }: { nombre: string; clave?: string | null }) {
  const Icono = iconoDeCategoria(clave);
  if (!Icono) return null;
  return (
    <Tooltip texto={nombre} alinear="inicio">
      {(d) => (
        <span role="img" tabIndex={0} aria-label={nombre} aria-describedby={d}
          className="inline-grid h-4 w-4 place-items-center rounded text-text-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Icono className="h-3.5 w-3.5" aria-hidden strokeWidth={1.75} />
        </span>
      )}
    </Tooltip>
  );
}

/**
 * Fila de la vista «Lista» del cajón de pedido. Fila 1: casilla, nombre (2 líneas) y total.
 * Fila 2: «SKU | ícono de familia» y la cantidad como texto («10 sacos») con el lápiz que abre
 * el editor (acordeón: lo controla quien lista). El editor lleva «USD x c/u · Máx. N» y el
 * stepper. Tocar la fila fuera de sus controles alterna la selección.
 */
export function FilaListaPedido({ fila, dinero, marcada, abierta, onAlternar, onEditor, onCantidad, deshabilitado }: {
  fila: FilaRenglon; dinero: (c: number) => string; marcada: boolean; abierta: boolean;
  onAlternar: () => void; onEditor: () => void; onCantidad: (n: number) => void; deshabilitado?: boolean;
}) {
  const { corto, exacto } = textoCantidadFila(fila.cantidad, fila.unidad);
  const cambio = cambioSinGuardar(fila.cantidad, fila.cantidadGuardada);
  const hayPrecio = fila.precioMinor !== null;
  const idEditor = `ed-${fila.id}`;
  return (
    <li data-fila={fila.id}
      onClick={(e) => { if (!(e.target as HTMLElement).closest("button, input, [data-editor], [role='img']")) onAlternar(); }}
      className={cn("relative flex cursor-pointer flex-col rounded-[6px] pb-2.5 pl-2.5 pr-2.5 pt-1.5", marcada && FONDO_MARCADA)}>
      {cambio && (
        <span role="img" aria-label="Cambio sin guardar" title="Cambio sin guardar"
          className="absolute left-1 top-3 h-1.5 w-1.5 rounded-full bg-primary" />
      )}
      <div className="flex items-start gap-2">
        <p className="line-clamp-2 min-w-0 flex-1 text-[13px] font-bold leading-tight [overflow-wrap:anywhere]" title={fila.nombre}>
          {fila.nombre}
        </p>
        <span className={cn("max-w-[46%] shrink text-right text-[13px] leading-tight tabular-nums [overflow-wrap:anywhere]",
          hayPrecio ? "font-bold" : "font-medium text-text-3")}
          title={hayPrecio ? `${dinero(fila.precioMinor!)} c/u` : undefined}>
          {hayPrecio ? dinero(fila.precioMinor! * fila.cantidad) : "Sin precio"}
          {fila.precioPendiente && (
            <span role="img" aria-label="Precio por actualizar" title="Precio por actualizar"
              className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-warning-text align-middle" />
          )}
        </span>
        {/* Columna derecha (eje de 18 px, pegada al padding derecho de 10 px, como el título a la izquierda): la casilla
            (fila 1) y el lápiz (fila 2) comparten centro. Dos áreas de 44×44 no caben en una fila de ~58 px: cada una
            mide 44 de ancho y ~29 de alto, sin solaparse (el área de la casilla sobresale ~3 px del borde, invisible). */}
        <div className="-mt-px grid w-[18px] shrink-0 place-items-center">
          <CasillaCatalogo etiqueta={`${marcada ? "Quitar selección de" : "Seleccionar"} ${fila.nombre}`}
            titulo="Seleccionar para quitar" marcada={marcada} deshabilitada={deshabilitado} onAlternar={onAlternar}
            className="before:-left-[16px] before:-right-[10px] before:-bottom-[5px] before:-top-[7px]" />
        </div>
      </div>

      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 text-[11px] leading-tight text-text-3">
          <span className="font-mono [overflow-wrap:anywhere]">{fila.sku}</span>
          {fila.nombreCategoria && iconoDeCategoria(fila.iconoCategoria) && (
            <>
              <span aria-hidden className="opacity-50">|</span>
              <IconoFamilia nombre={fila.nombreCategoria} clave={fila.iconoCategoria} />
            </>
          )}
        </div>
        <div className="mt-2.5 flex max-w-[58%] items-center justify-end">
          {!abierta && (
            <span title={exacto} className={cn("min-w-0 pr-2 text-right text-[11.5px] leading-tight [overflow-wrap:anywhere]",
              cambio ? "font-semibold text-brand-ink" : "text-text-3")}>
              {corto}
            </span>
          )}
          <Tooltip texto="Cambiar cantidad">
            {(d) => (
              // Caja de 28 px con 5 px de sobresalida a la derecha: su centro coincide con el de la casilla de 18 px.
              <div className="-mr-[5px] grid w-7 shrink-0 place-items-center">
              <button type="button" aria-expanded={abierta} aria-controls={idEditor} aria-describedby={d}
                aria-label={etiquetaLapiz(fila.nombre, fila.cantidad, fila.unidad)} disabled={deshabilitado} onClick={onEditor}
                className="relative grid h-[13px] w-7 shrink-0 place-items-center text-brand-ink before:absolute before:left-1/2 before:top-1/2 before:-ml-[15px] before:-mt-[15px] before:h-[30px] before:w-[30px] before:rounded-full before:transition-colors before:content-[''] hover:before:bg-brand-soft after:absolute after:-bottom-2.5 after:-top-[5px] after:left-1/2 after:-ml-[25px] after:w-11 after:content-[''] focus-visible:rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:hover:before:bg-transparent">
                {abierta
                  ? <Check className="relative h-4 w-4" strokeWidth={2.4} aria-hidden />
                  : <Pencil className="relative h-4 w-4" aria-hidden />}
              </button>
              </div>
            )}
          </Tooltip>
        </div>
      </div>

      {abierta && (
        <EditorCantidad id={idEditor}
          articulo={{ nombre: fila.nombre, sku: fila.sku, unidad: fila.unidad }}
          cantidad={fila.cantidad}
          cantidadProps={{ min: 1, max: fila.max, deshabilitado, onCantidad }}
          className="min-h-12 gap-x-2.5 pr-1.5 pt-3"
          // La pista izquierda ocupa lo que sobra (y cede el precio con «…»); el stepper conserva su ancho natural.
          claseTope="min-w-0 flex-1"
          tope={(
            // Una sola línea: si no cabe, cede el precio (se corta con «…»); «Máx. N» y el stepper nunca.
            <span className="flex min-w-0 items-baseline text-xs leading-tight text-text-3 tabular-nums">
              {hayPrecio && <span className="min-w-0 truncate">{dinero(fila.precioMinor!)} c/u</span>}
              {hayPrecio && fila.max !== undefined && <span aria-hidden className="shrink-0 whitespace-pre"> · </span>}
              {fila.max !== undefined && <Maximo max={fila.max} alTope={enTope(fila.cantidad, fila.max)} />}
            </span>
          )} />
      )}
    </li>
  );
}
