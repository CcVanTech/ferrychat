"use client";

import { useState } from "react";
import { chip, enviar, SELECT, TD, TH } from "@/components/ferrychat-inventario/comunes";
import { Button } from "@/components/ui/button";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { Input } from "@/components/ui/input";
import { aDiaLocal, cuadricula, esEnvio, estadoDeEnvio, ETIQUETA_ENVIO, MAX_POR_HOJA, MIN_POR_HOJA, NOMBRE_FORMATO, saldoDePedido, semanaDe, type FormatoEtiqueta } from "@/lib/envios";
import { formatTotales } from "@/lib/money";
import { folioPedido } from "@/lib/pedidos-ui";
import { cn } from "@/lib/utils";
import { ChipPago } from "./lista";
import { Etiqueta, Hojas, type AjustesEtiqueta, type DatosEtiqueta } from "./etiquetas";
import type { Pedido } from "./pedidos";

const TONO = {
  pendiente: "border-warning-soft bg-warning-tint text-warning-text",
  preparando: "border-warning-soft bg-warning-tint text-warning-text",
  en_camino: "border-brand bg-brand-tint text-brand-ink",
  entregado: "border-success-soft bg-success-tint text-success-text",
} as const;

const aEtiqueta = (p: Pedido, fragil: boolean): DatosEtiqueta => ({
  id: p.id, folio: folioPedido(p.id), nombre: p.contactName, telefono: p.contactPhone, direccion: p.deliveryAddress,
  saldoMinor: saldoDePedido(p), currency: p.currency, fragil,
});

export function Envios({
  pedidos, ajustes, onAjustes, onAbrir, onCambio, onImprimir, onAviso,
}: {
  pedidos: Pedido[]; ajustes: AjustesEtiqueta; onAjustes: (a: AjustesEtiqueta) => void;
  onAbrir: (id: string) => void; onCambio: () => Promise<void>;
  onImprimir: (e: DatosEtiqueta[], salto: number) => void; onAviso: (t: string) => void;
}) {
  const [semana, setSemana] = useState(0);
  const [dia, setDia] = useState<string>("todos");
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [fragil, setFragil] = useState(false);
  const [salto, setSalto] = useState(0);
  const [vista, setVista] = useState(false);
  const [ajustando, setAjustando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  const envios = pedidos.filter(esEnvio);
  const dias = semanaDe(new Date(), semana);
  const enSemana = (p: Pedido) => !p.shipDate || dias.some((d) => d.fecha === p.shipDate);
  const visibles = envios.filter((p) =>
    dia === "todos" ? enSemana(p) || p.shipDate === null : dia === "sin" ? !p.shipDate : p.shipDate === dia
  ).filter((p) => !(p.status === "entregado" && dia === "todos" && p.shipDate === null));
  const elegidos = visibles.filter((p) => marcados.has(p.id));
  const debenElegidos = elegidos.filter((p) => saldoDePedido(p) > 0);
  const etiquetas = elegidos.map((p) => aEtiqueta(p, fragil));
  const hoy = aDiaLocal(new Date());

  const marcar = (id: string) => setMarcados((m) => { const s = new Set(m); if (s.has(id)) s.delete(id); else s.add(id); return s; });

  async function lote(texto: string, accion: (p: Pedido) => Promise<string | null>) {
    setOcupado(true); setError("");
    const fallos = [];
    for (const p of elegidos) { const f = await accion(p); if (f) fallos.push(`${folioPedido(p.id)}: ${f}`); }
    setOcupado(false);
    if (fallos.length) setError(fallos.join(" · ")); else onAviso(texto);
    setMarcados(new Set());
    await onCambio();
  }
  const estado = (id: string, status: "preparando" | "entregado") => enviar(`/api/orders/${encodeURIComponent(id)}/status`, "PATCH", { status });
  const enCamino = (p: Pedido) => enviar(`/api/orders/${encodeURIComponent(p.id)}/envio`, "PUT", { shipmentState: "en_camino" });
  const entregar = async (p: Pedido) => (p.status === "entregado" ? null : (p.status === "confirmado" ? await estado(p.id, "preparando") : null) ?? (await estado(p.id, "entregado")));

  const porCobrarSeleccion = formatTotales(
    Object.entries(Object.groupBy(debenElegidos, (p) => p.currency)).map(([currency, l]) => ({ currency, saldoMinor: (l ?? []).reduce((s, p) => s + saldoDePedido(p), 0) }))
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <b className="text-xs text-text-2">Despacho por día:</b>
        <button type="button" aria-pressed={dia === "todos"} className={chip(dia === "todos")} onClick={() => setDia("todos")}>Todos</button>
        {dias.map((d) => (
          <button key={d.fecha} type="button" aria-pressed={dia === d.fecha} title={d.fecha} className={cn(chip(dia === d.fecha), d.fecha === hoy && "underline")} onClick={() => setDia(d.fecha)}>
            {d.corto} {d.fecha.slice(8)}
          </button>
        ))}
        <button type="button" aria-pressed={dia === "sin"} className={chip(dia === "sin")} onClick={() => setDia("sin")}>Sin fecha</button>
        <Button variant="ghost" className="h-8 px-2" aria-label="Semana anterior" onClick={() => { setSemana((s) => s - 1); setDia("todos"); }}>‹</Button>
        <Button variant="ghost" className="h-8 px-2" aria-label="Semana siguiente" onClick={() => { setSemana((s) => s + 1); setDia("todos"); }}>›</Button>
      </div>
      {error && <p role="alert" className="text-[13px] text-danger-text">{error}</p>}
      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-2">
          {visibles.length === 0 ? (
            <p className="py-8 text-center text-sm text-text-3">No hay envíos para este día.</p>
          ) : (
            <table className="w-full border-collapse">
              <thead><tr><th className={TH}><span className="sr-only">Elegir</span></th>{["Pedido / Cliente", "Dirección", "Estado", "Pago"].map((h) => <th key={h} className={TH}>{h}</th>)}</tr></thead>
              <tbody>
                {visibles.map((p) => {
                  const e = estadoDeEnvio(p);
                  return (
                    <tr key={p.id}>
                      <td className={TD}><input type="checkbox" aria-label={`Elegir ${folioPedido(p.id)}`} checked={marcados.has(p.id)} onChange={() => marcar(p.id)} /></td>
                      <td className={TD}>
                        <button type="button" onClick={() => onAbrir(p.id)} className="font-bold hover:underline">{folioPedido(p.id)}</button>
                        <span className="block text-xs text-text-3">{p.contactName}</span>
                      </td>
                      <td className={`${TD} max-w-[14rem]`}>{p.deliveryAddress || <span className="text-danger-text">Sin dirección</span>}</td>
                      <td className={TD}><span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONO[e]}`}>{ETIQUETA_ENVIO[e]}</span></td>
                      <td className={TD}><ChipPago p={p} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="h-9" disabled={ocupado || elegidos.length === 0} onClick={() => void lote("Marcados en camino.", enCamino)}>Marcar en camino</Button>
            <Button variant="outline" className="h-9" disabled={ocupado || elegidos.length === 0} onClick={() => void lote("Marcados como entregados.", entregar)}>Marcar entregado</Button>
          </div>
          {debenElegidos.length > 0 && (
            <p role="status" className="rounded-lg border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] font-semibold text-danger-text">
              ⚠ {debenElegidos.length} {debenElegidos.length === 1 ? "seleccionado debe" : "seleccionados deben"} dinero ({porCobrarSeleccion}): cobrar antes de enviar
            </p>
          )}
        </div>
        <aside aria-label="Etiquetas" className="space-y-3 rounded-lg bg-subtle p-3">
          <b className="text-sm">Vista previa · etiquetas</b>
          <div className="flex flex-wrap items-center gap-1.5">
            {(["a4", "termica"] as FormatoEtiqueta[]).map((f) => (
              <button key={f} type="button" aria-pressed={ajustes.formato === f} className={chip(ajustes.formato === f)} onClick={() => onAjustes({ ...ajustes, formato: f })}>{NOMBRE_FORMATO[f]}</button>
            ))}
            <label className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" checked={fragil} onChange={(e) => setFragil(e.target.checked)} /> Frágil</label>
          </div>
          {ajustes.formato === "a4" && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-text-2">
              <label className="flex items-center gap-2">Etiquetas por hoja
                <select aria-label="Etiquetas por hoja" className={SELECT} value={ajustes.porHoja} onChange={(e) => { onAjustes({ ...ajustes, porHoja: Number(e.target.value) }); setSalto(0); }}>
                  {Array.from({ length: MAX_POR_HOJA - MIN_POR_HOJA + 1 }, (_, i) => MIN_POR_HOJA + i).map((n) => { const c = cuadricula(n); return <option key={n} value={n}>{n} ({c.columnas}×{c.filas})</option>; })}
                </select>
              </label>
              <label className="flex items-center gap-2">Empezar en la casilla
                <select className={SELECT} value={Math.min(salto, ajustes.porHoja - 1)} onChange={(e) => setSalto(Number(e.target.value))}>{Array.from({ length: ajustes.porHoja }, (_, n) => <option key={n} value={n}>{n + 1}</option>)}</select>
              </label>
            </div>
          )}
          {elegidos.length === 0 ? (
            <p className="text-xs text-text-3">Elija pedidos de la lista para ver sus etiquetas.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {etiquetas.slice(0, 2).map((d) => (
                <div key={d.id} className="origin-top-left" style={{ zoom: ajustes.formato === "termica" ? 0.55 : 0.8, border: "1px dashed #94A3B8" }}>
                  <Etiqueta d={d} remitente={ajustes.remitente} formato={ajustes.formato} porHoja={ajustes.porHoja} saldo={ajustes.saldo} telefonoCliente={ajustes.telefonoCliente} />
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button className="h-9" disabled={elegidos.length === 0} onClick={() => onImprimir(etiquetas, ajustes.formato === "a4" ? salto : 0)}>🖨 Imprimir {elegidos.length} {elegidos.length === 1 ? "etiqueta" : "etiquetas"}</Button>
            <Button variant="outline" className="h-9" disabled={elegidos.length === 0} onClick={() => setVista(true)}>Vista previa</Button>
            <Button variant="outline" className="h-9" onClick={() => setAjustando(true)}>Ajustar</Button>
          </div>
          <p className="text-xs text-text-2">Se imprime con el diálogo de la computadora (USB, Wi-Fi o Bluetooth ya instaladas). Imprima al 100 %, sin «ajustar a la página».</p>
        </aside>
      </div>
      {vista && (
        <DialogoModal etiquetadoPor="vista-titulo" onCerrar={() => setVista(false)} className="max-h-[92vh] w-[min(900px,96vw)] overflow-auto rounded-xl border bg-subtle p-4 shadow-pop">
          <div className="mb-2 flex items-center justify-between"><h2 id="vista-titulo" className="text-base font-bold">Vista previa de impresión · tamaño real</h2><Button variant="outline" className="h-9" onClick={() => setVista(false)}>Cerrar</Button></div>
          <div className="space-y-3">
            <Hojas etiquetas={etiquetas} ajustes={ajustes} salto={ajustes.formato === "a4" ? salto : 0} />
          </div>
        </DialogoModal>
      )}
      {ajustando && (
        <DialogoModal etiquetadoPor="ajustes-titulo" onCerrar={() => setAjustando(false)} className="w-[min(460px,95vw)] space-y-3 rounded-xl border bg-background p-4 shadow-pop">
          <h2 id="ajustes-titulo" className="text-base font-bold">Ajustar etiquetas</h2>
          {(["nombre", "direccion", "telefono"] as const).map((k) => (
            <label key={k} className="block text-xs font-semibold text-text-2">{k === "nombre" ? "Remitente (su negocio)" : k === "direccion" ? "Dirección del remitente" : "Teléfono del remitente"}
              <Input className="mt-1" maxLength={120} value={ajustes.remitente[k]} onChange={(e) => onAjustes({ ...ajustes, remitente: { ...ajustes.remitente, [k]: e.target.value } })} />
            </label>
          ))}
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={ajustes.telefonoCliente} onChange={(e) => onAjustes({ ...ajustes, telefonoCliente: e.target.checked })} /> Mostrar el teléfono del cliente</label>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={ajustes.saldo} onChange={(e) => onAjustes({ ...ajustes, saldo: e.target.checked })} /> Mostrar el saldo a cobrar</label>
          <p className="text-xs text-text-3">Se guarda en este navegador.</p>
          <div className="flex justify-end"><Button className="h-9" onClick={() => setAjustando(false)}>Listo</Button></div>
        </DialogoModal>
      )}
    </div>
  );
}
