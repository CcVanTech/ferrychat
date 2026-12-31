"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { ChevronRight, Package, ReceiptText, TriangleAlert, Wallet } from "lucide-react";
import type { PedidosMonedaDto, PedidosSerieDto, SalesBlockDto } from "@/lib/analytics";
import { formatearFecha } from "@/lib/fechas";
import { cn } from "@/lib/utils";
import { useZonaNegocio } from "@/components/zona-negocio";
import { Marco, Variacion } from "./kpis";
import { enlaceTexto, MenuGrafica, OpcionGrafica } from "./menu-grafica";
import { alertaCancelacion, comparacionEnPalabras, importeResultados, topProductos, type OrdenProductos } from "./resultados";
import { SerieChart } from "./serie";
import { Hueso, PedidosSkeleton } from "./skeleton";

export const tarjetaResultados = "min-w-0 rounded-2xl border border-border-strong bg-popover p-3 sm:p-4";

export function PedidosSection({
  data, anterior, comparar, onComparar, loading, error, currency,
}: {
  data: SalesBlockDto | null;
  anterior: SalesBlockDto | null;
  comparar: boolean;
  onComparar: (v: boolean) => void;
  loading: boolean;
  error: string | null;
  currency: string;
}) {
  if (!data?.pedidos) return error ? <p role="status" className={`${tarjetaResultados} text-sm text-danger-text`}>{error}</p> : loading ? <PedidosSkeleton /> : null;
  const { monedas, canceladosSinEvento, seriesPorMoneda } = data.pedidos;

  return (
    <div aria-busy={loading} className={cn("space-y-4 transition-opacity", loading && "opacity-60")}>
      {monedas.map((m) => (
        <section key={m.currency} aria-label={`Pedidos en ${m.currency}`} className="space-y-4">
          {monedas.length > 1 && <h3 className="text-sm font-semibold text-text-2">{m.currency}{m.currency === currency && " · moneda del negocio"}</h3>}
          <Tarjetas moneda={m} serie={seriesPorMoneda[m.currency] ?? []} />
          <Ajustes moneda={m} />
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
            <div className={tarjetaResultados}>
              <SerieChart data={data} anterior={anterior} comparar={comparar} onComparar={onComparar}
                currency={m.currency} soloPedidos={m.currency !== currency} />
            </div>
            <FormasDePago moneda={m} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Productos moneda={m} />
            <Deudores moneda={m} bandeja={data.mensajesSinLeer !== null} />
          </div>
        </section>
      ))}
      {canceladosSinEvento > 0 && (
        <p className="rounded-lg border border-warning-soft bg-warning-tint px-3 py-2 text-xs text-warning-text">
          Pedidos cancelados sin fecha de cancelación (no suman en Vendido): {canceladosSinEvento}.
        </p>
      )}
    </div>
  );
}

function Tarjetas({ moneda: m, serie }: { moneda: PedidosMonedaDto; serie: PedidosSerieDto[] }) {
  const dinero = (valor: number | null) => importeResultados(valor, m.currency);
  const tarjetas = [
    { titulo: "Vendido", icono: Package, valor: m.vendidoMinor, previo: m.huboVentasAntes ? m.vendidoAnteriorMinor : null,
      sinBase: "Sin ventas en el periodo anterior", nota: m.pedidosNetos < 0 ? "Más cancelaciones que confirmaciones" : `${m.pedidosNetos} ${m.pedidosNetos === 1 ? "pedido neto" : "pedidos netos"}`,
      serie: serie.map((s) => s.vendidoMinor) },
    { titulo: "Cobrado", icono: Wallet, valor: m.cobradoMinor, previo: m.huboCobrosAntes ? m.cobradoAnteriorMinor : null,
      sinBase: "Sin cobros en el periodo anterior", nota: `${m.pagosRecibidos} ${m.pagosRecibidos === 1 ? "pago recibido" : "pagos recibidos"}`,
      serie: serie.map((s) => s.cobradoMinor) },
    { titulo: "Ticket promedio", icono: ReceiptText, valor: m.ticketPromedioMinor, previo: m.ticketPromedioAnteriorMinor,
      sinBase: "Sin ticket en el periodo anterior", nota: m.ticketPromedioMinor === null ? "Requiere pedidos netos positivos y vendido no negativo" : `Vendido entre ${m.pedidosNetos} ${m.pedidosNetos === 1 ? "pedido" : "pedidos"}` },
  ];
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {tarjetas.map((t) => {
        const c = t.valor === null || t.previo === null ? null : comparacionEnPalabras({ current: t.valor, previous: t.previo }, { formatoAnterior: dinero });
        return <Marco key={t.titulo} label={t.titulo} icono={t.icono} valor={dinero(t.valor)} serie={t.serie}
          detalle={<div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-3">
            {c && c.direccion !== "sin" ? <Variacion c={c} /> : t.previo !== null && <span className="rounded-full bg-subtle px-2 py-0.5">Sin % comparable</span>}
            {t.previo === null ? t.sinBase : <>Antes {dinero(t.previo)}</>}
          </div>}
          pie={<p className="text-xs text-text-2">{t.nota}</p>} />;
      })}
    </div>
  );
}

function Ajustes({ moneda: m }: { moneda: PedidosMonedaDto }) {
  const [abierto, setAbierto] = useState(false);
  const id = useId();
  if (m.canceladoMinor === 0 && m.devueltoMinor === 0) return null;
  const dinero = (valor: number) => importeResultados(valor, m.currency);
  const alerta = alertaCancelacion(m.confirmadoMinor, m.canceladoMinor);
  return (
    <div className="text-xs text-text-2">
      <div className={cn("inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl max-sm:py-2", alerta && "border border-warning-soft bg-warning-tint px-3 py-2")}>
        {alerta && <strong className="inline-flex items-center gap-2 text-warning-text"><TriangleAlert className="size-4 shrink-0" aria-hidden />{alerta}</strong>}
        <span>Cancelado {dinero(m.canceladoMinor)} · Devuelto {dinero(m.devueltoMinor)}</span>
        <button type="button" className={enlaceTexto} aria-expanded={abierto} aria-controls={id} onClick={() => setAbierto(!abierto)}>
          {abierto ? "Ocultar detalle" : "Ver detalle"}
        </button>
      </div>
      <div id={id} hidden={!abierto} className="mt-1 rounded-xl bg-subtle p-3 sm:p-4">
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-x-6">
          <Cuenta moneda={m.currency} filas={[["Confirmado", m.confirmadoMinor], ["− Cancelado", m.canceladoMinor], ["= Vendido", m.vendidoMinor]]} />
          <Cuenta moneda={m.currency} filas={[["Recibido", m.recibidoMinor], ["− Devuelto", m.devueltoMinor], ["= Cobrado", m.cobradoMinor]]} />
        </div>
        {m.canceladoAntesMinor > 0 && <p className="mt-2 text-text-3">{dinero(m.canceladoAntesMinor)} cancelados se confirmaron antes del periodo.</p>}
      </div>
    </div>
  );
}

function Cuenta({ filas, moneda }: { filas: [string, number][]; moneda: string }) {
  return <dl className="space-y-1">
    {filas.map(([etiqueta, valor], i) => <div key={etiqueta} className={cn("flex flex-wrap justify-between gap-x-2 py-1 tabular-nums", i === filas.length - 1 && "border-t font-bold text-foreground")}>
      <dt>{etiqueta}</dt><dd>{importeResultados(valor, moneda)}</dd>
    </div>)}
  </dl>;
}

function FormasDePago({ moneda: m }: { moneda: PedidosMonedaDto }) {
  const [ver, setVer] = useState<"importe" | "porcentaje">("importe");
  let inicio = 0;
  const partes = m.formasDePago.map((forma, i, todas) => {
    const proporcion = forma.totalMinor / m.recibidoMinor;
    const segmento = { ...forma, inicio, proporcion, opacidad: 1 - (i / todas.length) * 0.7 };
    inicio += proporcion;
    return segmento;
  });
  return (
    <section className={tarjetaResultados}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-bold tracking-tight">Cómo te pagan</h3>
          <p className="text-xs text-text-3">Sobre lo recibido, antes de devoluciones</p>
        </div>
        <MenuGrafica grafica="Cómo te pagan">
          <OpcionGrafica titulo="Ver por" valor={ver} onCambio={setVer}
            opciones={[{ valor: "importe", etiqueta: "Importe" }, { valor: "porcentaje", etiqueta: "Porcentaje" }]} />
        </MenuGrafica>
      </div>
      {m.recibidoMinor <= 0 ? <p className="mt-6 text-sm text-text-3">Sin pagos recibidos en este periodo.</p> : <>
        <div className="relative mx-auto my-6 grid aspect-square w-full max-w-[178px] place-items-center">
          <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90 text-brand-ink" aria-hidden>
            {partes.map((p) => <circle key={p.key ?? "otras"} cx="50" cy="50" r="43" pathLength="100"
              stroke="currentColor" strokeWidth="14" fill="none" opacity={p.opacidad}
              strokeDasharray={`${Math.max(0, p.proporcion * 100 - 0.35)} 100`} strokeDashoffset={-p.inicio * 100} />)}
          </svg>
          <div className="relative w-[78%] text-center">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-text-3">Recibido</p>
            <strong className="text-[13px] tabular-nums">{importeResultados(m.recibidoMinor, m.currency)}</strong>
          </div>
        </div>
        <ul className="divide-y">
          {partes.map((p) => <li key={p.key ?? "otras"} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 py-2 text-xs">
            <span className="inline-block size-2 shrink-0 rounded-[2px] bg-brand-ink" style={{ opacity: p.opacidad }} aria-hidden />
            <span className="min-w-0 flex-1 break-words font-semibold">{p.label}</span>
            <span className="tabular-nums">{ver === "importe" ? importeResultados(p.totalMinor, m.currency) : `${(p.proporcion * 100).toFixed(1)} %`}</span>
          </li>)}
        </ul>
      </>}
    </section>
  );
}

function Productos({ moneda: m }: { moneda: PedidosMonedaDto }) {
  const [cuantos, setCuantos] = useState<"5" | "10">("5");
  const [orden, setOrden] = useState<OrdenProductos>("importe");
  const productos = topProductos(m.productosRanking, m.vendidoMinor, Number(cuantos), orden);
  const max = Math.max(1, ...productos.map((p) => p.totalMinor));
  return <section className={tarjetaResultados}>
    <div className="flex items-start justify-between gap-2">
      <div>
        <h3 className="text-base font-bold tracking-tight">Lo más vendido</h3>
        <p className="text-xs text-text-3">Por {orden}, parte de lo vendido</p>
      </div>
      <MenuGrafica grafica="Lo más vendido">
        <OpcionGrafica titulo="Cuántos mostrar" valor={cuantos} onCambio={setCuantos}
          opciones={[{ valor: "5", etiqueta: "5" }, { valor: "10", etiqueta: "10" }]} />
        <OpcionGrafica<OrdenProductos> titulo="Ordenar por" valor={orden} onCambio={setOrden}
          opciones={[{ valor: "importe", etiqueta: "Importe" }, { valor: "unidades", etiqueta: "Unidades" }]} />
      </MenuGrafica>
    </div>
    {productos.length === 0 ? <p className="mt-4 text-sm text-text-3">Sin productos vendidos en este periodo.</p> :
      <ol className="mt-3 space-y-3">{productos.map((p, i) => (
        <li key={p.key ?? "otros"}>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
            <span className="w-4 text-text-3">{i + 1}</span>
            <strong className="min-w-0 flex-1 break-words">{p.label}</strong>
            {orden === "unidades" && p.unidades !== null && <span className="tabular-nums text-text-2">{p.unidades} u.</span>}
            <span className="font-semibold tabular-nums">{importeResultados(p.totalMinor, m.currency)}</span>
            {m.vendidoMinor > 0 && p.totalMinor >= 0 && <span className="w-12 text-right tabular-nums text-text-3">{(p.totalMinor / m.vendidoMinor * 100).toFixed(1)} %</span>}
          </div>
          {p.totalMinor > 0 && <div className="mt-1.5 h-2.5 rounded-full bg-subtle" aria-hidden>
            <div className="h-full rounded-full bg-brand-ink" style={{ width: `${p.totalMinor / max * 100}%` }} />
          </div>}
        </li>
      ))}</ol>}
  </section>;
}

function Deudores({ moneda: m, bandeja }: { moneda: PedidosMonedaDto; bandeja: boolean }) {
  const zona = useZonaNegocio();
  const dinero = (valor: number) => importeResultados(valor, m.currency);
  const sinListar = m.deudores.totalClientes - m.deudores.clientes.length;
  const fila = "flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-2 py-2";
  return <section className={tarjetaResultados}>
    <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
      <div><h3 className="text-base font-bold tracking-tight">Quién te debe</h3>
        <p className="text-xs text-text-3">Saldo de hoy, no cambia con las fechas</p></div>
      <strong className="text-sm tabular-nums" aria-label={`Total: ${dinero(m.porCobrarMinor)}`}>{dinero(m.porCobrarMinor)}</strong>
    </div>
    {m.porCobrarMinor <= 0 ? <p className="mt-4 text-sm text-text-3">No hay saldo por cobrar.</p> :
      <ul className="-mx-2 mt-2 space-y-1">
        {m.deudores.clientes.map((c) => <li key={c.contactId}>
          <Link href={bandeja ? `/inbox?contact=${encodeURIComponent(c.contactId)}` : "/orders?conSaldo=true"}
            className={cn(fila, "hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-subtle text-[10px] font-bold uppercase text-text-2" aria-hidden>
              {c.name.trim().split(/\s+/).slice(0, 2).map((n) => n[0]).join("")}
            </span>
            <span className="min-w-0 flex-1 break-words text-xs">
              <strong>{c.name}</strong>
              <span className="block text-text-3">Último pedido, {formatearFecha(c.ultimoPedidoAt, { zona })}</span>
            </span>
            <span className="text-xs font-semibold tabular-nums">{dinero(c.saldoMinor)}</span>
            <ChevronRight className="size-4 shrink-0 text-text-3" aria-hidden />
          </Link>
        </li>)}
        {m.deudores.otrosMinor > 0 && <li className={fila}>
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-subtle text-xs font-bold text-text-2" aria-hidden>+</span>
          <span className="min-w-0 flex-1 break-words text-xs">
            <strong>Otros</strong>
            <span className="block text-text-3">{sinListar > 0 ? `${sinListar} ${sinListar === 1 ? "cliente más" : "clientes más"}` : "Resto no listado"}</span>
          </span>
          <span className="text-xs font-semibold tabular-nums">{dinero(m.deudores.otrosMinor)}</span>
          <span className="size-4 shrink-0" aria-hidden />
        </li>}
      </ul>}
  </section>;
}

export function PulsoSkeleton({ pedidos, bandeja }: { pedidos: boolean; bandeja: boolean }) {
  return <div role="status" className="grid gap-px rounded-2xl border border-border-strong bg-card p-4 sm:grid-flow-col sm:auto-cols-fr">
    <span className="sr-only">Cargando pendientes de hoy</span>
    {Array.from({ length: (pedidos ? 2 : 0) + Number(bandeja) }, (_, i) => <Hueso key={i} className="my-1 h-[80px] w-full" />)}
  </div>;
}
