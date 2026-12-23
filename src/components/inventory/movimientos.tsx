"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownUp } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { BarraListado } from "@/components/lista/barra-listado";
import { FiltroFechaSelector } from "@/components/lista/filtro-fecha";
import { useZonaNegocio } from "@/components/zona-negocio";
import { PiePaginacion } from "@/components/lista/pie-paginacion";
import { VistaConmutable, type ColumnaVista } from "@/components/lista/vista-conmutable";
import { cn } from "@/lib/utils";
import { fechaCortaRelativa, horaDePedido } from "@/lib/pedidos-fechas";
import { MOVIMIENTOS_POR_PAGINA } from "@/lib/movimientos-pagina";
import { rangoDeFiltro, type FiltroFecha } from "@/lib/filtro-fechas";
import { guardarFiltroFecha, leerFiltroFecha } from "@/lib/pedidos-vista";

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

type Respuesta = { items: Movimiento[]; total: number; pagina: number; paginas: number };

/**
 * Carga una página numerada. Solo se guarda la página que se ve (nada se
 * acumula). Cambiar `tipo`, `q`, las fechas o `itemId` vuelve a la página 1 sin
 * pedir la vieja; una respuesta que llega tarde (otra página o filtro ya
 * elegido) se descarta. Si la página pedida se pasó del final, el servidor
 * sirve la última y esa es la que se marca como actual.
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
  const clave = `${itemId ?? ""}|${tipo ?? ""}|${q ?? ""}|${desde ?? ""}|${hasta ?? ""}`;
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
    const params = new URLSearchParams({ pagina: String(pedida), limit: String(limite) });
    if (itemId) params.set("itemId", itemId);
    if (tipo) params.set("tipo", tipo);
    if (q) params.set("q", q);
    if (desde) params.set("desde", desde);
    if (hasta) params.set("hasta", hasta);
    void (async () => {
      const r = await fetch(`/api/inventory/movements?${params}`).catch(() => null);
      const cuerpo = r?.ok ? ((await r.json().catch(() => null)) as Respuesta | null) : null;
      if (mia !== generacion.current) return;
      setCargando(false);
      if (!cuerpo) { setError(true); return; }
      servida.current = `${clave}|${cuerpo.pagina}|${version}`;
      setDatos({ ...cuerpo, clave });
      if (cuerpo.pagina !== pedida) setElegida({ clave, pagina: cuerpo.pagina });
    })();
  }, [clave, pedida, version, itemId, tipo, q, desde, hasta, limite]);

  useEffect(() => () => { generacion.current++; }, []);

  const irA = useCallback((pagina: number) => setElegida({ clave, pagina }), [clave]);
  /** Vuelve a pedir la página actual (p. ej. tras un ajuste de existencia). */
  const recargar = useCallback(() => setVersion((v) => v + 1), []);
  const vigente = datos && datos.clave === clave ? datos : null;
  return { datos: vigente, cargando, error, irA, recargar };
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
  const { datos, cargando, error, irA, recargar } = useMovimientos({ itemId });
  const primera = useRef(true);
  // Un ajuste o una reposición que actualizó el artículo vuelve a pedir la página actual.
  useEffect(() => {
    if (primera.current) { primera.current = false; return; }
    recargar();
  }, [actualizado, recargar]);
  const ahora = new Date();

  if (datos === null) {
    return <p className="text-sm text-text-3">{error ? "No se pudo cargar el historial de movimientos." : "Cargando movimientos…"}</p>;
  }
  if (datos.total === 0) return <p className="text-sm text-text-3">Sin movimientos todavía.</p>;
  return (
    <div className="rounded-lg border bg-card">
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
export function MovimientosGlobal({ onExportar }: { onExportar?: (href: string) => void } = {}) {
  const zona = useZonaNegocio();
  const [tipo, setTipo] = useState("");
  const [texto, setTexto] = useState("");
  const [fecha, setFecha] = useState<FiltroFecha>({ tipo: "todas" });
  const [totalGeneral, setTotalGeneral] = useState<number | null>(null);

  // La preferencia de fechas se recuerda por pantalla; llega tras montar.
  useEffect(() => { setFecha(leerFiltroFecha("movimientos")); }, []);
  // Denominador del contador «n de total»: el total sin filtros, una sola vez.
  useEffect(() => {
    let vivo = true;
    void fetch("/api/inventory/movements?limit=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { total?: number } | null) => {
        if (vivo && typeof d?.total === "number") setTotalGeneral(d.total);
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, []);

  function cambiarFecha(siguiente: FiltroFecha) {
    setFecha(siguiente);
    guardarFiltroFecha(siguiente, "movimientos");
  }

  const rango = rangoDeFiltro(fecha.tipo, {
    ahora: new Date(), desde: fecha.desde, hasta: fecha.hasta,
  });
  const desde = rango && Number.isFinite(rango.desde) ? new Date(rango.desde).toISOString() : undefined;
  const hasta = rango && Number.isFinite(rango.hasta) ? new Date(rango.hasta).toISOString() : undefined;
  const q = texto.trim() || undefined;
  const { datos, cargando, error, irA, recargar } = useMovimientos({ tipo, q, desde, hasta });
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
      <VistaConmutable
        pantalla="movimientos"
        titulo="Movimientos de inventario"
        items={datos?.items ?? []}
        claveDe={(m) => m.id}
        instantDe={(m) => m.createdAt}
        columnas={columnas}
        fila={(m) => <FilaMovimiento m={m} conArticulo />}
        vacio={vacio}
        sustantivo={{ singular: "movimiento", plural: "movimientos" }}
        servidor={{
          total: datos?.total ?? 0,
          pagina: datos?.pagina ?? 1,
          paginas: datos?.paginas ?? 1,
          cargando,
          error,
          onIr: irA,
          onReintentar: recargar,
        }}
        barra={({ conmutador }) => (
          <BarraListado
            conmutador={conmutador}
            placeholder="Buscar por artículo, motivo o pedido"
            valor={texto}
            onCambio={setTexto}
            filtros={FILTROS_TIPO}
            filtro={tipo}
            onFiltro={setTipo}
            etiquetaFiltro="Filtrar por tipo de movimiento"
            conteo={{ visibles: datos?.total ?? 0, total: totalGeneral ?? datos?.total ?? 0 }}
            fecha={<FiltroFechaSelector valor={fecha} onCambio={cambiarFecha} />}
          />
        )}
      />
    </div>
  );
}
