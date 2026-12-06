"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownUp, ChevronLeft, ChevronRight, Download } from "lucide-react";
import { EnlaceDescarga } from "@/components/inventory/importar-inventario-dialog";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import { agruparPorDia, fechaYHoraDePedido, horaDePedido } from "@/lib/pedidos-fechas";
import { MOVIMIENTOS_POR_PAGINA, numerosDePagina } from "@/lib/movimientos-pagina";

/**
 * 080 — Movimientos de inventario paginados con números de página: la trazabilidad del
 * cajón de un artículo y la pestaña global «Movimientos» comparten el hook, la
 * fila compacta y el pie pegajoso (contador + «Cargar más»).
 */

export type Movimiento = {
  id: string; inventoryItemId: string; itemName: string; itemSku: string;
  kind: string; quantityDelta: number; stockAfter: number; reason: string; createdAt: string;
};

export const ETIQUETA_MOVIMIENTO: Record<string, string> = {
  ajuste: "Ajuste", confirmacion: "Confirmación", cancelacion: "Cancelación",
};
export const FILTROS_TIPO = [
  { valor: "", etiqueta: "Todos los tipos" },
  { valor: "ajuste", etiqueta: "Ajustes" },
  { valor: "confirmacion", etiqueta: "Confirmaciones" },
  { valor: "cancelacion", etiqueta: "Cancelaciones" },
];

const conSigno = (n: number) => `${n > 0 ? "+" : ""}${n}`;

type Respuesta = { items: Movimiento[]; total: number; pagina: number; paginas: number };

/**
 * Carga una página numerada. Solo se guarda la página que se ve (nada se
 * acumula). Cambiar `tipo` o `itemId` vuelve a la página 1 sin pedir la vieja;
 * una respuesta que llega tarde (otra página o filtro ya elegido) se descarta.
 * Si la página pedida se pasó del final, el servidor sirve la última y esa es
 * la que se marca como actual.
 */
export function useMovimientos({ itemId, tipo, limite = MOVIMIENTOS_POR_PAGINA }: {
  itemId?: string | null; tipo?: string; limite?: number;
}) {
  const clave = `${itemId ?? ""}|${tipo ?? ""}`;
  const [elegida, setElegida] = useState({ clave, pagina: 1 });
  const pedida = elegida.clave === clave ? elegida.pagina : 1;
  const [datos, setDatos] = useState<(Respuesta & { clave: string }) | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const generacion = useRef(0);
  const servida = useRef("");

  useEffect(() => {
    const huella = `${clave}|${pedida}|${version}`;
    if (servida.current === huella) return;
    const mia = ++generacion.current;
    setCargando(true);
    setError(false);
    const q = new URLSearchParams({ pagina: String(pedida), limit: String(limite) });
    if (itemId) q.set("itemId", itemId);
    if (tipo) q.set("tipo", tipo);
    void (async () => {
      const r = await fetch(`/api/inventory/movements?${q}`).catch(() => null);
      const cuerpo = r?.ok ? ((await r.json().catch(() => null)) as Respuesta | null) : null;
      if (mia !== generacion.current) return;
      setCargando(false);
      if (!cuerpo) { setError(true); return; }
      servida.current = `${clave}|${cuerpo.pagina}|${version}`;
      setDatos({ ...cuerpo, clave });
      if (cuerpo.pagina !== pedida) setElegida({ clave, pagina: cuerpo.pagina });
    })();
  }, [clave, pedida, version, itemId, tipo, limite]);

  useEffect(() => () => { generacion.current++; }, []);

  const irA = useCallback((pagina: number) => setElegida({ clave, pagina }), [clave]);
  /** Vuelve a pedir la página actual (p. ej. tras un ajuste de existencia). */
  const recargar = useCallback(() => setVersion((v) => v + 1), []);
  const vigente = datos && datos.clave === clave ? datos : null;
  return { datos: vigente, cargando, error, irA, recargar };
}

const BOTON_PAGINA =
  "inline-grid h-8 min-w-8 place-items-center rounded-md border px-2 text-[13px] font-semibold tabular-nums " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft disabled:pointer-events-none disabled:opacity-40";

/**
 * Pie pegajoso: total, página actual, anterior/siguiente y números con
 * elipsis (la primera y la última siempre están, así que no hace falta un
 * botón aparte de «primera/última»). Queda al fondo del contenedor con scroll.
 */
export function PiePaginacion({ total, pagina, paginas, cargando, error, onIr, onReintentar, className }: {
  total: number; pagina: number; paginas: number; cargando: boolean; error: boolean;
  onIr: (pagina: number) => void; onReintentar: () => void; className?: string;
}) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-10 mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t bg-card px-3 py-2",
        className
      )}
    >
      <p role="status" aria-live="polite" className="min-w-0 text-xs tabular-nums text-text-2">
        {error ? "No se pudo cargar esta página." : `${total} ${total === 1 ? "movimiento" : "movimientos"} · Página ${pagina} de ${paginas}`}
      </p>
      {error ? (
        <Button size="sm" variant="outline" onClick={onReintentar}>Reintentar</Button>
      ) : paginas > 1 && (
        <nav aria-label="Paginación de movimientos" aria-busy={cargando} className="flex flex-wrap items-center gap-1">
          <button type="button" aria-label="Página anterior" disabled={pagina <= 1 || cargando}
            onClick={() => onIr(pagina - 1)} className={BOTON_PAGINA}>
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
          {numerosDePagina(pagina, paginas).map((n, i) => n === "…" ? (
            <span key={`e${i}`} aria-hidden className="px-1 text-text-3">…</span>
          ) : (
            <button key={n} type="button" aria-label={`Página ${n}`} aria-current={n === pagina ? "page" : undefined}
              disabled={cargando && n !== pagina} onClick={() => onIr(n)}
              className={cn(BOTON_PAGINA, n === pagina ? "border-primary bg-primary text-primary-foreground" : "bg-background text-foreground hover:bg-secondary")}>
              {n}
            </button>
          ))}
          <button type="button" aria-label="Página siguiente" disabled={pagina >= paginas || cargando}
            onClick={() => onIr(pagina + 1)} className={BOTON_PAGINA}>
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </nav>
      )}
    </div>
  );
}

function Delta({ valor }: { valor: number }) {
  return (
    <span className={cn("font-extrabold tabular-nums", valor > 0 ? "text-success-text" : valor < 0 ? "text-danger-text" : "text-text-3")}>
      {conSigno(valor)}
    </span>
  );
}

/** Fila compacta: hora, tipo, delta, saldo y motivo en una o dos líneas. */
function FilaMovimiento({ m, conArticulo, ahora }: { m: Movimiento; conArticulo: boolean; ahora?: Date }) {
  return (
    <div className="flex min-w-0 items-start gap-3 px-3 py-2 text-[13px]">
      {/* En el cajón no hay encabezado de día: la columna lleva fecha y hora. */}
      <time dateTime={m.createdAt} className={cn("flex-none pt-px font-mono tabular-nums text-text-3", ahora ? "w-[76px] text-[11.5px] leading-snug" : "w-[44px]")}>
        {ahora ? fechaYHoraDePedido(m.createdAt, ahora) : horaDePedido(m.createdAt)}
      </time>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
          <span className="font-semibold text-foreground">{ETIQUETA_MOVIMIENTO[m.kind] ?? m.kind}</span>
          <Delta valor={m.quantityDelta} />
          <span className="tabular-nums text-text-3">Saldo {m.stockAfter}</span>
        </div>
        {conArticulo && (
          <p className="truncate text-xs text-text-2">{m.itemName} · <span className="font-mono">{m.itemSku}</span></p>
        )}
        {m.reason && <p className="line-clamp-2 break-words text-xs text-text-3" title={m.reason}>{m.reason}</p>}
      </div>
    </div>
  );
}

/** Trazabilidad de un artículo (cajón): misma API con `itemId`, páginas de 20. */
export function TrazabilidadArticulo({ itemId, recarga }: { itemId: string; recarga: number }) {
  const { datos, cargando, error, irA, recargar } = useMovimientos({ itemId });
  const primera = useRef(true);
  // Un ajuste aplicado (cambia `recarga`) vuelve a pedir la página actual.
  useEffect(() => {
    if (primera.current) { primera.current = false; return; }
    recargar();
  }, [recarga, recargar]);
  const ahora = new Date();

  if (datos === null) {
    return <p className="text-sm text-text-3">{error ? "No se pudo cargar el historial de movimientos." : "Cargando movimientos…"}</p>;
  }
  if (datos.total === 0) return <p className="text-sm text-text-3">Sin movimientos todavía.</p>;
  return (
    <div className="rounded-lg border bg-card">
      <ol className={cn("divide-y", cargando && "opacity-60")}>
        {datos.items.map((m) => (
          <li key={m.id}><FilaMovimiento m={m} conArticulo={false} ahora={ahora} /></li>
        ))}
      </ol>
      <PiePaginacion total={datos.total} pagina={datos.pagina} paginas={datos.paginas} cargando={cargando}
        error={error} onIr={irA} onReintentar={recargar} className="rounded-b-lg" />
    </div>
  );
}

/** Pestaña global «Movimientos»: agrupada por día, con filtro por tipo. */
export function MovimientosGlobal() {
  const [tipo, setTipo] = useState("");
  const { datos, cargando, error, irA, recargar } = useMovimientos({ tipo });
  const grupos = useMemo(
    () => agruparPorDia(datos?.items ?? [], (m) => m.createdAt, new Date()),
    [datos]
  );

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <h2 className="kicker">Movimientos de inventario</h2>
        <div className="flex flex-wrap items-center gap-2">
        <EnlaceDescarga href={`/api/inventory/movements/export.csv${tipo ? `?tipo=${tipo}` : ""}`}>
          <Download className="mr-1.5 h-4 w-4" /> Exportar
        </EnlaceDescarga>
        <select
          aria-label="Filtrar por tipo de movimiento"
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
          className="h-[34px] max-w-full rounded-md border border-input bg-background px-2.5 text-[13px] font-semibold text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft"
        >
          {FILTROS_TIPO.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
        </select>
        </div>
      </div>
      {datos === null && !error ? (
        <p className="py-6 text-sm text-text-3">Cargando movimientos…</p>
      ) : datos === null || datos.total === 0 ? (
        <div className="rounded-xl border bg-card">
          <EmptyState icon={ArrowDownUp}
            title={error ? "No se pudo cargar" : tipo ? "Sin movimientos de ese tipo" : "Todavía no hay movimientos"}
            description={error ? "Revisa la conexión e intenta de nuevo." : "Los ajustes y los pedidos confirmados o cancelados aparecen aquí."}
            action={error ? <Button size="sm" variant="outline" onClick={recargar}>Reintentar</Button> : undefined} />
        </div>
      ) : (
        <div>
          <div className={cn(cargando && "opacity-60")}>
            {grupos.map((grupo) => (
              <section key={grupo.clave || "sin-fecha"} aria-label={grupo.etiqueta} className="[&+&]:mt-[22px]">
                <div className="mx-0.5 mb-2 flex items-baseline justify-between gap-3">
                  <h3 className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.09em] text-text-3">{grupo.etiqueta}</h3>
                  <span className="font-mono text-[11.5px] font-semibold tabular-nums text-text-3">{grupo.items.length}</span>
                </div>
                <ul className="divide-y rounded-xl border bg-card">
                  {grupo.items.map((m) => <li key={m.id}><FilaMovimiento m={m} conArticulo /></li>)}
                </ul>
              </section>
            ))}
          </div>
          <PiePaginacion total={datos.total} pagina={datos.pagina} paginas={datos.paginas} cargando={cargando}
            error={error} onIr={irA} onReintentar={recargar} className="rounded-b-xl border" />
        </div>
      )}
    </div>
  );
}
