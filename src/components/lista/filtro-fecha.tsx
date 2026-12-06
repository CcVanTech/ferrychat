"use client";

import { OPCIONES_FILTRO_FECHA, type FiltroFecha } from "@/lib/filtro-fechas";

/**
 * 080 — Selector de fecha de los listados. Compacto, con el mismo alto que el
 * select de estado de `BarraListado` (34 px). Solo con «Personalizado» enseña
 * los dos campos de día, pegados al select. Emite `{ tipo, desde?, hasta? }`:
 * las fechas se descartan al elegir cualquier otra opción.
 */

const ESTILO_CAMPO =
  "h-[34px] max-w-full rounded-md border border-input bg-background px-2.5 text-[13px] font-semibold text-foreground " +
  "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft";

export function FiltroFechaSelector({
  valor,
  onCambio,
}: {
  valor: FiltroFecha;
  onCambio: (filtro: FiltroFecha) => void;
}) {
  const personalizado = valor.tipo === "personalizado";

  function cambiarTipo(tipo: string) {
    if (tipo === "personalizado") {
      onCambio({ tipo, desde: valor.desde, hasta: valor.hasta });
      return;
    }
    onCambio({ tipo: tipo as FiltroFecha["tipo"] });
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <select
        aria-label="Filtrar por fecha"
        value={valor.tipo}
        onChange={(e) => cambiarTipo(e.target.value)}
        className={ESTILO_CAMPO}
      >
        {OPCIONES_FILTRO_FECHA.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.etiqueta}
          </option>
        ))}
      </select>
      {personalizado && (
        <>
          <input
            type="date"
            aria-label="Fecha desde"
            value={valor.desde ?? ""}
            onChange={(e) =>
              onCambio({ tipo: "personalizado", desde: e.target.value || undefined, hasta: valor.hasta })
            }
            className={ESTILO_CAMPO}
          />
          <input
            type="date"
            aria-label="Fecha hasta"
            value={valor.hasta ?? ""}
            onChange={(e) =>
              onCambio({ tipo: "personalizado", desde: valor.desde, hasta: e.target.value || undefined })
            }
            className={ESTILO_CAMPO}
          />
        </>
      )}
    </div>
  );
}
