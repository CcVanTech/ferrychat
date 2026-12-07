"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  LayoutGrid,
  LayoutList,
  Table2,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { agruparPorDia } from "@/lib/pedidos-fechas";
import { ariaSortDe, ordenarPor } from "@/lib/orden-listado";
import { cortarPagina } from "@/lib/paginacion-local";
import { useOrdenUrl } from "@/components/lista/use-orden-url";
import {
  PiePaginacion,
  type SustantivoPaginacion,
} from "@/components/lista/pie-paginacion";
import {
  guardarVistaPedidos,
  leerVistaPedidos,
  vistaPermitida,
  vistaPorDefecto,
  type PantallaConVista,
  type VistaPedidos,
} from "@/lib/pedidos-vista";

/**
 * 080 — Lista | Tabla de un listado (Pedidos, Inventario).
 *
 * Armazón de alto completo: el conmutador y la barra quedan fijos arriba, la
 * zona de datos tiene su propio scroll y el pie de paginación vive al fondo
 * del contenedor, siempre visible.
 *
 * - Conmutador en píldora: 30 px visibles, área táctil de 44 px (`::after`),
 *   `aria-pressed` y foco visible. La preferencia se guarda por pantalla.
 * - Lista: el encabezado del día queda FUERA de las tarjetas y cada fila es
 *   una tarjeta-botón. Tabla: `scope="col"` y encabezado pegajoso.
 * - Cada pantalla aporta items, instante de agrupación, columnas y fila.
 */

export type ColumnaVista<T> = {
  id: string;
  titulo: string;
  alinear?: "izquierda" | "derecha";
  celda: (item: T) => ReactNode;
  /**
   * Comparador ascendente de la columna. Sin él la columna no se ordena. Usa
   * `compararTexto`, `compararNumero` o `compararInstante` de `orden-listado`
   * (importes: el valor en unidades menores, no el texto formateado).
   */
  orden?: (a: T, b: T) => number;
};

/** Paginación resuelta en el servidor (fase 2 de Movimientos). */
export type PaginaServidor = {
  total: number;
  pagina: number;
  paginas: number;
  cargando: boolean;
  error: boolean;
  onIr: (pagina: number) => void;
  onReintentar: () => void;
};

export function VistaConmutable<T>({
  pantalla,
  items,
  claveDe,
  instantDe,
  columnas,
  fila,
  tarjetas,
  seleccionadoId,
  onAbrir,
  idColumna,
  barra,
  vacio,
  titulo,
  sustantivo,
  reinicio,
  servidor,
  controles,
  encabezadoAccion,
  onVista,
  seleccion,
  accionFila,
  agrupar = true,
}: {
  /**
   * Agrupa Lista y Tarjetas por día (con su encabezado). Con `false` va una sola
   * sección, sin encabezado, y el orden es el que traen `items` (la pantalla
   * lo decide); la Tabla sigue ordenando por clic en sus columnas.
   */
  agrupar?: boolean;
  /** Controles extra junto al conmutador de vista (p. ej. un engranaje de opciones). */
  controles?: ReactNode;
  /**
   * Contenido del encabezado de la columna «⋯» en la vista Tabla (p. ej. el
   * engranaje de opciones). El `th` conserva «Acciones» solo para lectores de pantalla.
   */
  encabezadoAccion?: ReactNode;
  /** Avisa la vista activa (la de la preferencia guardada incluida). */
  onVista?: (vista: VistaPedidos) => void;
  /**
   * Columna de casillas al inicio de la TABLA (con casilla maestra de las filas
   * visibles) y casilla arriba a la izquierda de cada tarjeta. Sin esto no hay casillas.
   */
  seleccion?: {
    ids: ReadonlySet<string>;
    /** Nombre accesible de la casilla de una fila: «Seleccionar Cable». */
    etiqueta: (item: T) => string;
    onAlternar: (id: string) => void;
    onVarios: (ids: string[], marcar: boolean) => void;
  };
  /**
   * «⋯» por fila: columna final en la tabla y botón superpuesto (fuera del
   * botón de la fila) en Lista y Tarjetas; la pantalla reserva el hueco en su contenido.
   */
  accionFila?: (item: T, variante: "tabla" | "lista" | "tarjeta") => ReactNode;
  pantalla: PantallaConVista;
  items: readonly T[];
  claveDe: (item: T) => string;
  /** Instante (ISO) con el que se agrupa por día y se ordena. */
  instantDe: (item: T) => string;
  columnas: readonly ColumnaVista<T>[];
  /** Contenido de la tarjeta en la vista de lista. */
  fila: (item: T) => ReactNode;
  /**
   * Contenido de una tarjeta de la vista «Tarjetas». Si falta, esa vista no
   * existe para esta pantalla (Pedidos y Movimientos se quedan con Lista/Tabla).
   */
  tarjetas?: (item: T) => ReactNode;
  /** Fila abierta en el cajón; sin esto, ningún listado se marca. */
  seleccionadoId?: string | null;
  /**
   * Abre el detalle de una fila. Sin esto el listado es de solo lectura: las
   * filas dejan de ser botones y pierden el cursor y el hover de acción.
   */
  onAbrir?: (id: string, disparador: HTMLElement) => void;
  /** Id de la columna cuyo contenido abre el detalle con un botón. */
  idColumna?: string;
  /** Va entre el conmutador y el listado (la barra de búsqueda). */
  barra?: ReactNode;
  /** Se pinta cuando `items` está vacío (sin resultados o sin datos). */
  vacio: ReactNode;
  /** Nombre accesible del listado. */
  titulo: string;
  /** Cómo se llaman las filas en el pie: «pedido/pedidos», «artículo/artículos». */
  sustantivo?: SustantivoPaginacion;
  /**
   * Cambia cuando cambia la búsqueda, el filtro o la fecha: la lista vuelve a
   * la página 1 sin que la pantalla tenga que avisar de otra forma.
   */
  reinicio?: string;
  /**
   * Con esto no se corta la página en el cliente: el total, la página y los
   * botones vienen de fuera. Sin él, el listado se pagina aquí de 20 en 20.
   */
  servidor?: PaginaServidor;
}) {
  const permiteTarjetas = Boolean(tarjetas);
  const [vista, setVista] = useState<VistaPedidos>(() =>
    vistaPermitida(vistaPorDefecto(pantalla), permiteTarjetas)
  );
  // La preferencia llega del navegador tras montar; sin ella manda la vista por
  // defecto de la pantalla (Inventario, tarjetas; el resto, la lista). Una
  // pantalla sin tarjetas ignora un «tarjetas» guardado y cae a la lista.
  useEffect(() => {
    setVista(vistaPermitida(leerVistaPedidos(pantalla), permiteTarjetas));
  }, [pantalla, permiteTarjetas]);

  const avisarVista = useRef(onVista);
  avisarVista.current = onVista;
  useEffect(() => { avisarVista.current?.(vista); }, [vista]);

  function cambiar(siguiente: VistaPedidos) {
    setVista(siguiente);
    guardarVistaPedidos(siguiente, pantalla);
  }

  const opciones: ReadonlyArray<readonly [VistaPedidos, string, LucideIcon]> = [
    ["lista", "Lista", LayoutList],
    ["tabla", "Tabla", Table2],
    ...(permiteTarjetas ? [["tarjetas", "Tarjetas", LayoutGrid] as const] : []),
  ];

  const [pagina, setPagina] = useState(1);
  // Filtrar, buscar o cambiar la fecha devuelve a la primera página.
  useEffect(() => { setPagina(1); }, [reinicio]);

  const ahora = new Date();
  const { orden, alternar } = useOrdenUrl(
    columnas.filter((c) => c.orden).map((c) => c.id)
  );
  const comparar = orden ? columnas.find((c) => c.id === orden.id)?.orden : undefined;
  // Sin orden elegido manda el de la pantalla (lo más reciente primero, o el
  // que traigan los items sin agrupar). Con él, la lista se ordena dentro de
  // cada día y la tabla, de punta a punta.
  const ordenados =
    orden && comparar
      ? ordenarPor(items, comparar, orden.dir)
      : agrupar
        ? agruparPorDia(items, instantDe, ahora).flatMap((g) => g.items)
        : [...items];
  const corte = cortarPagina(ordenados, pagina);
  const filas = servidor ? items : corte.items;
  const paginaVisible = servidor ? servidor.pagina : corte.pagina;
  const paginas = servidor ? servidor.paginas : corte.paginas;
  const totalFilas = servidor ? servidor.total : corte.total;

  // Si la lista se acorta (una fila menos, otro filtro) la página actual no
  // puede quedar fuera de rango.
  useEffect(() => {
    if (servidor) return;
    if (pagina > paginas) setPagina(paginas);
  }, [pagina, paginas, servidor]);

  const grupos = agrupar
    ? agruparPorDia(filas, instantDe, ahora).map((g) =>
        orden && comparar ? { ...g, items: ordenarPor(g.items, comparar, orden.dir) } : g
      )
    : [{ clave: "todos", etiqueta: titulo, items: servidor ? [...filas] : filas }];
  const interactivo = Boolean(onAbrir);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-background pb-2">
        <p className="hidden items-center gap-1.5 text-xs text-text-3 sm:inline-flex">
          <kbd className="rounded border border-b-2 bg-background px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">/</kbd>
          para buscar
        </p>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
        {controles}
        <div role="group" aria-label="Vista del listado" className="inline-flex gap-0.5 rounded-full border bg-secondary p-[3px]">
          {opciones.map(([opcion, etiqueta, Icono]) => (
            <button
              key={opcion}
              type="button"
              aria-pressed={vista === opcion}
              onClick={() => cambiar(opcion)}
              className={cn(
                "relative inline-flex h-9 items-center md:h-[30px] justify-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[13px] font-bold leading-none transition-colors motion-reduce:transition-none",
                "after:absolute after:-inset-x-px after:-inset-y-[7px] after:content-['']",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft",
                vista === opcion
                  ? "bg-background text-foreground shadow-sm"
                  : "text-text-3 hover:text-foreground"
              )}
            >
              <Icono className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {etiqueta}
            </button>
          ))}
        </div>
        </div>
      </div>
      {barra && <div className="shrink-0 bg-background pb-2.5 pt-2">{barra}</div>}
      <div className="min-h-0 flex-1 overflow-auto">
        {items.length === 0 ? (
          <div className="rounded-xl border bg-card">{vacio}</div>
        ) : vista === "tabla" ? (
          <div className="w-fit min-w-full rounded-xl border bg-card [&>table>thead>tr>th:first-child]:rounded-tl-[11px] [&>table>thead>tr>th:last-child]:rounded-tr-[11px]">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                {titulo}, {orden ? "ordenado por la columna elegida" : agrupar ? "del más reciente al más antiguo" : "en el orden elegido"}
              </caption>
              <thead className="sticky top-0 z-10 border-b bg-subtle text-[11.5px] uppercase tracking-wide text-text-3">
                <tr>
                  {seleccion && (
                    <th scope="col" className="w-10 px-2 py-1">
                      <CasillaMaestra
                        marcadas={filas.filter((i) => seleccion.ids.has(claveDe(i))).length}
                        total={filas.length}
                        onCambio={(marcar) => seleccion.onVarios(filas.map(claveDe), marcar)}
                      />
                    </th>
                  )}
                  {columnas.map((c) => (
                    <th
                      key={c.id}
                      scope="col"
                      aria-sort={c.orden ? ariaSortDe(orden, c.id) : undefined}
                      className={cn(
                        "whitespace-nowrap px-3.5 py-2.5 font-bold",
                        c.alinear === "derecha" && "text-right"
                      )}
                    >
                      {c.orden ? (
                        <button
                          type="button"
                          onClick={() => alternar(c.id)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-sm uppercase tracking-wide hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft",
                            c.alinear === "derecha" && "flex-row-reverse",
                            orden?.id === c.id && "text-foreground"
                          )}
                        >
                          {c.titulo}
                          {orden?.id === c.id ? (
                            orden.dir === "asc"
                              ? <ChevronUp className="h-3 w-3" aria-hidden />
                              : <ChevronDown className="h-3 w-3" aria-hidden />
                          ) : (
                            <ChevronsUpDown className="h-3 w-3 opacity-50" aria-hidden />
                          )}
                        </button>
                      ) : (
                        c.titulo
                      )}
                    </th>
                  ))}
                  {accionFila && (
                    <th scope="col" className={cn("sticky right-0 z-[2] w-12 border-l bg-subtle px-2", encabezadoAccion ? "py-1.5" : "py-2.5")}>
                      <span className="sr-only">Acciones</span>
                      {encabezadoAccion && <div className="flex justify-center">{encabezadoAccion}</div>}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filas.map((item) => {
                  const id = claveDe(item);
                  return (
                    <tr
                      key={id}
                      onClick={interactivo ? (e) => {
                        // La fila no es enfocable: el foco vuelve a su botón.
                        const boton = e.currentTarget.querySelector<HTMLElement>("[data-detalle-id]");
                        onAbrir?.(id, boton ?? e.currentTarget);
                      } : undefined}
                      className={cn(
                        "border-b bg-card last:border-0",
                        interactivo && "cursor-pointer hover:bg-accent",
                        interactivo && seleccionadoId === id && "bg-accent",
                        seleccion?.ids.has(id) && "bg-accent"
                      )}
                    >
                      {seleccion && (
                        <td className="w-10 px-2 py-1 align-middle" onClick={(e) => e.stopPropagation()}>
                          <label className="grid h-9 w-9 cursor-pointer place-items-center md:h-8 md:w-8">
                            <input
                              type="checkbox"
                              className="h-4 w-4 accent-primary"
                              aria-label={seleccion.etiqueta(item)}
                              checked={seleccion.ids.has(id)}
                              onChange={() => seleccion.onAlternar(id)}
                            />
                          </label>
                        </td>
                      )}
                      {columnas.map((c) => (
                        <td
                          key={c.id}
                          className={cn(
                            "px-3.5 py-2.5 align-middle",
                            c.alinear === "derecha" && "whitespace-nowrap text-right tabular-nums"
                          )}
                        >
                          {interactivo && c.id === idColumna ? (
                            <button
                              type="button"
                              data-detalle-id={id}
                              onClick={(e) => {
                                e.stopPropagation();
                                onAbrir?.(id, e.currentTarget);
                              }}
                              className="text-left font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft"
                            >
                              {c.celda(item)}
                            </button>
                          ) : (
                            c.celda(item)
                          )}
                        </td>
                      ))}
                      {accionFila && (
                        <td className="sticky right-0 z-[1] w-12 border-l bg-inherit px-2 py-1 text-right align-middle" onClick={(e) => e.stopPropagation()}>
                          {accionFila(item, "tabla")}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : vista === "tarjetas" && tarjetas ? (
          <div className="pb-1">
            {grupos.map((grupo) => (
              <section key={grupo.clave || "sin-fecha"} aria-label={grupo.etiqueta} className="[&+&]:mt-[22px]">
                {agrupar && (
                  <div className="mx-0.5 mb-2 flex items-baseline justify-between gap-3">
                    <h2 className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.09em] text-text-3">{grupo.etiqueta}</h2>
                    <span className="font-mono text-[11.5px] font-semibold tabular-nums text-text-3">{grupo.items.length}</span>
                  </div>
                )}
                <ul className="grid grid-cols-2 gap-3 min-[480px]:[grid-template-columns:repeat(auto-fill,minmax(208px,1fr))]">
                  {grupo.items.map((item) => {
                    const id = claveDe(item);
                    // Sin relleno: la pantalla pinta la vista previa a sangre y
                    // su propio relleno debajo.
                    const clases =
                      "flex h-full flex-col overflow-hidden rounded-xl border bg-card text-left";
                    return (
                      <li key={id} className="relative min-w-0">
                        {seleccion && (
                          <label className="absolute left-1.5 top-1.5 z-[1] grid h-9 w-9 cursor-pointer place-items-center rounded-md bg-card md:h-8 md:w-8">
                            <input
                              type="checkbox"
                              className="h-4 w-4 accent-primary"
                              aria-label={seleccion.etiqueta(item)}
                              checked={seleccion.ids.has(id)}
                              onChange={() => seleccion.onAlternar(id)}
                            />
                          </label>
                        )}
                        {accionFila && <span className="absolute right-1.5 top-1.5 z-[1]">{accionFila(item, "tarjeta")}</span>}
                        {interactivo ? (
                          <button
                            type="button"
                            data-detalle-id={id}
                            onClick={(e) => onAbrir?.(id, e.currentTarget)}
                            className={cn(
                              clases,
                              "w-full transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft",
                              (seleccionadoId === id || seleccion?.ids.has(id)) && "border-primary"
                            )}
                          >
                            {tarjetas(item)}
                          </button>
                        ) : (
                          <div className={cn(clases, "w-full")}>{tarjetas(item)}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <div className="pb-1">
            {grupos.map((grupo) => (
              <section key={grupo.clave || "sin-fecha"} aria-label={grupo.etiqueta} className="[&+&]:mt-[22px]">
                {agrupar && (
                  <div className="mx-0.5 mb-2 flex items-baseline justify-between gap-3">
                    <h2 className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.09em] text-text-3">{grupo.etiqueta}</h2>
                    <span className="font-mono text-[11.5px] font-semibold tabular-nums text-text-3">{grupo.items.length}</span>
                  </div>
                )}
                <ul className="flex flex-col gap-2">
                  {grupo.items.map((item) => {
                    const id = claveDe(item);
                    const clases =
                      "flex w-full flex-wrap items-center gap-x-3.5 gap-y-0.5 rounded-xl border bg-card px-3.5 py-3 text-left";
                    return (
                      <li key={id} className="relative">
                        {accionFila && <span className="absolute right-1.5 top-1/2 z-[1] -translate-y-1/2">{accionFila(item, "lista")}</span>}
                        {interactivo ? (
                          <button
                            type="button"
                            data-detalle-id={id}
                            onClick={(e) => onAbrir?.(id, e.currentTarget)}
                            className={cn(
                              clases,
                              "transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft",
                              accionFila && "pr-12",
                              seleccionadoId === id && "border-primary"
                            )}
                          >
                            {fila(item)}
                          </button>
                        ) : (
                          <div className={clases}>{fila(item)}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
      <PiePaginacion
        total={totalFilas}
        pagina={paginaVisible}
        paginas={paginas}
        cargando={servidor?.cargando ?? false}
        error={servidor?.error ?? false}
        onIr={servidor ? servidor.onIr : setPagina}
        onReintentar={servidor ? servidor.onReintentar : () => setPagina(1)}
        sustantivo={sustantivo}
        etiquetaNav={`Paginación de ${sustantivo?.plural ?? "elementos"}`}
        className="shrink-0 bg-background"
      />
    </div>
  );
}

/** Casilla del encabezado: marca o desmarca todas las filas visibles; indeterminada si hay algunas. */
function CasillaMaestra({
  marcadas,
  total,
  onCambio,
}: {
  marcadas: number;
  total: number;
  onCambio: (marcar: boolean) => void;
}) {
  const todas = total > 0 && marcadas === total;
  return (
    <label className="grid h-9 w-9 cursor-pointer place-items-center md:h-8 md:w-8">
      <input
        type="checkbox"
        className="h-4 w-4 accent-primary"
        aria-label="Seleccionar todos los visibles"
        checked={todas}
        ref={(el) => { if (el) el.indeterminate = marcadas > 0 && !todas; }}
        onChange={() => onCambio(!todas)}
      />
    </label>
  );
}
