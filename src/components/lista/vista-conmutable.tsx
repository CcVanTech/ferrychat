"use client";

import { useEffect, useState, type ReactNode } from "react";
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
}: {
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
  const [vista, setVista] = useState<VistaPedidos>("lista");
  // La preferencia llega del navegador tras montar: el servidor siempre pinta
  // la lista y no hay desajuste de hidratación. Una pantalla sin tarjetas
  // ignora un «tarjetas» guardado y cae a la lista.
  useEffect(() => {
    setVista(vistaPermitida(leerVistaPedidos(pantalla), permiteTarjetas));
  }, [pantalla, permiteTarjetas]);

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
  const gruposBase = agruparPorDia(items, instantDe, ahora);
  // Sin orden elegido manda el de la pantalla (lo más reciente primero). Con
  // él, la lista se ordena dentro de cada día y la tabla, de punta a punta.
  const ordenados =
    orden && comparar
      ? ordenarPor(items, comparar, orden.dir)
      : gruposBase.flatMap((g) => g.items);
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

  const grupos = agruparPorDia(filas, instantDe, ahora).map((g) =>
    orden && comparar ? { ...g, items: ordenarPor(g.items, comparar, orden.dir) } : g
  );
  const interactivo = Boolean(onAbrir);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-background pb-2">
        <p className="hidden items-center gap-1.5 text-xs text-text-3 sm:inline-flex">
          <kbd className="rounded border border-b-2 bg-background px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">/</kbd>
          para buscar
        </p>
        <div role="group" aria-label="Vista del listado" className="ml-auto inline-flex gap-0.5 rounded-full border bg-secondary p-[3px]">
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
      {barra && <div className="shrink-0 bg-background pb-2.5 pt-2">{barra}</div>}
      <div className="min-h-0 flex-1 overflow-auto">
        {items.length === 0 ? (
          <div className="rounded-xl border bg-card">{vacio}</div>
        ) : vista === "tabla" ? (
          <div className="w-fit min-w-full rounded-xl border bg-card [&>table>thead>tr>th:first-child]:rounded-tl-[11px] [&>table>thead>tr>th:last-child]:rounded-tr-[11px]">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                {titulo}, {orden ? "ordenado por la columna elegida" : "del más reciente al más antiguo"}
              </caption>
              <thead className="sticky top-0 z-10 border-b bg-subtle text-[11.5px] uppercase tracking-wide text-text-3">
                <tr>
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
                        "border-b last:border-0",
                        interactivo && "cursor-pointer hover:bg-accent",
                        interactivo && seleccionadoId === id && "bg-accent"
                      )}
                    >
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
                <div className="mx-0.5 mb-2 flex items-baseline justify-between gap-3">
                  <h2 className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.09em] text-text-3">{grupo.etiqueta}</h2>
                  <span className="font-mono text-[11.5px] font-semibold tabular-nums text-text-3">{grupo.items.length}</span>
                </div>
                <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {grupo.items.map((item) => {
                    const id = claveDe(item);
                    const clases =
                      "flex h-full min-h-[150px] flex-col rounded-xl border bg-card p-3.5 text-left";
                    return (
                      <li key={id} className="min-w-0">
                        {interactivo ? (
                          <button
                            type="button"
                            data-detalle-id={id}
                            onClick={(e) => onAbrir?.(id, e.currentTarget)}
                            className={cn(
                              clases,
                              "w-full transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft",
                              seleccionadoId === id && "border-primary"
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
                <div className="mx-0.5 mb-2 flex items-baseline justify-between gap-3">
                  <h2 className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.09em] text-text-3">{grupo.etiqueta}</h2>
                  <span className="font-mono text-[11.5px] font-semibold tabular-nums text-text-3">{grupo.items.length}</span>
                </div>
                <ul className="flex flex-col gap-2">
                  {grupo.items.map((item) => {
                    const id = claveDe(item);
                    const clases =
                      "flex w-full flex-wrap items-center gap-x-3.5 gap-y-0.5 rounded-xl border bg-card px-3.5 py-3 text-left";
                    return (
                      <li key={id}>
                        {interactivo ? (
                          <button
                            type="button"
                            data-detalle-id={id}
                            onClick={(e) => onAbrir?.(id, e.currentTarget)}
                            className={cn(
                              clases,
                              "transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft",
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
