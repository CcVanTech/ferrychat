"use client";

import { useEffect, useState } from "react";
import type { Cliente, Compra } from "@/components/ferrychat-contactos/contactos";
import { descargarCsv } from "@/components/ferrychat-contactos/csv";
import { chip, TD, TH } from "@/components/ferrychat-inventario/comunes";
import { Button } from "@/components/ui/button";
import { aDiaLocal, saldoDePedido } from "@/lib/envios";
import { ETIQUETA_ORIGEN, type Origen } from "@/lib/direccion";
import { formatTotales } from "@/lib/money";

type Tablero = { stages: Array<{ id: string; name: string; kind: string }>; leads: Array<{ stageId: string; amountCents: number | null; currency: string | null }> };
type Promo = { code: string; uses: number };
type Pedido = Compra & { promoCode: string | null; discountMinor: number };

const RANGOS = [["hoy", "Hoy"], ["7", "7 días"], ["mes", "Este mes"]] as const;
const pedir = async <T,>(url: string): Promise<T | null> => { const r = await fetch(url).catch(() => null); return r?.ok ? ((await r.json()) as T) : null; };

const porMoneda = (lista: Pedido[], valor: (p: Pedido) => number) => {
  const m = new Map<string, number>();
  for (const p of lista) m.set(p.currency, (m.get(p.currency) ?? 0) + valor(p));
  return [...m].map(([currency, saldoMinor]) => ({ currency, saldoMinor }));
};
const texto = (l: Pedido[], v: (p: Pedido) => number) => formatTotales(porMoneda(l, v)) || "—";

/** Pipeline › Resultados: lo vendido, el cierre y de dónde vienen los clientes. */
export function Resultados() {
  const [rango, setRango] = useState<(typeof RANGOS)[number][0]>("mes");
  const [datos, setDatos] = useState<{ pedidos: Pedido[]; clientes: Cliente[]; tablero: Tablero; promos: Promo[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void Promise.all([
      pedir<{ orders: Pedido[] }>("/api/contacts/purchases"), pedir<{ contacts: Cliente[] }>("/api/contacts/directory"),
      pedir<Tablero>("/api/pipeline/board"), pedir<{ promos: Promo[] }>("/api/promos"),
    ]).then(([p, c, t, pr]) => {
      if (!p || !c || !t || !pr) { setError("No se pudieron cargar los resultados."); return; }
      setDatos({ pedidos: p.orders, clientes: c.contacts, tablero: t, promos: pr.promos });
    });
  }, []);

  if (error) return <p role="alert" className="text-sm text-danger-text">{error}</p>;
  if (!datos) return <p role="status" className="text-sm text-text-3">Cargando resultados…</p>;

  const hoy = new Date();
  const inicio = rango === "hoy" ? aDiaLocal(hoy) : rango === "7" ? aDiaLocal(new Date(hoy.getTime() - 6 * 86_400_000)) : `${aDiaLocal(hoy).slice(0, 8)}01`;
  const ventas = datos.pedidos.filter((p) => !["borrador", "cancelado"].includes(p.status) && aDiaLocal(new Date(p.createdAt)) >= inicio);
  const ganadas = datos.tablero.stages.filter((s) => s.kind === "won").flatMap((s) => datos.tablero.leads.filter((l) => l.stageId === s.id)).length;
  const perdidas = datos.tablero.stages.filter((s) => s.kind === "lost").flatMap((s) => datos.tablero.leads.filter((l) => l.stageId === s.id)).length;
  const cierre = ganadas + perdidas > 0 ? Math.round((ganadas * 100) / (ganadas + perdidas)) : 0;
  const conCodigo = ventas.filter((p) => p.promoCode);
  const total = ventas.reduce((s, p) => s + p.totalMinor, 0);

  const origenes = [...Object.keys(ETIQUETA_ORIGEN), "sin"].map((o) => {
    const k = o === "sin" ? null : o;
    const suyas = ventas.filter((p) => (p.origin ?? null) === k);
    const clientes = datos.clientes.filter((c) => (c.origin ?? null) === k && !c.archivedAt);
    const codigos = [...new Set(conCodigo.filter((p) => (p.origin ?? null) === k).map((p) => p.promoCode))];
    const monto = suyas.reduce((s, p) => s + p.totalMinor, 0);
    return {
      nombre: k ? ETIQUETA_ORIGEN[k as Origen] : "Sin dato", clientes: clientes.length, ventas: suyas.length,
      importe: texto(suyas, (p) => p.totalMinor), pct: total ? Math.round((monto * 100) / total) : 0,
      codigos: codigos.length ? codigos.map((c) => `${c} · ${conCodigo.filter((p) => p.promoCode === c).length} canjes`).join(", ") : "Sin código",
    };
  }).filter((o) => o.clientes > 0 || o.ventas > 0).sort((a, b) => b.pct - a.pct);

  const enCurso = datos.tablero.stages.filter((s) => s.kind === "open");
  const enEtapa = (id: string) => datos.tablero.leads.filter((l) => l.stageId === id);
  const caja = (t: string, v: string, c = "bg-subtle") => <div className={`flex-1 rounded-lg px-3 py-2 ${c}`}><p className="text-xs text-text-2">{t}</p><p className="text-base font-bold tabular-nums">{v}</p></div>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {RANGOS.map(([id, e]) => <button key={id} type="button" aria-pressed={rango === id} className={chip(rango === id)} onClick={() => setRango(id)}>{e}</button>)}
        <Button variant="outline" className="ml-auto h-9" onClick={() => descargarCsv("resultados.csv", [["Origen", "Clientes", "Ventas", "Importe"], ...origenes.map((o) => [o.nombre, o.clientes, o.ventas, o.importe])])}>Exportar</Button>
      </div>
      <div className="flex gap-2">
        {caja("Vendido", texto(ventas, (p) => p.totalMinor))}
        {caja("Cierre", `${cierre} %`)}
        {caja("Canjes", String(conCodigo.length))}
        {caja("Por cobrar", texto(ventas.filter((p) => saldoDePedido(p) > 0), (p) => saldoDePedido(p)), "bg-danger-tint")}
      </div>
      <section aria-label="Origen del cliente por red social">
        <h3 className="kicker mb-1 text-text-2">Origen del cliente por red social</h3>
        {origenes.length === 0 && <p className="py-4 text-sm text-text-3">Todavía no hay clientes con origen.</p>}
        {origenes.map((o) => (
          <div key={o.nombre} className="mb-3 text-[13px]">
            <div className="flex justify-between gap-2"><b>{o.nombre}</b><span className="tabular-nums">{o.clientes} clientes · {o.ventas} ventas · <b>{o.importe}</b></span></div>
            <div className="mt-1 h-2 rounded bg-subtle"><div className="h-2 rounded bg-brand" style={{ width: `${o.pct}%` }} /></div>
            <p className="text-xs text-text-2">{o.codigos}</p>
          </div>
        ))}
      </section>
      <section aria-label="Tratos por etapa">
        <h3 className="kicker mb-1 text-text-2">Tratos por etapa hoy</h3>
        <table className="w-full border-collapse">
          <thead><tr>{["Etapa", "Tratos", "Monto"].map((h) => <th key={h} className={TH}>{h}</th>)}</tr></thead>
          <tbody>
            {[...enCurso, ...datos.tablero.stages.filter((s) => s.kind !== "open")].map((s) => {
              const m = new Map<string, number>();
              for (const l of enEtapa(s.id)) if (l.amountCents !== null) m.set(l.currency ?? "USD", (m.get(l.currency ?? "USD") ?? 0) + l.amountCents);
              return (
                <tr key={s.id}><td className={TD}>{s.name}</td><td className={TD}>{enEtapa(s.id).length}</td><td className={`${TD} tabular-nums`}>{formatTotales([...m].map(([currency, saldoMinor]) => ({ currency, saldoMinor }))) || "—"}</td></tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <p className="text-xs text-text-3">El origen lo llena quien atiende, en la ficha del cliente. {datos.promos.length > 0 && `Códigos creados: ${datos.promos.length}.`}</p>
    </div>
  );
}
