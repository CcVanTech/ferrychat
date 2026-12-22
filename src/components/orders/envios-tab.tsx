"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, MapPin, Printer, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CasillaSeleccion } from "@/components/ui/casilla";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import { pagoEnLista, type ResumenDeCobro } from "@/lib/cobro";
import {
  ETIQUETA_DE_ENVIO, agruparPorDia, almacenDeSesion, badgeDeImpresion, consumirSeleccionEnvios,
  etiquetaDeImpresion, guardarSeleccionEnvios, textoDeDespacho, tituloDeDia, type EstadoDeEnvio,
} from "@/lib/envios";
import { esFechaValida } from "@/lib/pedidos-entrega";
import { ETIQUETA_ESTADO, TONO_ESTADO, esEstado, folioPedido } from "@/lib/pedidos-ui";
import { ChipCobro } from "./cobro-pedido";

/**
 * 092 — Pestaña «Envíos» de Pedidos: pedidos a domicilio en Confirmado o
 * Preparando, por día de despacho. Cambia el día y el estado de envío (uno o
 * varios) desde «Más acciones», sin tocar el estado del pedido, y abre la
 * impresión de etiquetas.
 *
 * Sin importes de cobro más allá del saldo informativo de siempre (PROVISIONAL PROV-03).
 */

/**
 * Gris neutro de los controles deshabilitados de la barra. Sale de mezclar el texto con el fondo
 * del tema, no de un token de superficie: `bg-subtle` y `bg-panel` son verdosos en Menta.
 */
const DESHABILITADO_BARRA = "disabled:bg-[color-mix(in_srgb,var(--text)_7%,var(--bg))] disabled:border-[color-mix(in_srgb,var(--text)_12%,var(--bg))] disabled:text-[color-mix(in_srgb,var(--text)_60%,var(--bg))] disabled:opacity-100";
const CONTADOR_VACIO = "bg-[color-mix(in_srgb,var(--text)_12%,var(--bg))] text-[color-mix(in_srgb,var(--text)_60%,var(--bg))]";

type Envio = {
  id: string; contactName: string; status: string; deliveryAddress: string | null;
  deliveryDate: string | null; shipDate: string | null; shipmentState: EstadoDeEnvio;
  currency: string; totalMinor: number; cobro: ResumenDeCobro;
};

export function EnviosTab({ onAbrir, version }: {
  /** Abre el cajón de detalle; `pestana` elige dónde entra (la dirección lleva a Entrega). */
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
  const enVuelo = useRef(false);
  const lectura = useRef(0);
  /** La selección pendiente (regreso desde etiquetas) se restaura una sola vez. */
  const pendienteLeida = useRef(false);
  const casillaTodos = useRef<HTMLLabelElement>(null);
  const accionera = useRef<HTMLDivElement>(null);
  const extras = useRef<HTMLDivElement>(null);
  const seleccionAnterior = useRef(0);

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

  const grupos = useMemo(() => agruparPorDia(envios), [envios]);
  const ahora = new Date();
  const ids = envios.map((e) => e.id);
  const todos = ids.length > 0 && ids.every((id) => seleccion.has(id));
  const algunos = seleccion.size > 0 && !todos;
  const n = seleccion.size;
  const badge = badgeDeImpresion(n);

  // Al quedarse sin selección, «Más acciones» se cierra. Si el foco estaba en
  // sus controles (que se deshabilitan) vuelve a la casilla de seleccionar todos.
  useEffect(() => {
    const antes = seleccionAnterior.current;
    seleccionAnterior.current = n;
    if (n !== 0) return;
    setMasAbierto(false);
    if (antes === 0) return;
    const activo = document.activeElement as HTMLElement | null;
    const enControles = Boolean(
      activo && (accionera.current?.contains(activo) || extras.current?.contains(activo)),
    );
    if (!activo || activo === document.body || enControles) {
      casillaTodos.current?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    }
  }, [n]);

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

  if (!cargado && !error) return <p role="status" className="p-4 text-sm text-text-3">Cargando envíos…</p>;

  return (
    <>
      {/* La barra tiene su propio espacio: al desplazar la lista nunca cubre el foco. */}
      <div className="max-h-[60%] shrink-0 overflow-y-auto px-4 pb-2 pt-4 sm:px-6 sm:pt-6">
        <p className="text-sm text-text-2">
          Pedidos a domicilio por día de despacho.
        </p>
        {envios.length > 0 && (
          <div role="group" aria-label="Acciones sobre los envíos elegidos"
            className="mt-2 rounded-2xl border bg-card px-3 py-1.5 shadow-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <label ref={casillaTodos} className="flex min-h-11 items-center gap-2 text-sm font-medium">
                <CasillaSeleccion checked={todos} indeterminada={algunos} etiqueta="Seleccionar todos los envíos"
                  onChange={() => setSeleccion(todos ? new Set() : new Set(ids))} />
                Seleccionar todos
              </label>
              <span role="status" className="sr-only">
                {n === 0 ? "Ningún pedido elegido" : `${plural(n)} elegido${n === 1 ? "" : "s"}`}
              </span>
              <div ref={accionera} className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
                <Button type="button" size="sm" disabled={n === 0} aria-label={etiquetaDeImpresion(n)} onClick={irAImprimir}
                  className={cn("min-h-11 px-3 text-[13px]", DESHABILITADO_BARRA)}>
                  <Printer className="h-4 w-4" aria-hidden />
                  Imprimir
                  <span aria-hidden className="grid min-w-[34px] justify-items-start">
                    <span data-forma={badge.forma} aria-hidden
                      className={cn("grid h-5 place-items-center rounded-full text-[11px] font-semibold leading-none tabular-nums",
                        badge.forma === "capsula" ? "min-w-5 px-[5px]" : "w-5",
                        n === 0 ? CONTADOR_VACIO : "bg-background text-brand-ink")}>
                      {badge.texto}
                    </span>
                  </span>
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={n === 0}
                  aria-expanded={masAbierto && n > 0} aria-controls={idExtras}
                  onClick={() => setMasAbierto((abierto) => !abierto)}
                  className={cn("min-h-11 px-3 text-[13px]", DESHABILITADO_BARRA,
                    masAbierto && n > 0 && "border-primary text-brand-ink")}>
                  Más acciones
                  <ChevronDown className={cn("h-4 w-4 transition-transform", masAbierto && n > 0 && "rotate-180")} aria-hidden />
                </Button>
              </div>
            </div>
            {masAbierto && n > 0 && (
              <div ref={extras} id={idExtras}
                onKeyDown={(ev) => {
                  if (ev.key !== "Escape" || ev.defaultPrevented) return;
                  ev.preventDefault();
                  ev.stopPropagation();
                  setMasAbierto(false);
                  accionera.current?.querySelector<HTMLButtonElement>("button[aria-controls]")?.focus({ preventScroll: true });
                }}
                className="mt-1 space-y-2 border-t pb-2 pt-2">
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
                    <Input type="date" aria-label="Día de despacho de los pedidos elegidos" className="h-11 w-auto" value={diaEnBloque} disabled={ocupado}
                      onChange={(e) => setDiaEnBloque(e.target.value)} />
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
      <div className="envios-lista min-h-0 flex-1 space-y-3 overflow-y-auto scroll-py-2 px-4 pb-4 pt-2 sm:px-6 sm:pb-6">
        {aviso && <p role="status" className="text-sm text-success-text">{aviso}</p>}
        {error && <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-sm text-danger-text">{error}</p>}
        {cargado && envios.length === 0 && (
          <EmptyState icon={Truck} title="No hay envíos por despachar"
            description="Aquí aparecen los pedidos a domicilio que estén confirmados o en preparación." />
        )}
        {grupos.map((grupo) => {
          const titulo = tituloDeDia(grupo.dia, ahora);
          const idTitulo = `envios-dia-${grupo.dia ?? "sin-fecha"}`;
          const cantidad = grupo.pedidos.length;
          return (
            <section key={grupo.dia ?? "sin-fecha"} aria-labelledby={idTitulo} className="space-y-1.5">
              <h2 id={idTitulo} className="flex items-baseline gap-2 text-sm font-semibold text-foreground">
                <span className="first-letter:uppercase">{titulo}</span>
                <span className="text-xs font-medium text-text-3">{plural(cantidad)}</span>
              </h2>
              <ul className={cn("envios-grupo",
                cantidad >= 2 && "envios-grupo--2", cantidad >= 3 && "envios-grupo--3", cantidad >= 4 && "envios-grupo--4")}>
                {grupo.pedidos.map((e) => (
                  <FilaDeEnvio key={e.id} envio={e} elegido={seleccion.has(e.id)}
                    onElegir={() => alternar(e.id)} onAbrir={onAbrir} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}

/**
 * Lo que es un control propio (o su etiqueta) no alterna la tarjeta: su clic ya hace lo suyo.
 * La casilla va dentro de un `<label>`, así que su área táctil también cae aquí.
 */
const SELECTOR_CONTROL = "a, button, input, label, select, textarea, [role=button], [role=menu], [role=menuitem], [role=dialog], [role=listbox], [role=option]";

function FilaDeEnvio({ envio: e, elegido, onElegir, onAbrir }: {
  envio: Envio; elegido: boolean;
  onElegir: () => void;
  onAbrir: (id: string, origen?: HTMLElement | null, pestana?: "pedido" | "entrega") => void;
}) {
  const folio = folioPedido(e.id);
  const pago = pagoEnLista(e.status, e.cobro);
  const cobro = pago?.tipo === "cobro" ? pago.cobro : null;
  const enCamino = e.shipmentState === "en_camino";
  const direccion = e.deliveryAddress?.trim() ? e.deliveryAddress.replace(/\n+/g, ", ") : null;
  const estadoPedido = esEstado(e.status) ? ETIQUETA_ESTADO[e.status] : e.status;
  const tonoPedido = esEstado(e.status) ? TONO_ESTADO[e.status] : "neutral";
  const textoDireccion = useRef<HTMLSpanElement>(null);
  const [direccionRecortada, setDireccionRecortada] = useState(false);
  useLayoutEffect(() => {
    const el = textoDireccion.current;
    if (!el) { setDireccionRecortada(false); return; }
    const medir = () => setDireccionRecortada(el.scrollHeight > el.clientHeight + 1);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    void document.fonts?.ready.then(medir).catch(() => {});
    return () => observador.disconnect();
  }, [direccion]);
  // Clic en el cuerpo de la tarjeta = elegir, igual que la casilla. No es un botón: tiene controles dentro.
  // Con texto seleccionado (un arrastre para copiar) no alterna.
  function alClicTarjeta(ev: ReactMouseEvent<HTMLLIElement>) {
    const origen = ev.target instanceof Element ? ev.target : null;
    // Solo cuentan los controles de dentro de la tarjeta, no un ancestro que sea control.
    const control = origen?.closest(SELECTOR_CONTROL);
    if (control && ev.currentTarget.contains(control)) return;
    if (window.getSelection()?.toString()) return;
    onElegir();
  }

  return (
    // Mismo efecto que las tarjetas de la lista de Pedidos (vista-conmutable): sombra y borde al pasar el cursor.
    <li onClick={alClicTarjeta}
      className={cn("flex min-w-0 cursor-pointer flex-col rounded-2xl border bg-card p-3 transition-[border-color,box-shadow] hover:shadow-sm motion-reduce:transition-none",
        elegido ? "border-primary bg-brand-tint" : "hover:border-border-strong")}>
      <div className="flex items-start gap-1.5">
        {/* Folio y nombre son texto: no abren nada por sí mismos (el pie tiene «Ver detalle»). */}
        <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
          <strong className="font-mono text-xs font-semibold leading-4 text-foreground">{folio}</strong>
          <span className="max-w-full truncate text-sm font-medium leading-5 text-foreground">{e.contactName}</span>
        </div>
        {cobro && cobro.saldoMinor > 0 && (
          <dl className="shrink-0 text-right tabular-nums">
            <dt className="text-[11px] font-semibold leading-4 text-text-2">Saldo</dt>
            <dd className="whitespace-nowrap text-sm font-semibold leading-5 text-foreground">{formatMoneyCents(cobro.saldoMinor, e.currency)}</dd>
          </dl>
        )}
        {/* Área táctil de 44 px (13 px a cada lado de la casilla de 18) sin ocupar columna: el saldo
            queda pegado a la casilla y la casilla, al borde derecho de los estados. */}
        <label className="relative mt-[2px] flex h-[18px] w-[18px] shrink-0 cursor-pointer before:absolute before:-inset-[13px] before:content-['']">
          <CasillaSeleccion checked={elegido} etiqueta={`Elegir ${folio}`} onChange={onElegir} />
        </label>
      </div>
      <dl className="mt-[5px] flex flex-wrap items-start justify-between gap-x-2 gap-y-1.5">
        <div data-campo="pedido" className="min-w-0">
          <dt className="text-[11px] font-semibold leading-4 text-text-2">Pedido</dt>
          <dd className="mt-0.5"><Chip tono={tonoPedido}>{estadoPedido}</Chip></dd>
        </div>
        <div data-campo="cobro" className="min-w-0">
          <dt className="text-[11px] font-semibold leading-4 text-text-2">Cobro</dt>
          <dd className="mt-0.5">{cobro ? <ChipCobro estado={cobro.estado} /> : <span className="text-xs text-text-3">—</span>}</dd>
        </div>
        <div data-campo="envio" className="min-w-0">
          <dt className="text-[11px] font-semibold leading-4 text-text-2">Envío</dt>
          <dd className="mt-0.5"><Chip tono={enCamino ? "info" : "neutral"}>{ETIQUETA_DE_ENVIO[e.shipmentState]}</Chip></dd>
        </div>
      </dl>
      <div className="mt-[11px] flex items-start gap-1.5 text-sm text-text-2">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        {direccion
          ? <span ref={textoDireccion} className="line-clamp-2 min-h-[2.5rem] min-w-0 leading-5 [overflow-wrap:anywhere]">{direccion}</span>
          : <span className="min-h-[2.5rem] min-w-0 leading-5 text-warning-text">Sin dirección: ábrelo y agrégala en Entrega.</span>}
      </div>
      {/* Solo cuando aplica: sin dirección o con una larga. Sin ella no se reserva fila. */}
      {(!direccion || direccionRecortada) && (
        <div className="flex min-h-11 items-center">
          {!direccion ? (
            <button type="button" onClick={(ev) => onAbrir(e.id, ev.currentTarget, "entrega")}
              aria-label={`Agregar dirección de ${folio}`}
              className="-ml-1.5 inline-flex min-h-11 items-center rounded-md px-1.5 text-xs font-semibold text-brand-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Agregar dirección
            </button>
          ) : (
            <button type="button" onClick={(ev) => onAbrir(e.id, ev.currentTarget, "entrega")}
              aria-label={`Ver dirección completa y referencia de ${folio}`}
              className="-ml-1.5 inline-flex min-h-11 items-center rounded-md px-1.5 text-xs font-semibold text-brand-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Ver dirección completa y referencia
            </button>
          )}
        </div>
      )}
      {/* Pie: «Despacho» a la izquierda y «Ver detalle» (abre el pedido) a la derecha; el pie va al fondo. */}
      <div className="mt-auto flex min-h-11 items-center justify-between gap-2">
        <p className="min-w-0 text-xs text-text-2">{textoDeDespacho(e)}</p>
        <button type="button" onClick={(ev) => onAbrir(e.id, ev.currentTarget)}
          aria-label={`Ver detalle de ${folio}, ${e.contactName}`}
          className="inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-md px-1.5 text-xs font-semibold text-brand-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Ver detalle
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </li>
  );
}
