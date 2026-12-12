"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronRight, ClipboardList, History, MoreVertical, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { GrupoChipsFiltro } from "@/components/ui/chip-filtro";
import { PopoverFiltros } from "@/components/ui/popover-filtros";
import { SeccionPlegable } from "@/components/ui/seccion-plegable";
import {
  ESTADOS_PEDIDO, ETIQUETA_ESTADO, ETIQUETA_TIPO, agruparPedidos, filtrosActivos, filtrosPorDefecto,
  textoLinea2, textoTotal, tipoDe, pedidosAnteriores, folioPedido, minipista, vacioDeLista,
  type EstadoPedido, type FiltrosPedidos, type PeriodoFiltro, type TipoFiltro,
} from "@/lib/pedidos-ui";
import { AREA_44, AREA_44_CUADRADO, ChipEstadoPedido, EtiquetaTipo, MiniPistaPedido, type PedidoPanelDto } from "./panel-pedidos-partes";

/** Menú ⋮ del encabezado: por ahora solo «Historial de pedidos (N)». */
function MenuMas({ nAnteriores, onHistorial }: { nAnteriores: number; onHistorial: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const idMenu = useId();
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
  return (
    <div ref={raiz} className="relative z-40">
      <button
        ref={boton}
        type="button"
        aria-label="Más opciones de pedidos"
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? idMenu : undefined}
        onClick={() => setAbierto((v) => !v)}
        className={cn(AREA_44_CUADRADO, "grid h-9 w-9 place-items-center rounded-full text-text-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
      >
        <MoreVertical className="h-4 w-4" aria-hidden />
      </button>
      {abierto && (
        <div id={idMenu} role="menu" className="absolute right-0 top-full z-50 mt-2 w-60 max-w-[calc(100vw-2rem)] rounded-2xl border bg-popover p-1 shadow-lg">
          <button
            type="button"
            role="menuitem"
            autoFocus
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => { setAbierto(false); onHistorial(); }}
            className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <History className="h-4 w-4 text-text-3" aria-hidden />
            Historial de pedidos ({nAnteriores})
          </button>
        </div>
      )}
    </div>
  );
}

function FilaPedido({ pedido, ahora, onAbrir }: { pedido: PedidoPanelDto; ahora: Date; onAbrir: (id: string) => void }) {
  const total = textoTotal(pedido, (c) => formatMoneyCents(c, pedido.currency) ?? "");
  const tipo = tipoDe(pedido);
  const linea2 = textoLinea2(pedido, ahora, false);
  const folio = folioPedido(pedido.id);
  return (
    <button
      type="button"
      onClick={() => onAbrir(pedido.id)}
      aria-label={`${folio}, ${ETIQUETA_TIPO[tipo]}, ${ETIQUETA_ESTADO[pedido.status as EstadoPedido] ?? pedido.status}, ${minipista(pedido.status).texto}, ${total}. Abrir el pedido`}
      className="flex min-h-14 w-full items-center gap-2 border-b border-border px-4 py-2.5 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <span className="min-w-0 flex-1 space-y-1.5">
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-[9ch] truncate font-mono text-sm font-semibold text-foreground">{folio}</span>
          <ChipEstadoPedido status={pedido.status} />
          <span className="ml-auto shrink-0 whitespace-nowrap pl-1 text-sm font-bold tabular-nums text-foreground">{total}</span>
        </span>
        <span className="flex min-w-0 items-center gap-2">
          <EtiquetaTipo tipo={tipo} />
          <span className="truncate text-xs text-text-2">{linea2}</span>
        </span>
        <MiniPistaPedido status={pedido.status} />
      </span>
      <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-text-3" />
    </button>
  );
}

const PERIODOS: { valor: PeriodoFiltro; etiqueta: string }[] = [
  { valor: "hoy", etiqueta: "Hoy" }, { valor: "7", etiqueta: "7 días" },
  { valor: "30", etiqueta: "30 días" }, { valor: "todo", etiqueta: "Todo" },
];
const TIPOS: { valor: TipoFiltro; etiqueta: string }[] = [
  { valor: "todos", etiqueta: "Todos" }, { valor: "retiro", etiqueta: "Retiro" }, { valor: "domicilio", etiqueta: "Domicilio" },
];

export function PanelPedidosLista({
  pedidos, cargado, filtros, onFiltros, onAbrir, onNuevo, onHistorial, puedeCrear = true,
}: {
  /** false en una conversación de prueba: el servidor rechaza crear pedidos ahí. */
  puedeCrear?: boolean;
  pedidos: PedidoPanelDto[];
  cargado: boolean;
  filtros: FiltrosPedidos;
  onFiltros: (f: FiltrosPedidos) => void;
  onAbrir: (id: string) => void;
  onNuevo: () => void;
  onHistorial: () => void;
}) {
  const ahora = new Date();
  const grupos = agruparPedidos(pedidos, filtros, ahora);
  const activos = filtrosActivos(filtros);
  const nAnteriores = pedidosAnteriores(pedidos).length;
  const vacio = vacioDeLista(activos, grupos.visibles, nAnteriores, grupos.total);
  const quitar = () => onFiltros(filtrosPorDefecto());

  const estadoChips = ESTADOS_PEDIDO.map((e) => ({ valor: e, etiqueta: ETIQUETA_ESTADO[e] }));

  const encabezado = (
    <div className="relative flex items-center gap-2 px-4 py-2">
      <h3 className="mr-auto text-sm font-bold tracking-tight">Pedidos</h3>
      {pedidos.length > 0 && (
        <PopoverFiltros
          activos={activos}
          pie={
            <>
              <span role="status">{grupos.visibles} de {grupos.total} pedidos</span>
              <button type="button" onClick={quitar} className={cn(AREA_44, "min-h-9 rounded-full px-2 font-semibold text-brand-text underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
                Quitar filtros
              </button>
            </>
          }
        >
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-text-2">Estado</legend>
            <GrupoChipsFiltro multiple etiqueta="Filtrar por estado" opciones={estadoChips} valor={filtros.estados}
              onCambio={(estados) => onFiltros({ ...filtros, estados })} />
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-text-2">Tipo</legend>
            <GrupoChipsFiltro etiqueta="Filtrar por tipo" opciones={TIPOS} valor={filtros.tipo}
              onCambio={(t) => onFiltros({ ...filtros, tipo: t ?? "todos" })} />
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-text-2">Período</legend>
            <GrupoChipsFiltro etiqueta="Filtrar por período" opciones={PERIODOS} valor={filtros.periodo}
              onCambio={(p) => onFiltros({ ...filtros, periodo: p ?? "todo" })} />
          </fieldset>
        </PopoverFiltros>
      )}
      {puedeCrear && (
        <button
          type="button"
          aria-label="Nuevo pedido"
          title="Nuevo pedido"
          onClick={onNuevo}
          className={cn(AREA_44_CUADRADO, "grid h-9 w-9 place-items-center rounded-full bg-primary text-primary-foreground hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background")}
        >
          <Plus className="h-4 w-4" aria-hidden />
        </button>
      )}
      {pedidos.length > 0 && <MenuMas nAnteriores={nAnteriores} onHistorial={onHistorial} />}
    </div>
  );

  if (!cargado) {
    return <div>{encabezado}<p className="px-4 py-6 text-sm text-text-3" role="status">Cargando pedidos…</p></div>;
  }
  if (pedidos.length === 0) {
    return (
      <div>
        {encabezado}
        <EmptyState
          icon={ClipboardList}
          title="Sin pedidos"
          description={puedeCrear ? "Crea el primero; el stock se descuenta al confirmar." : "Las conversaciones de prueba no crean pedidos."}
          action={puedeCrear ? <Button className="h-11 px-6" onClick={onNuevo}><Plus className="h-4 w-4" aria-hidden /> Nuevo pedido</Button> : undefined}
        />
      </div>
    );
  }

  return (
    <div>
      {encabezado}
      {activos > 0 && (
        <p role="status" className="px-4 pb-2 text-xs text-text-2">
          {grupos.visibles} de {grupos.total} pedidos ·{" "}
          <button type="button" onClick={quitar} className={cn(AREA_44, "inline-flex min-h-9 items-center font-semibold text-brand-text underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
            Quitar filtros
          </button>
        </p>
      )}
      {vacio === "filtros" && (
        <EmptyState icon={Search} title="No hay pedidos con estos filtros"
          action={<Button variant="outline" className="h-11" onClick={quitar}>Quitar filtros</Button>} />
      )}
      {vacio === "sin-en-curso" && (
        <EmptyState icon={ClipboardList} title="Sin pedidos en curso"
          description="Todos los pedidos de este contacto ya terminaron."
          action={<Button variant="outline" className="h-11" onClick={onHistorial}>Ver anteriores ({nAnteriores})</Button>} />
      )}
      {grupos.enCurso.length > 0 && (
        <section aria-label={`En curso (${grupos.enCurso.length})`}>
          <h4 className="px-4 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-text-2">En curso ({grupos.enCurso.length})</h4>
          {grupos.enCurso.map((p) => <FilaPedido key={p.id} pedido={p} ahora={ahora} onAbrir={onAbrir} />)}
        </section>
      )}
      {grupos.anteriores.length > 0 && (
        <SeccionPlegable titulo={`Anteriores (${grupos.anteriores.length})`} clave="pedidos-anteriores" className="px-3 pt-2">
          <div className="-mx-3">
            {grupos.anteriores.map((p) => <FilaPedido key={p.id} pedido={p} ahora={ahora} onAbrir={onAbrir} />)}
          </div>
        </SeccionPlegable>
      )}
      {vacio === null && nAnteriores > 0 && grupos.anteriores.length === 0 && !(filtros.estados.includes("entregado") && filtros.estados.includes("cancelado")) && (
        <div className="px-4 py-3">
          <button
            type="button"
            onClick={() => onFiltros({ ...filtros, estados: [...new Set<EstadoPedido>([...filtros.estados, "entregado", "cancelado"])] })}
            className={cn(AREA_44, "inline-flex min-h-9 items-center text-[13px] font-semibold text-brand-text underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
          >
            Mostrar entregados y cancelados
          </button>
        </div>
      )}
    </div>
  );
}
