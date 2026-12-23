"use client";

import { useRef, useState } from "react";
import { Check, ChevronRight, Columns3, ListChecks, RefreshCw, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";
import { ITEM_MENU, MenuFlotante, SeparadorMenu } from "@/components/inventory/menu-flotante";
import {
  COLUMNAS_INVENTARIO, type ColumnaInventarioId,
} from "@/lib/inventario-columnas";

const ICONO = "h-4 w-4 shrink-0 text-text-3";

/**
 * Engranaje de la tabla de Artículos: recargar, columnas visibles y selección
 * múltiple. En Lista solo es opcional el precio con IVA; en Tabla, todas las columnas.
 */

export function MenuTabla({
  esTabla,
  esLista = false,
  permiteSeleccion = esTabla,
  puedeAdministrar,
  columnas,
  onColumna,
  seleccionMultiple,
  onSeleccionMultiple,
  onRecargar,
}: {
  esTabla: boolean;
  esLista?: boolean;
  /** La selección múltiple vale en Tabla y Tarjetas (un solo interruptor); en Lista no hay dónde poner la casilla. */
  permiteSeleccion?: boolean;
  /** La selección múltiple solo trae acciones de administrador: sin serlo, no se ofrece. */
  puedeAdministrar: boolean;
  columnas: readonly ColumnaInventarioId[];
  onColumna: (id: ColumnaInventarioId) => void;
  seleccionMultiple: boolean;
  onSeleccionMultiple: (activa: boolean) => void;
  onRecargar: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [verColumnas, setVerColumnas] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const admiteColumnas = esTabla || esLista;
  const opcionesColumnas = esTabla ? COLUMNAS_INVENTARIO
    : COLUMNAS_INVENTARIO.filter((c) => c.id === "precioConIva");

  function cerrar() { setAbierto(false); setVerColumnas(false); }

  return (
    <>
      <Tooltip texto="Opciones de la tabla" oculto={abierto}>
        {(describedBy) => (
          <button
            ref={boton}
            type="button"
            aria-label="Opciones de la tabla"
            aria-describedby={describedBy}
            aria-haspopup="menu"
            aria-expanded={abierto}
            onClick={() => { setVerColumnas(false); setAbierto((v) => !v); }}
            className={cn(
              "grid h-9 w-9 place-items-center rounded-full border bg-secondary text-text-3 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft md:h-[30px] md:w-[30px]",
              abierto && "text-foreground"
            )}
          >
            <Settings className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
      </Tooltip>
      {abierto && (
        <MenuFlotante ancla={boton.current} etiqueta="Opciones de la tabla" ancho={232} onCerrar={cerrar}>
          <button type="button" role="menuitem" className={cn(ITEM_MENU, "gap-2.5")}
            onClick={() => { cerrar(); onRecargar(); }}>
            <RefreshCw className={ICONO} strokeWidth={1.8} aria-hidden />
            Recargar
          </button>
          <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={verColumnas}
            aria-disabled={!admiteColumnas} title={admiteColumnas ? undefined : "Solo en Lista y Tabla"}
            className={cn(ITEM_MENU, "gap-2.5", !admiteColumnas && "opacity-50")}
            onClick={() => { if (admiteColumnas) setVerColumnas((v) => !v); }}>
            <Columns3 className={ICONO} strokeWidth={1.8} aria-hidden />
            <span className="flex-1">Columnas</span>
            <ChevronRight className={cn("h-4 w-4 transition-transform motion-reduce:transition-none", verColumnas && "rotate-90")} aria-hidden />
          </button>
          {admiteColumnas && verColumnas && (
            <div role="group" aria-label="Columnas visibles" className="mb-1 ml-2 border-l pl-1">
              {opcionesColumnas.map((c) => {
                const marcada = columnas.includes(c.id);
                // La última columna visible no se puede quitar.
                const bloqueada = marcada && columnas.length <= 1;
                return (
                  <button key={c.id} type="button" role="menuitemcheckbox" aria-checked={marcada}
                    aria-disabled={bloqueada} title={bloqueada ? "Debe quedar al menos una columna" : undefined}
                    onClick={() => { if (!bloqueada) onColumna(c.id); }}
                    className={cn(ITEM_MENU, bloqueada && "opacity-50")}>
                    <span className="grid h-4 w-4 place-items-center">
                      {marcada && <Check className="h-3.5 w-3.5" aria-hidden />}
                    </span>
                    {c.titulo}
                  </button>
                );
              })}
            </div>
          )}
          {puedeAdministrar && (
            <>
          <SeparadorMenu />
          <button type="button" role="menuitemcheckbox" aria-checked={seleccionMultiple}
            aria-disabled={!permiteSeleccion} title={permiteSeleccion ? undefined : "Solo en las vistas Tabla y Tarjetas"}
            className={cn(ITEM_MENU, "gap-2.5", !permiteSeleccion && "opacity-50")}
            onClick={() => { if (!permiteSeleccion) return; cerrar(); onSeleccionMultiple(!seleccionMultiple); }}>
            <ListChecks className={ICONO} strokeWidth={1.8} aria-hidden />
            <span className="flex-1">Selección múltiple</span>
            {seleccionMultiple && <Check className="h-4 w-4 shrink-0 text-brand" aria-hidden />}
          </button>
          {!permiteSeleccion ? (
            <p className="px-2.5 pb-1.5 pt-0.5 text-[11px] text-text-3">En Lista puedes mostrar el precio con IVA. La selección múltiple está en Tabla y Tarjetas.</p>
          ) : !admiteColumnas ? (
            <p className="px-2.5 pb-1.5 pt-0.5 text-[11px] text-text-3">Las columnas se pueden elegir en Lista y Tabla.</p>
          ) : null}
            </>
          )}
        </MenuFlotante>
      )}
    </>
  );
}
