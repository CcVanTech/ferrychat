"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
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
import { CasillaSeleccion, CLASE_ESQUINA, SeleccionEnEsquina } from "@/components/ui/casilla";
import { useDiferido } from "@/components/ui/skeleton";
import { alClicCuerpo } from "@/components/lista/clic-cuerpo";
import { ConmutadorVista } from "@/components/lista/conmutador-vista";
import { agruparPorDia } from "@/lib/pedidos-fechas";
import { ariaSortDe, ordenarPor, type EstadoOrden } from "@/lib/orden-listado";
import { cortarPagina } from "@/lib/paginacion-local";
import { useOrdenUrl } from "@/components/lista/use-orden-url";
import { useZonaNegocio } from "@/components/zona-negocio";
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
 * - Conmutador: `ConmutadorVista`, una píldora de 38 px solo con iconos (grupo de radios, área
 *   táctil de 44 px). La preferencia se guarda por pantalla. No hay fila propia: va dentro de la barra
 *   (`barra({ conmutador })`); `/` enfoca el buscador sin pista visible.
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
  /** Primera carga sin datos: el contador se sustituye por un esqueleto (sin «0 de 0»). */
  sinDatos?: boolean;
  /** 102 — rango visible y total general para el pie compartido. */
  desde?: number;
  hasta?: number;
  totalGeneral?: number;
};

export function VistaConmutable<T>({
  pantalla,
  items,
  claveDe,
  instantDe,
  columnas,
  fila,
  claseFila,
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
  ordenControlado,
  onCambiarOrden,
  cargando = false,
  obsoleto = false,
  esqueletos,
}: {
  /**
   * Agrupa Lista y Tarjetas por día (con su encabezado). Con `false` va una sola
   * sección, sin encabezado, y el orden es el que traen `items` (la pantalla
   * lo decide); la Tabla sigue ordenando por clic en sus columnas.
   */
  agrupar?: boolean;
  /** Controles extra que la barra coloca junto al conmutador de vista (p. ej. el orden o un engranaje de opciones). */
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
   * visibles; tocar la fila sigue abriendo el detalle) y casilla arriba a la derecha de cada tarjeta, visible
   * mientras haya selección; ahí tocar la tarjeta selecciona y el detalle se abre desde su menú. Sin esto no
   * hay casillas.
   */
  seleccion?: {
    ids: ReadonlySet<string>;
    /** Nombre accesible de la casilla de una fila: «Seleccionar Cable». */
    etiqueta: (item: T) => string;
    onAlternar: (id: string) => void;
    onVarios: (ids: string[], marcar: boolean) => void;
  };
  /**
   * «⋮» por fila: columna final en la tabla y botón superpuesto (fuera del
   * botón de la fila) en Lista y Tarjetas; la pantalla reserva el hueco en su contenido.
   * En Tarjetas va en la esquina y se aparta mientras hay selección.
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
  /** Clases extra de la tarjeta de la vista de lista (p. ej. alto fijo de la fila de Pedidos). */
  claseFila?: string;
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
  /**
   * La barra de búsqueda, sobre el listado. Recibe el conmutador de vista (una sola instancia) y los `controles`
   * extra para colocarlos donde encajen en su fila; el listado no pinta una fila aparte para ellos.
   */
  barra?: (slots: { conmutador: ReactNode; controles: ReactNode }) => ReactNode;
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
  /** 102 — orden leído por la pantalla para consultarlo al servidor; sin esto se lee aquí de la URL. */
  ordenControlado?: EstadoOrden | null;
  onCambiarOrden?: (id: string) => void;
  /** Primera carga (sin datos todavía): pinta el esqueleto de la vista activa tras ~150 ms. */
  cargando?: boolean;
  /** Hay datos de una solicitud anterior y otra está en curso: se conservan atenuados y sin interacción. */
  obsoleto?: boolean;
  /** Esqueletos por vista, con la forma y el alto reales de la vista activa. */
  esqueletos?: { lista?: ReactNode; tabla?: ReactNode; tarjetas?: ReactNode };
}) {
  const zona = useZonaNegocio();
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
  // Antes de pintar: lo que la pantalla coloca según la vista (p. ej. el engranaje
  // de Inventario) no debe verse un instante en el sitio de la vista anterior.
  useLayoutEffect(() => { avisarVista.current?.(vista); }, [vista]);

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
  const ordenUrl = useOrdenUrl(
    columnas.filter((c) => c.orden).map((c) => c.id)
  );
  const orden = ordenControlado !== undefined ? ordenControlado : ordenUrl.orden;
  const alternar = onCambiarOrden ?? ordenUrl.alternar;
  const comparar = orden ? columnas.find((c) => c.id === orden.id)?.orden : undefined;
  // Sin orden elegido manda el de la pantalla (lo más reciente primero, o el
  // que traigan los items sin agrupar). Con él, la lista se ordena dentro de
  // cada día y la tabla, de punta a punta.
  const ordenados =
    orden && comparar
      ? ordenarPor(items, comparar, orden.dir)
      : agrupar
        ? agruparPorDia(items, instantDe, ahora, zona).flatMap((g) => g.items)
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
    ? agruparPorDia(filas, instantDe, ahora, zona).map((g) =>
        orden && comparar ? { ...g, items: ordenarPor(g.items, comparar, orden.dir) } : g
      )
    : [{ clave: "todos", etiqueta: titulo, items: servidor ? [...filas] : filas }];
  const interactivo = Boolean(onAbrir);
  const haySeleccion = (seleccion?.ids.size ?? 0) > 0;
  // El esqueleto espera ~150 ms para no destellar cuando la respuesta ya viene en camino.
  const esqueletoVisible = useDiferido(cargando && items.length === 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {barra && (
        <div className="shrink-0 bg-background pb-2.5">
          {barra({ conmutador: <ConmutadorVista opciones={opciones} valor={vista} onCambio={cambiar} />, controles })}
        </div>
      )}
      {/* Cuatro píxeles de pintura para el foco fuera de la tarjeta. El
          margen negativo mantiene alineados los elementos con la barra. */}
      <div
        aria-busy={obsoleto || undefined}
        inert={obsoleto || undefined}
        className={cn(
          "min-h-0 flex-1 overflow-auto",
          interactivo && vista !== "tabla" && items.length > 0 && "-mx-1 px-1 pt-1 scroll-p-1",
          obsoleto && "opacity-60 transition-opacity"
        )}
      >
        {cargando && items.length === 0 ? (
          esqueletoVisible ? (
            <div className="-mx-1 px-1 pt-1">
              {vista === "tabla" ? esqueletos?.tabla : vista === "tarjetas" ? esqueletos?.tarjetas : esqueletos?.lista}
            </div>
          ) : null
        ) : items.length === 0 ? (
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
                      data-clave={id}
                      data-interactiva={interactivo || undefined}
                      data-abierta={(interactivo && seleccionadoId === id) || undefined}
                      data-seleccionada={seleccion?.ids.has(id) || undefined}
                      aria-current={interactivo && seleccionadoId === id ? "true" : undefined}
                      onClick={interactivo ? (e) => {
                        // La fila no es enfocable: el foco vuelve a su botón.
                        const boton = e.currentTarget.querySelector<HTMLElement>("[data-detalle-id]");
                        onAbrir?.(id, boton ?? e.currentTarget);
                      } : undefined}
                      className={cn("fila-lista border-b last:border-0", interactivo && "cursor-pointer")}
                    >
                      {seleccion && (
                        <td className="w-10 px-2 py-1 align-middle" onClick={(e) => e.stopPropagation()}>
                          <label className="grid h-9 w-9 cursor-pointer place-items-center md:h-8 md:w-8">
                            <CasillaSeleccion
                              etiqueta={seleccion.etiqueta(item)}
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
                    const abierta = seleccionadoId === id || undefined;
                    const acciones = accionFila && (
                      // La esquina: casilla mientras hay selección, menú en reposo (y se aparta con el foco en la casilla).
                      <span className={cn(CLASE_ESQUINA, "z-[1] flex",
                        seleccion && "peer-has-[:focus-visible]:[&_[data-puntos]]:opacity-0",
                        haySeleccion && "invisible")}>
                        {accionFila(item, "tarjeta")}
                      </span>
                    );
                    if (seleccion) {
                      // Tocar la tarjeta selecciona; el teclado lo hace la casilla y el detalle se abre desde el menú.
                      return (
                        <li key={id} data-clave={id} className="min-w-0">
                          <div
                            data-seleccionada={seleccion.ids.has(id) || undefined}
                            data-abierta={abierta}
                            aria-current={abierta ? "true" : undefined}
                            onClick={(e) => alClicCuerpo(e, () => seleccion.onAlternar(id))}
                            className={cn(clases, "tarjeta-lista relative w-full cursor-pointer")}
                          >
                            <SeleccionEnEsquina
                              visible={haySeleccion}
                              etiqueta={seleccion.etiqueta(item)}
                              checked={seleccion.ids.has(id)}
                              onChange={() => seleccion.onAlternar(id)}
                            />
                            {acciones}
                            {tarjetas(item)}
                          </div>
                        </li>
                      );
                    }
                    return (
                      <li key={id} data-clave={id} className="relative min-w-0">
                        {acciones}
                        {interactivo ? (
                          <button
                            type="button"
                            data-detalle-id={id}
                            data-abierta={abierta}
                            aria-current={abierta ? "true" : undefined}
                            onClick={(e) => onAbrir?.(id, e.currentTarget)}
                            className={cn(clases, "tarjeta-lista w-full")}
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
                    const clases = cn(
                      "flex w-full flex-wrap items-center gap-x-3.5 gap-y-0.5 rounded-xl border bg-card px-3.5 py-3 text-left",
                      claseFila,
                    );
                    return (
                      <li key={id} className="relative">
                        {accionFila && <span className="absolute right-1.5 top-1/2 z-[1] -translate-y-1/2">{accionFila(item, "lista")}</span>}
                        {interactivo ? (
                          <button
                            type="button"
                            data-detalle-id={id}
                            data-seleccionada={seleccionadoId === id || undefined}
                            onClick={(e) => onAbrir?.(id, e.currentTarget)}
                            className={cn(clases, "tarjeta-lista", accionFila && "pr-12")}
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
        mostrando={servidor?.desde !== undefined && servidor?.hasta !== undefined
          ? { desde: servidor.desde, hasta: servidor.hasta }
          : undefined}
        totalGeneral={servidor?.totalGeneral}
        sinDatos={servidor?.sinDatos}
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
      <CasillaSeleccion
        etiqueta="Seleccionar todos"
        checked={todas}
        indeterminada={marcadas > 0 && !todas}
        onChange={() => onCambio(!todas)}
      />
    </label>
  );
}
