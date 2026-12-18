"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { Input } from "@/components/ui/input";
import { estadoDeStock } from "@/lib/inventario";
import { enviar, EstadoStock, fechaCorta, SELECT, TD, TH, type Producto } from "./comunes";
import type { Datos } from "./inventario";

const ETIQUETA = "block text-xs font-semibold text-text-2";
const ajustar = (id: string, delta: number, reason: string) =>
  enviar(`/api/inventory/${id}/adjust`, "POST", { delta, reason, idempotencyKey: crypto.randomUUID() });

/** Stock bajo y agotados, con la fecha esperada y la entrada de la reposición. */
export function Alertas({ datos, onCambio }: { datos: Datos; onCambio: (aviso: string) => Promise<void> }) {
  const lista = datos.items.filter((p) => p.active && estadoDeStock(p) !== "normal").sort((a, b) => a.stock - b.stock);
  const [abierto, setAbierto] = useState<Producto | null>(null);
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-bold">Stock bajo y agotados</h3>
      {lista.length === 0 ? (
        <p className="py-8 text-center text-sm text-text-3">Todo tiene existencia suficiente.</p>
      ) : (
        <table className="w-full border-collapse">
          <thead><tr>{["Producto", "Estado", "Stock", "Mín.", "Reposición"].map((h) => <th key={h} className={TH}>{h}</th>)}<th className={TH}><span className="sr-only">Reponer</span></th></tr></thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id}>
                <td className={TD}>{p.name}</td>
                <td className={TD}><EstadoStock item={p} /></td>
                <td className={`${TD} tabular-nums`}>{p.stock}</td>
                <td className={`${TD} tabular-nums`}>{p.minimumStock}</td>
                <td className={TD}>{p.restockDate ? fechaCorta(p.restockDate) : p.stock === 0 ? "Pedir hoy" : "—"}</td>
                <td className={`${TD} text-right`}><Button className="h-8 px-3" onClick={() => setAbierto(p)}>Reponer</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {abierto && (
        <Reposicion key={abierto.id} producto={abierto} onCerrar={() => setAbierto(null)}
          onHecho={(t) => { setAbierto(null); void onCambio(t); }} />
      )}
    </div>
  );
}

function Reposicion({ producto, onCerrar, onHecho }: { producto: Producto; onCerrar: () => void; onHecho: (t: string) => void }) {
  const [cantidad, setCantidad] = useState("");
  const [fecha, setFecha] = useState(producto.restockDate ?? "");
  const [nota, setNota] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const n = /^\d+$/.test(cantidad) ? Number(cantidad) : 0;

  async function confirmar() {
    setOcupado(true); setError("");
    const fallo = await ajustar(producto.id, n, `Reposición${nota.trim() ? `: ${nota.trim()}` : ""}`)
      ?? await enviar(`/api/inventory/${producto.id}`, "PATCH", { restockDate: null });
    setOcupado(false);
    if (fallo) { setError(fallo); return; }
    onHecho(`${producto.name}: entraron ${n}`);
  }
  async function soloFecha() {
    setOcupado(true); setError("");
    const fallo = await enviar(`/api/inventory/${producto.id}`, "PATCH", { restockDate: fecha || null });
    setOcupado(false);
    if (fallo) { setError(fallo); return; }
    onHecho(fecha ? "Fecha de reposición guardada" : "Fecha de reposición quitada");
  }

  return (
    <section aria-label="Registrar reposición" className="space-y-2 rounded-lg border p-3">
      <h4 className="text-[13px] font-bold">Registrar reposición · {producto.name}</h4>
      <div className="grid grid-cols-3 gap-3">
        <label className={ETIQUETA}>Cantidad que llegó<Input className="mt-1" inputMode="numeric" value={cantidad} onChange={(e) => setCantidad(e.target.value)} /></label>
        <label className={ETIQUETA}>Fecha de reposición<Input className="mt-1" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
        <label className={ETIQUETA}>Nota<Input className="mt-1" maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} /></label>
      </div>
      {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button className="h-9" disabled={ocupado || n <= 0} onClick={() => void confirmar()}>Confirmar reposición</Button>
        <Button variant="outline" className="h-9" disabled={ocupado || (fecha === (producto.restockDate ?? ""))} onClick={() => void soloFecha()}>Solo guardar fecha</Button>
        <Button variant="ghost" className="h-9" onClick={onCerrar}>Cancelar</Button>
        {n > 0 && <span className="text-xs text-text-2">Stock resultante: {producto.stock + n}</span>}
      </div>
    </section>
  );
}

/** «Ajuste / conteo»: se escribe lo contado y se guarda la diferencia con su motivo. */
export function AjusteDialog({ items, onCerrar, onHecho }: { items: Producto[]; onCerrar: () => void; onHecho: (t: string) => void }) {
  const [id, setId] = useState("");
  const [contado, setContado] = useState("");
  const [motivo, setMotivo] = useState("Conteo físico");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const p = items.find((x) => x.id === id);
  const n = /^\d+$/.test(contado) ? Number(contado) : null;
  const delta = p && n !== null ? n - p.stock : 0;

  async function guardar() {
    setOcupado(true); setError("");
    const fallo = await ajustar(id, delta, motivo.trim());
    setOcupado(false);
    if (fallo) { setError(fallo); return; }
    onHecho(`${p!.name}: existencia ajustada a ${n}`);
  }

  return (
    <DialogoModal etiquetadoPor="ajuste-titulo" onCerrar={onCerrar} className="w-[min(420px,95vw)] space-y-3 rounded-xl border bg-background p-4 shadow-pop">
      <h2 id="ajuste-titulo" className="text-base font-bold">Ajuste / conteo</h2>
      <label className={ETIQUETA}>Producto
        <select className={`${SELECT} mt-1 w-full`} value={id} onChange={(e) => setId(e.target.value)}>
          <option value="">Elige un producto…</option>
          {items.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name} (hay {x.stock})</option>)}
        </select>
      </label>
      <label className={ETIQUETA}>Cantidad contada<Input className="mt-1" inputMode="numeric" value={contado} onChange={(e) => setContado(e.target.value)} /></label>
      <label className={ETIQUETA}>Motivo<Input className="mt-1" maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
      {p && n !== null && <p className="text-xs text-text-2">Diferencia: {delta > 0 ? "+" : ""}{delta}</p>}
      {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" className="h-9" onClick={onCerrar}>Cancelar</Button>
        <Button className="h-9" disabled={ocupado || delta === 0 || !motivo.trim()} onClick={() => void guardar()}>Guardar ajuste</Button>
      </div>
    </DialogoModal>
  );
}
