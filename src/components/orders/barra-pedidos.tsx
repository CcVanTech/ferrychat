"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { BarraListado, type OpcionFiltro } from "@/components/lista/barra-listado";
import { FiltroFechaSelector } from "@/components/lista/filtro-fecha";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { FiltroFecha } from "@/lib/filtro-fechas";

/**
 * Barra de Pedidos. Su forma la decide el ANCHO DEL CONTENIDO (container query `barra-pedidos`
 * de `globals.css`), no el de la ventana:
 *  - ≥ 1100 px: una fila: buscador, filtros, «Con saldo» y contador, y el conmutador de vista al extremo derecho.
 *  - Por debajo: fila 1, buscador a todo el ancho + «Filtros (n)» a su derecha (abre los filtros); fila 2,
 *    «Con saldo» y «Limpiar» (solo con filtros activos) a la izquierda y, a la derecha, el contador y el conmutador.
 */

/** Cuántos filtros distintos del valor por defecto hay (sin contar «Con saldo», que se ve aparte). */
export function filtrosActivos(f: { filtro: string; filtroEntrega: string; fecha: FiltroFecha; valorTodos: string; entregaTodos: string }): number {
  return (f.filtro !== f.valorTodos ? 1 : 0) + (f.filtroEntrega !== f.entregaTodos ? 1 : 0) + (f.fecha.tipo !== "todas" ? 1 : 0);
}

function ChipConSaldo({ activo, onAlternar }: { activo: boolean; onAlternar: () => void }) {
  return (
    <button type="button" aria-pressed={activo} onClick={onAlternar}
      className={cn("relative inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 text-[13.5px] font-bold before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        activo ? "border-primary bg-brand-tint text-brand-ink" : "border-input bg-background text-foreground hover:bg-accent")}>
      Con saldo
    </button>
  );
}

function EnlaceLimpiar({ onLimpiar }: { onLimpiar: () => void }) {
  return (
    <button type="button" onClick={onLimpiar}
      className="relative inline-flex h-9 items-center whitespace-nowrap rounded-md px-2 text-[13.5px] font-bold text-brand-ink underline underline-offset-[3px] before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      Limpiar filtros
    </button>
  );
}

export function BarraPedidos({
  texto, onTexto, placeholder = "Buscar por ID o cliente", filtros, filtro, onFiltro, filtrosEntrega, filtroEntrega, onFiltroEntrega,
  fecha, onFecha, conSaldo, onConSaldo, visibles, total, hayFiltros, onLimpiar, nFiltros = 0, buscadorLibre = false, conmutador, claseConmutador, reemplazo,
}: {
  texto: string; onTexto: (t: string) => void;
  placeholder?: string;
  /** Sin los filtros de estado, entrega y fecha (Envíos): no hay «Filtros (n)» ni panel; solo buscador, «Con saldo» y contador. */
  filtros?: readonly OpcionFiltro[]; filtro?: string; onFiltro?: (v: string) => void;
  filtrosEntrega?: readonly OpcionFiltro[]; filtroEntrega?: string; onFiltroEntrega?: (v: string) => void;
  fecha?: FiltroFecha; onFecha?: (f: FiltroFecha) => void;
  conSaldo: boolean; onConSaldo?: () => void;
  visibles: number; total: number;
  /** Hay algo que limpiar (texto, estado, entrega, fecha o «Con saldo»). */
  hayFiltros: boolean; onLimpiar: () => void;
  /** Valor de «Filtros (n)»: estado, entrega y fecha distintos del defecto. */
  nFiltros?: number;
  /** El buscador crece sin tope (flex 1 1 0, mínimo 240 px) en la fila ancha. */
  buscadorLibre?: boolean;
  /** El conmutador de vista: extremo derecho de la fila ancha y derecha de la segunda fila en la estrecha. */
  conmutador?: ReactNode;
  /** Clase del contenedor del conmutador (Envíos la oculta por debajo de 760 px del área de contenido). */
  claseConmutador?: string;
  /** Ranura que sustituye a la barra en su mismo sitio y alto (la barra de lote de Envíos); el conmutador no se mueve. */
  reemplazo?: ReactNode;
}) {
  const conFiltros = Boolean(filtros && onFiltro && filtrosEntrega && onFiltroEntrega && fecha && onFecha);
  const [abierto, setAbierto] = useState(false);
  const idPanel = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); setAbierto(false); boton.current?.focus(); }
    };
    const alTocar = (e: PointerEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("keydown", alTeclear);
    document.addEventListener("pointerdown", alTocar);
    return () => {
      document.removeEventListener("keydown", alTeclear);
      document.removeEventListener("pointerdown", alTocar);
    };
  }, [abierto]);

  const botonFiltros = conFiltros ? (
    <button ref={boton} type="button" aria-haspopup="dialog" aria-expanded={abierto} aria-controls={abierto ? idPanel : undefined}
      onClick={() => setAbierto((v) => !v)}
      className={cn("bp-solo-estrecha h-[38px] shrink-0 items-center gap-2 whitespace-nowrap rounded-md border px-3 text-[13.5px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11",
        abierto || nFiltros > 0 ? "border-primary bg-brand-tint text-brand-ink" : "border-input bg-background text-foreground hover:bg-accent")}>
      <SlidersHorizontal className="h-4 w-4" aria-hidden />
      Filtros ({nFiltros})
    </button>
  ) : undefined;

  return (
    <div ref={raiz} className="barra-pedidos relative min-w-0">
      <BarraListado
        variante="contenedor"
        buscadorLibre={buscadorLibre}
        placeholder={placeholder}
        valor={texto}
        onCambio={onTexto}
        filtros={conFiltros ? filtros : undefined}
        filtro={filtro}
        onFiltro={onFiltro}
        etiquetaFiltro="Filtrar por estado"
        filtrosExtra={conFiltros ? [{
          etiqueta: "Filtrar por entrega",
          valor: filtroEntrega!,
          opciones: filtrosEntrega!,
          onCambio: onFiltroEntrega!,
        }] : undefined}
        conteo={{ visibles, total }}
        fecha={(
          <>
            {conFiltros && <FiltroFechaSelector valor={fecha!} onCambio={onFecha!} />}
            {onConSaldo && <ChipConSaldo activo={conSaldo} onAlternar={onConSaldo} />}
            {hayFiltros && <EnlaceLimpiar onLimpiar={onLimpiar} />}
          </>
        )}
        botonFiltros={botonFiltros}
        conmutador={conmutador}
        claseConmutador={claseConmutador}
        reemplazo={reemplazo}
        filaEstrecha={(
          <>
            {onConSaldo && <ChipConSaldo activo={conSaldo} onAlternar={onConSaldo} />}
            {hayFiltros && <EnlaceLimpiar onLimpiar={onLimpiar} />}
          </>
        )}
      />
      {conFiltros && abierto && (
        <div id={idPanel} role="dialog" aria-label="Filtros"
          className="bp-solo-estrecha absolute right-0 top-[46px] z-30 w-[min(360px,100%)] flex-col gap-2.5 rounded-2xl border bg-popover p-3 shadow-lg">
          <label className="flex flex-col gap-1 text-xs font-bold text-text-2">
            Estado
            <Select aria-label="Filtrar por estado" value={filtro} onChange={(e) => onFiltro!(e.target.value)} size="sm" className="max-w-full [&>select]:min-h-11">
              {filtros!.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-bold text-text-2">
            Entrega
            <Select aria-label="Filtrar por entrega" value={filtroEntrega} onChange={(e) => onFiltroEntrega!(e.target.value)} size="sm" className="max-w-full [&>select]:min-h-11">
              {filtrosEntrega!.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
            </Select>
          </label>
          <div className="flex flex-col gap-1 text-xs font-bold text-text-2">
            Fecha
            <FiltroFechaSelector valor={fecha!} onCambio={onFecha!} />
          </div>
        </div>
      )}
    </div>
  );
}
