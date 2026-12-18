"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Check, LayoutGrid, List, Plus, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip } from "@/components/ui/tooltip";
import { Stepper } from "@/components/ui/stepper";
import { ChipFiltro } from "@/components/ui/chip-filtro";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { AvisoDeshacer } from "@/components/ui/aviso-deshacer";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import {
  categoriasDe, columnasRejilla, conCantidad, controlDeArticulo, filtrarCatalogo, modoCatalogo, topeDeStock,
  type ArticuloCatalogo, type AvisoCambio, type Renglon,
} from "@/lib/pedidos-catalogo";
import { BandejaPedido } from "./bandeja-pedido";
import { BotonActualizarInventario } from "./boton-actualizar-inventario";

const AREA = "relative before:absolute before:-inset-1 before:content-['']";

/** Enlace a Inventario. La app muestra «Inventario» a todo rol con PEDIDOS activo (`appNavGroups`). */
export function EnlaceInventario({ className, texto = "Gestionar inventario" }: { className?: string; texto?: string }) {
  return (
    <Link href="/inventory"
      className={cn("inline-flex min-h-11 items-center rounded-full px-3 text-[13px] font-semibold text-brand-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}>
      {texto}
    </Link>
  );
}

/** Avisos «El precio de X cambió…» / «Quedan N de X», con «Actualizar». */
export function AvisosCatalogo({ avisos, onActualizar, className }: {
  avisos: ReadonlyArray<AvisoCambio>;
  onActualizar: (aviso: AvisoCambio) => void;
  className?: string;
}) {
  if (avisos.length === 0) return null;
  return (
    <ul className={cn("space-y-2", className)}>
      {avisos.map((a) => (
        <li key={a.clave} role="status"
          className="flex items-center justify-between gap-2 rounded-2xl border border-warning-text bg-warning-tint px-3 py-1.5 text-xs text-warning-text">
          <span className="min-w-0 break-words">{a.texto}</span>
          <Button size="sm" variant="outline" className={cn("shrink-0", AREA)} onClick={() => onActualizar(a)}>Actualizar</Button>
        </li>
      ))}
    </ul>
  );
}

/** Control de la tarjeta: «Agregar», «− N +» con tope de stock o «Sin stock». */
function ControlArticulo({ articulo, cantidad, onCantidad }: {
  articulo: ArticuloCatalogo; cantidad: number; onCantidad: (n: number) => void;
}) {
  const control = controlDeArticulo(articulo.stock, cantidad);
  if (control === "sin_stock") {
    return <Button variant="outline" disabled className="h-9 w-full">Sin stock</Button>;
  }
  if (control === "agregar") {
    return (
      <Button variant="outline"
        className={cn("h-9 w-full gap-1.5 rounded-full border-primary bg-transparent font-semibold text-brand-ink hover:bg-brand-soft hover:text-brand-ink", AREA)}
        aria-label={`Agregar ${articulo.name}`} onClick={() => onCantidad(1)}>
        <Plus className="h-4 w-4" aria-hidden /> Agregar
      </Button>
    );
  }
  return (
    <Stepper className="w-full" valor={cantidad} min={0} max={Math.max(topeDeStock(articulo.stock), 1)}
      etiqueta={`Cantidad de ${articulo.name}`} onCambio={onCantidad} />
  );
}

function Tarjeta({ articulo, cantidad, dinero, onCantidad }: {
  articulo: ArticuloCatalogo; cantidad: number; dinero: (c: number) => string; onCantidad: (n: number) => void;
}) {
  const enPedido = cantidad > 0;
  return (
    <li className={cn(
      "relative flex min-w-0 flex-col gap-1.5 rounded-[14px] border-2 p-2",
      enPedido ? "border-primary bg-brand-tint" : "border-input bg-card",
      articulo.stock <= 0 && !enPedido && "opacity-80"
    )}>
      {enPedido && (
        <span className="absolute right-1.5 top-1.5 z-10 grid h-6 w-6 place-items-center rounded-full bg-primary text-primary-foreground">
          <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
          <span className="sr-only">En el pedido</span>
        </span>
      )}
      <p className="line-clamp-2 min-h-[2.5rem] break-words pr-6 text-sm font-semibold leading-5">{articulo.name}</p>
      <p className="truncate font-mono text-[11px] text-text-2">{articulo.sku}</p>
      <div className="max-h-[120px] overflow-hidden rounded-[12px]">
        <MiniaturaArticulo nombre={articulo.name} imagenUrl={articulo.imageUrl} icono={articulo.category?.icon}
          apariencia={articulo} tamano="lg" className="rounded-[12px] border" />
      </div>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-text-2 tabular-nums">Stock {articulo.stock}</span>
        <span className="font-semibold tabular-nums">
          {articulo.priceMinor !== null && articulo.priceMinor !== undefined ? dinero(articulo.priceMinor) : "Sin precio"}
        </span>
      </div>
      <ControlArticulo articulo={articulo} cantidad={cantidad} onCantidad={onCantidad} />
    </li>
  );
}

function FilaLista({ articulo, cantidad, dinero, onCantidad }: {
  articulo: ArticuloCatalogo; cantidad: number; dinero: (c: number) => string; onCantidad: (n: number) => void;
}) {
  const enPedido = cantidad > 0;
  return (
    <li className={cn("flex flex-col gap-2 rounded-[14px] border-2 p-2", enPedido ? "border-primary bg-brand-tint" : "border-input bg-card")}>
      <div className="flex items-center gap-2">
        <MiniaturaArticulo nombre={articulo.name} imagenUrl={articulo.imageUrl} icono={articulo.category?.icon} apariencia={articulo} tamano="xs" />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 break-words text-sm font-semibold">
            {enPedido && <><Check className="mr-1 inline h-3.5 w-3.5" strokeWidth={3} aria-hidden /><span className="sr-only">En el pedido: </span></>}
            {articulo.name}
          </p>
          <p className="truncate font-mono text-[11px] text-text-2">{articulo.sku}</p>
        </div>
        <div className="shrink-0 text-right text-xs">
          <span className="block text-text-2 tabular-nums">Stock {articulo.stock}</span>
          <span className="block font-semibold tabular-nums">
            {articulo.priceMinor !== null && articulo.priceMinor !== undefined ? dinero(articulo.priceMinor) : "Sin precio"}
          </span>
        </div>
      </div>
      <div className="max-w-[180px]"><ControlArticulo articulo={articulo} cantidad={cantidad} onCantidad={onCantidad} /></div>
    </li>
  );
}

/** Ancho real del elemento, para decidir 2 o 3 columnas sin desbordar. */
function useAncho<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [ancho, setAncho] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(([e]) => { if (e) setAncho(e.contentRect.width); });
    o.observe(el);
    setAncho(el.clientWidth);
    return () => o.disconnect();
  }, []);
  return [ref, ancho] as const;
}

/** Pantalla completa en móvil (< 700 px) o diálogo; sigue al ancho de la ventana. */
function useModoCatalogo() {
  const [modo, setModo] = useState(() => modoCatalogo(typeof window === "undefined" ? 0 : window.innerWidth));
  useEffect(() => {
    const actualizar = () => setModo(modoCatalogo(window.innerWidth));
    window.addEventListener("resize", actualizar);
    return () => window.removeEventListener("resize", actualizar);
  }, []);
  return modo;
}

/**
 * «Buscar en catálogo»: búsqueda, chips de categoría, rejilla o lista y la
 * bandeja «En el pedido». Trabaja sobre una copia de los renglones y entrega
 * el resultado con «Listo». Fijados no hay: no existe esa fuente de datos.
 */
export function CatalogoPedido({
  items, renglones: iniciales, dinero, avisos = [], onActualizar, onCancelar, onConfirmar, etiquetaConfirmar = "Listo", exigirUno = true, onRecargar,
}: {
  items: ReadonlyArray<ArticuloCatalogo>;
  renglones: ReadonlyArray<Renglon>;
  dinero: (centavos: number) => string;
  avisos?: ReadonlyArray<AvisoCambio>;
  onActualizar?: (aviso: AvisoCambio) => void;
  onCancelar: () => void;
  onConfirmar: (renglones: Renglon[]) => void;
  etiquetaConfirmar?: string;
  /** El pedido necesita al menos un artículo para confirmar. */
  exigirUno?: boolean;
  /** Recarga el catálogo (stock y precios); lanza si falla. Sin ella no hay botón. Los renglones elegidos aquí se conservan. */
  onRecargar?: () => Promise<void>;
}) {
  const id = useId();
  const [renglones, setRenglones] = useState<Renglon[]>(() => [...iniciales]);
  const [busqueda, setBusqueda] = useState("");
  const [categoria, setCategoria] = useState<string | null>(null);
  const [vista, setVista] = useState<"rejilla" | "lista">("rejilla");
  const [quitado, setQuitado] = useState<{ clave: string; nombre: string; itemId: string; cantidad: number } | null>(null);
  const [refRejilla, ancho] = useAncho<HTMLDivElement>();
  const modo = useModoCatalogo();

  const categorias = categoriasDe(items);
  const visibles = filtrarCatalogo(items, busqueda, categoria);
  const cantidadDe = (itemId: string) => renglones.find((r) => r.inventoryItemId === itemId)?.quantity ?? 0;
  const columnas = columnasRejilla(ancho);

  function cambiar(itemId: string, n: number) {
    const previo = cantidadDe(itemId);
    if (n <= 0 && previo > 0) {
      const nombre = items.find((a) => a.id === itemId)?.name ?? "artículo";
      setQuitado({ clave: `${itemId}:${Date.now()}`, nombre, itemId, cantidad: previo });
    }
    setRenglones((prev) => conCantidad(prev, itemId, n));
  }

  function deshacer() {
    if (!quitado) return;
    const { itemId, cantidad } = quitado;
    setQuitado(null);
    setRenglones((prev) => (prev.some((r) => r.inventoryItemId === itemId) ? prev : conCantidad(prev, itemId, cantidad)));
  }

  const vacioCatalogo = items.length === 0;

  return (
    <DialogoModal etiquetadoPor={`${id}-titulo`} onCerrar={onCancelar} cerrarConFondo={false}
      pantallaCompleta={modo === "pantalla"}
      className={cn("flex flex-col overflow-hidden p-0", modo === "pantalla" ? "h-full" : "h-[min(88dvh,700px)] max-w-4xl")}>
      <header className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b px-4 py-1">
        <h2 id={`${id}-titulo`} className="text-base font-bold">Buscar en catálogo</h2>
        <div className="flex min-w-0 items-center gap-1">
        {onRecargar && <BotonActualizarInventario onRecargar={onRecargar} />}
        <Tooltip texto="Cerrar catálogo">
          {(d) => (
            <button type="button" onClick={onCancelar} aria-label="Cerrar catálogo" aria-describedby={d}
              className="grid h-11 w-11 place-items-center rounded-full text-text-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </Tooltip>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col min-[700px]:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="shrink-0 space-y-2 border-b p-3">
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-3" />
                <Input type="search" className="h-11 rounded-full pl-9" placeholder="Buscar por nombre o SKU" aria-label="Buscar artículo"
                  value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
              </div>
              <div role="group" aria-label="Vista del catálogo" className="inline-flex shrink-0 gap-1">
                {([["rejilla", LayoutGrid, "Ver en rejilla"], ["lista", List, "Ver en lista"]] as const).map(([v, Icono, nombre]) => (
                  <Tooltip key={v} texto={nombre}>
                    {(d) => (
                      <button type="button" aria-pressed={vista === v} aria-label={nombre} aria-describedby={d} onClick={() => setVista(v)}
                        className={cn(AREA, "grid h-9 w-9 place-items-center rounded-full border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          vista === v ? "border-primary bg-brand-tint text-brand-ink" : "border-input bg-background text-text-2 hover:bg-accent")}>
                        <Icono className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </Tooltip>
                ))}
              </div>
            </div>
            {categorias.length > 0 && (
              <div role="group" aria-label="Categorías" className="-mx-3 flex min-w-0 flex-nowrap gap-2 overflow-x-auto px-3 pb-1">
                <ChipFiltro className="shrink-0" marcado={categoria === null} onClick={() => setCategoria(null)}>Todas</ChipFiltro>
                {categorias.map((c) => (
                  <ChipFiltro key={c.id} className="shrink-0" marcado={categoria === c.id} onClick={() => setCategoria(categoria === c.id ? null : c.id)}>
                    {c.nombre}
                  </ChipFiltro>
                ))}
              </div>
            )}
            {onActualizar && <AvisosCatalogo avisos={avisos} onActualizar={onActualizar} />}
          </div>

          <div ref={refRejilla} className="min-h-0 flex-1 overflow-y-auto p-3">
            {visibles.length === 0 ? (
              <div role="status" className="flex flex-col items-center gap-1 px-2 py-8 text-center text-sm text-text-2">
                {vacioCatalogo ? (
                  <>
                    <p>Agrega artículos desde Inventario.</p>
                    <EnlaceInventario texto="Ir a Inventario" />
                  </>
                ) : <p>No hay artículos que coincidan.</p>}
              </div>
            ) : (
              <ul aria-label="Artículos del catálogo" className={cn("grid gap-2", vista === "lista" && "grid-cols-1")}
                style={vista === "rejilla" ? { gridTemplateColumns: `repeat(${columnas}, minmax(0, 1fr))` } : undefined}>
                {visibles.map((a) => vista === "rejilla"
                  ? <Tarjeta key={a.id} articulo={a} cantidad={cantidadDe(a.id)} dinero={dinero} onCantidad={(n) => cambiar(a.id, n)} />
                  : <FilaLista key={a.id} articulo={a} cantidad={cantidadDe(a.id)} dinero={dinero} onCantidad={(n) => cambiar(a.id, n)} />)}
              </ul>
            )}
            {!vacioCatalogo && <div className="pt-2 text-center"><EnlaceInventario /></div>}
          </div>
        </div>

        <BandejaPedido renglones={renglones} catalogo={items} dinero={dinero}
          onCantidad={cambiar} onQuitar={(itemId) => cambiar(itemId, 0)}
          etiquetaListo={etiquetaConfirmar} listoDeshabilitado={exigirUno && renglones.length === 0}
          onListo={() => onConfirmar(renglones)} />
      </div>

      {quitado && (
        <AvisoDeshacer clave={quitado.clave} mensaje={`Quitado: ${quitado.nombre}`} ocupado={false}
          onDeshacer={deshacer} onCerrar={() => setQuitado(null)} />
      )}
    </DialogoModal>
  );
}
