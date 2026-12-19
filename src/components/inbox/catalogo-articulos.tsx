"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { LayoutGrid, List, Package, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip } from "@/components/ui/tooltip";
import { ChipFiltro } from "@/components/ui/chip-filtro";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { AvisoDeshacer } from "@/components/ui/aviso-deshacer";
import {
  categoriasDe, columnasRejilla, conCantidad, controlDeArticulo, filtrarCatalogo, modoCatalogo, topeDeStock,
  type ArticuloCatalogo, type AvisoCambio, type Renglon,
} from "@/lib/pedidos-catalogo";
import {
  almacenLocal, guardarVistaCatalogo, leerVistaCatalogo, type VistaCatalogo,
} from "@/lib/pedidos-catalogo-vista";
import { BandejaPedido } from "./bandeja-pedido";
import { BotonActualizarInventario } from "./boton-actualizar-inventario";
import { MenuMasPanel } from "./menu-mas-panel";
import { FilaCatalogo, TarjetaCatalogo, type ArticuloVista } from "./catalogo-tarjeta";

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

const precioDe = (a: ArticuloCatalogo, dinero: (c: number) => string) =>
  a.priceMinor !== null && a.priceMinor !== undefined ? dinero(a.priceMinor) : "Sin precio";

/** Adapta un artículo del catálogo a lo que piden las piezas compartidas (`catalogo-tarjeta.tsx`). */
const vistaDe = (a: ArticuloCatalogo): ArticuloVista => ({
  nombre: a.name, sku: a.sku, unidad: a.unit, stock: a.stock, imagenUrl: a.imageUrl,
  iconoCategoria: a.category?.icon, icono: a.icon, imageFit: a.imageFit, imageBg: a.imageBg,
});

/**
 * Una pieza del catálogo: tarjeta (con foto, borde de 2 px) o fila de Lista. Aquí la casilla agrega/quita
 * (nombre «Agregar X»), tocar una tarjeta fuera del pedido agrega 1 y el stepper llega a 0 para quitar.
 */
function ArticuloDelCatalogo({ articulo, cantidad, dinero, onCantidad, abierta, onEditor, tarjeta }: {
  articulo: ArticuloCatalogo; cantidad: number; dinero: (c: number) => string; onCantidad: (n: number) => void;
  abierta: boolean; onEditor: () => void; tarjeta: boolean;
}) {
  const enPedido = cantidad > 0;
  const sinStock = controlDeArticulo(articulo.stock, cantidad) === "sin_stock";
  const comunes = {
    articulo: vistaDe(articulo), cantidad, sinStock,
    precio: <span className="whitespace-nowrap text-[13px] font-bold tabular-nums">{precioDe(articulo, dinero)}</span>,
    casilla: { etiqueta: `Agregar ${articulo.name}`, marcada: enPedido, onAlternar: () => onCantidad(enPedido ? 0 : 1) },
    cantidadProps: { min: 0, max: Math.max(topeDeStock(articulo.stock), 1), onCantidad },
    prefijoSr: enPedido ? "En el pedido: " : undefined,
  };
  return tarjeta
    ? <TarjetaCatalogo {...comunes} conStepper={enPedido} estiloMarcada="borde" onTocar={enPedido ? undefined : () => onCantidad(1)} />
    : <FilaCatalogo {...comunes} abierta={abierta} onEditor={onEditor} />;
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
  // 083 §G: abre en Lista y recuerda la vista elegida (clave propia, distinta de la del cajón).
  const [vista, setVista] = useState<VistaCatalogo>("lista");
  useEffect(() => { setVista(leerVistaCatalogo(almacenLocal())); }, []);
  const elegirVista = (v: VistaCatalogo) => {
    setVista(v);
    guardarVistaCatalogo(almacenLocal(), v);
  };
  const [quitado, setQuitado] = useState<{ clave: string; nombre: string; itemId: string; cantidad: number } | null>(null);
  const [editor, setEditor] = useState<string | null>(null);
  const [refRejilla, ancho] = useAncho<HTMLDivElement>();
  const modo = useModoCatalogo();

  const categorias = categoriasDe(items);
  const visibles = filtrarCatalogo(items, busqueda, categoria);
  const columnas = columnasRejilla(ancho);
  const cantidadDe = (itemId: string) => renglones.find((r) => r.inventoryItemId === itemId)?.quantity ?? 0;

  function cambiar(itemId: string, n: number) {
    const previo = cantidadDe(itemId);
    if (n <= 0 && previo > 0) {
      const nombre = items.find((a) => a.id === itemId)?.name ?? "artículo";
      setQuitado({ clave: `${itemId}:${Date.now()}`, nombre, itemId, cantidad: previo });
    }
    if (n <= 0) setEditor((e) => (e === itemId ? null : e));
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
        <MenuMasPanel alcance="catalogo" acciones={[{
          clave: "gestionar-inventario", etiqueta: "Gestionar inventario", href: "/inventory",
          icono: <Package className="h-4 w-4 text-text-3" />,
        }]} />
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
              <div role="group" aria-label="Vista del catálogo" className="inline-flex shrink-0 items-center gap-0.5 rounded-full border bg-background p-0.5">
                {([["rejilla", LayoutGrid, "Ver en rejilla"], ["lista", List, "Ver en lista"]] as const).map(([v, Icono, nombre]) => (
                  <Tooltip key={v} texto={nombre}>
                    {(d) => (
                      <button type="button" aria-pressed={vista === v} aria-label={nombre} aria-describedby={d} onClick={() => elegirVista(v)}
                        className={cn("relative grid h-8 w-8 place-items-center rounded-full before:absolute before:-inset-1.5 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          vista === v ? "bg-brand-tint text-brand-ink" : "text-text-3 hover:bg-accent")}>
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
              <ul aria-label="Artículos del catálogo"
                className={vista === "lista" ? "divide-y overflow-hidden rounded-xl border bg-card" : "grid gap-2"}
                style={vista === "rejilla" ? { gridTemplateColumns: `repeat(${columnas}, minmax(0, 1fr))` } : undefined}>
                {visibles.map((a) => (
                  <ArticuloDelCatalogo key={a.id} articulo={a} cantidad={cantidadDe(a.id)} dinero={dinero} tarjeta={vista === "rejilla"}
                    abierta={editor === a.id} onEditor={() => setEditor(editor === a.id ? null : a.id)}
                    onCantidad={(n) => cambiar(a.id, n)} />
                ))}
              </ul>
            )}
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
