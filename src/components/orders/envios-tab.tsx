"use client";

import { DEFAULT_CURRENCY } from "@/lib/money";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, LayoutGrid, Printer, Table2, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CasillaSeleccion, CLASE_ESQUINA, SeleccionEnEsquina } from "@/components/ui/casilla";
import { CLASE_RANURA_ESQUINA } from "@/components/ui/boton-puntos";
import { alClicCuerpo } from "@/components/lista/clic-cuerpo";
import { useEscapeSinFoco } from "@/components/lista/use-escape-sin-foco";
import { AnuncioDeSeleccion, BarraDeLote, CasillaMaestra, alEscape } from "@/components/lista/barra-de-lote";
import { CampoFecha } from "@/components/ui/campo-fecha";
import { EmptyState } from "@/components/ui/empty-state";
import { InsigniaConteo } from "@/components/ui/insignia-conteo";
import { useDiferido } from "@/components/ui/skeleton";
import { EsqueletoEnvios, EsqueletoTablaEnvios } from "@/components/lista/esqueletos";
import { ConmutadorVista, type OpcionDeVista } from "@/components/lista/conmutador-vista";
import { PiePaginacion } from "@/components/lista/pie-paginacion";
import { cn } from "@/lib/utils";
import { estadoMaestra, alPulsarMaestra, type EstadoMaestra } from "@/lib/seleccion-listado";
import { formatMoneyCents } from "@/lib/money";
import {
  agruparPorDia, almacenDeSesion, consumirSeleccionEnvios, diaDeDespacho,
  etiquetaDeImpresion, fechaCortaDeDespacho, guardarSeleccionEnvios, tituloDeDia, type EstadoDeEnvio,
} from "@/lib/envios";
import {
  ENVIOS_TABLA_POR_PAGINA, ENVIOS_TARJETAS_POR_PAGINA,
} from "@/lib/pedidos-paginacion";
import { esFechaValida } from "@/lib/pedidos-entrega";
import { folioPedido } from "@/lib/pedidos-ui";
import { guardarVistaPedidos, leerVistaPedidos } from "@/lib/pedidos-vista";
import { BarraPedidos } from "./barra-pedidos";
import { ChipsDeEnvio, MenuAcciones, direccionDeEnvio, saldoDeEnvio, type Envio } from "./envio-partes";
import { useListaPaginada } from "./use-lista-paginada";

/**
 * 092 — Pestaña «Envíos» de Pedidos: pedidos a domicilio en Confirmado o
 * Preparando, por día de despacho. Buscador (folio, cliente, dirección) y «Con saldo» sobre lo ya cargado,
 * vista Tarjetas | Tabla (se recuerda por navegador), cambio del día y del estado de envío (uno o varios) desde
 * «Más acciones» —sin tocar el estado del pedido— y la impresión de etiquetas.
 *
 * Sin importes de cobro más allá del saldo informativo de siempre; el de la etiqueta lo decide `/api/orders/labels` (128).
 */

type VistaDeEnvios = "tarjetas" | "tabla";
const OPCIONES_DE_VISTA: ReadonlyArray<OpcionDeVista<VistaDeEnvios>> = [
  ["tarjetas", "Tarjetas", LayoutGrid],
  ["tabla", "Tabla", Table2],
];

export function EnviosTab({ onAbrir, version, soloLogistica = false }: {
  /** Abre el cajón de detalle; `pestana` elige dónde entra. */
  onAbrir?: (id: string, origen?: HTMLElement | null, pestana?: "pedido" | "entrega") => void;
  soloLogistica?: boolean;
  /** Cambia cuando algo del pedido cambió fuera de esta pestaña (el detalle): vuelve a leer. */
  version: number;
}) {
  const router = useRouter();
  const idExtras = useId();
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [seleccion, setSeleccion] = useState<ReadonlySet<string>>(new Set());
  const [diaEnBloque, setDiaEnBloque] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [masAbierto, setMasAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [conSaldo, setConSaldo] = useState(false);
  const [vista, setVista] = useState<VistaDeEnvios>("tarjetas");
  const enVuelo = useRef(false);
  const versionVista = useRef(version);
  /** La selección pendiente (regreso desde etiquetas) se restaura una sola vez. */
  const pendienteLeida = useRef(false);
  const lista = useRef<HTMLDivElement>(null);
  const barra = useRef<HTMLDivElement>(null);
  const accionera = useRef<HTMLDivElement>(null);
  const extras = useRef<HTMLDivElement>(null);
  const seleccionAnterior = useRef(0);

  // La vista elegida es una preferencia del navegador (llega tras montar, como en Pedidos).
  useEffect(() => { setVista(leerVistaPedidos("envios") === "tabla" ? "tabla" : "tarjetas"); }, []);
  function cambiarVista(siguiente: VistaDeEnvios) {
    setVista(siguiente);
    guardarVistaPedidos(siguiente, "envios");
  }

  // 102 — Buscador, «Con saldo», grupos por día, totales y página se resuelven en el servidor.
  const consulta = useMemo(() => {
    const params = new URLSearchParams();
    if (conSaldo && !soloLogistica) params.set("conSaldo", "true");
    if (texto.trim()) params.set("q", texto.trim());
    return params.toString();
  }, [conSaldo, soloLogistica, texto]);
  const limite = vista === "tabla" ? ENVIOS_TABLA_POR_PAGINA : ENVIOS_TARJETAS_POR_PAGINA;
  const {
    datos: paginaEnvios, cargando, error: errorCarga, obsoleto, irA, recargar,
  } = useListaPaginada<Envio>({
    url: "/api/orders/shipments",
    consulta,
    limite,
    onReferenciaVencida: () => setAviso("La consulta se actualizó. Vuelve a la página 1."),
  });
  const envios = paginaEnvios?.orders ?? [];
  const visibles = envios;
  const cargado = paginaEnvios !== null;
  const totalFiltrado = paginaEnvios?.total ?? 0;
  const totalGeneral = paginaEnvios?.totalGeneral ?? 0;
  useEffect(() => {
    if (versionVista.current === version) return;
    versionVista.current = version;
    recargar();
  }, [version, recargar]);

  // La selección se conserva al cambiar de vista mientras sus filas sigan en la página;
  // lo que ya no es un envío (se entregó, se filtró, cambió de página…) sale de la selección.
  useEffect(() => {
    if (!paginaEnvios) return;
    const vivos = new Set(paginaEnvios.orders.map((e) => e.id));
    const restaurados = pendienteLeida.current ? [] : consumirSeleccionEnvios(almacenDeSesion());
    pendienteLeida.current = true;
    setSeleccion((prev) => {
      const base = new Set([...prev, ...restaurados]);
      const sig = new Set([...base].filter((id) => vivos.has(id)));
      return sig.size === prev.size && [...sig].every((id) => prev.has(id)) ? prev : sig;
    });
  }, [paginaEnvios]);

  const grupos = useMemo(() => agruparPorDia(visibles), [visibles]);
  const ahora = new Date();
  const ids = visibles.map((e) => e.id);
  const n = seleccion.size;
  const hayFiltros = Boolean(texto) || conSaldo;

  // Al quedarse sin selección, «Más acciones» se cierra y la barra de lote cede su sitio a la de herramientas. Si el foco
  // estaba en los controles de la barra de lote (o se perdió al desaparecer) vuelve al BUSCADOR, que ocupa su lugar y
  // conserva su texto; si estaba en una casilla de la lista (p. ej. al quitar la última con el ratón) se queda donde está.
  useEffect(() => {
    const antes = seleccionAnterior.current;
    seleccionAnterior.current = n;
    if (n !== 0) return;
    setMasAbierto(false);
    if (antes === 0) return;
    const activo = document.activeElement as HTMLElement | null;
    if (!activo || activo === document.body || extras.current?.contains(activo)) {
      barra.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus({ preventScroll: true });
    }
  }, [n]);

  const cancelarSeleccion = () => setSeleccion(new Set());
  const raiz = useRef<HTMLDivElement>(null);
  // Con «Más acciones» abierto, el primer Escape solo lo cierra.
  useEscapeSinFoco(n > 0, () => { if (masAbierto) setMasAbierto(false); else cancelarSeleccion(); }, raiz);
  function alMaestra(accion: ReturnType<typeof alPulsarMaestra>) {
    setSeleccion(accion === "quitar" ? new Set() : new Set(ids));
  }
  const estadoLote = estadoMaestra(n, ids.length);

  function alternar(id: string) {
    setSeleccion((prev) => {
      const sig = new Set(prev);
      if (!sig.delete(id)) sig.add(id);
      return sig;
    });
  }

  async function cambiar(orderIds: string[], cambio: { shipDate?: string | null; shipmentState?: EstadoDeEnvio }, exito: string) {
    if (enVuelo.current || orderIds.length === 0) return;
    enVuelo.current = true;
    setOcupado(true);
    setAviso(""); setError("");
    try {
      const r = await fetch("/api/orders/shipments", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderIds, ...cambio }),
      });
      if (!r.ok) {
        const data = await r.json().catch(() => null) as { error?: { message?: string } } | null;
        setError(data?.error?.message ?? "No se pudo guardar el cambio.");
        recargar();
        return;
      }
      setAviso(exito);
      recargar();
    } catch {
      setError("No se pudo guardar el cambio. Vuelve a intentar.");
    } finally {
      enVuelo.current = false;
      setOcupado(false);
    }
  }

  const elegidos = [...seleccion];
  const plural = (cantidad: number) => `${cantidad} ${cantidad === 1 ? "pedido" : "pedidos"}`;
  // El origen viaja validado por allowlist; los ids ya viajaban aquí antes.
  const hrefEtiquetas = `/imprimir/etiquetas?ids=${encodeURIComponent(elegidos.join(","))}&volver=envios`;

  function irAImprimir() {
    if (n === 0) return;
    guardarSeleccionEnvios(elegidos, almacenDeSesion());
    router.push(hrefEtiquetas);
  }
  const marcarEnCamino = (id: string, estado: EstadoDeEnvio) => void cambiar([id], { shipmentState: estado },
    estado === "en_camino" ? "Pedido marcado En camino." : "Pedido vuelto a Por enviar.");

  // El esqueleto espera ~150 ms para no destellar cuando la respuesta ya viene en camino.
  const esqueletoVisible = useDiferido(!cargado && !error && !errorCarga);
  if (!cargado && !error && !errorCarga) {
    return (
      <div className="envios-raiz flex min-h-0 min-w-0 flex-1 flex-col px-4 pb-4 pt-4 sm:px-6 sm:pt-6">
        {esqueletoVisible && (vista === "tabla"
          ? <EsqueletoTablaEnvios texto="Cargando envíos…" />
          : <EsqueletoEnvios texto="Cargando envíos…" />)}
      </div>
    );
  }

  // La raíz es la ÚNICA medida de la pestaña (`.envios-raiz`, container query): conmutador, tabla y tarjetas se deciden con ella.
  return (
    <div ref={raiz} className="envios-raiz flex min-h-0 min-w-0 flex-1 flex-col">
      {/* La barra tiene su propio espacio (fuera del desplazamiento): al desplazar la lista nunca cubre el foco.
          Con ≥ 1 seleccionado la barra de lote SUSTITUYE a la de herramientas en su mismo sitio y alto (ranura `reemplazo`):
          con 0 no hay hueco reservado y al seleccionar nada se desplaza. */}
      <div className="max-h-[60%] shrink-0 overflow-y-auto px-4 pb-2 pt-4 sm:px-6 sm:pt-6">
        <AnuncioDeSeleccion seleccionados={n} />
        {totalGeneral > 0 && (
          <div ref={barra} onKeyDown={(ev) => {
            // Con «Más acciones» abierto, el primer Escape solo lo cierra; el siguiente cancela la selección.
            if (ev.key === "Escape" && !ev.defaultPrevented && masAbierto && n > 0) {
              ev.preventDefault();
              setMasAbierto(false);
              accionera.current?.querySelector<HTMLButtonElement>("button[aria-controls]")?.focus({ preventScroll: true });
              return;
            }
            alEscape(ev, n, cancelarSeleccion);
          }}>
            <BarraPedidos
              texto={texto} onTexto={setTexto} placeholder="Buscar por folio, cliente o dirección" buscadorLibre
              conSaldo={conSaldo} onConSaldo={soloLogistica ? undefined : () => setConSaldo((v) => !v)}
              visibles={totalFiltrado} total={totalGeneral}
              sinDatos={paginaEnvios === null && !errorCarga}
              hayFiltros={hayFiltros} onLimpiar={() => { setTexto(""); setConSaldo(false); }}
              conmutador={<ConmutadorVista etiqueta="Vista de envíos" opciones={OPCIONES_DE_VISTA} valor={vista} onCambio={cambiarVista} />}
              claseConmutador="envios-conmutador"
              reemplazo={n > 0 ? (
            <BarraDeLote seleccionados={n} visibles={ids.length} hayFiltros={hayFiltros}
              onMaestra={alMaestra} onSeleccionarTodos={() => setSeleccion(new Set(ids))} onCancelar={cancelarSeleccion}>
              <div ref={accionera} className="flex items-center gap-3">
                <Button type="button" size="sm" aria-label={etiquetaDeImpresion(n)} onClick={irAImprimir}
                  className="h-11 gap-2 rounded-full px-3 text-[14.7px] font-bold">
                  <Printer className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden />
                  <span className="bll-texto">Imprimir</span>
                  <span className="grid justify-items-center">
                    <InsigniaConteo cantidad={n} />
                  </span>
                </Button>
                <Button type="button" size="sm" variant="outline" aria-label="Más acciones"
                  aria-expanded={masAbierto} aria-controls={idExtras}
                  onClick={() => setMasAbierto((abierto) => !abierto)}
                  className={cn("h-11 min-w-11 gap-1.5 rounded-full px-3 text-[14.7px] font-bold",
                    masAbierto && "border-primary text-brand-ink")}>
                  <span className="bll-texto">Más<span className="bll-extra"> acciones</span></span>
                  <ChevronDown className={cn("h-4 w-4 transition-transform", masAbierto && "rotate-180")} aria-hidden />
                </Button>
              </div>
            </BarraDeLote>
              ) : undefined}
            />
            {masAbierto && n > 0 && (
              <div ref={extras} id={idExtras}
                onKeyDown={(ev) => {
                  if (ev.key !== "Escape" || ev.defaultPrevented) return;
                  ev.preventDefault();
                  ev.stopPropagation();
                  setMasAbierto(false);
                  accionera.current?.querySelector<HTMLButtonElement>("button[aria-controls]")?.focus({ preventScroll: true });
                }}
                className="mt-3 space-y-2 border-t pb-2 pt-2">
                <p className="text-xs text-text-2">Los cambios solo afectan al envío de los pedidos elegidos.</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" className="min-h-11" disabled={ocupado}
                    onClick={() => void cambiar(elegidos, { shipmentState: "en_camino" }, `${plural(n)} marcado${n === 1 ? "" : "s"} En camino.`)}>
                    <Truck className="h-4 w-4" aria-hidden /> Marcar En camino
                  </Button>
                  <Button size="sm" variant="outline" className="min-h-11" disabled={ocupado}
                    onClick={() => void cambiar(elegidos, { shipmentState: "pendiente" }, `${plural(n)} vuelto${n === 1 ? "" : "s"} a Por enviar.`)}>
                    Volver a Por enviar
                  </Button>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-xs font-semibold text-text-2">
                    Día de despacho
                    <CampoFecha aria-label="Día de despacho de los pedidos elegidos" className="w-auto max-w-full" value={diaEnBloque} disabled={ocupado} onChange={setDiaEnBloque} />
                  </label>
                  <Button size="sm" variant="outline" className="min-h-11" disabled={ocupado || !esFechaValida(diaEnBloque)}
                    onClick={() => void cambiar(elegidos, { shipDate: diaEnBloque }, `Día de despacho cambiado en ${plural(n)}.`)}>
                    Aplicar día
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      {/* `gap` (no `space-y`): el hueco solo cuenta lo que se ve; una vista oculta por el ancho no deja margen fantasma. */}
      <div ref={lista} onKeyDown={(ev) => alEscape(ev, n, cancelarSeleccion)} aria-busy={obsoleto || undefined} inert={obsoleto || undefined}
        className={cn("envios-lista flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto scroll-py-2 px-4 pb-4 pt-2 sm:px-6 sm:pb-6",
          obsoleto && "opacity-60 transition-opacity")}>
        {aviso && <p role="status" className="text-sm text-success-text">{aviso}</p>}
        {(error || errorCarga) && <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-sm text-danger-text">
          {error || "No se pudieron cargar los envíos."}
        </p>}
        {cargado && totalGeneral === 0 && (
          <EmptyState icon={Truck} title="No hay envíos por despachar"
            description="Aquí aparecen los pedidos a domicilio que estén confirmados o en preparación." />
        )}
        {cargado && totalGeneral > 0 && totalFiltrado === 0 && (
          <EmptyState icon={Truck} title="Ningún envío coincide"
            description={soloLogistica ? "Cambia la búsqueda." : "Cambia la búsqueda o quita «Con saldo»."}
            action={<Button size="sm" variant="outline" onClick={() => { setTexto(""); setConSaldo(false); }}>Limpiar filtros</Button>} />
        )}
        {/* Las tarjetas están siempre: con la preferencia «tabla» cede su sitio a la tabla desde 760 px (`.envios-cedida`),
            y por debajo de 760 px son la única vista. */}
        {grupos.map((grupo) => {
          const titulo = tituloDeDia(grupo.dia, ahora);
          const idTitulo = `envios-dia-${grupo.dia ?? "sin-fecha"}`;
          return (
            <section key={grupo.dia ?? "sin-fecha"} aria-labelledby={idTitulo} className={cn("space-y-1.5", vista === "tabla" && "envios-cedida")}>
              <h2 id={idTitulo} className="flex items-baseline gap-2 text-sm font-semibold text-foreground">
                <span className="first-letter:uppercase">{titulo}</span>
                <span className="text-xs font-medium text-text-3">{plural(grupo.pedidos.length)}</span>
              </h2>
              <ul className="envios-grupo">
                {grupo.pedidos.map((e) => (
                  <FilaDeEnvio key={e.id} envio={e} elegido={seleccion.has(e.id)} seleccionando={n > 0} ocupado={ocupado}
                    soloLogistica={soloLogistica}
                    onElegir={() => alternar(e.id)} onAbrir={onAbrir} onCambiarEnvio={marcarEnCamino} />
                ))}
              </ul>
            </section>
          );
        })}
        {vista === "tabla" && visibles.length > 0 && (
          <TablaDeEnvios envios={grupos.flatMap((g) => g.pedidos)} seleccion={seleccion} ocupado={ocupado}
            estadoMaestra={estadoLote} onMaestra={() => alMaestra(alPulsarMaestra(estadoLote))} onElegir={alternar} onAbrir={onAbrir} onCambiarEnvio={marcarEnCamino} soloLogistica={soloLogistica} />
        )}
      </div>
      <PiePaginacion
        total={totalFiltrado}
        pagina={paginaEnvios?.pagina ?? 1}
        paginas={paginaEnvios?.paginas ?? 1}
        cargando={cargando}
        error={errorCarga}
        onIr={irA}
        onReintentar={recargar}
        sustantivo={{ singular: "pedido", plural: "pedidos" }}
        etiquetaNav="Paginación de envíos"
        mostrando={paginaEnvios ? { desde: paginaEnvios.desde, hasta: paginaEnvios.hasta } : undefined}
        totalGeneral={paginaEnvios?.totalGeneral}
        sinDatos={paginaEnvios === null && !errorCarga}
        className="shrink-0"
      />
    </div>
  );
}

type AccionesDeEnvio = {
  ocupado: boolean;
  onAbrir?: (id: string, origen?: HTMLElement | null, pestana?: "pedido" | "entrega") => void;
  onCambiarEnvio: (id: string, estado: EstadoDeEnvio) => void;
};

/** Líneas fijas de artículos que se ven en la tarjeta logística (el resto se resume en «+N más»). */
const LINEAS_DE_ARTICULOS = 2;

function FilaDeEnvio({ envio: e, elegido, seleccionando, ocupado, soloLogistica, onElegir, onAbrir, onCambiarEnvio }: AccionesDeEnvio & {
  envio: Envio; elegido: boolean; seleccionando: boolean; soloLogistica: boolean; onElegir: () => void;
}) {
  const folio = folioPedido(e.id);
  const saldo = saldoDeEnvio(e);
  const direccion = direccionDeEnvio(e);
  const monto = !soloLogistica && saldo !== null && e.currency ? formatMoneyCents(saldo, e.currency) : null;
  const articulos = soloLogistica ? (e.articulos ?? []) : [];
  const sobranArticulos = articulos.length > LINEAS_DE_ARTICULOS;
  const articulosVisibles = articulos.slice(0, sobranArticulos ? LINEAS_DE_ARTICULOS - 1 : LINEAS_DE_ARTICULOS);
  const restantes = sobranArticulos ? articulos.length - articulosVisibles.length : 0;
  const textoDeArticulo = (a: NonNullable<Envio["articulos"]>[number]) => `${a.quantity} ${a.unit} · ${a.name}`;
  return (
    // Mismo contrato de estados que las demás tarjetas de lista (`.tarjeta-lista`, globals.css): reposo, hover, selección y foco.
    // Sin `title` nativo en la tarjeta: un tooltip del navegador taparía la barra de selección.
    <li onClick={(ev) => alClicCuerpo(ev, onElegir)} data-envio={e.id} data-seleccionada={elegido || undefined}
      className="tarjeta-lista tarjeta-envio relative flex min-w-0 cursor-pointer flex-col rounded-2xl border bg-card">

      <div className="flex min-w-0 flex-1 flex-col gap-1 px-3 pb-2 pt-0.5">
        {/* El hueco de la esquina (casilla o «⋮») está siempre reservado: el nombre no pasa por debajo.
            Nombre en una línea con puntos suspensivos; folio siempre visible. */}
        <div className="flex min-h-[var(--area-seleccion)] min-w-0 items-center gap-2 pr-[calc(var(--area-seleccion)-8px)]">
          <span className="min-w-0 flex-1 truncate text-[15px] font-bold leading-[22px] text-foreground">
            {e.contactName}
          </span>
          <span className="shrink-0 whitespace-nowrap font-mono text-xs font-semibold leading-[18px] text-text-2">
            <span className="sr-only">Folio </span>{folio}
          </span>
        </div>
        <SeleccionEnEsquina visible={seleccionando} checked={elegido} etiqueta={`Seleccionar ${folio}`} onChange={onElegir} />
        <div className={cn(CLASE_ESQUINA, CLASE_RANURA_ESQUINA, "peer-has-[:focus-visible]:opacity-0", seleccionando && "invisible")}>
          <MenuAcciones envio={e} folio={folio} ocupado={ocupado} onAbrir={onAbrir} onCambiarEnvio={onCambiarEnvio} />
        </div>
        {/* Zona de chips de dos líneas en TODAS las tarjetas: si en el ancho mínimo envuelven, nada se mueve. */}
        <ChipsDeEnvio envio={e} soloLogistica={soloLogistica} className="envios-chips" />
        {soloLogistica && (
          <div className="flex min-h-[32px] min-w-0 flex-col text-xs leading-4 text-text-2">
            {articulos.length > 0 && (
              <>
                <span aria-hidden className="flex min-w-0 flex-col">
                  {articulosVisibles.map((a, i) => <span key={i} className="truncate">{textoDeArticulo(a)}</span>)}
                  {restantes > 0 && <span className="truncate font-semibold">+{restantes} más</span>}
                </span>
                {/* La lista completa sigue disponible para lectores de pantalla y en el detalle. */}
                <span className="sr-only">Artículos: {articulos.map(textoDeArticulo).join("; ")}</span>
              </>
            )}
          </div>
        )}
        {/* Dirección en dos líneas con el sitio reservado; saldo abajo a la derecha, también reservado aunque no haya. */}
        <div className="flex min-h-[36px] items-end gap-3">
          {direccion
            ? <span className="line-clamp-2 min-h-[36px] min-w-0 flex-1 text-[12.8px] leading-[18px] text-text-2 [overflow-wrap:anywhere]">{direccion}</span>
            : <span className="min-h-[36px] min-w-0 flex-1 text-[12.8px] font-semibold leading-[18px] text-warning-text">Falta la dirección</span>}
          {!soloLogistica && (
            <span aria-hidden={monto === null ? true : undefined}
              className={cn("ml-auto flex shrink-0 flex-col items-end whitespace-nowrap leading-tight tabular-nums", monto === null && "invisible")}>
              <span className="text-[11.5px] font-semibold text-text-3">Saldo</span>
              <span className="text-[15px] font-bold text-foreground">{monto ?? formatMoneyCents(0, e.currency ?? DEFAULT_CURRENCY)}</span>
            </span>
          )}
        </div>
      </div>
    </li>
  );
}

/** Vista Tabla: la selección es la misma que la de las tarjetas. Solo se ve desde 760 px del área de contenido (`.envios-tabla`, ver globals.css). */
function TablaDeEnvios({ envios, seleccion, ocupado, estadoMaestra: estadoDeLaMaestra, onMaestra, onElegir, onAbrir, onCambiarEnvio, soloLogistica }: AccionesDeEnvio & {
  envios: Envio[]; seleccion: ReadonlySet<string>; onElegir: (id: string) => void;
  estadoMaestra: EstadoMaestra; onMaestra: () => void;
  soloLogistica: boolean;
}) {
  return (
    <div className="envios-tabla overflow-x-auto rounded-xl border bg-card">
      <table className="w-full border-separate border-spacing-0 text-left text-[13.5px]">
        <caption className="sr-only">Envíos por despachar: elige con la casilla y abre el menú de acciones de cada fila.</caption>
        <thead className="bg-subtle text-[12px] text-text-3">
          <tr>
            {/* Maestra en el encabezado (44 px): marcada = todas, «−» = parcial. */}
            <th scope="col" className="te-maestra w-11 p-0 font-bold">
              <CasillaMaestra estado={estadoDeLaMaestra} etiqueta="Seleccionar todos" onChange={onMaestra} />
            </th>
            {["Pedido", "Cliente"].map((c) => <th key={c} scope="col" className="whitespace-nowrap px-2.5 py-2.5 font-bold">{c}</th>)}
            {!soloLogistica && <th scope="col" className="whitespace-nowrap px-2.5 py-2.5 text-right font-bold">Saldo</th>}
            {["Estados", "Dirección", "Día de despacho"].map((c) => <th key={c} scope="col" className="whitespace-nowrap px-2.5 py-2.5 font-bold">{c}</th>)}
            <th scope="col" className="px-2.5 py-2.5 font-bold"><span className="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          {envios.map((e) => {
            const folio = folioPedido(e.id);
            const elegido = seleccion.has(e.id);
            const saldo = saldoDeEnvio(e);
            const direccion = direccionDeEnvio(e);
            const dia = diaDeDespacho(e);
            return (
              <tr key={e.id} data-envio={e.id} data-interactiva data-seleccionada={elegido || undefined}
                onClick={(ev) => alClicCuerpo(ev, () => onElegir(e.id))}
                className="fila-lista cursor-pointer [&>td]:border-b">
                <td className="te-sel w-11 px-0 py-2">
                  <label className="relative mx-auto flex h-[18px] w-[18px] cursor-pointer before:absolute before:-inset-[13px] before:content-['']">
                    <CasillaSeleccion checked={elegido} etiqueta={`Seleccionar ${folio}`} onChange={() => onElegir(e.id)} />
                  </label>
                </td>
                <td className="te-ped whitespace-nowrap px-2.5 py-2 font-mono text-xs font-semibold">{folio}</td>
                <td className="te-cli max-w-[200px] px-2.5 py-2 font-bold">{e.contactName}
                  {e.articulos?.map((a, i) => <span key={i} className="block text-xs font-normal">{a.quantity} {a.unit} · {a.name}</span>)}
                </td>
                {!soloLogistica && <td className="te-saldo whitespace-nowrap px-2.5 py-2 text-right font-bold tabular-nums">{saldo !== null && e.currency ? formatMoneyCents(saldo, e.currency) : "—"}</td>}
                <td className="te-est px-2.5 py-2"><ChipsDeEnvio envio={e} soloLogistica={soloLogistica} /></td>
                <td className="te-dir min-w-[200px] max-w-[300px] px-2.5 py-2 text-text-2">
                  {direccion
                    ? <span className="line-clamp-2 [overflow-wrap:anywhere]">{direccion}</span>
                    : <span className="font-semibold text-warning-text">Falta la dirección</span>}
                </td>
                <td className="te-dia whitespace-nowrap px-2.5 py-2 text-text-2">{dia ? fechaCortaDeDespacho(dia) : "Sin fecha"}</td>
                <td className="te-acc px-2.5 py-1">
                  <MenuAcciones envio={e} folio={folio} ocupado={ocupado} onAbrir={onAbrir} onCambiarEnvio={onCambiarEnvio} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
