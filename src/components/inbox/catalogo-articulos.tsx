"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Check, LayoutGrid, List, Package, Search, X } from "lucide-react";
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
import { MenuMasPanel } from "./menu-mas-panel";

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

/** Casilla de agregar/quitar: 18 px visibles, 44 táctiles. El nombre es «Agregar X»; `aria-pressed` dice si está en el pedido. */
function CasillaCatalogo({ articulo, enPedido, deshabilitada, onAlternar, sobreFoto, ref }: {
  articulo: ArticuloCatalogo; enPedido: boolean; deshabilitada: boolean; onAlternar: () => void;
  /** En la esquina de la foto: 22 px con fondo sólido que contrasta con la imagen y área táctil de 44. */
  sobreFoto?: boolean; ref?: React.Ref<HTMLButtonElement>;
}) {
  return (
    <button ref={ref} type="button" aria-pressed={enPedido} aria-label={`Agregar ${articulo.name}`} title="Agregar al pedido"
      disabled={deshabilitada} onClick={onAlternar}
      className={cn(
        "relative grid shrink-0 place-items-center border-[1.5px] before:absolute before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50",
        sobreFoto ? "h-[22px] w-[22px] rounded-md shadow-sm before:-inset-[13px]" : "h-[18px] w-[18px] rounded-[5px] before:-inset-[13px]",
        enPedido ? "border-primary bg-primary text-primary-foreground" : cn("border-border-strong bg-background text-transparent", !sobreFoto && "hover:bg-accent"),
      )}>
      {enPedido && <Check className="h-3 w-3" strokeWidth={3.2} aria-hidden />}
    </button>
  );
}

/** Chip ×N (abre el stepper en la fila) o, sin stock y fuera del pedido, el texto «Sin stock». Nunca se corta. */
function ChipCatalogo({ articulo, cantidad, abierta, onEditor }: {
  articulo: ArticuloCatalogo; cantidad: number; abierta: boolean; onEditor: () => void;
}) {
  if (cantidad <= 0) {
    return controlDeArticulo(articulo.stock, cantidad) === "sin_stock"
      ? <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-text-2">Sin stock</span>
      : null;
  }
  const uds = `${cantidad} ${articulo.unit}${cantidad === 1 ? "" : "s"}`;
  return (
    <button type="button" aria-expanded={abierta} aria-label={`Cambiar cantidad de ${articulo.name}: ${uds}`} title="Cambiar cantidad"
      onClick={onEditor}
      className={cn(
        "relative inline-flex h-[30px] min-w-[44px] shrink-0 items-center justify-center whitespace-nowrap rounded-full border px-2 text-xs font-bold tabular-nums before:absolute before:-inset-[7px] before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        abierta ? "border-ring bg-brand-tint text-brand-ink" : "border-border-strong bg-background hover:bg-accent",
      )}>
      ×{cantidad}
    </button>
  );
}

/** `SKU · unidad · Stock N`: el SKU se corta antes que nada. */
function MetaCatalogo({ articulo }: { articulo: ArticuloCatalogo }) {
  return (
    <p className="flex min-w-0 text-[11px] leading-tight text-text-3">
      <span className="min-w-0 truncate font-mono">{articulo.sku}</span>
      <span className="shrink-0 whitespace-pre"> · {articulo.unit} · Stock {articulo.stock}</span>
    </p>
  );
}

/** Stepper compacto del editor de la fila; al abrirse, el foco pasa a su campo (con la cantidad seleccionada). */
function EditorCantidad({ articulo, cantidad, onCantidad, className }: {
  articulo: ArticuloCatalogo; cantidad: number; onCantidad: (n: number) => void; className?: string;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => { raiz.current?.querySelector("input")?.focus(); }, []);
  return (
    <div ref={raiz} className={className}>
      <Stepper compacto valor={cantidad} min={0} max={Math.max(topeDeStock(articulo.stock), 1)}
        etiqueta={`Cantidad de ${articulo.name}`} onCambio={onCantidad} />
    </div>
  );
}

/**
 * 084 — Vista Tarjetas: una tarjeta por artículo (borde de 2 px que marca lo elegido), con la FOTO
 * arriba, casilla, nombre y `SKU · unidad · Stock`, chip ×N (stepper en la misma tarjeta) y precio.
 * El nombre se corta en una línea; el chip y el precio no, y si no caben juntos el precio baja.
 */
function TarjetaCatalogo({ articulo, cantidad, dinero, onCantidad }: {
  articulo: ArticuloCatalogo; cantidad: number; dinero: (c: number) => string; onCantidad: (n: number) => void;
}) {
  const control = controlDeArticulo(articulo.stock, cantidad);
  const enPedido = cantidad > 0;
  const raiz = useRef<HTMLLIElement>(null);
  const casilla = useRef<HTMLButtonElement>(null);
  const estabaEnPedido = useRef(enPedido);
  // Al quitar (con «−» hasta 0) el stepper desaparece: el foco vuelve a la casilla de la tarjeta, no se pierde.
  useEffect(() => {
    if (estabaEnPedido.current && !enPedido) {
      const activo = document.activeElement;
      if (!activo || activo === document.body || raiz.current?.contains(activo)) casilla.current?.focus();
    }
    estabaEnPedido.current = enPedido;
  }, [enPedido]);
  return (
    <li ref={raiz}
      // Tocar la tarjeta agrega 1 (quitar es con la casilla o con «−»; ya en el pedido, el toque no hace nada).
      onClick={(e) => { if (!enPedido && control !== "sin_stock" && !(e.target as HTMLElement).closest("button, input")) onCantidad(1); }}
      className={cn(
        "relative flex min-w-0 flex-col gap-1.5 rounded-[14px] border-2 p-2",
        enPedido ? "border-primary bg-brand-tint" : "cursor-pointer border-input bg-card",
        control === "sin_stock" && !enPedido && "cursor-default opacity-80",
      )}>
      <div className="max-h-[120px] overflow-hidden rounded-[12px]">
        <MiniaturaArticulo nombre={articulo.name} imagenUrl={articulo.imageUrl} icono={articulo.category?.icon}
          apariencia={articulo} tamano="lg" className="rounded-[12px] border" />
      </div>
      {/* Esquina superior derecha de la tarjeta, sobre la foto. */}
      <div className="absolute right-3.5 top-3.5 z-10">
        <CasillaCatalogo ref={casilla} sobreFoto articulo={articulo} enPedido={enPedido} deshabilitada={control === "sin_stock"}
          onAlternar={() => onCantidad(enPedido ? 0 : 1)} />
      </div>
      <div className="min-w-0">
        <p className="truncate text-[13px] font-semibold leading-tight" title={articulo.name}>
          {enPedido && <span className="sr-only">En el pedido: </span>}
          {articulo.name}
        </p>
        <MetaCatalogo articulo={articulo} />
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        {control === "sin_stock" && !enPedido && (
          <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-text-2">Sin stock</span>
        )}
        <span className="ml-auto shrink-0 whitespace-nowrap text-[13px] font-bold tabular-nums">{precioDe(articulo, dinero)}</span>
      </div>
      {enPedido && (
        <Stepper compacto className="w-full" valor={cantidad} min={0} max={Math.max(topeDeStock(articulo.stock), 1)}
          etiqueta={`Cantidad de ${articulo.name}`} onCambio={onCantidad} />
      )}
    </li>
  );
}

/**
 * 084 — Vista Lista: fila compacta, SIN foto y sin stepper grande: casilla (agrega o quita), nombre y
 * `SKU · unidad · Stock` debajo, chip ×N (abre el stepper en la fila) y precio. El nombre y el SKU
 * se cortan; el chip y el precio nunca. Si no cabe un nombre legible junto a ×N y precio, el
 * precio baja a su propia línea (la fila envuelve). Las filas viven en un solo contenedor con separadores.
 */
function FilaCatalogo({ articulo, cantidad, dinero, onCantidad, abierta, onEditor }: {
  articulo: ArticuloCatalogo; cantidad: number; dinero: (c: number) => string; onCantidad: (n: number) => void;
  abierta: boolean; onEditor: () => void;
}) {
  const control = controlDeArticulo(articulo.stock, cantidad);
  const enPedido = cantidad > 0;
  return (
    <li className={cn(enPedido && "bg-[color-mix(in_srgb,var(--accent-tint)_55%,var(--bg))]")}>
      <div className="flex min-h-[44px] flex-wrap items-center gap-x-2 gap-y-0.5 px-2.5 py-1.5">
        <CasillaCatalogo articulo={articulo} enPedido={enPedido} deshabilitada={control === "sin_stock"}
          onAlternar={() => onCantidad(enPedido ? 0 : 1)} />
        <div className="min-w-[11rem] flex-1 basis-[11rem]">
          <p className="truncate text-[13px] font-semibold leading-tight" title={articulo.name}>
            {enPedido && <span className="sr-only">En el pedido: </span>}
            {articulo.name}
          </p>
          <MetaCatalogo articulo={articulo} />
        </div>
        <ChipCatalogo articulo={articulo} cantidad={cantidad} abierta={abierta} onEditor={onEditor} />
        <span className="ml-auto shrink-0 whitespace-nowrap text-[13px] font-bold tabular-nums">{precioDe(articulo, dinero)}</span>
      </div>
      {abierta && enPedido && (
        <EditorCantidad articulo={articulo} cantidad={cantidad} onCantidad={onCantidad} className="flex justify-end pb-2 pr-2.5" />
      )}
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
                      <button type="button" aria-pressed={vista === v} aria-label={nombre} aria-describedby={d} onClick={() => setVista(v)}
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
                {visibles.map((a) => {
                  const props = {
                    articulo: a, cantidad: cantidadDe(a.id), dinero, abierta: editor === a.id,
                    onEditor: () => setEditor(editor === a.id ? null : a.id), onCantidad: (n: number) => cambiar(a.id, n),
                  };
                  return vista === "rejilla" ? <TarjetaCatalogo key={a.id} {...props} /> : <FilaCatalogo key={a.id} {...props} />;
                })}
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
