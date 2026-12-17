"use client";

import Link from "next/link";
import { useState } from "react";
import { chip, SELECT, TD, TH } from "@/components/ferrychat-inventario/comunes";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { ETIQUETA_ORIGEN, type Origen } from "@/lib/direccion";
import { formatMoneyCents, formatTotales } from "@/lib/money";
import { folioPedido } from "@/lib/pedidos-ui";
import { normalizeText } from "@/lib/search";
import { descargarCsv } from "./csv";
import type { Compra } from "./contactos";

const diaCorto = (iso: string) =>
  new Date(iso).toLocaleDateString("es-EC", { day: "2-digit", month: "short" }).replace(/\./g, "");
/** AAAA-MM-DD en la hora local, para comparar con los campos de fecha. */
const diaLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

const debe = (c: Compra) =>
  c.status !== "borrador" && c.status !== "cancelado" ? Math.max(0, c.totalMinor - c.paidMinor) : 0;
const entrega = (c: Compra): [string, string] =>
  c.status === "entregado" ? ["Entregado", "border-success-soft bg-success-tint text-success-text"]
  : c.status === "borrador" ? ["Borrador", "border-border-strong text-text-2"]
  : c.status === "cancelado" ? ["Cancelado", "border-danger-soft bg-danger-tint text-danger-text"]
  : [c.deliveryType === "domicilio" ? "Por enviar" : "Por retirar", "border-warning-soft bg-warning-tint text-warning-text"];
const PILDORA = "inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold";

/** Una fila por pedido; «Cobrar» abre ese pedido. */
export function Compras({ compras }: { compras: Compra[] }) {
  const [texto, setTexto] = useState("");
  const [pago, setPago] = useState("");
  const [estado, setEstado] = useState("");
  const [desde, setDesde] = useState("");
  const q = normalizeText(texto.trim());
  const visibles = compras.filter((c) =>
    (!q || normalizeText(`${c.contactName} ${c.taxId ?? ""} ${folioPedido(c.id)} ${c.productos}`).includes(q)) &&
    (!pago || (pago === "debe" ? debe(c) > 0 : c.status !== "cancelado" && c.totalMinor > 0 && c.paidMinor >= c.totalMinor)) &&
    (!estado || entrega(c)[0] === estado) &&
    (!desde || diaLocal(new Date(c.createdAt)) >= desde)
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Cliente, cédula, Nº pedido o producto" placeholder="Cliente, cédula, Nº pedido o producto" className="h-9 w-72" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <select aria-label="Pago" className={SELECT} value={pago} onChange={(e) => setPago(e.target.value)}>
          <option value="">Pago</option><option value="debe">Debe</option><option value="completo">Pago completo</option>
        </select>
        <select aria-label="Entrega" className={SELECT} value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="">Entrega</option>
          {["Por enviar", "Por retirar", "Entregado", "Borrador", "Cancelado"].map((x) => <option key={x}>{x}</option>)}
        </select>
        <label className="flex items-center gap-2 text-xs text-text-2">Desde
          <Input type="date" className="h-9 w-40" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
      </div>
      {visibles.length === 0 ? (
        <p className="py-8 text-center text-sm text-text-3">No hay pedidos con estos filtros.</p>
      ) : (
        <table className="w-full border-collapse">
          <thead><tr>{["Fecha", "Pedido", "Cliente", "Productos", "Total", "Pago", "Entrega"].map((h) => <th key={h} className={TH}>{h}</th>)}<th className={TH}><span className="sr-only">Acción</span></th></tr></thead>
          <tbody>
            {visibles.map((c) => {
              const falta = debe(c);
              const [etiqueta, clase] = entrega(c);
              return (
                <tr key={c.id}>
                  <td className={`${TD} whitespace-nowrap`}>{diaCorto(c.createdAt)}</td>
                  <td className={TD}>{folioPedido(c.id)}</td>
                  <td className={TD}>{c.contactName}</td>
                  <td className={`${TD} max-w-[18rem] truncate`} title={c.productos}>{c.productos || "—"}</td>
                  <td className={`${TD} whitespace-nowrap tabular-nums`}>{formatMoneyCents(c.totalMinor, c.currency)}</td>
                  <td className={TD}>
                    {falta > 0 ? <span className={`${PILDORA} border-danger-soft bg-danger-tint text-danger-text`}>Debe {formatMoneyCents(falta, c.currency)}</span>
                      : c.status === "borrador" || c.status === "cancelado" ? "—"
                      : <span className={`${PILDORA} border-success-soft bg-success-tint text-success-text`}>Pago completo</span>}
                  </td>
                  <td className={TD}><span className={`${PILDORA} ${clase}`}>{etiqueta}</span></td>
                  <td className={`${TD} text-right`}>
                    <Link href={`/orders#pedido=${c.id}`} className={cn(buttonVariants({ variant: falta > 0 ? "default" : "outline" }), "h-8 px-3")}>{falta > 0 ? "Cobrar" : "Ver"}</Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="text-xs text-text-2">{visibles.length} de {compras.length} pedidos</p>
    </div>
  );
}

const RANGOS = [["hoy", "Hoy"], ["7", "7 días"], ["mes", "Este mes"], ["otro", "Personalizado"]] as const;

/** Ventas del periodo (pedidos confirmados en adelante), por cliente y por origen. */
export function Ventas({ compras }: { compras: Compra[] }) {
  const [rango, setRango] = useState<(typeof RANGOS)[number][0]>("mes");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const hoy = new Date();
  const inicio = rango === "hoy" ? diaLocal(hoy)
    : rango === "7" ? diaLocal(new Date(hoy.getTime() - 6 * 86_400_000))
    : rango === "mes" ? `${diaLocal(hoy).slice(0, 8)}01`
    : desde;
  const fin = rango === "otro" ? hasta : diaLocal(hoy);
  const ventas = compras.filter((c) => {
    if (c.status === "borrador" || c.status === "cancelado") return false;
    const d = diaLocal(new Date(c.createdAt));
    return (!inicio || d >= inicio) && (!fin || d <= fin);
  });

  // Cada moneda se suma por separado: nunca se mezclan.
  const sumar = (lista: Compra[], valor: (c: Compra) => number) => {
    const m = new Map<string, number>();
    for (const c of lista) m.set(c.currency, (m.get(c.currency) ?? 0) + valor(c));
    return [...m].map(([currency, saldoMinor]) => ({ currency, saldoMinor }));
  };
  const texto = (lista: Compra[], valor: (c: Compra) => number) => formatTotales(sumar(lista, valor)) || "—";

  const porCliente = [...new Set(ventas.map((c) => c.contactId))].map((id) => {
    const suyas = ventas.filter((c) => c.contactId === id);
    return { id, nombre: suyas[0]!.contactName, n: suyas.length, total: texto(suyas, (c) => c.totalMinor), falta: sumar(suyas, debe).filter((t) => t.saldoMinor > 0) };
  }).sort((a, b) => b.n - a.n);
  const total = ventas.reduce((s, c) => s + c.totalMinor, 0);
  const porOrigen = [...new Set(ventas.map((c) => c.origin))].map((o) => {
    const suyas = ventas.filter((c) => c.origin === o);
    const suma = suyas.reduce((s, c) => s + c.totalMinor, 0);
    return { origen: o ? ETIQUETA_ORIGEN[o as Origen] : "Sin dato", monto: texto(suyas, (c) => c.totalMinor), pct: total ? Math.round((suma * 100) / total) : 0 };
  }).sort((a, b) => b.pct - a.pct);

  const exportar = () =>
    descargarCsv("ventas.csv", [
      ["Fecha", "Pedido", "Cliente", "Total", "Cobrado", "Moneda"],
      ...ventas.map((c) => [diaLocal(new Date(c.createdAt)), folioPedido(c.id), c.contactName, (c.totalMinor / 100).toFixed(2), (c.paidMinor / 100).toFixed(2), c.currency]),
    ]);

  const tarjeta = (titulo: string, valor: string, clase = "bg-subtle") => (
    <div className={`rounded-lg p-3 ${clase}`}><p className="text-xs text-text-2">{titulo}</p><p className="text-base font-bold tabular-nums">{valor}</p></div>
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {RANGOS.map(([id, etiqueta]) => (
          <button key={id} type="button" aria-pressed={rango === id} className={chip(rango === id)} onClick={() => setRango(id)}>{etiqueta}</button>
        ))}
        {rango === "otro" && (
          <>
            <Input type="date" aria-label="Desde" className="h-9 w-40" value={desde} onChange={(e) => setDesde(e.target.value)} />
            <Input type="date" aria-label="Hasta" className="h-9 w-40" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </>
        )}
        <span className="ml-auto flex gap-2">
          <Button variant="outline" className="h-9" onClick={() => setRango("hoy")}>Volver a hoy</Button>
          <Button variant="outline" className="h-9" onClick={exportar}>Exportar</Button>
        </span>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {tarjeta("Ventas", texto(ventas, (c) => c.totalMinor))}
        {tarjeta("Cobrado", texto(ventas, (c) => Math.min(c.paidMinor, c.totalMinor)), "bg-success-tint")}
        {tarjeta("Por cobrar", texto(ventas, debe), "bg-warning-tint")}
        {tarjeta("Pedidos", String(ventas.length))}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <section aria-label="Histórico por cliente">
          <h3 className="kicker mb-1 text-text-2">Histórico por cliente</h3>
          <table className="w-full border-collapse">
            <thead><tr>{["Cliente", "Pedidos", "Total", "Saldo"].map((h) => <th key={h} className={TH}>{h}</th>)}</tr></thead>
            <tbody>
              {porCliente.map((c) => (
                <tr key={c.id}>
                  <td className={TD}>{c.nombre}</td>
                  <td className={TD}>{c.n}</td>
                  <td className={`${TD} tabular-nums`}>{c.total}</td>
                  <td className={TD}>
                    {c.falta.length > 0 ? <span className={`${PILDORA} border-danger-soft bg-danger-tint text-danger-text`}>Debe {formatTotales(c.falta)}</span>
                      : <span className={`${PILDORA} border-success-soft bg-success-tint text-success-text`}>Al día</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {porCliente.length === 0 && <p className="py-4 text-sm text-text-3">Sin ventas en este periodo.</p>}
        </section>
        <section aria-label="Ventas por origen">
          <h3 className="kicker mb-1 text-text-2">Ventas por origen</h3>
          {porOrigen.map((o) => (
            <div key={o.origen} className="mb-2 text-[13px]">
              <div className="flex justify-between gap-2"><span>{o.origen}</span><span className="tabular-nums">{o.monto} · {o.pct}%</span></div>
              <div className="mt-1 h-2 rounded bg-subtle"><div className="h-2 rounded bg-brand" style={{ width: `${o.pct}%` }} /></div>
            </div>
          ))}
          {porOrigen.length === 0 && <p className="py-4 text-sm text-text-3">Sin ventas en este periodo.</p>}
        </section>
      </div>
      <p className="text-xs text-text-3">Para el detalle de cada pedido, ver <Link href="/orders" className="underline">Pedidos</Link>.</p>
    </div>
  );
}
