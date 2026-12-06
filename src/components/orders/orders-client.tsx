"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, ClipboardList, MessageSquareText, Package, RotateCcw, Search, Truck } from "lucide-react";
import { ConfirmDialog } from "@/components/orders/confirm-dialog";
import { AvisoDeshacer } from "@/components/orders/aviso-deshacer";
import { StatusChip, type TonoStatus } from "@/components/ui/status-chip";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import { totalDeLinea, totalesDePedido } from "@/lib/pedidos";
import { fechaYHoraDePedido, horaDePedido } from "@/lib/pedidos-fechas";
import { FILTRO_TODOS, filtrarListado } from "@/lib/listado";
import { compararInstante, compararNumero, compararTexto } from "@/lib/orden-listado";
import { BarraListado } from "@/components/lista/barra-listado";
import { CajonDetalle, useDetalleHash } from "@/components/lista/cajon-detalle";
import { FiltroFechaSelector } from "@/components/lista/filtro-fecha";
import { VistaConmutable, type ColumnaVista } from "@/components/lista/vista-conmutable";
import { dentroDeRango, rangoDeFiltro, type FiltroFecha } from "@/lib/filtro-fechas";
import { guardarFiltroFecha, leerFiltroFecha } from "@/lib/pedidos-vista";

type Order = {
  id: string; contactId: string; contactName: string; status: string;
  conversationId: string | null;
  currency: string; subtotalMinor: number; taxMinor: number; totalMinor: number;
  deliveryAddress: string | null; createdAt: string;
};
type Line = {
  id: string; sku: string; name: string; unit: string; quantity: number;
  unitPriceMinor: number; lineSubtotalMinor: number; lineTaxMinor: number; taxRateBps: number | null;
};
type History = { id: string; fromStatus: string | null; toStatus: string; occurredAt: string };
type Detail = { order: Order; lines: Line[]; history: History[] };
const STATUS_LABEL: Record<string, string> = {
  borrador: "Borrador", confirmado: "Confirmado", preparando: "Preparando",
  entregado: "Entregado", cancelado: "Cancelado",
};

const ESTADOS = Object.keys(STATUS_LABEL);
const FILTROS = [
  { valor: FILTRO_TODOS, etiqueta: "Todos los estados" },
  ...ESTADOS.map((valor) => ({ valor, etiqueta: STATUS_LABEL[valor]! })),
];

/** Confirmado y Entregado comparten el verde: el texto los distingue. */
const TONO_ESTADO: Record<string, TonoStatus> = {
  borrador: "neutral",
  confirmado: "success",
  preparando: "warning",
  entregado: "success",
  cancelado: "danger",
};

function BadgeEstado({ status }: { status: string }) {
  return (
    <StatusChip tono={TONO_ESTADO[status] ?? "neutral"}>
      {STATUS_LABEL[status] ?? status}
    </StatusChip>
  );
}

const textoTotal = (order: Order) =>
  order.status === "borrador" ? "Por confirmar" : formatMoneyCents(order.totalMinor, order.currency);

export function OrdersClient() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [cargado, setCargado] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [feedback, setFeedback] = useState("");
  const [loading, setLoading] = useState(false);
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState(FILTRO_TODOS);
  const [fecha, setFecha] = useState<FiltroFecha>({ tipo: "todas" });
  const [pendiente, setPendiente] = useState<"cancelado" | "borrador" | null>(null);
  const [deshacer, setDeshacer] = useState<{ id: string; clave: string } | null>(null);
  const { id: selectedId, abrir, cerrar, retorno } = useDetalleHash("pedido");

  const loadOrders = useCallback(async () => {
    const response = await fetch("/api/orders").catch(() => null);
    if (!response?.ok) {
      setFeedback("No se pudieron cargar los pedidos.");
      return;
    }
    const data = await response.json() as { orders: Order[] };
    setOrders(data.orders);
    setCargado(true);
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    const response = await fetch(`/api/orders/${id}`).catch(() => null);
    if (!response?.ok) {
      setFeedback("No se pudo cargar el detalle del pedido.");
      return;
    }
    setDetail(await response.json() as Detail);
  }, []);

  useEffect(() => { void loadOrders(); }, [loadOrders]);
  // El filtro de fecha se recuerda por pantalla; llega tras montar.
  useEffect(() => { setFecha(leerFiltroFecha("pedidos")); }, []);
  // Compatibilidad: `?pedido=` abre el mismo cajón que el hash.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("pedido");
    if (fromUrl && !window.location.hash) abrir(fromUrl);
  }, [abrir]);
  useEffect(() => {
    setDetail(null);
    if (selectedId) void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  async function runAction(
    action: "confirmar" | "preparando" | "entregado" | "cancelado" | "borrador",
    orderId: string | null = selectedId
  ) {
    if (!orderId) return;
    setLoading(true);
    setFeedback("");
    const response = action === "confirmar"
      ? await fetch(`/api/orders/${orderId}/confirm`, { method: "POST" }).catch(() => null)
      : await fetch(`/api/orders/${orderId}/status`, {
          method: "PATCH", headers: { "content-type": "application/json" },
          body: JSON.stringify({ status: action }),
        }).catch(() => null);
    setLoading(false);
    if (!response?.ok) {
      const data = await response?.json().catch(() => null);
      setFeedback(data?.error?.code === "insufficient_stock"
        ? "No hay existencias suficientes; el pedido no se confirmó."
        : "No se pudo cambiar el pedido. Revisa su estado y vuelve a intentar.");
      return false;
    }
    setFeedback(action === "confirmar" ? "Pedido confirmado y stock descontado."
      : action === "cancelado" ? "Pedido cancelado; el ajuste de stock quedó registrado."
        : action === "borrador" ? "Pedido reabierto como borrador."
          : `Pedido actualizado: ${STATUS_LABEL[action]}.`);
    // El cajón sigue abierto: se refrescan la lista y el detalle.
    await Promise.all([loadOrders(), orderId === selectedId ? loadDetail(orderId) : Promise.resolve()]);
    return true;
  }

  async function confirmarPendiente() {
    if (!pendiente || !selectedId) return;
    const accion = pendiente;
    const id = selectedId;
    const ok = await runAction(accion, id);
    setPendiente(null);
    if (ok && accion === "cancelado") setDeshacer({ id, clave: `${id}:${Date.now()}` });
    if (ok && accion === "borrador") setDeshacer(null);
  }

  async function deshacerCancelacion() {
    if (!deshacer) return;
    const { id } = deshacer;
    setDeshacer(null);
    await runAction("borrador", id);
  }

  const status = detail?.order.status;
  /**
   * 080 — El borrador estima con el precio vigente; el confirmado muestra el
   * snapshot. Sumar `lineSubtotalMinor` (0 en borrador) dejaba la pantalla en
   * «USD 0.00» aunque las líneas tuvieran precio.
   */
  const totales = detail
    ? totalesDePedido({
        estado: detail.order.status,
        lineas: detail.lines,
        snapshot: detail.order,
      })
    : null;

  function cambiarFecha(siguiente: FiltroFecha) {
    setFecha(siguiente);
    guardarFiltroFecha(siguiente, "pedidos");
  }

  const visibles = useMemo(() => {
    const porTextoYEstado = filtrarListado(orders, {
      texto, filtro,
      textosDe: (o) => [o.id, o.contactName],
      filtroDe: (o) => o.status,
    });
    const rango = rangoDeFiltro(fecha.tipo, {
      ahora: new Date(), desde: fecha.desde, hasta: fecha.hasta,
    });
    return rango ? porTextoYEstado.filter((o) => dentroDeRango(o.createdAt, rango)) : porTextoYEstado;
  }, [orders, texto, filtro, fecha]);

  const ahora = new Date();
  const columnas: ColumnaVista<Order>[] = [
    { id: "id", titulo: "Pedido", orden: (a, b) => compararTexto(a.id, b.id), celda: (o) => <span className="font-mono text-xs">{o.id}</span> },
    { id: "cliente", titulo: "Cliente", orden: (a, b) => compararTexto(a.contactName, b.contactName), celda: (o) => <span className="text-text-2">{o.contactName}</span> },
    {
      id: "fecha", titulo: "Fecha y hora", orden: (a, b) => compararInstante(a.createdAt, b.createdAt),
      celda: (o) => <time dateTime={o.createdAt} className="whitespace-nowrap text-text-2">{fechaYHoraDePedido(o.createdAt, ahora)}</time>,
    },
    { id: "estado", titulo: "Estado", orden: (a, b) => compararTexto(STATUS_LABEL[a.status] ?? a.status, STATUS_LABEL[b.status] ?? b.status), celda: (o) => <BadgeEstado status={o.status} /> },
    { id: "total", titulo: "Total", alinear: "derecha", orden: (a, b) => compararNumero(a.totalMinor, b.totalMinor), celda: (o) => <span className="text-foreground">{textoTotal(o)}</span> },
  ];

  const sinPedidos = orders.length === 0;
  const vacio = sinPedidos ? (
    <EmptyState icon={ClipboardList} title={cargado ? "Todavía no hay pedidos" : "Cargando pedidos…"}
      description={cargado ? "Crea un borrador desde los detalles de una conversación." : undefined}
      action={cargado ? <Link href="/inbox" className={buttonVariants({ variant: "outline", size: "sm" })}>Ir a la bandeja</Link> : undefined} />
  ) : (
    <EmptyState icon={Search} title="Sin resultados"
      description="Ningún pedido coincide con la búsqueda, el estado o la fecha."
      action={<Button size="sm" variant="outline" onClick={() => { setTexto(""); setFiltro(FILTRO_TODOS); cambiarFecha({ tipo: "todas" }); }}>Limpiar búsqueda</Button>} />
  );

  return (
    <div className={cn("flex h-full min-h-0 flex-col transition-[padding]", selectedId && "lg:pr-[444px]")}>
      <header className="shrink-0 border-b p-4">
        <p className="kicker">Trabajo</p>
        <h1 className="mt-1 text-xl font-semibold text-foreground">Pedidos</h1>
      </header>
      {feedback && <p role="status" className="shrink-0 border-b px-4 py-2 text-sm text-text-2">{feedback}</p>}
      <div className="flex min-h-0 flex-1 flex-col p-4 sm:p-6">
        <VistaConmutable
          pantalla="pedidos"
          titulo="Pedidos"
          items={visibles}
          claveDe={(o) => o.id}
          instantDe={(o) => o.createdAt}
          columnas={columnas}
          idColumna="id"
          seleccionadoId={selectedId}
          onAbrir={abrir}
          vacio={vacio}
          sustantivo={{ singular: "pedido", plural: "pedidos" }}
          reinicio={`${texto}|${filtro}|${fecha.tipo}|${fecha.desde ?? ""}|${fecha.hasta ?? ""}`}
          barra={
            <BarraListado
              placeholder="Buscar por ID o cliente"
              valor={texto}
              onCambio={setTexto}
              filtros={FILTROS}
              filtro={filtro}
              onFiltro={setFiltro}
              etiquetaFiltro="Filtrar por estado"
              conteo={{ visibles: visibles.length, total: orders.length }}
              fecha={<FiltroFechaSelector valor={fecha} onCambio={cambiarFecha} />}
            />
          }
          fila={(o) => (
            <>
              <time dateTime={o.createdAt} className="w-[50px] flex-none font-mono text-[13px] tabular-nums text-text-3">{horaDePedido(o.createdAt)}</time>
              <span className="flex min-w-0 flex-[1_1_180px] flex-col">
                <strong className="truncate font-mono text-xs font-semibold text-foreground">{o.id}</strong>
                <span className="truncate text-sm text-text-2">{o.contactName}</span>
              </span>
              <BadgeEstado status={o.status} />
              <span className="min-w-[88px] text-right text-sm font-bold tabular-nums text-foreground">{textoTotal(o)}</span>
            </>
          )}
        />
      </div>
      <CajonDetalle
        abierto={Boolean(selectedId)}
        kicker="Pedido"
        titulo={<><span className="font-mono text-base">{selectedId}</span>{detail && <BadgeEstado status={detail.order.status} />}</>}
        onCerrar={cerrar}
        retorno={retorno}
        pie={detail && status === "cancelado" ? (
          <Button size="sm" variant="outline" disabled={loading} onClick={() => setPendiente("borrador")}><RotateCcw className="mr-1.5 h-4 w-4" /> Reabrir como borrador</Button>
        ) : detail && status !== "entregado" ? (
          <>
            {status === "borrador" && <Button size="sm" className="min-h-9 md:min-h-8" disabled={loading} onClick={() => void runAction("confirmar")}><Check className="mr-1.5 h-4 w-4" /> Confirmar y descontar stock</Button>}
            {status === "confirmado" && <Button size="sm" className="min-h-9 md:min-h-8" disabled={loading} onClick={() => void runAction("preparando")}><Package className="mr-1.5 h-4 w-4" /> Marcar preparando</Button>}
            {status === "preparando" && <Button size="sm" className="min-h-9 md:min-h-8" disabled={loading} onClick={() => void runAction("entregado")}><Truck className="mr-1.5 h-4 w-4" /> Marcar entregado</Button>}
            <Button size="sm" variant="destructive" className="min-h-9 md:min-h-8" disabled={loading} onClick={() => setPendiente("cancelado")}>Cancelar pedido</Button>
          </>
        ) : undefined}
      >
        {!detail ? (
          <p className="text-sm text-text-3">Cargando pedido…</p>
        ) : (
          <article>
            <div className="mb-4 rounded-lg border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-foreground">{detail.order.contactName}</p>
                  <p className="mt-1 text-sm text-text-3">
                    <time dateTime={detail.order.createdAt}>{fechaYHoraDePedido(detail.order.createdAt, ahora)}</time>
                  </p>
                </div>
                {detail.order.conversationId && (
                  <Link
                    href={`/inbox?contact=${detail.order.contactId}`}
                    aria-label="Abrir conversación"
                    className={cn(buttonVariants({ variant: "outline", size: "icon" }), "group relative shrink-0")}
                  >
                    <MessageSquareText className="h-4 w-4" />
                    <span
                      role="tooltip"
                      className="absolute right-0 top-full z-10 mt-1 hidden whitespace-nowrap rounded-md border border-border-strong bg-popover px-2 py-1 text-xs text-foreground shadow-md group-hover:block group-focus-within:block"
                    >
                      Abrir conversación
                    </span>
                  </Link>
                )}
              </div>
              {detail.order.deliveryAddress && <p className="mt-3 whitespace-pre-wrap text-sm text-text-2">{detail.order.deliveryAddress}</p>}
            </div>
            <h3 className="mb-2 kicker">Líneas</h3>
            <ul className="space-y-2">
              {detail.lines.map((line) => {
                const totalLinea = totalDeLinea(line, detail.order.status);
                return (
                  <li key={line.id} className="flex items-start justify-between gap-3 rounded-lg border bg-card p-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">{line.name}</p>
                      <p className="mt-1 font-mono text-xs text-text-3">{line.sku} · {line.quantity} {line.unit} × {formatMoneyCents(line.unitPriceMinor, detail.order.currency)}</p>
                    </div>
                    <span className="text-sm font-semibold text-foreground">
                      {totalLinea === null ? "Sin precio" : formatMoneyCents(totalLinea, detail.order.currency)}
                    </span>
                  </li>
                );
              })}
            </ul>
            {totales && (
              <div className="mt-3 rounded-lg border bg-card p-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-text-2">{totales.estimado ? "Subtotal estimado" : "Subtotal"}</span>
                  <span className="text-foreground">{formatMoneyCents(totales.subtotalMinor, detail.order.currency)}</span>
                </div>
                {totales.taxMinor > 0 && (
                  <div className="mt-1 flex justify-between">
                    <span className="text-text-2">IVA</span>
                    <span className="text-foreground">{formatMoneyCents(totales.taxMinor, detail.order.currency)}</span>
                  </div>
                )}
                <div className="mt-2 flex justify-between border-t pt-2">
                  <span className="text-text-2">{totales.estimado ? "Total estimado al confirmar" : "Total"}</span>
                  <strong className="text-foreground">{formatMoneyCents(totales.totalMinor, detail.order.currency)}</strong>
                </div>
                {totales.faltaPrecio && (
                  <p className="mt-2 text-xs text-warning-text">Algún renglón no tiene precio: el total todavía no está completo.</p>
                )}
                {totales.sinLineas && (
                  <p className="mt-2 text-xs text-text-3">El pedido no tiene renglones.</p>
                )}
                {totales.estimado && !totales.faltaPrecio && !totales.sinLineas && (
                  <p className="mt-2 text-xs text-text-3">El total se congela al confirmar.</p>
                )}
              </div>
            )}
            <section className="mt-6 border-t pt-4">
              <h3 className="mb-3 kicker">Historial</h3>
              <ol className="space-y-2">
                {detail.history.map((event) => (
                  <li key={event.id} className="flex justify-between gap-3 text-sm text-text-2">
                    <span>{event.fromStatus ? `${STATUS_LABEL[event.fromStatus]} → ` : ""}{STATUS_LABEL[event.toStatus]}</span>
                    <time dateTime={event.occurredAt} className="text-xs text-text-3">{fechaYHoraDePedido(event.occurredAt, ahora)}</time>
                  </li>
                ))}
              </ol>
            </section>
          </article>
        )}
      </CajonDetalle>
      {pendiente === "cancelado" && (
        <ConfirmDialog
          titulo="¿Cancelar el pedido?" etiquetaConfirmar="Cancelar pedido" destructivo ocupado={loading}
          onCancelar={() => setPendiente(null)} onConfirmar={() => void confirmarPendiente()}
        >
          <p>Si el pedido ya estaba confirmado, el inventario se repone. Podrás deshacerlo unos segundos después o reabrirlo como borrador más tarde.</p>
        </ConfirmDialog>
      )}
      {pendiente === "borrador" && (
        <ConfirmDialog
          titulo="¿Reabrir como borrador?" etiquetaConfirmar="Reabrir como borrador" ocupado={loading}
          onCancelar={() => setPendiente(null)} onConfirmar={() => void confirmarPendiente()}
        >
          <p>El pedido vuelve a borrador sin tocar el inventario (al cancelar ya se repuso). Al confirmarlo otra vez se descontará de nuevo, si hay existencias.</p>
        </ConfirmDialog>
      )}
      {deshacer && (
        <AvisoDeshacer
          clave={deshacer.clave} mensaje={`Pedido ${deshacer.id} cancelado.`} ocupado={loading}
          onDeshacer={() => void deshacerCancelacion()} onCerrar={() => setDeshacer(null)}
        />
      )}
    </div>
  );
}
