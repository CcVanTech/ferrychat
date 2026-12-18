"use client";

import { useState } from "react";
import { chip, SELECT, TD, TH } from "@/components/ferrychat-inventario/comunes";
import { descargarCsv } from "@/components/ferrychat-contactos/csv";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { aDiaLocal, estadoDePago, saldoDePedido } from "@/lib/envios";
import { formatMoneyCents, formatTotales } from "@/lib/money";
import { folioPedido } from "@/lib/pedidos-ui";
import { normalizeText } from "@/lib/search";
import { cn } from "@/lib/utils";
import type { Pedido } from "./pedidos";

export const ESTADO: Record<string, [string, string]> = {
  borrador: ["Borrador", "border-border-strong text-text-2"],
  confirmado: ["Confirmado", "border-success-soft bg-success-tint text-success-text"],
  preparando: ["Preparando", "border-warning-soft bg-warning-tint text-warning-text"],
  entregado: ["Entregado", "border-success-soft bg-success-tint text-success-text"],
  cancelado: ["Cancelado", "border-danger-soft bg-danger-tint text-danger-text"],
};
const PILDORA = "inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold";

export function ChipPago({ p }: { p: Pedido }) {
  const estado = estadoDePago(p);
  const falta = saldoDePedido(p);
  if (estado === "nada") return <span className="text-text-3">—</span>;
  if (estado === "completo") return <span className={`${PILDORA} border-success-soft bg-success-tint text-success-text`}>Pago completo</span>;
  if (estado === "abono") return <span className={`${PILDORA} border-warning-soft bg-warning-tint text-warning-text`}>Solo abono · debe {formatMoneyCents(falta, p.currency)}</span>;
  return <span className={`${PILDORA} border-danger-soft bg-danger-tint text-danger-text`}>Debe {formatMoneyCents(falta, p.currency)}</span>;
}

const tarjeta = (titulo: string, valor: string, clase = "bg-subtle") => (
  <div className={cn("flex-1 rounded-lg px-3 py-2", clase)}><p className="text-xs text-text-2">{titulo}</p><p className="text-base font-bold tabular-nums">{valor}</p></div>
);

export function Lista({
  pedidos, onAbrir, onRepetir, onNuevo, puedeCrear,
}: { pedidos: Pedido[]; onAbrir: (id: string, el: HTMLElement) => void; onRepetir: (id: string) => void; onNuevo: () => void; puedeCrear: boolean }) {
  const [texto, setTexto] = useState("");
  const [estado, setEstado] = useState("");
  const [pago, setPago] = useState("");
  const [entrega, setEntrega] = useState("");
  const [desde, setDesde] = useState("");
  const [conSaldo, setConSaldo] = useState(false);
  const q = normalizeText(texto.trim());
  const visibles = pedidos.filter((p) =>
    (!q || normalizeText(`${folioPedido(p.id)} ${p.id} ${p.contactName}`).includes(q)) &&
    (!estado || p.status === estado) &&
    (!pago || estadoDePago(p) === pago) &&
    (!entrega || p.deliveryType === entrega) &&
    (!desde || aDiaLocal(new Date(p.createdAt)) >= desde) &&
    (!conSaldo || saldoDePedido(p) > 0)
  );

  const hoy = aDiaLocal(new Date());
  const porMoneda = new Map<string, number>();
  for (const p of pedidos) { const s = saldoDePedido(p); if (s > 0) porMoneda.set(p.currency, (porMoneda.get(p.currency) ?? 0) + s); }
  const porCobrar = formatTotales([...porMoneda].map(([currency, saldoMinor]) => ({ currency, saldoMinor }))) || "$0,00";

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {tarjeta("Por preparar", String(pedidos.filter((p) => p.status === "confirmado").length))}
        {tarjeta("Por enviar", String(pedidos.filter((p) => p.status === "preparando").length), "bg-warning-tint")}
        {tarjeta("Entregados hoy", String(pedidos.filter((p) => p.status === "entregado" && aDiaLocal(new Date(p.createdAt)) === hoy).length), "bg-success-tint")}
        {tarjeta("Por cobrar", porCobrar, "bg-danger-tint")}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Nº de pedido o cliente" placeholder="Nº de pedido o cliente" className="h-9 w-60" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <select aria-label="Estado" className={SELECT} value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="">Estado</option>
          {Object.entries(ESTADO).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}
        </select>
        <select aria-label="Pago" className={SELECT} value={pago} onChange={(e) => setPago(e.target.value)}>
          <option value="">Pago</option><option value="sin_pagar">Sin pagar</option><option value="abono">Solo abono</option><option value="completo">Pago completo</option>
        </select>
        <select aria-label="Entrega" className={SELECT} value={entrega} onChange={(e) => setEntrega(e.target.value)}>
          <option value="">Entrega</option><option value="domicilio">A domicilio</option><option value="retiro">Retiro en tienda</option>
        </select>
        <label className="flex items-center gap-2 text-xs text-text-2">Desde <Input type="date" className="h-9 w-40" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
        <button type="button" aria-pressed={conSaldo} className={chip(conSaldo)} onClick={() => setConSaldo((v) => !v)}>Con saldo</button>
        <span className="ml-auto flex gap-2">
          <Button variant="outline" className="h-9" onClick={() => descargarCsv("pedidos.csv", [["Pedido", "Cliente", "Fecha", "Estado", "Entrega", "Total", "Saldo"], ...visibles.map((p) => [folioPedido(p.id), p.contactName, aDiaLocal(new Date(p.createdAt)), ESTADO[p.status]?.[0] ?? p.status, p.deliveryType, (p.totalMinor / 100).toFixed(2), (saldoDePedido(p) / 100).toFixed(2)])])}>Exportar</Button>
          <Button className="h-9" disabled={!puedeCrear} onClick={onNuevo}>+ Nuevo pedido</Button>
        </span>
      </div>
      {visibles.length === 0 ? (
        <p className="py-8 text-center text-sm text-text-3">{pedidos.length === 0 ? "Todavía no hay pedidos." : "No hay pedidos con estos filtros."}</p>
      ) : (
        <table className="w-full border-collapse">
          <thead><tr>{["Pedido", "Cliente", "Fecha", "Estado", "Entrega", "Pago", "Total"].map((h) => <th key={h} className={TH}>{h}</th>)}<th className={TH}><span className="sr-only">Abrir</span></th></tr></thead>
          <tbody>
            {visibles.map((p) => {
              const [nombre, clase] = ESTADO[p.status] ?? [p.status, ""];
              return (
                <tr key={p.id}>
                  <td className={`${TD} font-bold`}>{folioPedido(p.id)}</td>
                  <td className={TD}>{p.contactName}</td>
                  <td className={`${TD} whitespace-nowrap`}>{new Date(p.createdAt).toLocaleDateString("es-EC", { day: "2-digit", month: "short" }).replace(/\./g, "")}</td>
                  <td className={TD}><span className={`${PILDORA} ${clase}`}>{nombre}</span></td>
                  <td className={`${TD} whitespace-nowrap`}>{p.deliveryType === "domicilio" ? "🚚 Domicilio" : "🏬 Retiro"}</td>
                  <td className={TD}><ChipPago p={p} /></td>
                  <td className={`${TD} whitespace-nowrap font-bold tabular-nums`}>{p.status === "borrador" ? "Por confirmar" : formatMoneyCents(p.totalMinor, p.currency)}</td>
                  <td className={`${TD} text-right`}>
                    <Button variant="outline" className="h-8 px-3" onClick={(e) => onAbrir(p.id, e.currentTarget)}>{p.status === "cancelado" ? "Ver" : "Abrir"}</Button>
                    {p.status === "entregado" && <Button variant="ghost" className="ml-1 h-8 px-3" onClick={() => onRepetir(p.id)}>Repetir</Button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="text-xs text-text-2">{visibles.length} de {pedidos.length} pedidos</p>
    </div>
  );
}
