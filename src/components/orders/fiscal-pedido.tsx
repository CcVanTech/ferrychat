import type { FotografiaFiscal } from "@/lib/impuestos";
import type { FiscalPedidoDto } from "@/lib/fiscal-pedido";
import { formatMoneyCents } from "@/lib/money";
import { Button } from "@/components/ui/button";

export function ImportesFotografia({
  foto, nombres,
}: {
  foto: FotografiaFiscal; nombres?: ReadonlyMap<string, string>;
}) {
  const dinero = (valor: number) => formatMoneyCents(valor, foto.currency);
  return <div className="space-y-2">
    <p className="text-xs text-text-3"><time dateTime={foto.fecha}>{foto.fecha}</time> · {foto.zona} · {foto.currency}</p>
    <ul className="divide-y divide-border">
      {foto.lineas.map((linea, i) => (
        <li key={linea.lineId} className="py-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm font-semibold">
            <span>{nombres?.get(linea.lineId) ?? `Línea ${i + 1}`}</span>
            <span className="tabular-nums">{dinero(linea.totalMinor)}</span>
          </div>
          <p className="text-xs tabular-nums text-text-2">
            Base {dinero(linea.baseMinor)} · Descuento {dinero(linea.discountMinor)} · Neta {dinero(linea.netBaseMinor)}
          </p>
          <p className="text-xs text-text-3">
            IVA {dinero(linea.taxMinor)} · {linea.tratamiento.tipo === "exento" ? "Exento" : `Gravado ${linea.tratamiento.tarifaBps / 100} %`}
          </p>
        </li>
      ))}
    </ul>
    <dl className="grid grid-cols-[1fr_auto] gap-x-2 border-t border-border pt-2 text-sm tabular-nums">
      <dt>Base neta</dt><dd className="text-right">{dinero(foto.netBaseMinor)}</dd>
      <dt>IVA total</dt><dd className="text-right">{dinero(foto.taxMinor)}</dd>
      <dt className="font-semibold">Total</dt><dd className="text-right font-semibold">{dinero(foto.totalMinor)}</dd>
    </dl>
  </div>;
}

export function FiscalDelPedido({ fiscal, hayCambios, nombres, onActualizar, ocupado }: {
  fiscal: FiscalPedidoDto; hayCambios: boolean; nombres: ReadonlyMap<string, string>;
  onActualizar: () => void; ocupado: boolean;
}) {
  const { preview, historial } = fiscal;
  if (!preview && !historial.length) return null;
  return <section className="space-y-3 border-t border-border pt-3" aria-label="Impuestos del pedido">
    {preview && <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-foreground">Estimación tributaria</h3>
        <Button type="button" variant="ghost" size="sm" disabled={hayCambios || ocupado} onClick={onActualizar}>
          Actualizar estimación
        </Button>
      </div>
      {hayCambios ? <p className="text-sm text-text-3">Guarda los cambios para volver a estimar.</p> : <>
        <p className="text-xs text-text-3">No cambia el total comercial ni es un documento fiscal.</p>
        {preview.estado === "bloqueada" && <p role="alert" className="text-sm text-danger-text">{preview.mensaje}</p>}
        {preview.fotografia && <ImportesFotografia foto={preview.fotografia} nombres={nombres} />}
      </>}
    </div>}
    {historial.length > 0 && <div className="space-y-2">
      <h3 className="font-semibold text-foreground">Fotografías de confirmación</h3>
      {[...historial].reverse().map(({ eventoId, fotografia }) => (
        <details key={eventoId} className="rounded-md border border-border p-3">
          <summary className="cursor-pointer text-sm font-medium">
            {fotografia.fecha} · {formatMoneyCents(fotografia.totalMinor, fotografia.currency)}
          </summary>
          <div className="mt-2"><ImportesFotografia foto={fotografia} /></div>
        </details>
      ))}
    </div>}
  </section>;
}
