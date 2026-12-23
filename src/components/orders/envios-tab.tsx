"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, LayoutGrid, Printer, Table2, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CasillaSeleccion } from "@/components/ui/casilla";
import { AnuncioDeSeleccion, BarraDeLote, CasillaMaestra, alEscape } from "@/components/lista/barra-de-lote";
import { CampoFecha } from "@/components/ui/campo-fecha";
import { EmptyState } from "@/components/ui/empty-state";
import { ConmutadorVista, type OpcionDeVista } from "@/components/lista/conmutador-vista";
import { cn } from "@/lib/utils";
import { estadoMaestra, alPulsarMaestra, type EstadoMaestra } from "@/lib/seleccion-listado";
import { formatMoneyCents } from "@/lib/money";
import {
  FILTRO_TODOS, filtrarListado,
} from "@/lib/listado";
import {
  agruparPorDia, almacenDeSesion, badgeDeImpresion, consumirSeleccionEnvios, diaDeDespacho,
  etiquetaDeImpresion, fechaCortaDeDespacho, guardarSeleccionEnvios, tituloDeDia, type EstadoDeEnvio,
} from "@/lib/envios";
import { esFechaValida } from "@/lib/pedidos-entrega";
import { folioPedido } from "@/lib/pedidos-ui";
import { guardarVistaPedidos, leerVistaPedidos } from "@/lib/pedidos-vista";
import { BarraPedidos } from "./barra-pedidos";
import { ChipsDeEnvio, MenuAcciones, direccionDeEnvio, saldoDeEnvio, type Envio } from "./envio-partes";

/**
 * 092 — Pestaña «Envíos» de Pedidos: pedidos a domicilio en Confirmado o
 * Preparando, por día de despacho. Buscador (folio, cliente, dirección) y «Con saldo» sobre lo ya cargado,
 * vista Tarjetas | Tabla (se recuerda por navegador), cambio del día y del estado de envío (uno o varios) desde
 * «Más acciones» —sin tocar el estado del pedido— y la impresión de etiquetas.
 *
 * Sin importes de cobro más allá del saldo informativo de siempre (PROVISIONAL PROV-03).
 */

type VistaDeEnvios = "tarjetas" | "tabla";
const OPCIONES_DE_VISTA: ReadonlyArray<OpcionDeVista<VistaDeEnvios>> = [
  ["tarjetas", "Tarjetas", LayoutGrid],
  ["tabla", "Tabla", Table2],
];

export function EnviosTab({ onAbrir, version }: {
  /** Abre el cajón de detalle; `pestana` elige dónde entra. */
  onAbrir: (id: string, origen?: HTMLElement | null, pestana?: "pedido" | "entrega") => void;
  /** Cambia cuando algo del pedido cambió fuera de esta pestaña (el detalle): vuelve a leer. */
  version: number;
}) {
  const router = useRouter();
  const idExtras = useId();
  const [envios, setEnvios] = useState<Envio[]>([]);
  const [cargado, setCargado] = useState(false);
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
  const lectura = useRef(0);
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

  const cargar = useCallback(async () => {
    const turno = ++lectura.current;
    const r = await fetch("/api/orders/shipments").catch(() => null);
    if (turno !== lectura.current) return;
    if (!r?.ok) { setError("No se pudieron cargar los envíos."); return; }
    const { orders } = await r.json() as { orders: Envio[] };
    if (turno !== lectura.current) return;
    const restaurados = pendienteLeida.current ? [] : consumirSeleccionEnvios(almacenDeSesion());
    pendienteLeida.current = true;
    setEnvios(orders);
    // Lo que ya no es un envío (se entregó, se canceló…) sale de la selección.
    setSeleccion((prev) => {
      const base = new Set([...prev, ...restaurados]);
      return new Set([...base].filter((id) => orders.some((o) => o.id === id)));
    });
    setError("");
    setCargado(true);
  }, []);

  useEffect(() => { void cargar(); }, [cargar, version]);

  // Buscar y «Con saldo» filtran en el cliente, sobre lo ya cargado: sin endpoints nuevos.
  const visibles = useMemo(() => {
    const porTexto = filtrarListado(envios, {
      texto, filtro: FILTRO_TODOS,
      textosDe: (e) => [e.id, folioPedido(e.id), e.contactName, direccionDeEnvio(e) ?? ""],
      filtroDe: () => FILTRO_TODOS,
    });
    return conSaldo ? porTexto.filter((e) => e.cobro.saldoMinor > 0) : porTexto;
  }, [envios, texto, conSaldo]);
  const grupos = useMemo(() => agruparPorDia(visibles), [visibles]);
  const ahora = new Date();
  const ids = visibles.map((e) => e.id);
  const n = seleccion.size;
  const badge = badgeDeImpresion(n);
  const hayFiltros = Boolean(texto) || conSaldo;

  // Lo que el filtro oculta sale de la selección: «Imprimir» y «Más acciones» solo tocan lo que se ve.
  const clavesVisibles = ids.join("|");
  useEffect(() => {
    const vivos = new Set(clavesVisibles ? clavesVisibles.split("|") : []);
    setSeleccion((prev) => {
      const sig = new Set([...prev].filter((id) => vivos.has(id)));
      return sig.size === prev.size ? prev : sig;
    });
  }, [clavesVisibles]);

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
        await cargar();
        return;
      }
      setAviso(exito);
      await cargar();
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
    estado === "en_camino" ? "Pedido marcado En camino." : "Pedido vuelto a Pendiente.");

  if (!cargado && !error) return <p role="status" className="p-4 text-sm text-text-3">Cargando envíos…</p>;

  // La raíz es la ÚNICA medida de la pestaña (`.envios-raiz`, container query): conmutador, tabla y tarjetas se deciden con ella.
  return (
    <div className="envios-raiz flex min-h-0 min-w-0 flex-1 flex-col">
      {/* La barra tiene su propio espacio (fuera del desplazamiento): al desplazar la lista nunca cubre el foco.
          Con ≥ 1 seleccionado la barra de lote SUSTITUYE a la de herramientas en su mismo sitio y alto (ranura `reemplazo`):
          con 0 no hay hueco reservado y al seleccionar nada se desplaza. */}
      <div className="max-h-[60%] shrink-0 overflow-y-auto px-4 pb-2 pt-4 sm:px-6 sm:pt-6">
        <AnuncioDeSeleccion seleccionados={n} />
        {envios.length > 0 && (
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
              conSaldo={conSaldo} onConSaldo={() => setConSaldo((v) => !v)}
              visibles={visibles.length} total={envios.length}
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
                  <span aria-hidden className="grid justify-items-start">
                    <span data-forma={badge.forma} aria-hidden
                      className={cn("grid h-[26px] place-items-center rounded-full bg-background text-[13px] font-extrabold leading-none tabular-nums text-brand-ink",
                        badge.forma === "capsula" ? "min-w-[26px] px-[7px]" : "w-[26px]")}>
                      {badge.texto}
                    </span>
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
                    onClick={() => void cambiar(elegidos, { shipmentState: "pendiente" }, `${plural(n)} vuelto${n === 1 ? "" : "s"} a Pendiente.`)}>
                    Volver a Pendiente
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
      <div ref={lista} onKeyDown={(ev) => alEscape(ev, n, cancelarSeleccion)} className="envios-lista flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto scroll-py-2 px-4 pb-4 pt-2 sm:px-6 sm:pb-6">
        {aviso && <p role="status" className="text-sm text-success-text">{aviso}</p>}
        {error && <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-sm text-danger-text">{error}</p>}
        {cargado && envios.length === 0 && (
          <EmptyState icon={Truck} title="No hay envíos por despachar"
            description="Aquí aparecen los pedidos a domicilio que estén confirmados o en preparación." />
        )}
        {cargado && envios.length > 0 && visibles.length === 0 && (
          <EmptyState icon={Truck} title="Ningún envío coincide"
            description="Cambia la búsqueda o quita «Con saldo»."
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
                  <FilaDeEnvio key={e.id} envio={e} elegido={seleccion.has(e.id)} ocupado={ocupado}
                    onElegir={() => alternar(e.id)} onAbrir={onAbrir} onCambiarEnvio={marcarEnCamino} />
                ))}
              </ul>
            </section>
          );
        })}
        {vista === "tabla" && visibles.length > 0 && (
          <TablaDeEnvios envios={grupos.flatMap((g) => g.pedidos)} seleccion={seleccion} ocupado={ocupado}
            estadoMaestra={estadoLote} onMaestra={() => alMaestra(alPulsarMaestra(estadoLote))} onElegir={alternar} onAbrir={onAbrir} onCambiarEnvio={marcarEnCamino} />
        )}
      </div>
    </div>
  );
}

/**
 * Lo que es un control propio (o su etiqueta) no alterna la tarjeta: su clic ya hace lo suyo.
 * La casilla va dentro de un `<label>`, así que su área táctil también cae aquí.
 */
const SELECTOR_CONTROL = "a, button, input, label, select, textarea, [role=button], [role=menu], [role=menuitem], [role=dialog], [role=listbox], [role=option]";

/** Clic en el cuerpo = elegir, salvo sobre un control propio o con texto seleccionado (un arrastre para copiar). */
function alClicCuerpo(ev: ReactMouseEvent<HTMLElement>, elegir: () => void) {
  const origen = ev.target instanceof Element ? ev.target : null;
  // Solo cuentan los controles de dentro del elemento, no un ancestro que sea control.
  const control = origen?.closest(SELECTOR_CONTROL);
  if (control && ev.currentTarget.contains(control)) return;
  if (window.getSelection()?.toString()) return;
  elegir();
}

type AccionesDeEnvio = {
  ocupado: boolean;
  onAbrir: (id: string, origen?: HTMLElement | null, pestana?: "pedido" | "entrega") => void;
  onCambiarEnvio: (id: string, estado: EstadoDeEnvio) => void;
};

function FilaDeEnvio({ envio: e, elegido, ocupado, onElegir, onAbrir, onCambiarEnvio }: AccionesDeEnvio & {
  envio: Envio; elegido: boolean; onElegir: () => void;
}) {
  const folio = folioPedido(e.id);
  const saldo = saldoDeEnvio(e);
  const direccion = direccionDeEnvio(e);
  return (
    // Mismo efecto que las tarjetas de la lista de Pedidos (vista-conmutable): sombra y borde al pasar el cursor.
    // Sin `title` nativo en la tarjeta: un tooltip del navegador taparía la barra de selección.
    <li onClick={(ev) => alClicCuerpo(ev, onElegir)} data-envio={e.id}
      className={cn("relative flex min-w-0 cursor-pointer flex-col rounded-2xl border bg-card transition-[border-color,box-shadow] hover:shadow-sm motion-reduce:transition-none",
        elegido ? "border-primary bg-brand-tint" : "hover:border-border-strong")}>
      <div className="flex flex-1 flex-col gap-1.5 px-3 py-2.5">
        {/* Fila superior: nombre, Saldo y casilla (≥ 12 px entre cada cosa). */}
        <div className="flex min-h-[30px] items-center gap-3">
          <span className="min-w-0 flex-1 truncate text-[15px] font-bold leading-[22px] text-foreground">
            {e.contactName}
            <span className="sr-only">, {folio}</span>
          </span>
          {saldo !== null && (
            <span className="shrink-0 whitespace-nowrap text-right text-sm font-bold tabular-nums text-foreground">
              <span className="text-[10.5px] font-semibold text-text-3">Saldo</span>{" "}
              {formatMoneyCents(saldo, e.currency)}
            </span>
          )}
          {/* Área táctil de 44 px (13 px a cada lado de la casilla de 18) sin ocupar columna. */}
          <label className="relative flex h-[18px] w-[18px] shrink-0 cursor-pointer before:absolute before:-inset-[13px] before:content-['']">
            <CasillaSeleccion checked={elegido} etiqueta={`Seleccionar ${folio}`} onChange={onElegir} />
          </label>
        </div>
        <ChipsDeEnvio envio={e} />
        {/* La dirección recupera todo el ancho que deja el botón «⋯» de 44 px. */}
        <div className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5">
          {direccion
            ? <span className="line-clamp-2 min-w-0 text-[12.8px] leading-[18px] text-text-2 [overflow-wrap:anywhere]">{direccion}</span>
            : <span className="min-w-0 text-[12.8px] font-semibold leading-[18px] text-warning-text">Falta la dirección</span>}
          <MenuAcciones envio={e} folio={folio} ocupado={ocupado} onAbrir={onAbrir} onCambiarEnvio={onCambiarEnvio} />
        </div>
      </div>
    </li>
  );
}

/** Vista Tabla: la selección es la misma que la de las tarjetas. Solo se ve desde 760 px del área de contenido (`.envios-tabla`, ver globals.css). */
function TablaDeEnvios({ envios, seleccion, ocupado, estadoMaestra: estadoDeLaMaestra, onMaestra, onElegir, onAbrir, onCambiarEnvio }: AccionesDeEnvio & {
  envios: Envio[]; seleccion: ReadonlySet<string>; onElegir: (id: string) => void;
  estadoMaestra: EstadoMaestra; onMaestra: () => void;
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
            <th scope="col" className="whitespace-nowrap px-2.5 py-2.5 text-right font-bold">Saldo</th>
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
              <tr key={e.id} data-envio={e.id} onClick={(ev) => alClicCuerpo(ev, () => onElegir(e.id))}
                className={cn("cursor-pointer hover:bg-subtle [&>td]:border-b", elegido && "bg-brand-tint hover:bg-brand-tint")}>
                <td className="te-sel w-11 px-0 py-2">
                  <label className="relative mx-auto flex h-[18px] w-[18px] cursor-pointer before:absolute before:-inset-[13px] before:content-['']">
                    <CasillaSeleccion checked={elegido} etiqueta={`Seleccionar ${folio}`} onChange={() => onElegir(e.id)} />
                  </label>
                </td>
                <td className="te-ped whitespace-nowrap px-2.5 py-2 font-mono text-xs font-semibold">{folio}</td>
                <td className="te-cli max-w-[200px] truncate px-2.5 py-2 font-bold">{e.contactName}</td>
                <td className="te-saldo whitespace-nowrap px-2.5 py-2 text-right font-bold tabular-nums">{saldo !== null ? formatMoneyCents(saldo, e.currency) : "—"}</td>
                <td className="te-est px-2.5 py-2"><ChipsDeEnvio envio={e} /></td>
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
