"use client";

import { useEffect, useState } from "react";
import { Banknote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  aCentavos, ETIQUETA_ESTADO_COBRO, ETIQUETA_METODO, METODOS_COBRO, MENSAJE_RECHAZO_ABONO,
  rechazoDeAbono, type MetodoCobro, type ResumenCobro,
} from "@/lib/cobro";
import { formatMoneyCents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { EncabezadoSeccion } from "./panel-pedidos-partes";

export type AbonoDto = {
  id: string; amountMinor: number; method: MetodoCobro; reference: string | null;
  paidAt: string; voidedAt: string | null;
};

const TONO_ESTADO = {
  pendiente: "border-border-strong text-text-2",
  abono: "border-warning-soft text-warning-text",
  pagado: "border-success-soft text-success-text",
} as const;

const fecha = (iso: string) =>
  new Date(iso).toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" }).replace(/\./g, "");

/**
 * Cobro y abonos del pedido: total, lo cobrado, saldo y cada abono con su
 * fecha y método. Registrar o anular lo hace quien lo monta (`onAbonar`,
 * `onAnular`); devuelven un texto de error o `null` si salió bien.
 */
export function PanelCobro({
  estadoPedido, moneda, cobro, abonos, onAbonar, onAnular,
}: {
  estadoPedido: string;
  moneda: string;
  cobro: ResumenCobro;
  abonos: AbonoDto[];
  onAbonar: (amountMinor: number, method: MetodoCobro, reference: string) => Promise<string | null>;
  onAnular: (paymentId: string) => Promise<string | null>;
}) {
  const dinero = (c: number) => formatMoneyCents(c, moneda) ?? "";
  const [monto, setMonto] = useState("");
  const [metodo, setMetodo] = useState<MetodoCobro>("efectivo");
  const [referencia, setReferencia] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [anulando, setAnulando] = useState<string | null>(null);
  // Ajustes › Pagos: qué formas se aceptan y los datos para transferir.
  const [metodosOk, setMetodosOk] = useState<string[] | null>(null);
  const [transferencia, setTransferencia] = useState<string | null>(null);
  useEffect(() => {
    void fetch("/api/settings/business").then((r) => (r.ok ? r.json() : null)).then((n: { paymentMethods: string[]; transferInfo: string | null } | null) => {
      if (!n) return;
      setMetodosOk(n.paymentMethods);
      setTransferencia(n.transferInfo);
    }).catch(() => {});
  }, []);

  const porcentaje = cobro.totalMinor > 0 ? Math.min(100, Math.floor((cobro.pagadoMinor * 100) / cobro.totalMinor)) : 0;
  const centavos = aCentavos(monto);
  const rechazo = rechazoDeAbono(estadoPedido, cobro, centavos ?? 0);
  // Mientras no hay monto escrito, solo importa si el pedido admite cobros.
  const bloqueo = rechazo === "pedido_cancelado" || rechazo === "pedido_sin_confirmar" ? rechazo : null;

  async function registrar() {
    if (centavos === null || rechazo) return;
    setOcupado(true); setError("");
    const fallo = await onAbonar(centavos, metodo, referencia.trim());
    setOcupado(false);
    if (fallo) { setError(fallo); return; }
    setMonto(""); setReferencia(""); setMetodo("efectivo");
  }

  async function anular(id: string) {
    setOcupado(true); setError("");
    const fallo = await onAnular(id);
    setOcupado(false); setAnulando(null);
    if (fallo) setError(fallo);
  }

  return (
    <div className="space-y-5">
      <section aria-labelledby="ped-cobro">
        <div className="flex items-center justify-between">
          <EncabezadoSeccion id="ped-cobro" icono={<Banknote className="h-4 w-4" />}>Cobro</EncabezadoSeccion>
          {!bloqueo && (
            <span className={cn("inline-flex h-6 items-center rounded-full border bg-chip px-2.5 text-[13px] font-semibold", TONO_ESTADO[cobro.estado])}>
              {ETIQUETA_ESTADO_COBRO[cobro.estado]}
            </span>
          )}
        </div>
        {bloqueo ? (
          <p role="status" className="mt-3 text-sm text-text-2">{MENSAJE_RECHAZO_ABONO[bloqueo]}</p>
        ) : (
          <>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
              <div className="rounded-lg bg-subtle p-2.5"><dt className="text-xs text-text-2">Total</dt><dd className="mt-0.5 font-bold tabular-nums">{dinero(cobro.totalMinor)}</dd></div>
              <div className="rounded-lg bg-subtle p-2.5"><dt className="text-xs text-text-2">Abonado</dt><dd className="mt-0.5 font-bold tabular-nums text-success-text">{dinero(cobro.pagadoMinor)}</dd></div>
              <div className={cn("rounded-lg p-2.5", cobro.saldoMinor > 0 ? "bg-warning-tint" : "bg-subtle")}>
                <dt className="text-xs text-text-2">Saldo</dt>
                <dd className={cn("mt-0.5 font-bold tabular-nums", cobro.saldoMinor > 0 && "text-warning-text")}>{dinero(cobro.saldoMinor)}</dd>
              </div>
            </dl>
            <div
              role="progressbar" aria-label="Porcentaje pagado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={porcentaje}
              className="mt-3 h-2 overflow-hidden rounded-full bg-bg-panel"
            >
              <div className="h-full rounded-full bg-success" style={{ width: `${porcentaje}%` }} />
            </div>
            <p className="mt-1 text-xs text-text-2">{porcentaje} % pagado</p>
          </>
        )}
      </section>

      <section aria-labelledby="ped-abonos">
        <EncabezadoSeccion id="ped-abonos" icono={<Banknote className="h-4 w-4" />}>Abonos</EncabezadoSeccion>
        {abonos.length === 0 ? (
          <p className="mt-2 text-sm text-text-3">Todavía no hay abonos.</p>
        ) : (
          <ul className="mt-2 divide-y">
            {abonos.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <div className="min-w-0">
                  <p className={cn("font-semibold tabular-nums", a.voidedAt && "text-text-3 line-through")}>{dinero(a.amountMinor)}</p>
                  <p className="truncate text-xs text-text-3">
                    {fecha(a.paidAt)} · {ETIQUETA_METODO[a.method]}{a.reference ? ` · ${a.reference}` : ""}
                  </p>
                </div>
                <span className={cn("inline-flex h-6 shrink-0 items-center rounded-full border bg-chip px-2.5 text-[13px] font-semibold", a.voidedAt ? "border-border-strong text-text-2" : "border-success-soft text-success-text")}>
                  {a.voidedAt ? "Anulado" : "Recibido"}
                </span>
                {!a.voidedAt && (anulando === a.id ? (
                  <span className="flex shrink-0 items-center gap-1">
                    <Button variant="outline" className="h-9 px-3" disabled={ocupado} onClick={() => void anular(a.id)}>Sí, anular</Button>
                    <Button variant="ghost" className="h-9 px-3" disabled={ocupado} onClick={() => setAnulando(null)}>No</Button>
                  </span>
                ) : (
                  <Button variant="ghost" className="h-9 shrink-0 px-3" disabled={ocupado} onClick={() => setAnulando(a.id)}>Anular</Button>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="ped-nuevo-abono" className="space-y-3 rounded-xl border p-3">
        <EncabezadoSeccion id="ped-nuevo-abono" icono={<Banknote className="h-4 w-4" />}>Registrar abono</EncabezadoSeccion>
        {bloqueo ? (
          <p role="status" className="text-sm text-text-2">No se pueden registrar abonos en este estado.</p>
        ) : cobro.saldoMinor === 0 ? (
          <p role="status" className="text-sm text-text-2">El pedido está pagado por completo.</p>
        ) : (
          <>
            <label className="block text-xs font-semibold text-text-2">
              Monto
              <Input inputMode="decimal" placeholder="0,00" className="mt-1" value={monto} aria-invalid={monto.trim() !== "" && centavos === null} onChange={(e) => setMonto(e.target.value)} />
            </label>
            <div role="group" aria-label="Método de pago" className="grid grid-cols-3 gap-1">
              {METODOS_COBRO.filter((m) => !metodosOk || metodosOk.includes(m)).map((m) => (
                <button
                  key={m} type="button" aria-pressed={metodo === m} onClick={() => setMetodo(m)}
                  className={cn(
                    "h-10 rounded-md border text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    metodo === m ? "border-brand bg-brand-tint text-brand-text" : "text-text-2 hover:bg-accent"
                  )}
                >
                  {ETIQUETA_METODO[m]}
                </button>
              ))}
            </div>
            {metodo === "transferencia" && transferencia && <p className="rounded-md bg-subtle p-2 text-xs text-text-2">Datos para transferir: {transferencia}</p>}
            <label className="block text-xs font-semibold text-text-2">
              Referencia del comprobante (opcional)
              <Input maxLength={120} className="mt-1" value={referencia} onChange={(e) => setReferencia(e.target.value)} />
            </label>
            {monto.trim() !== "" && (centavos === null
              ? <p role="status" className="text-xs text-warning-text">Escribe un monto válido, por ejemplo 12,50.</p>
              : rechazo && <p role="status" className="text-xs text-warning-text">{MENSAJE_RECHAZO_ABONO[rechazo]}</p>)}
            {monto.trim() === "" && <p className="text-xs text-text-3">Escribe el monto que recibiste, por ejemplo 12,50.</p>}
            <Button className="h-11 w-full" disabled={ocupado || centavos === null || rechazo !== null} onClick={() => void registrar()}>
              {ocupado ? "Guardando…" : "Registrar abono"}
            </Button>
          </>
        )}
        {error && <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] text-danger-text">{error}</p>}
      </section>
      <p className="flex flex-wrap items-center gap-1.5 text-xs text-text-2" aria-label="Estados de cobro">
        Estados:
        {(["pendiente", "abono", "pagado"] as const).map((e) => (
          <span key={e} className={cn("inline-flex h-6 items-center rounded-full border bg-chip px-2 font-semibold", TONO_ESTADO[e])}>{ETIQUETA_ESTADO_COBRO[e]}</span>
        ))}
      </p>
    </div>
  );
}
