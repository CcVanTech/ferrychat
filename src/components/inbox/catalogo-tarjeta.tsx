"use client";

import { useEffect, useRef, type ReactNode, type Ref } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Stepper } from "@/components/ui/stepper";
import { clasesCasilla, CLASE_AREA_SELECCION, CLASE_SELECCION_SOBRE_IMAGEN } from "@/components/ui/casilla";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";

/**
 * 084/085 — Piezas compartidas por «Buscar en catálogo» y los «Artículos» del cajón de pedido:
 * la tarjeta (miniatura a la izquierda, casilla arriba a la izquierda, nombre, `SKU · unidad · Stock`, stepper a la
 * izquierda y precio a la derecha) y la fila compacta de Lista (casilla, nombre, SKU, chip ×N que abre el stepper en la
 * fila, precio). Aquí solo hay presentación: lo que cambia entre el catálogo (agregar/quitar) y el
 * cajón (seleccionar para quitar, mínimo 1, «Máx. N», total por renglón) entra por props.
 *
 * El nombre y el SKU pueden ocupar varias líneas en Tarjetas; en Lista se truncan.
 * El precio y el chip ×N nunca se cortan: el precio baja a su propia línea si falta espacio.
 */

/** Lo que las piezas necesitan saber de un artículo (el catálogo y el cajón lo arman a su manera). */
export type ArticuloVista = {
  nombre: string;
  sku: string;
  unidad: string;
  /** Existencias; ausente = no se muestra «Stock N». */
  stock?: number;
  imagenUrl?: string | null;
  /** Ícono de la categoría (respaldo de la foto). */
  iconoCategoria?: string | null;
  icono?: string | null;
  imageFit?: string | null;
  imageBg?: string | null;
};

/** Cómo se llama y qué hace la casilla (agregar/quitar en el catálogo; seleccionar en el cajón). */
export type CasillaProps = {
  /** Nombre accesible; el estado lo dice `aria-pressed`. */
  etiqueta: string;
  titulo?: string;
  marcada: boolean;
  onAlternar: () => void;
};

/** El stepper de la fila o tarjeta. */
export type CantidadProps = {
  /** 0 en el catálogo (llegar a 0 quita); 1 en el cajón (quitar es otra acción). */
  min: number;
  max?: number;
  deshabilitado?: boolean;
  onCantidad: (n: number) => void;
};

/**
 * Casilla: botón con `aria-pressed`. En filas, 18 px visibles y 44 táctiles (pseudo-elemento); en Tarjetas,
 * el área de selección de tarjeta (44×44 reales) con la casilla de 22 px dentro.
 */
export function CasillaCatalogo({ etiqueta, titulo = "Agregar al pedido", marcada, deshabilitada, onAlternar, enTarjeta, ref, className }: CasillaProps & {
  deshabilitada?: boolean; enTarjeta?: boolean; ref?: Ref<HTMLButtonElement>; className?: string;
}) {
  const marca = marcada && <Check className="h-3 w-3" strokeWidth={3.2} aria-hidden />;
  return (
    <button ref={ref} type="button" aria-pressed={marcada} aria-label={etiqueta} title={titulo}
      disabled={deshabilitada} onClick={onAlternar}
      className={cn(
        "focus-visible:outline-none disabled:opacity-50",
        enTarjeta
          ? cn(CLASE_AREA_SELECCION, "group disabled:cursor-not-allowed")
          : cn(
              "relative before:absolute before:-inset-[13px] before:content-[''] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              clasesCasilla(marcada),
            ),
        className,
      )}>
      {enTarjeta ? (
        <span aria-hidden className={cn("relative", clasesCasilla(marcada, true),
          "group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-background")}>
          {marca}
        </span>
      ) : marca}
    </button>
  );
}

/** Chip ×N (abre el stepper en la fila) o, sin stock y fuera del pedido, el texto «Sin stock». Nunca se corta. */
export function ChipCatalogo({ articulo, cantidad, abierta, onEditor, deshabilitado, sinStock }: {
  articulo: ArticuloVista; cantidad: number; abierta: boolean; onEditor: () => void; deshabilitado?: boolean; sinStock?: boolean;
}) {
  if (cantidad <= 0) {
    return sinStock
      ? <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-text-2">Sin stock</span>
      : null;
  }
  const uds = `${cantidad} ${articulo.unidad}${cantidad === 1 ? "" : "s"}`;
  return (
    <button type="button" aria-expanded={abierta} aria-label={`Cambiar cantidad de ${articulo.nombre}: ${uds}`} title="Cambiar cantidad"
      disabled={deshabilitado} onClick={onEditor}
      className={cn(
        "relative inline-flex h-[30px] min-w-[44px] shrink-0 items-center justify-center whitespace-nowrap rounded-full border px-2 text-xs font-bold tabular-nums before:absolute before:-inset-[7px] before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
        abierta ? "border-ring bg-brand-tint text-brand-ink" : "border-border-strong bg-background hover:bg-accent",
      )}>
      ×{cantidad}
    </button>
  );
}

/** `SKU · unidad · Stock N`: el SKU se corta antes que nada. */
export function MetaCatalogo({ articulo, envolver }: { articulo: ArticuloVista; envolver?: boolean }) {
  return (
    <p className={cn("min-w-0 text-[11px] leading-tight text-text-3", envolver ? "[overflow-wrap:anywhere]" : "flex")}>
      <span className={cn("font-mono", !envolver && "min-w-0 truncate")}>{articulo.sku}</span>
      <span className={envolver ? undefined : "shrink-0 whitespace-pre"}>
        {" · "}{articulo.unidad}{articulo.stock !== undefined && ` · Stock ${articulo.stock}`}
      </span>
    </p>
  );
}

/** Stepper compacto del editor de la fila (Lista); al abrirse, el foco pasa a su campo (con la cantidad seleccionada). */
export function EditorCantidad({ articulo, cantidad, cantidadProps, tope, className, id, claseTope }: {
  articulo: ArticuloVista; cantidad: number; cantidadProps: CantidadProps; className?: string;
  /** Clases del contenedor de la pista izquierda (sin ellas queda sin clases, como en el catálogo). */
  claseTope?: string;
  /** Para `aria-controls` del botón que lo abre. */
  id?: string;
  /** Pista a la izquierda del stepper (p. ej. «Máx. N» del cajón). */
  tope?: ReactNode;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => { raiz.current?.querySelector("input")?.focus(); }, []);
  return (
    <div ref={raiz} id={id} data-editor className={cn("flex items-center justify-between gap-2", className)}>
      <span className={claseTope}>{tope}</span>
      <Stepper compacto valor={cantidad} min={cantidadProps.min} max={cantidadProps.max}
        etiqueta={`Cantidad de ${articulo.nombre}`} deshabilitado={cantidadProps.deshabilitado} onCambio={cantidadProps.onCantidad} />
    </div>
  );
}

/** Nombre y meta; `prefijoSr` lo lee el lector de pantalla antes del nombre. */
function TextoArticulo({ articulo, prefijoSr, envolver }: { articulo: ArticuloVista; prefijoSr?: string; envolver?: boolean }) {
  return (
    <>
      <p className={cn("text-[13px] font-semibold leading-tight", envolver ? "[overflow-wrap:anywhere]" : "truncate")} title={articulo.nombre}>
        {prefijoSr && <span className="sr-only">{prefijoSr}</span>}
        {articulo.nombre}
      </p>
      <MetaCatalogo articulo={articulo} envolver={envolver} />
    </>
  );
}

const FONDO_MARCADA = "bg-[color-mix(in_srgb,var(--accent-tint)_55%,var(--bg))]";

/** Propiedades comunes de la tarjeta y de la fila. */
type PiezaProps = {
  articulo: ArticuloVista;
  cantidad: number;
  /** Importe ya resuelto: texto del catálogo o los importes (c/u, total, punto de precio) del cajón. */
  precio: ReactNode;
  casilla: CasillaProps;
  cantidadProps: CantidadProps;
  /** Fuera del pedido y sin existencias: casilla deshabilitada y «Sin stock». */
  sinStock?: boolean;
  /** Controles bloqueados (petición en curso). */
  deshabilitado?: boolean;
  /** Lo dice el lector de pantalla antes del nombre, p. ej. «En el pedido: ». */
  prefijoSr?: string;
  /** Tocar el cuerpo (fuera de los controles); sin él, no es clicable. */
  onTocar?: () => void;
  /** Pista junto al precio/stepper (p. ej. «Máx. N»). */
  tope?: ReactNode;
  /** Se pone en `data-fila` (el cajón lo usa para enlazar el foco). */
  idFila?: string;
};

/**
 * Vista Tarjetas: miniatura junto al nombre y la meta, casilla arriba a la izquierda (sobre la miniatura),
 * stepper compacto a la izquierda y precio a la derecha.
 * `estiloMarcada`: «borde» (catálogo: 2 px de acento) o «fondo» (cajón: fondo suave, sin borde de acento).
 */
export function TarjetaCatalogo({
  articulo, cantidad, precio, casilla, cantidadProps, sinStock, deshabilitado, prefijoSr, onTocar, tope, idFila,
  conStepper, estiloMarcada,
}: PiezaProps & { conStepper: boolean; estiloMarcada: "borde" | "fondo" }) {
  const raiz = useRef<HTMLLIElement>(null);
  const casillaRef = useRef<HTMLButtonElement>(null);
  const tenia = useRef(conStepper);
  // Al quitar (con «−» hasta 0) el stepper desaparece: el foco vuelve a la casilla de la tarjeta, no se pierde.
  useEffect(() => {
    if (tenia.current && !conStepper) {
      const activo = document.activeElement;
      if (!activo || activo === document.body || raiz.current?.contains(activo)) casillaRef.current?.focus();
    }
    tenia.current = conStepper;
  }, [conStepper]);
  const clicable = !!onTocar && !sinStock;
  return (
    <li ref={raiz} data-fila={idFila}
      onClick={(e) => { if (clicable && !(e.target as HTMLElement).closest("button, input, [role='group']")) onTocar(); }}
      className={cn(
        // Radios en px (el tema redefine rounded-md/lg/xl): tarjeta 20; la miniatura (10) es concéntrica: 20 − 2 de borde − 8 de padding.
        "relative flex min-w-0 flex-col gap-1.5 rounded-[20px] border-2 p-2",
        casilla.marcada
          ? (estiloMarcada === "borde" ? "border-primary bg-brand-tint" : cn("border-input", FONDO_MARCADA))
          : "border-input bg-card",
        clicable && "cursor-pointer",
        sinStock && "opacity-80",
      )}>
      {/* Primera en el DOM: arriba a la izquierda, sobre la esquina de la miniatura, también en 2 columnas de móvil. */}
      <CasillaCatalogo ref={casillaRef} enTarjeta {...casilla} deshabilitada={sinStock || deshabilitado}
        className={CLASE_SELECCION_SOBRE_IMAGEN} />
      <div className="flex min-w-0 items-start gap-2">
        <MiniaturaArticulo nombre={articulo.nombre} imagenUrl={articulo.imagenUrl} icono={articulo.iconoCategoria}
          apariencia={{ icon: articulo.icono ?? null, imageFit: articulo.imageFit ?? null, imageBg: articulo.imageBg ?? null }}
          tamano="sm" className="rounded-[10px]" />
        <div className="min-w-0 flex-1">
          <TextoArticulo articulo={articulo} prefijoSr={prefijoSr} envolver />
        </div>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-0.5">
        {conStepper && (
          <Stepper compacto
            valor={cantidad} min={cantidadProps.min} max={cantidadProps.max}
            etiqueta={`Cantidad de ${articulo.nombre}`} deshabilitado={cantidadProps.deshabilitado} onCambio={cantidadProps.onCantidad} />
        )}
        {sinStock && <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-text-2">Sin stock</span>}
        {tope}
        <div className="ml-auto shrink-0">{precio}</div>
      </div>
    </li>
  );
}

/**
 * Vista Lista: fila compacta SIN foto: nombre y meta, chip ×N (abre el stepper en la fila), precio y,
 * al final (a la derecha, como en la Lista del cajón), la casilla. Las filas viven en un solo contenedor con separadores (lo pone quien las lista).
 */
export function FilaCatalogo({
  articulo, cantidad, precio, casilla, cantidadProps, sinStock, deshabilitado, prefijoSr, onTocar, tope, idFila,
  abierta, onEditor,
}: PiezaProps & { abierta: boolean; onEditor: () => void }) {
  const enPedido = cantidad > 0;
  const clicable = !!onTocar && !sinStock;
  return (
    <li data-fila={idFila}
      onClick={(e) => { if (clicable && !(e.target as HTMLElement).closest("button, input, [data-editor]")) onTocar(); }}
      className={cn(clicable && "cursor-pointer", casilla.marcada && FONDO_MARCADA)}>
      <div className="flex min-h-[44px] flex-wrap items-center gap-x-2 gap-y-0.5 px-2.5 py-1.5">
        <div className="min-w-[11rem] flex-1 basis-[11rem]">
          <TextoArticulo articulo={articulo} prefijoSr={prefijoSr} />
        </div>
        <ChipCatalogo articulo={articulo} cantidad={cantidad} abierta={abierta} onEditor={onEditor} deshabilitado={deshabilitado} sinStock={sinStock} />
        <div className="ml-auto shrink-0">{precio}</div>
        <CasillaCatalogo {...casilla} deshabilitada={sinStock || deshabilitado} />
      </div>
      {abierta && enPedido && (
        <EditorCantidad articulo={articulo} cantidad={cantidad} cantidadProps={cantidadProps} tope={tope} className="pb-2 pl-2.5 pr-2.5" />
      )}
    </li>
  );
}
