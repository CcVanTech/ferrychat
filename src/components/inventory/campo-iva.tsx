"use client";

import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { formatearPrecioArticulo, precioConIva } from "@/lib/inventario-ficha";
import { OPCIONES_IVA, TARIFA_PERSONALIZADA, tarifaDeSeleccion, textoIva, type OpcionIva, type SeleccionIva } from "@/lib/inventario-iva";

/** 128 — Selector de IVA y desglose en vivo, compartidos por el alta y la edición. */

export function SelectorIva({ id, valor, onCambio, disabled, invalido, describe }: {
  id: string; valor: OpcionIva; onCambio: (valor: OpcionIva) => void;
  disabled?: boolean; invalido?: boolean; describe?: string;
}) {
  return (
    <div className="[&_select]:h-11 [&_select]:text-sm">
      <Select id={id} name="iva" value={valor} disabled={disabled} aria-invalid={invalido || undefined} aria-describedby={describe}
        onChange={(e) => onCambio(e.target.value as OpcionIva)}>
        {OPCIONES_IVA.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
      </Select>
    </div>
  );
}

export function InputTarifaPersonalizada({ id, valor, onCambio, disabled, invalido, describe }: {
  id: string; valor: string; onCambio: (valor: string) => void;
  disabled?: boolean; invalido?: boolean; describe?: string;
}) {
  return (
    <Input id={id} name="taxPercent" inputMode="decimal" placeholder="Ej. 12.5" className="h-11 text-sm tabular-nums"
      value={valor} disabled={disabled} aria-invalid={invalido || undefined} aria-describedby={describe}
      onChange={(e) => onCambio(e.target.value)} />
  );
}

export const esPersonalizada = (s: SeleccionIva) => s.iva === TARIFA_PERSONALIZADA;

/** Precio base, IVA y final. Con un dato ilegible se muestra «—», nunca un cálculo a medias. */
export function DesgloseIva({ priceMinor, seleccion, currency }: {
  priceMinor: number | null; seleccion: SeleccionIva; currency: string;
}) {
  const tarifa = tarifaDeSeleccion(seleccion);
  const base = priceMinor !== null && priceMinor >= 0 ? BigInt(priceMinor) : null;
  const final = base !== null && tarifa.ok ? precioConIva(Number(base), tarifa.bps) : null;
  const dinero = (v: bigint) => formatearPrecioArticulo(v, currency);
  return (
    <div className="space-y-2">
      <dl aria-live="polite" aria-label="Desglose del precio" className="divide-y divide-border rounded-lg border border-border px-3 text-sm">
        <div className="flex justify-between gap-3 py-2">
          <dt>Precio base</dt>
          <dd className="font-semibold tabular-nums">{base === null ? "—" : dinero(base)}</dd>
        </div>
        <div className="flex justify-between gap-3 py-2">
          <dt>{tarifa.ok && tarifa.bps !== null ? `IVA (${textoIva(tarifa.bps)})` : "IVA"}</dt>
          <dd className="font-semibold tabular-nums">
            {!tarifa.ok || base === null ? "—" : tarifa.bps === null ? "Sin definir" : dinero(final! - base)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 py-2 text-xl font-bold">
          <dt>Precio final</dt>
          <dd className="break-all text-right font-extrabold tabular-nums">{final === null ? "—" : dinero(final)}</dd>
        </div>
      </dl>
      {tarifa.ok && tarifa.bps === null && <p className="text-xs text-text-3">Sin definir: no se suma IVA. No significa exento ni 0 %.</p>}
      {tarifa.ok && tarifa.bps === 0 && <p className="text-xs text-text-3">0 % elegido explícitamente.</p>}
    </div>
  );
}
