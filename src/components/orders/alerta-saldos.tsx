import { Button } from "@/components/ui/button";
import { formatMoneyCents } from "@/lib/money";
import type { SaldosVista } from "./use-saldos-contacto";

export type { SaldoPendienteDto } from "@/lib/saldos-contacto";

/**
 * Alerta de cobro del contacto. Distingue «sin saldo» de «no se pudo leer»: un fallo
 * nunca se dibuja como ausencia de deuda, ofrece reintentar y, si quedan datos
 * anteriores del MISMO contacto, los muestra marcados como desactualizados.
 */
export function AlertaSaldos({ saldos, onCobro }: { saldos: SaldosVista; onCobro: (id: string) => void }) {
  const { estado, recargar, verMas, cargandoMas } = saldos;
  const lista = estado.saldos;
  if (!estado.conocido && !estado.error) {
    return <p role="status" className="my-2 text-xs text-text-3">Consultando saldos pendientes…</p>;
  }
  if (!estado.conocido) {
    return (
      <section aria-label="Saldos pendientes" className="my-2 rounded-xl border border-warning-soft bg-warning-tint p-3 text-sm text-warning-text">
        <p role="alert">No se pudieron consultar los saldos pendientes. Puede haber pedidos con saldo que no se ven aquí.</p>
        <Button size="sm" variant="outline" className="mt-2 min-h-11" onClick={() => void recargar()}>Reintentar</Button>
      </section>
    );
  }
  if (!lista.length && !estado.error) return null;
  return (
    <section aria-label="Saldos pendientes" className="my-2 rounded-xl border border-warning-soft bg-warning-tint p-3 text-warning-text">
      {estado.error && (
        <div className="mb-2 text-xs">
          <p role="alert">Datos desactualizados: no se pudieron actualizar los saldos. Puede haber cambios que no se ven.</p>
          <Button size="sm" variant="outline" className="mt-1 min-h-11" onClick={() => void recargar()}>Reintentar</Button>
        </div>
      )}
      {(lista.length > 1 || estado.hayMas) && (
        <h4 className="mb-1 text-sm font-semibold">
          {estado.hayMas ? `Hay más de ${lista.length} pedidos con saldo pendiente` : `${lista.length} pedidos con saldo pendiente`}
        </h4>
      )}
      <ul className="space-y-1">
        {lista.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <span className="block font-mono text-xs">{s.folio}</span>
              <strong>Saldo pendiente {formatMoneyCents(s.saldoMinor, s.currency)}</strong>
            </span>
            <Button size="sm" variant="outline" className="min-h-11" aria-label={`Registrar abono en ${s.folio}`} onClick={() => onCobro(s.id)}>Registrar abono</Button>
          </li>
        ))}
      </ul>
      {estado.hayMas && (
        <div className="mt-2 text-xs">
          {estado.errorMas && <p role="alert">No se pudieron cargar más saldos.</p>}
          <Button size="sm" variant="outline" className="mt-1 min-h-11" disabled={cargandoMas} onClick={() => void verMas()}>
            {cargandoMas ? "Cargando…" : estado.errorMas ? "Reintentar ver más saldos" : "Ver más saldos"}
          </Button>
        </div>
      )}
    </section>
  );
}
