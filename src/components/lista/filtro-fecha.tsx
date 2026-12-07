"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import {
  OPCIONES_FILTRO_FECHA,
  fechaISOHoy,
  resumenFiltroFecha,
  type FiltroFecha,
} from "@/lib/filtro-fechas";

/**
 * 080 — Selector de fecha de los listados. Los atajos viven en el `select`;
 * «Personalizado» abre un popover con dos días y un tope: nunca después de hoy.
 * Mientras el popover está abierto, los campos son un borrador: «Aplicar» lo
 * emite y «Limpiar» vuelve a «Todas las fechas». Escape y un clic fuera cierran
 * sin aplicar lo tecleado.
 *
 * El popover se ancla a la izquierda en pantallas estrechas y a la derecha en
 * las anchas, para no salirse nunca del viewport.
 */

const ESTILO_FECHA =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-[13px] text-foreground " +
  "focus-visible:border-brand focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft";

export function FiltroFechaSelector({
  valor,
  onCambio,
  enLinea = false,
}: {
  valor: FiltroFecha;
  onCambio: (filtro: FiltroFecha) => void;
  /**
   * El rango personalizado se despliega en el flujo (debajo del campo, a todo el
   * ancho) en vez de flotar. Para paneles con scroll propio, donde un popover
   * absoluto se recortaría.
   */
  enLinea?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [desde, setDesde] = useState(valor.desde ?? "");
  const [hasta, setHasta] = useState(valor.hasta ?? "");
  const popRef = useRef<HTMLDivElement>(null);
  const desdeRef = useRef<HTMLInputElement>(null);
  // El tope es el día local de hoy, no UTC.
  const hoy = fechaISOHoy(new Date());
  const resumen = resumenFiltroFecha(valor);

  // Al abrir, el borrador parte de lo que ya tenía el filtro.
  useEffect(() => {
    if (!abierto) return;
    setDesde(valor.desde ?? "");
    setHasta(valor.hasta ?? "");
    desdeRef.current?.focus();
  }, [abierto, valor.desde, valor.hasta]);

  // Si la preferencia guardada (o el padre) deja el filtro en «Personalizado»,
  // abre para poder ver y editar el rango. Depende solo de `valor.tipo`: cerrar
  // con Escape o un clic fuera no lo reabre.
  useEffect(() => {
    if (valor.tipo === "personalizado") setAbierto(true);
  }, [valor.tipo]);

  // Escape y clic fuera cierran sin aplicar el borrador.
  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setAbierto(false);
    };
    const alSenalar = (e: PointerEvent) => {
      if (!popRef.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("keydown", alTeclear);
    document.addEventListener("pointerdown", alSenalar);
    return () => {
      document.removeEventListener("keydown", alTeclear);
      document.removeEventListener("pointerdown", alSenalar);
    };
  }, [abierto]);

  function recortar(fecha: string): string {
    return fecha && fecha > hoy ? hoy : fecha;
  }

  function cambiarTipo(tipo: string) {
    if (tipo === "personalizado") {
      onCambio({ tipo, desde: valor.desde, hasta: valor.hasta });
      setAbierto(true);
      return;
    }
    setAbierto(false);
    onCambio({ tipo: tipo as FiltroFecha["tipo"] });
  }

  function aplicar() {
    const d = recortar(desde);
    const h = recortar(hasta);
    onCambio({ tipo: "personalizado", desde: d || undefined, hasta: h || undefined });
    setAbierto(false);
  }

  function limpiar() {
    setDesde("");
    setHasta("");
    setAbierto(false);
    onCambio({ tipo: "todas" });
  }

  return (
    <div className="relative min-w-0">
      <Select
        aria-label="Filtrar por fecha"
        value={valor.tipo}
        // Un `<select>` en la misma opción no dispara `change`: el clic reabre
        // el rango para editarlo sin tener que cambiar de opción.
        onClick={() => {
          if (valor.tipo === "personalizado") setAbierto(true);
        }}
        onChange={(e) => cambiarTipo(e.target.value)}
        size="sm"
        className="max-w-full"
      >
        {OPCIONES_FILTRO_FECHA.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.etiqueta}
            {o.valor === "personalizado" && resumen ? ` · ${resumen}` : ""}
          </option>
        ))}
      </Select>

      {abierto && valor.tipo === "personalizado" && (
        <div
          ref={popRef}
          role="dialog"
          aria-label="Elegir rango de fechas"
          className={
            enLinea
              ? "mt-2 w-full rounded-xl border bg-popover p-3"
              : "absolute left-0 top-full z-30 mt-1 w-[19rem] max-w-[calc(100vw-2rem)] rounded-xl border bg-popover p-3 shadow-pop md:left-auto md:right-0"
          }
        >
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11.5px] font-semibold text-text-2">
              Desde
              <input
                ref={desdeRef}
                type="date"
                aria-label="Desde"
                value={desde}
                max={hoy}
                onChange={(e) => setDesde(recortar(e.target.value))}
                className={`mt-1 ${ESTILO_FECHA}`}
              />
            </label>
            <label className="text-[11.5px] font-semibold text-text-2">
              Hasta
              <input
                type="date"
                aria-label="Hasta"
                value={hasta}
                min={desde || undefined}
                max={hoy}
                onChange={(e) => setHasta(recortar(e.target.value))}
                className={`mt-1 ${ESTILO_FECHA}`}
              />
            </label>
          </div>
          <p className="mt-2 text-[11px] text-text-3">Hasta hoy como máximo.</p>
          <div className="mt-3 flex items-center justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={limpiar}>
              Limpiar
            </Button>
            <Button type="button" size="sm" onClick={aplicar}>
              Aplicar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
