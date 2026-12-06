"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, ChevronsUpDown, LayoutList, Table2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { agruparPorDia } from "@/lib/pedidos-fechas";
import { ariaSortDe, ordenarPor } from "@/lib/orden-listado";
import { useOrdenUrl } from "@/components/lista/use-orden-url";
import {
  guardarVistaPedidos,
  leerVistaPedidos,
  type PantallaConVista,
  type VistaPedidos,
} from "@/lib/pedidos-vista";

/**
 * 080 — Lista | Tabla de un listado (Pedidos, Inventario).
 *
 * - Conmutador compacto: 30 px visibles, área táctil de 44 px (`::after`),
 *   `aria-pressed` y foco visible. La preferencia se guarda por pantalla.
 * - Lista: el encabezado del día queda FUERA de las tarjetas y cada fila es
 *   una tarjeta-botón. Tabla: `scope="col"` y scroll horizontal.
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

export function VistaConmutable<T>({
  pantalla,
  items,
  claveDe,
  instantDe,
  columnas,
  fila,
  seleccionadoId,
  onAbrir,
  idColumna,
  barra,
  vacio,
  titulo,
}: {
  pantalla: PantallaConVista;
  items: readonly T[];
  claveDe: (item: T) => string;
  /** Instante (ISO) con el que se agrupa por día y se ordena. */
  instantDe: (item: T) => string;
  columnas: readonly ColumnaVista<T>[];
  /** Contenido de la tarjeta en la vista de lista. */
  fila: (item: T) => ReactNode;
  seleccionadoId: string | null;
  onAbrir: (id: string, disparador: HTMLElement) => void;
  /** Id de la columna cuyo contenido abre el detalle con un botón. */
  idColumna: string;
  /** Va entre el conmutador y el listado (la barra de búsqueda). */
  barra?: ReactNode;
  /** Se pinta cuando `items` está vacío (sin resultados o sin datos). */
  vacio: ReactNode;
  /** Nombre accesible del listado. */
  titulo: string;
}) {
  const [vista, setVista] = useState<VistaPedidos>("lista");
  // La preferencia llega del navegador tras montar: el servidor siempre pinta
  // la lista y no hay desajuste de hidratación.
  useEffect(() => { setVista(leerVistaPedidos(pantalla)); }, [pantalla]);

  function cambiar(siguiente: VistaPedidos) {
    setVista(siguiente);
    guardarVistaPedidos(siguiente, pantalla);
  }

  const ahora = new Date();
  const { orden, alternar } = useOrdenUrl(
    columnas.filter((c) => c.orden).map((c) => c.id)
  );
  const comparar = orden ? columnas.find((c) => c.id === orden.id)?.orden : undefined;
  const gruposBase = agruparPorDia(items, instantDe, ahora);
  // Sin orden elegido manda el de la pantalla (lo más reciente primero). Con
  // él, la lista se ordena dentro de cada día y la tabla, de punta a punta.
  const grupos =
    orden && comparar
      ? gruposBase.map((g) => ({ ...g, items: ordenarPor(g.items, comparar, orden.dir) }))
      : gruposBase;
  const ordenados =
    orden && comparar
      ? ordenarPor(items, comparar, orden.dir)
      : grupos.flatMap((g) => g.items);

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2.5">
        <p className="hidden items-center gap-1.5 text-xs text-text-3 sm:inline-flex">
          <kbd className="rounded border border-b-2 bg-background px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">/</kbd>
          para buscar
        </p>
        <div role="group" aria-label="Vista del listado" className="ml-auto inline-flex gap-0.5 rounded-lg border bg-secondary p-[3px]">
          {([
            ["lista", "Lista", LayoutList],
            ["tabla", "Tabla", Table2],
          ] as const).map(([opcion, etiqueta, Icono]) => (
            <button
              key={opcion}
              type="button"
              aria-pressed={vista === opcion}
              onClick={() => cambiar(opcion)}
              className={cn(
                "relative inline-flex h-[30px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[13px] font-bold leading-none transition-colors",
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
      {barra}
      {items.length === 0 ? (
        <div className="rounded-xl border bg-card">{vacio}</div>
      ) : vista === "tabla" ? (
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={titulo}>
            <table className="w-full min-w-[560px] text-left text-sm">
              <caption className="sr-only">
                {titulo}, {orden ? "ordenado por la columna elegida" : "del más reciente al más antiguo"}
              </caption>
              <thead className="border-b bg-subtle text-[11.5px] uppercase tracking-wide text-text-3">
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
                {ordenados.map((item) => {
                  const id = claveDe(item);
                  return (
                    <tr
                      key={id}
                      onClick={(e) => {
                        // La fila no es enfocable: el foco vuelve a su botón.
                        const boton = e.currentTarget.querySelector<HTMLElement>("[data-detalle-id]");
                        onAbrir(id, boton ?? e.currentTarget);
                      }}
                      className={cn(
                        "cursor-pointer border-b last:border-0 hover:bg-accent",
                        seleccionadoId === id && "bg-accent"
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
                          {c.id === idColumna ? (
                            <button
                              type="button"
                              data-detalle-id={id}
                              onClick={(e) => {
                                e.stopPropagation();
                                onAbrir(id, e.currentTarget);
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
        </div>
      ) : (
        <div>
          {grupos.map((grupo) => (
            <section key={grupo.clave || "sin-fecha"} aria-label={grupo.etiqueta} className="[&+&]:mt-[22px]">
              <div className="mx-0.5 mb-2 flex items-baseline justify-between gap-3">
                <h2 className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.09em] text-text-3">{grupo.etiqueta}</h2>
                <span className="font-mono text-[11.5px] font-semibold tabular-nums text-text-3">{grupo.items.length}</span>
              </div>
              <ul className="flex flex-col gap-2">
                {grupo.items.map((item) => {
                  const id = claveDe(item);
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        data-detalle-id={id}
                        onClick={(e) => onAbrir(id, e.currentTarget)}
                        className={cn(
                          "flex w-full flex-wrap items-center gap-x-3.5 gap-y-0.5 rounded-xl border bg-card px-3.5 py-3 text-left transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft",
                          seleccionadoId === id && "border-primary"
                        )}
                      >
                        {fila(item)}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
