"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownUp } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { BarraListado } from "@/components/lista/barra-listado";
import { FiltroFechaSelector } from "@/components/lista/filtro-fecha";
import { useZonaNegocio } from "@/components/zona-negocio";
import { PiePaginacion } from "@/components/lista/pie-paginacion";
import { VistaConmutable, type ColumnaVista } from "@/components/lista/vista-conmutable";
import { EsqueletoMovimientosLista, EsqueletoTabla } from "@/components/lista/esqueletos";
import { cn } from "@/lib/utils";
import { fechaCortaRelativa, horaDePedido } from "@/lib/pedidos-fechas";
import { MOVIMIENTOS_POR_PAGINA } from "@/lib/movimientos-pagina";
import { rangoDeFiltro, type FiltroFecha } from "@/lib/filtro-fechas";
import { guardarFiltroFecha, leerFiltroFecha } from "@/lib/pedidos-vista";
import { useListaPaginadaInventario } from "@/components/inventory/use-lista-paginada-inventario";

/**
 * 080 — Movimientos de inventario. La pestaña global y la trazabilidad del
 * cajón comparten el hook de páginas numeradas; la global usa el mismo armazón
 * que Pedidos e Inventario (Lista/Tabla, búsqueda, fechas, pie fijo) con la
 * paginación resuelta en el servidor.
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

/**
 * Carga una página numerada con el coordinador compartido (102/108). Solo se
 * guarda la página que se ve (nada se acumula). Cambiar `tipo`, `q`, las fechas
 * o `itemId` vuelve a la página 1 y descarta respuestas viejas; `ref` conserva
 * el corte al navegar y `reiniciar` la renueva tras un ajuste. Tamaño 20 y
 * texto histórico del pie intactos.
 */
export function useMovimientos({
  itemId, tipo, q, desde, hasta, limite = MOVIMIENTOS_POR_PAGINA,
}: {
  itemId?: string | null;
  tipo?: string;
  q?: string;
  /** ISO de inicio inclusivo y fin exclusivo, ya resueltos por la pantalla. */
  desde?: string;
  hasta?: string;
  limite?: number;
}) {
  const [aviso, setAviso] = useState("");
  const consulta = useMemo(() => {
    const params = new URLSearchParams();
    if (itemId) params.set("itemId", itemId);
    if (tipo) params.set("tipo", tipo);
    if (q) params.set("q", q);
    if (desde) params.set("desde", desde);
    if (hasta) params.set("hasta", hasta);
    return params.toString();
  }, [itemId, tipo, q, desde, hasta]);
  const {
    datos, cargando, error, obsoleto, irA: irBase, recargar: recargarBase, reiniciar,
  } = useListaPaginadaInventario<Movimiento>({
    url: "/api/inventory/movements",
    consulta,
    limite,
    onReferenciaVencida: () => setAviso("La consulta se actualizó. Vuelve a la página 1."),
  });
  useEffect(() => { setAviso(""); }, [consulta, limite]);
  const irA = useCallback((pagina: number) => {
    setAviso("");
    irBase(pagina);
  }, [irBase]);
  const recargar = useCallback(() => {
    setAviso("");
    recargarBase();
  }, [recargarBase]);
  return { datos: datos ? { ...datos, items: datos.items as Movimiento[] } : null, cargando, error, obsoleto, irA, recargar, reiniciar, aviso };
}

function Delta({ valor }: { valor: number }) {
  return (
    <span className={cn("font-extrabold tabular-nums", valor > 0 ? "text-success-text" : valor < 0 ? "text-danger-text" : "text-text-3")}>
      {conSigno(valor)}
    </span>
  );
}

/**
 * Fila compacta de la vista Lista: dos líneas como máximo. La primera lleva
 * hora, tipo, delta y saldo; la segunda, artículo · SKU · motivo truncado.
 * El padding lo pone la tarjeta del armazón.
 */
function FilaMovimiento({ m, conArticulo }: { m: Movimiento; conArticulo: boolean }) {
  const detalle = `${m.itemName} · ${m.itemSku}${m.reason ? ` · ${m.reason}` : ""}`;
  return (
    <div className="flex w-full min-w-0 items-start gap-3">
      <time dateTime={m.createdAt} className="w-[44px] flex-none pt-px font-mono text-[13px] tabular-nums text-text-3">
        {horaDePedido(m.createdAt)}
      </time>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-nowrap items-baseline gap-x-2.5">
          <span className="font-semibold text-foreground">{ETIQUETA_MOVIMIENTO[m.kind] ?? m.kind}</span>
          <Delta valor={m.quantityDelta} />
          <span className="tabular-nums text-text-3">Saldo {m.stockAfter}</span>
        </div>
        {(conArticulo || m.reason) && (
          <p className="truncate text-xs text-text-2" title={conArticulo ? detalle : m.reason}>
            {conArticulo ? (
              <>
                {m.itemName} · <span className="font-mono">{m.itemSku}</span>
                {m.reason && <> · <span className="text-text-3">{m.reason}</span></>}
              </>
            ) : (
              <span className="text-text-3">{m.reason}</span>
            )}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Trazabilidad de un artículo (cajón): misma API con `itemId`, páginas de 20.
 * Tabla compacta a 444 px: fecha corta en una línea, motivo truncado con
 * `title` y el pie de paginación pegado al fondo del cajón.
 */
export function TrazabilidadArticulo({ itemId, actualizado }: { itemId: string; actualizado: string }) {
  const zona = useZonaNegocio();
  const { datos, cargando, error, irA, recargar, reiniciar, aviso } = useMovimientos({ itemId });
  const primera = useRef(true);
  // Un ajuste o una reposición que actualizó el artículo renueva el corte y
  // vuelve a pedir la página 1 para que el movimiento recién creado aparezca.
  useEffect(() => {
    if (primera.current) { primera.current = false; return; }
    reiniciar();
  }, [actualizado, reiniciar]);
  const ahora = new Date();

  if (datos === null) {
    return <p className="text-sm text-text-3">{error ? "No se pudo cargar el historial de movimientos." : "Cargando movimientos…"}</p>;
  }
  if (datos.total === 0) return <p className="text-sm text-text-3">Sin movimientos todavía.</p>;
  return (
    <div className="rounded-lg border bg-card">
      {aviso && <p role="status" className="border-b px-3 py-2 text-xs text-text-2">{aviso}</p>}
      <div className={cn("hidden md:block", cargando && "opacity-60")}>
        <table className="w-full table-fixed text-[11px]">
          <colgroup>
            <col style={{ width: "26%" }} />
            <col style={{ width: "23%" }} />
            <col style={{ width: "14%" }} />
            <col style={{ width: "10%" }} />
            <col style={{ width: "27%" }} />
          </colgroup>
          <thead className="border-b bg-subtle text-[9px] uppercase tracking-normal text-text-3">
            <tr>
              <th scope="col" className="whitespace-nowrap px-1.5 py-1.5 text-left font-bold">Fecha</th>
              <th scope="col" className="whitespace-nowrap px-1.5 py-1.5 text-left font-bold">Tipo</th>
              <th scope="col" className="whitespace-nowrap px-1.5 py-1.5 text-right font-bold">Mov.</th>
              <th scope="col" className="whitespace-nowrap px-1.5 py-1.5 text-right font-bold">Saldo</th>
              <th scope="col" className="px-1.5 py-1.5 text-left font-bold">Motivo</th>
            </tr>
          </thead>
          <tbody>
            {datos.items.map((m) => (
              <tr key={m.id} className="border-b whitespace-nowrap align-middle last:border-0">
                <td className="px-1.5 py-1.5 font-mono text-[10px] tabular-nums text-text-3">
                  <time dateTime={m.createdAt}>{fechaCortaRelativa(m.createdAt, ahora, zona)}</time>
                </td>
                <td className="px-1.5 py-1.5 font-semibold text-foreground">
                  {ETIQUETA_MOVIMIENTO[m.kind] ?? m.kind}
                </td>
                <td className="px-1.5 py-1.5 text-right"><Delta valor={m.quantityDelta} /></td>
                <td className="px-1.5 py-1.5 text-right tabular-nums text-text-3">{m.stockAfter}</td>
                <td className="max-w-0 truncate px-1.5 py-1.5 text-text-3" title={m.reason}>
                  {m.reason || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className={cn("divide-y md:hidden", cargando && "opacity-60")}>
        {datos.items.map((m) => (
          <li key={m.id} className="flex items-start justify-between gap-3 px-3 py-2">
            <div className="min-w-0">
              <p className="font-semibold text-foreground">{ETIQUETA_MOVIMIENTO[m.kind] ?? m.kind}</p>
              <time dateTime={m.createdAt} className="block font-mono text-[11px] tabular-nums text-text-3">
                {fechaCortaRelativa(m.createdAt, ahora, zona)}
              </time>
              {m.reason && (
                <p className="truncate text-xs text-text-3" title={m.reason}>{m.reason}</p>
              )}
            </div>
            <div className="flex-none text-right">
              <Delta valor={m.quantityDelta} />
              <p className="text-[11px] tabular-nums text-text-3">saldo {m.stockAfter}</p>
            </div>
          </li>
        ))}
      </ul>
      <PiePaginacion total={datos.total} pagina={datos.pagina} paginas={datos.paginas} cargando={cargando}
        error={error} onIr={irA} onReintentar={recargar} className="rounded-b-lg" />
    </div>
  );
}

/**
 * Pestaña global «Movimientos»: Lista/Tabla, búsqueda, tipo y fechas.
 * `onExportar` recibe el enlace de exportación con los filtros vigentes; la
 * cabecera de la pantalla (no este componente) lo pinta junto a sus acciones.
 */
export function MovimientosGlobal({ onExportar, sinReferencias = false }: {
  onExportar?: (href: string) => void; sinReferencias?: boolean;
} = {}) {
  const zona = useZonaNegocio();
  const [tipo, setTipo] = useState("");
  const [texto, setTexto] = useState("");
  const [fecha, setFecha] = useState<FiltroFecha>({ tipo: "todas" });

  // La preferencia de fechas se recuerda por pantalla; llega tras montar.
  useEffect(() => { setFecha(leerFiltroFecha("movimientos")); }, []);

  function cambiarFecha(siguiente: FiltroFecha) {
    setFecha(siguiente);
    guardarFiltroFecha(siguiente, "movimientos");
  }

  const rango = rangoDeFiltro(fecha.tipo, {
    ahora: new Date(), desde: fecha.desde, hasta: fecha.hasta,
  });
  const desde = rango && Number.isFinite(rango.desde) ? new Date(rango.desde).toISOString() : undefined;
  const hasta = rango && Number.isFinite(rango.hasta) ? new Date(rango.hasta).toISOString() : undefined;
  const q = sinReferencias ? undefined : texto.trim() || undefined;
  const { datos, cargando, error, obsoleto, irA, recargar, aviso } = useMovimientos({ tipo, q, desde, hasta });
  const ahora = new Date();

  const columnas: ColumnaVista<Movimiento>[] = [
    {
      id: "fecha", titulo: "Fecha y hora",
      celda: (m) => <time dateTime={m.createdAt} className="whitespace-nowrap text-text-2">{fechaCortaRelativa(m.createdAt, ahora, zona)}</time>,
    },
    {
      id: "tipo", titulo: "Tipo",
      celda: (m) => <span className="font-semibold text-foreground">{ETIQUETA_MOVIMIENTO[m.kind] ?? m.kind}</span>,
    },
    {
      id: "articulo", titulo: "Artículo",
      celda: (m) => (
        <span
          className="block max-w-[180px] truncate text-text-2 xl:max-w-[240px]"
          title={`${m.itemName} · ${m.itemSku}`}
        >
          {m.itemName} · <span className="font-mono text-xs text-text-3">{m.itemSku}</span>
        </span>
      ),
    },
    {
      id: "movimiento", titulo: "Movimiento",
      celda: (m) => <Delta valor={m.quantityDelta} />,
    },
    {
      id: "saldo", titulo: "Saldo", alinear: "derecha",
      celda: (m) => <span className="tabular-nums text-text-2">{m.stockAfter}</span>,
    },
    {
      id: "motivo", titulo: "Motivo",
      celda: (m) => (
        <span className="block max-w-[150px] truncate text-text-3 xl:max-w-[240px]" title={m.reason}>{m.reason || "—"}</span>
      ),
    },
  ];

  const parametros = new URLSearchParams();
  if (tipo) parametros.set("tipo", tipo);
  if (q) parametros.set("q", q);
  if (desde) parametros.set("desde", desde);
  if (hasta) parametros.set("hasta", hasta);
  const consulta = parametros.toString();
  const hrefExport = `/api/inventory/movements/export.csv${consulta ? `?${consulta}` : ""}`;
  useEffect(() => { onExportar?.(hrefExport); }, [hrefExport, onExportar]);

  const sinFiltros = !tipo && !q && fecha.tipo === "todas";
  const vacio = (
    <EmptyState icon={ArrowDownUp}
      title={error ? "No se pudo cargar" : cargando ? "Cargando movimientos…" : sinFiltros ? "Todavía no hay movimientos" : "Sin movimientos con esos filtros"}
      description={error ? "Revisa la conexión e intenta de nuevo."
        : sinFiltros ? "Los ajustes y los pedidos confirmados o cancelados aparecen aquí."
          : "Prueba otra fecha, otro tipo o limpia la búsqueda."} />
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {aviso && (
        <p role="status" className="mb-2 rounded-md border bg-subtle px-3 py-2 text-sm text-text-2">
          {aviso}
        </p>
      )}
      <VistaConmutable
        pantalla="movimientos"
        titulo="Movimientos de inventario"
        items={datos?.items ?? []}
        claveDe={(m) => m.id}
        instantDe={(m) => m.createdAt}
        columnas={columnas}
        fila={(m) => <FilaMovimiento m={m} conArticulo />}
        vacio={vacio}
        cargando={cargando && datos === null}
        obsoleto={obsoleto}
        esqueletos={{
          lista: <EsqueletoMovimientosLista texto="Cargando movimientos…" />,
          tabla: <EsqueletoTabla texto="Cargando movimientos…" filas={8} columnas={6} />,
        }}
        sustantivo={{ singular: "movimiento", plural: "movimientos" }}
        servidor={{
          total: datos?.total ?? 0,
          pagina: datos?.pagina ?? 1,
          paginas: datos?.paginas ?? 1,
          cargando,
          error,
          sinDatos: datos === null && !error,
          onIr: irA,
          onReintentar: recargar,
        }}
        barra={({ conmutador }) => sinReferencias ? (
          <div className="flex items-center justify-between gap-2">
            <FiltroFechaSelector valor={fecha} onCambio={cambiarFecha} />
            {conmutador}
          </div>
        ) : (
          <BarraListado
            conmutador={conmutador}
            placeholder="Buscar por artículo, motivo o pedido"
            valor={texto}
            onCambio={setTexto}
            filtros={FILTROS_TIPO}
            filtro={tipo}
            onFiltro={setTipo}
            etiquetaFiltro="Filtrar por tipo de movimiento"
            conteo={{ visibles: datos?.total ?? 0, total: datos?.totalGeneral ?? datos?.total ?? 0, sinDatos: datos === null && !error }}
            fecha={<FiltroFechaSelector valor={fecha} onCambio={cambiarFecha} />}
          />
        )}
      />
    </div>
  );
}
