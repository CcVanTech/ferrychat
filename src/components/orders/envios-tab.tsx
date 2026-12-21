"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { MapPin, Printer, Truck } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CasillaSeleccion } from "@/components/ui/casilla";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import { pagoEnLista, type ResumenDeCobro } from "@/lib/cobro";
import { ETIQUETA_DE_ENVIO, agruparPorDia, diaDeDespacho, origenDelDia, tituloDeDia, type EstadoDeEnvio } from "@/lib/envios";
import { esFechaValida } from "@/lib/pedidos-entrega";
import { ETIQUETA_ESTADO, esEstado, folioPedido } from "@/lib/pedidos-ui";
import { ChipCobro } from "./cobro-pedido";

/**
 * 092 — Pestaña «Envíos» de Pedidos: pedidos a domicilio en Confirmado o
 * Preparando, por día de despacho. Cambia el día y el estado de envío (uno o
 * varios), sin tocar el estado del pedido, y abre la impresión de etiquetas.
 *
 * Sin importes de cobro más allá del chip informativo de siempre (PROVISIONAL PROV-03).
 */

type Envio = {
  id: string; contactName: string; status: string; deliveryAddress: string | null;
  deliveryDate: string | null; shipDate: string | null; shipmentState: EstadoDeEnvio;
  currency: string; totalMinor: number; cobro: ResumenDeCobro;
};

function PagoInformativo({ envio }: { envio: Envio }) {
  const pago = pagoEnLista(envio.status, envio.cobro);
  if (!pago || pago.tipo === "cancelado") return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <ChipCobro estado={pago.cobro.estado} />
      {pago.cobro.saldoMinor > 0 && (
        <span className="text-xs tabular-nums text-text-2">Saldo {formatMoneyCents(pago.cobro.saldoMinor, envio.currency)}</span>
      )}
    </span>
  );
}

export function EnviosTab({ onAbrir, version }: {
  onAbrir: (id: string, origen?: HTMLElement | null) => void;
  /** Cambia cuando algo del pedido cambió fuera de esta pestaña (el detalle): vuelve a leer. */
  version: number;
}) {
  const [envios, setEnvios] = useState<Envio[]>([]);
  const [cargado, setCargado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [seleccion, setSeleccion] = useState<ReadonlySet<string>>(new Set());
  const [diaEnBloque, setDiaEnBloque] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const enVuelo = useRef(false);
  const lectura = useRef(0);

  const cargar = useCallback(async () => {
    const turno = ++lectura.current;
    const r = await fetch("/api/orders/shipments").catch(() => null);
    if (turno !== lectura.current) return;
    if (!r?.ok) { setError("No se pudieron cargar los envíos."); return; }
    const { orders } = await r.json() as { orders: Envio[] };
    if (turno !== lectura.current) return;
    setEnvios(orders);
    // Lo que ya no es un envío (se entregó, se canceló…) sale de la selección.
    setSeleccion((prev) => new Set([...prev].filter((id) => orders.some((o) => o.id === id))));
    setError("");
    setCargado(true);
  }, []);

  useEffect(() => { void cargar(); }, [cargar, version]);

  const grupos = useMemo(() => agruparPorDia(envios), [envios]);
  const ahora = new Date();
  const ids = envios.map((e) => e.id);
  const todos = ids.length > 0 && ids.every((id) => seleccion.has(id));
  const algunos = seleccion.size > 0 && !todos;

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
  const n = elegidos.length;
  const plural = (cantidad: number) => `${cantidad} ${cantidad === 1 ? "pedido" : "pedidos"}`;
  const hrefEtiquetas = `/imprimir/etiquetas?ids=${encodeURIComponent(elegidos.join(","))}`;

  if (!cargado && !error) return <p role="status" className="p-4 text-sm text-text-3">Cargando envíos…</p>;

  return (
    <>
      {/* La barra tiene su propio espacio: al desplazar la lista nunca cubre el foco. */}
      <div className="max-h-[60%] shrink-0 space-y-4 overflow-y-auto px-4 pb-2 pt-4 sm:px-6 sm:pt-6">
      <p className="text-sm text-text-2">
        Pedidos a domicilio confirmados o en preparación, por día de despacho. Sin día de despacho se usa la fecha de entrega del pedido.
      </p>
      {envios.length > 0 && (
        <div role="group" aria-label="Acciones sobre los envíos elegidos" className="space-y-3 rounded-2xl border bg-card p-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
              <CasillaSeleccion checked={todos} indeterminada={algunos} etiqueta="Seleccionar todos los envíos"
                onChange={() => setSeleccion(todos ? new Set() : new Set(ids))} />
              Seleccionar todos
            </label>
            <span role="status" className="text-sm text-text-2">{n === 0 ? "Ningún pedido elegido" : `${plural(n)} elegido${n === 1 ? "" : "s"}`}</span>
          </div>
          {n > 0 && (
            <div className="flex flex-wrap items-end gap-2">
              <Button size="sm" className="min-h-11" disabled={ocupado}
                onClick={() => void cambiar(elegidos, { shipmentState: "en_camino" }, `${plural(n)} marcado${n === 1 ? "" : "s"} En camino.`)}>
                <Truck className="mr-1.5 h-4 w-4" aria-hidden /> Marcar En camino
              </Button>
              <Button size="sm" variant="outline" className="min-h-11" disabled={ocupado}
                onClick={() => void cambiar(elegidos, { shipmentState: "pendiente" }, `${plural(n)} vuelto${n === 1 ? "" : "s"} a Pendiente.`)}>
                Volver a Pendiente
              </Button>
              <label className="flex items-end gap-2 text-xs font-semibold text-text-2">
                <span className="flex flex-col gap-1">Día de despacho
                  <Input type="date" className="h-11 w-auto" value={diaEnBloque} disabled={ocupado}
                    onChange={(e) => setDiaEnBloque(e.target.value)} />
                </span>
              </label>
              <Button size="sm" variant="outline" className="min-h-11" disabled={ocupado || !esFechaValida(diaEnBloque)}
                onClick={() => void cambiar(elegidos, { shipDate: diaEnBloque }, `Día de despacho cambiado en ${plural(n)}.`)}>
                Aplicar día
              </Button>
              <Link href={hrefEtiquetas} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "min-h-11 sm:ml-auto")}>
                <Printer className="mr-1.5 h-4 w-4" aria-hidden /> Imprimir etiquetas ({n})
              </Link>
            </div>
          )}
        </div>
      )}
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto scroll-py-2 px-4 pb-4 pt-2 sm:px-6 sm:pb-6">
      {aviso && <p role="status" className="text-sm text-success-text">{aviso}</p>}
      {error && <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-sm text-danger-text">{error}</p>}
      {cargado && envios.length === 0 && (
        <EmptyState icon={Truck} title="No hay envíos por despachar"
          description="Aquí aparecen los pedidos a domicilio que estén confirmados o en preparación." />
      )}
      {grupos.map((grupo) => {
        const titulo = tituloDeDia(grupo.dia, ahora);
        const idTitulo = `envios-dia-${grupo.dia ?? "sin-fecha"}`;
        return (
          <section key={grupo.dia ?? "sin-fecha"} aria-labelledby={idTitulo} className="space-y-2">
            <h2 id={idTitulo} className="flex items-baseline gap-2 text-sm font-semibold text-foreground">
              <span className="first-letter:uppercase">{titulo}</span>
              <span className="text-xs font-medium text-text-3">{plural(grupo.pedidos.length)}</span>
            </h2>
            <ul className="space-y-2">
              {grupo.pedidos.map((e) => (
                <FilaDeEnvio key={e.id} envio={e} elegido={seleccion.has(e.id)} deshabilitado={ocupado}
                  onElegir={() => alternar(e.id)} onAbrir={onAbrir}
                  onDia={(dia) => void cambiar([e.id], { shipDate: dia }, `Día de despacho de ${folioPedido(e.id)} guardado.`)}
                  onEstado={(estado) => void cambiar([e.id], { shipmentState: estado },
                    estado === "en_camino" ? `${folioPedido(e.id)} marcado En camino.` : `${folioPedido(e.id)} vuelto a Pendiente.`)} />
              ))}
            </ul>
          </section>
        );
      })}
      </div>
    </>
  );
}

function FilaDeEnvio({ envio: e, elegido, deshabilitado, onElegir, onAbrir, onDia, onEstado }: {
  envio: Envio; elegido: boolean; deshabilitado: boolean; onElegir: () => void;
  onAbrir: (id: string, origen?: HTMLElement | null) => void;
  onDia: (dia: string | null) => void; onEstado: (estado: EstadoDeEnvio) => void;
}) {
  const folio = folioPedido(e.id);
  const dia = diaDeDespacho(e);
  const origen = origenDelDia(e);
  const enCamino = e.shipmentState === "en_camino";
  return (
    <li className={cn("rounded-2xl border bg-card p-3", elegido && "border-primary bg-brand-tint")}>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <label className="flex min-h-11 min-w-11 items-center justify-center">
          <CasillaSeleccion checked={elegido} etiqueta={`Elegir ${folio}`} onChange={onElegir} />
        </label>
        <div className="min-w-0 flex-[1_1_220px] space-y-1">
          <button type="button" onClick={(ev) => onAbrir(e.id, ev.currentTarget)} aria-label={`Abrir ${folio}, ${e.contactName}`}
            className="flex min-h-11 w-full min-w-0 flex-col items-start rounded-lg text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="flex flex-wrap items-center gap-2">
              <strong className="font-mono text-xs font-semibold text-foreground">{folio}</strong>
              <span className="text-xs text-text-3">{esEstado(e.status) ? ETIQUETA_ESTADO[e.status] : e.status}</span>
            </span>
            <span className="max-w-full truncate text-sm font-medium text-foreground">{e.contactName}</span>
          </button>
          <p className="flex items-start gap-1.5 text-sm text-text-2">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {e.deliveryAddress
              ? <span className="min-w-0 [overflow-wrap:anywhere]">{e.deliveryAddress.replace(/\n+/g, ", ")}</span>
              : <span className="text-warning-text">Sin dirección: ábrelo y agrégala en Entrega.</span>}
          </p>
          <PagoInformativo envio={e} />
        </div>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
          <label className="flex flex-col gap-1 text-xs font-semibold text-text-2">
            Día de despacho
            <Input type="date" className="h-11 w-auto" value={dia ?? ""} disabled={deshabilitado}
              aria-label={`Día de despacho de ${folio}`}
              onChange={(ev) => { const v = ev.target.value; if (v === "" ? e.shipDate !== null : esFechaValida(v) && v !== e.shipDate) onDia(v === "" ? null : v); }} />
            {origen === "entrega" && <span className="font-normal text-text-3">Fecha de entrega del pedido</span>}
          </label>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-text-2">Estado de envío</span>
            <div className="flex items-center gap-2">
              <Chip tono={enCamino ? "info" : "neutral"}>{ETIQUETA_DE_ENVIO[e.shipmentState]}</Chip>
              <Button size="sm" variant="outline" className="min-h-11" disabled={deshabilitado}
                onClick={() => onEstado(enCamino ? "pendiente" : "en_camino")}
                aria-label={`${enCamino ? "Volver a Pendiente" : "Marcar En camino"}: ${folio}`}>
                {enCamino ? "Volver a Pendiente" : "Marcar En camino"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}
