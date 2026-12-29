"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, RotateCcw, Undo2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { FilaExpandible } from "@/components/ui/fila-expandible";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import {
  ETIQUETA_ESTADO, ETIQUETA_TIPO, FILTROS_HISTORIAL, conteosHistorial, filtrarHistorial, folioPedido,
  pedidosAnteriores, paginar, textoLinea2, textoTotal, tipoDe,
  type EstadoPedido, type FiltroHistorial,
} from "@/lib/pedidos-ui";
import { GrupoChipsFiltro } from "@/components/ui/chip-filtro";
import { ordenarConFijados } from "@/lib/pedidos-fijados";
import { BotonFijarPedido } from "./fila-pedido-compacta";
import { usePedidosFijados } from "./use-pedidos-fijados";
import { AREA_44, AREA_44_CUADRADO, ChipEstadoPedido, type PedidoPanelDto } from "./panel-pedidos-partes";
import { useZonaNegocio } from "@/components/zona-negocio";

export const TAMANO_PAGINA_HISTORIAL = 10;

/** Miniatura de 40 px del primer artículo; con varios lleva «+N» encima. */
function Miniatura({ pedido }: { pedido: PedidoPanelDto }) {
  const primera = pedido.lines?.[0];
  const resto = Math.max(0, (pedido.lineCount ?? pedido.lines?.length ?? 0) - 1);
  return (
    <span className="relative block h-10 w-10">
      <MiniaturaArticulo
        nombre={primera?.name ?? folioPedido(pedido.id)}
        imagenUrl={primera?.imageUrl}
        apariencia={primera ? { icon: primera.icon, imageFit: primera.imageFit, imageBg: primera.imageBg } : null}
        tamano="xs"
      />
      {resto > 0 && (
        <b className="absolute -bottom-1 -right-1 grid min-w-5 place-items-center rounded-full border border-background bg-primary px-1 text-[10px] font-bold leading-4 text-primary-foreground">
          +{resto}
        </b>
      )}
    </span>
  );
}

export function PanelPedidosHistorial({
  pedidos, filtro, onFiltro, abiertos, onAlternar, visibles, onMas, onVolver, onVer, onRepetir, onReabrir, ocupado,
}: {
  pedidos: PedidoPanelDto[];
  /** Chip activo; lo conserva el padre para que sobreviva a abrir un pedido y volver. */
  filtro: FiltroHistorial;
  onFiltro: (f: FiltroHistorial) => void;
  abiertos: ReadonlySet<string>;
  onAlternar: (id: string) => void;
  /** Cuántas filas se muestran (paginación en cliente). */
  visibles: number;
  onMas: () => void;
  onVolver: () => void;
  onVer: (id: string) => void;
  onRepetir: (id: string) => void;
  /** Reabre un cancelado como borrador; true si se aplicó. */
  onReabrir: (id: string) => Promise<boolean>;
  ocupado: boolean;
}) {
  const zona = useZonaNegocio();
  const [reabrir, setReabrir] = useState<string | null>(null);
  const [reabriendo, setReabriendo] = useState(false);
  async function confirmarReabrir() {
    if (!reabrir) return;
    setReabriendo(true);
    await onReabrir(reabrir);
    setReabriendo(false);
    setReabrir(null);
  }
  const ahora = new Date();
  const anteriores = pedidosAnteriores(pedidos);
  const conteos = conteosHistorial(anteriores);
  const { fijados, alternar } = usePedidosFijados();
  const { visibles: filas, total, hayMas } = paginar(ordenarConFijados(filtrarHistorial(anteriores, filtro), fijados), visibles);

  return (
    <div>
      <div className="flex items-center gap-1 px-2 py-2">
        <Tooltip texto="Cerrar historial y volver a la lista de pedidos" alinear="inicio">
          {(d) => (
            <button
              type="button"
              onClick={onVolver}
              aria-label="Cerrar historial y volver a la lista de pedidos"
              aria-describedby={d}
              className={cn(AREA_44_CUADRADO, "grid h-9 w-9 place-items-center rounded-full hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
            </button>
          )}
        </Tooltip>
        <h3 id="historial-pedidos" tabIndex={-1} className="text-sm font-bold tracking-tight">Historial de pedidos ({conteos.todos})</h3>
      </div>
      {conteos.todos > 0 && (
        <GrupoChipsFiltro
          etiqueta="Filtrar historial por estado"
          className="gap-1.5 px-4 pb-2"
          chipClassName="px-2.5"
          opciones={FILTROS_HISTORIAL.map((o) => ({ valor: o.valor, etiqueta: `${o.etiqueta} (${conteos[o.valor]})` }))}
          valor={filtro}
          onCambio={(f) => f && onFiltro(f)}
        />
      )}
      {conteos.todos === 0 && <p className="px-4 py-6 text-sm text-text-3">Aún no hay pedidos anteriores.</p>}
      {conteos.todos > 0 && total === 0 && <p className="px-4 py-6 text-sm text-text-3">Sin pedidos con este estado.</p>}
      {filas.map((p) => {
        const tipo = tipoDe(p);
        const totalTxt = textoTotal(p, (c) => formatMoneyCents(c, p.currency) ?? "");
        return (
          <FilaExpandible
            key={p.id}
            linea1={<><span className="shrink-0 font-mono text-[13px] font-semibold text-foreground">{folioPedido(p.id)}</span><ChipEstadoPedido status={p.status} className="px-1.5 text-xs" /></>}
            derecha={totalTxt}
            linea2={textoLinea2(p, ahora, true, zona)}
            accion={<BotonFijarPedido fijado={fijados.includes(p.id)} onAlternar={() => alternar(p.id)} />}
            abierto={abiertos.has(p.id)}
            onAlternar={() => onAlternar(p.id)}
            etiqueta={`${folioPedido(p.id)}, ${ETIQUETA_TIPO[tipo]}, ${ETIQUETA_ESTADO[p.status as EstadoPedido] ?? p.status}, ${totalTxt}. ${abiertos.has(p.id) ? "Ocultar" : "Mostrar"} detalle`}
          >
            <div className="mb-3 flex items-start gap-3">
            <Miniatura pedido={p} />
            <ul aria-label={`Artículos de ${folioPedido(p.id)}`} className="min-w-0 flex-1 space-y-1 text-[13px] text-text-2">
              {(p.lines ?? []).map((l) => (
                <li key={l.inventoryItemId} className="flex justify-between gap-2">
                  <span className="truncate">{l.name}</span>
                  <span className="shrink-0 tabular-nums text-text-3">×{l.quantity}</span>
                </li>
              ))}
              {(p.lineCount ?? 0) > (p.lines?.length ?? 0) && (
                <li className="text-text-3">+{(p.lineCount ?? 0) - (p.lines?.length ?? 0)} más</li>
              )}
            </ul>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" className={cn(AREA_44, "h-9 px-4 text-[13px]")} onClick={() => onVer(p.id)}>Ver pedido</Button>
              <Button variant="ghost" className={cn(AREA_44, "h-9 px-3 text-[13px]")} disabled={ocupado} onClick={() => onRepetir(p.id)}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Repetir pedido
              </Button>
              {p.status === "cancelado" && (
                <Button variant="ghost" className={cn(AREA_44, "h-9 px-3 text-[13px]")} disabled={ocupado} onClick={() => setReabrir(p.id)}>
                  <Undo2 className="h-3.5 w-3.5" aria-hidden /> Reabrir como borrador
                </Button>
              )}
            </div>
          </FilaExpandible>
        );
      })}
      {total > 0 && (
        <div className="space-y-2 px-4 py-3">
          <p className="text-xs text-text-3" role="status">Mostrando {Math.min(visibles, total)} de {total}</p>
          {hayMas && (
            <Button variant="outline" className="h-11 w-full" onClick={onMas}>Mostrar {TAMANO_PAGINA_HISTORIAL} más</Button>
          )}
          <Link href="/orders" className="inline-flex min-h-11 items-center gap-1 text-[13px] font-semibold text-brand-text underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Ver todos en Pedidos <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>
      )}
      {reabrir && (
        <ConfirmDialog titulo="¿Reabrir como borrador?" etiquetaConfirmar="Reabrir como borrador" ocupado={reabriendo} etiquetaOcupado="Reabriendo…"
          onCancelar={() => setReabrir(null)} onConfirmar={() => void confirmarReabrir()}>
          <p>El pedido vuelve a borrador sin tocar el inventario. Al confirmarlo otra vez se descontará de nuevo, si hay existencias.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
