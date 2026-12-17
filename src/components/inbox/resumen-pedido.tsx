import { ETIQUETA_ESTADO_COBRO, type ResumenCobro } from "@/lib/cobro";

type Linea = { id: string; name: string; sku: string; quantity: number; total: number | null; unitPriceMinor: number };

const TITULO = "kicker mt-4 text-text-2";
const FILA = "flex justify-between gap-2 py-0.5 text-[13px]";

/** Pestaña «Pedido» de la Bandeja, como la maqueta: productos, totales y cobro. */
export function ResumenPedido({
  lineas, totalMinor, ivaMinor, descuento, subtotalMinor, cobro, conCobro, recordatorio, dinero,
}: {
  descuento: { monto: number; codigo: string | null };
  subtotalMinor?: number;
  lineas: Linea[];
  totalMinor: number;
  ivaMinor: number;
  cobro: ResumenCobro;
  conCobro: boolean;
  recordatorio: string | null;
  dinero: (centavos: number) => string;
}) {
  return (
    <div>
      <ul className="mt-1 divide-y divide-dashed">
        {lineas.map((l) => (
          <li key={l.id} className="py-2">
            <div className="flex justify-between gap-2 text-[13px]">
              <span className="min-w-0 break-words">{l.name}</span>
              <span className="shrink-0 font-bold tabular-nums">×{l.quantity} {l.total === null ? "Sin precio" : dinero(l.total)}</span>
            </div>
            <p className="text-xs text-text-3">{l.sku} · {dinero(l.unitPriceMinor)} c/u</p>
          </li>
        ))}
      </ul>
      <h4 className={TITULO}>Totales</h4>
      <div className={FILA}><span>Subtotal</span><span className="tabular-nums">{dinero(subtotalMinor ?? totalMinor - ivaMinor)}</span></div>
      {descuento.monto > 0 && <div className={`${FILA} text-success-text`}><span>Descuento {descuento.codigo}</span><span className="tabular-nums">−{dinero(descuento.monto)}</span></div>}
      <div className={FILA}><span>IVA</span><span className="tabular-nums">{dinero(ivaMinor)}</span></div>
      <div className={`${FILA} font-bold`}><span>Total con IVA</span><span className="tabular-nums">{dinero(totalMinor)}</span></div>
      {conCobro && (
        <>
          <h4 className={TITULO}>Resumen de cobro</h4>
          <div className={FILA}>
            <span>Estado de pago</span>
            <span className="rounded-full border border-warning-soft bg-warning-tint px-2 text-xs font-semibold text-warning-text">{ETIQUETA_ESTADO_COBRO[cobro.estado]}</span>
          </div>
          <div className={FILA}><span>Cobrado / Saldo</span><span className="tabular-nums">{dinero(cobro.pagadoMinor)} / {dinero(cobro.saldoMinor)}</span></div>
          {recordatorio && (
            <div className={FILA}>
              <span>Recordatorio de cobro</span>
              <span>{new Date(recordatorio).toLocaleString("es-EC", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
