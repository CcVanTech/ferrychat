import { Button } from "@/components/ui/button";
import { formatMoneyCents } from "@/lib/money";

export type SaldoPendienteDto = { id: string; folio: string; currency: string; saldoMinor: number };

export function AlertaSaldos({ saldos, onCobro }: { saldos: SaldoPendienteDto[]; onCobro: (id: string) => void }) {
  if (!saldos.length) return null;
  return (
    <section aria-label="Saldos pendientes" className="my-2 rounded-xl border border-warning-soft bg-warning-tint p-3 text-warning-text">
      {saldos.length > 1 && <h4 className="mb-1 text-sm font-semibold">{saldos.length} pedidos con saldo pendiente</h4>}
      <ul className="space-y-1">
        {saldos.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <span className="block font-mono text-xs">{s.folio}</span>
              <strong>Saldo pendiente {formatMoneyCents(s.saldoMinor, s.currency)}</strong>
            </span>
            <Button size="sm" variant="outline" className="min-h-11" aria-label={`Registrar abono en ${s.folio}`} onClick={() => onCobro(s.id)}>Registrar abono</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
