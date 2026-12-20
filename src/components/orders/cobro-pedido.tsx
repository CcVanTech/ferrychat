"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ETIQUETA_COBRO, importeDeAbono, type AbonoDto, type EstadoDeCobro, type ResumenDeCobro } from "@/lib/cobro";
import { formatMoneyCents } from "@/lib/money";
import type { AjustesDePagos } from "@/lib/negocio-ajustes";

export function ChipCobro({ estado }: { estado: EstadoDeCobro }) {
  return <Chip tono={estado === "pagado" ? "success" : estado === "abonado" ? "info" : "warning"}>{ETIQUETA_COBRO[estado]}</Chip>;
}

type Props = {
  orderId: string; folio: string; currency: string; total: number; cobro: ResumenDeCobro;
  abonos: AbonoDto[]; metodos: AjustesDePagos["methods"]; puedeAnular: boolean; puedeRegistrar: boolean;
  registroAbierto: boolean; cerrarRegistro: () => void;
  alCambiar: (r: Response, aviso: string) => Promise<void>;
};

export function CobroPedido(p: Props) {
  const [anular, setAnular] = useState<AbonoDto | null>(null);
  // Conserva la clave al reintentar el mismo importe/método/referencia tras un fallo de red.
  const intento = useRef<{ huella: string; clave: string } | null>(null);
  const tituloResumen = useRef<HTMLHeadingElement>(null);
  const restaurarSiHaceFalta = () => {
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) tituloResumen.current?.focus();
    });
  };
  const dinero = (n: number) => formatMoneyCents(n, p.currency);
  return (
    <div className="space-y-4">
      <section aria-label="Resumen del cobro" className="rounded-2xl border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h4 ref={tituloResumen} tabIndex={-1} className="text-sm font-semibold">Estado de pago</h4>
          <ChipCobro estado={p.cobro.estado} />
        </div>
        <dl className="grid grid-cols-3 gap-2 tabular-nums">
          {[["Total", p.total], ["Pagado", p.cobro.pagadoMinor], ["Saldo", p.cobro.saldoMinor]].map(([label, amount]) => (
            <div key={label} className="min-w-0 [overflow-wrap:anywhere]">
              <dt className="text-xs text-text-2">{label}</dt>
              <dd className="mt-1 text-sm font-semibold">{dinero(Number(amount))}</dd>
            </div>
          ))}
        </dl>
        {!p.puedeRegistrar && <p className="mt-3 text-xs text-text-2">Este pedido no admite nuevos abonos en su estado actual.</p>}
        {p.puedeRegistrar && !p.metodos.some((m) => m.active) && <p className="mt-3 text-xs text-text-2">No hay formas de pago activas.</p>}
      </section>
      <section aria-label="Historial de abonos">
        <h4 className="mb-2 text-sm font-semibold">Abonos</h4>
        {p.abonos.length === 0 ? <p className="text-sm text-text-2">Aún no hay abonos registrados.</p> : (
          <ul className="divide-y rounded-2xl border bg-card">
            {p.abonos.map((a) => (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-2 p-3">
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <div className={a.voidedAt ? "text-text-2 line-through" : undefined}>
                    <p className="text-sm font-semibold tabular-nums">{dinero(a.amountMinor)} · {p.metodos.find((m) => m.key === a.method)?.label ?? a.method}</p>
                    <time className="text-xs text-text-2" dateTime={a.paidAt}>{new Intl.DateTimeFormat("es", { dateStyle: "medium", timeStyle: "short" }).format(new Date(a.paidAt))}</time>
                    {a.reference && <p className="text-xs text-text-2">Referencia: {a.reference}</p>}
                  </div>
                  {a.voidedAt && <p className="mt-1 text-xs text-text-2"><strong>Anulado:</strong> {a.voidReason}</p>}
                </div>
                {/* PROVISIONAL PROV-02 */}
                {p.puedeAnular && !a.voidedAt && <Button size="sm" variant="outline" onClick={() => setAnular(a)}>Anular</Button>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {p.registroAbierto && (
        <FormularioAbono
          folio={p.folio} currency={p.currency} saldo={p.cobro.saldoMinor}
          metodos={p.metodos.filter((m) => m.active)} cerrar={() => { p.cerrarRegistro(); restaurarSiHaceFalta(); }}
          alEnviar={async ({ monto, metodo, referencia }) => {
            const payload = { amountMinor: monto, method: metodo, reference: referencia };
            const huella = JSON.stringify(payload);
            if (intento.current?.huella !== huella) intento.current = { huella, clave: crypto.randomUUID() };
            const r = await enviar(`/api/orders/${encodeURIComponent(p.orderId)}/payments`, payload, intento.current.clave);
            if (typeof r === "string") return r;
            intento.current = null;
            await p.alCambiar(r, "Abono registrado.");
          }}
        />
      )}
      {anular && (
        <FormularioAbono folio={p.folio} currency={p.currency} anular cerrar={() => { setAnular(null); restaurarSiHaceFalta(); }}
          alEnviar={async ({ motivo }) => {
            const r = await enviar(`/api/orders/${encodeURIComponent(p.orderId)}/payments/${encodeURIComponent(anular.id)}/void`, { reason: motivo });
            if (typeof r === "string") return r;
            await p.alCambiar(r, "Abono anulado.");
          }} />
      )}
    </div>
  );
}

async function enviar(ruta: string, datos: object, clave?: string): Promise<Response | string> {
  const respuesta = await fetch(ruta, {
    method: "POST", headers: { "Content-Type": "application/json", ...(clave ? { "Idempotency-Key": clave } : {}) },
    body: JSON.stringify(datos),
  }).catch(() => null);
  if (respuesta?.ok) return respuesta;
  const json = await respuesta?.json().catch(() => null);
  return json?.error?.message ?? "No se pudo confirmar el resultado. Vuelve a intentar.";
}

function FormularioAbono({ folio, currency, saldo = 0, metodos = [], anular = false, cerrar, alEnviar }: {
  folio: string; currency: string; saldo?: number; metodos?: AjustesDePagos["methods"]; anular?: boolean;
  cerrar: () => void;
  alEnviar: (datos: { monto: number; metodo: string; referencia: string; motivo: string }) => Promise<string | void>;
}) {
  const id = useId();
  const [importe, setImporte] = useState(`${Math.trunc(saldo / 100)}.${String(saldo % 100).padStart(2, "0")}`);
  const [metodo, setMetodo] = useState(metodos[0]?.key ?? "");
  const [referencia, setReferencia] = useState("");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const enVuelo = useRef(false);
  const titulo = anular ? "Anular abono" : "Registrar abono";
  async function enviarFormulario(e: FormEvent) {
    e.preventDefault();
    if (enVuelo.current) return;
    const monto = anular ? 0 : importeDeAbono(importe);
    if (monto === null) { setError("Escribe un importe positivo, con hasta dos decimales."); return; }
    if (monto > saldo) { setError("El importe supera el saldo pendiente."); return; }
    if (anular && !motivo.trim()) { setError("Escribe el motivo de la anulación."); return; }
    enVuelo.current = true;
    setOcupado(true);
    setError("");
    try {
      const fallo = await alEnviar({ monto, metodo, referencia: referencia.trim(), motivo: motivo.trim() });
      if (fallo) setError(fallo); else cerrar();
    } catch {
      setError("No se pudo actualizar el detalle. Vuelve a cargar el pedido.");
    } finally {
      enVuelo.current = false;
      setOcupado(false);
    }
  }
  return (
    <DialogoModal etiquetadoPor={`${id}-titulo`} className="max-w-sm p-5"
      focoInicial="[data-foco-abono]" onCerrar={() => { if (!enVuelo.current) cerrar(); }}>
      <h4 id={`${id}-titulo`} className="text-base font-semibold">{titulo}</h4>
      <p className="mt-1 break-all font-mono text-xs text-text-2">{folio}</p>
      <form className="mt-4 space-y-3" onSubmit={(e) => void enviarFormulario(e)}>
        {anular ? (
          <label className="block text-sm font-medium">Motivo de anulación
            <Textarea data-foco-abono className="mt-1" required maxLength={300} value={motivo} disabled={ocupado} onChange={(e) => setMotivo(e.target.value)} />
          </label>
        ) : (
          <>
            <label className="block text-sm font-medium">Importe ({currency})
              <Input data-foco-abono className="mt-1" inputMode="decimal" required maxLength={24} value={importe} disabled={ocupado} onChange={(e) => setImporte(e.target.value)} />
            </label>
            <label className="block text-sm font-medium">Forma de pago
              <select className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={metodo} required disabled={ocupado} onChange={(e) => setMetodo(e.target.value)}>
                {metodos.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium">Referencia (opcional)
              <Input className="mt-1" maxLength={200} value={referencia} disabled={ocupado} onChange={(e) => setReferencia(e.target.value)} />
            </label>
          </>
        )}
        {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={cerrar} disabled={ocupado}>Volver</Button>
          <Button type="submit" variant={anular ? "destructive" : "default"} disabled={ocupado || (!anular && !metodo)}>{ocupado ? "Guardando…" : titulo}</Button>
        </div>
      </form>
    </DialogoModal>
  );
}
