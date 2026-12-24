"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ClipboardList, Plus, Search, Store, Truck } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import { TONO_ESTADO, esEstado, folioPedido } from "@/lib/pedidos-ui";
import { ETIQUETA_COBRO } from "@/lib/cobro";
import { ETIQUETA_ESTADO_DE_DEVOLUCION, type EstadoDeDevolucion } from "@/lib/devoluciones";
import { ChipConIcono, ICONO_COBRO, ICONO_ESTADO, TONO_COBRO } from "./chip-con-icono";
import { Package } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { EsqueletoPedidosLista, EsqueletoTabla } from "@/components/lista/esqueletos";
import { cn } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import { fechaYHoraDePedido, horaDePedido } from "@/lib/pedidos-fechas";
import {
  FILTRO_ENTREGA_TODOS, FILTRO_TODOS, FILTROS_ENTREGA, esFiltroEntrega,
  tipoEntregaDe, type FiltroEntrega,
} from "@/lib/listado";
import { compararInstante, compararNumero, compararTexto } from "@/lib/orden-listado";
import { cacheCatalogoPedidos } from "@/lib/cache-pedidos";
import { BarraPedidos, filtrosActivos } from "./barra-pedidos";
import { CajonDetalle, useDetalleHash } from "@/components/lista/cajon-detalle";
import { VistaConmutable, type ColumnaVista } from "@/components/lista/vista-conmutable";
import { rangoDeFiltro, type FiltroFecha } from "@/lib/filtro-fechas";
import { useOrdenUrl } from "@/components/lista/use-orden-url";
import { PEDIDOS_POR_PAGINA } from "@/lib/pedidos-paginacion";
import { useListaPaginada } from "./use-lista-paginada";
import { guardarFiltroFecha, leerFiltroFecha } from "@/lib/pedidos-vista";
import { pestanaDeVuelta, type PestanaDeVuelta } from "@/lib/envios";
import { PanelPedidosDetalle } from "@/components/inbox/panel-pedidos-detalle";
import { EtiquetaTipo, type ArticuloPedidoDto } from "@/components/inbox/panel-pedidos-partes";
import { NuevoPedidoGlobal } from "./nuevo-pedido-global";
import { repetirPedido } from "./repetir-pedido";
import { ChipCobro } from "./cobro-pedido";
import { pagoEnLista, type ResumenDeCobro } from "@/lib/cobro";
import { cobroPorRevisar, ETIQUETA_COBRO_POR_REVISAR } from "@/lib/seguimiento-cobro";
import { fechaDeHoy, ETIQUETA_ENTREGA } from "@/lib/pedidos-entrega";
import { Pestanas } from "@/components/ui/pestanas";
import { EnviosTab } from "./envios-tab";
import { useZonaNegocio } from "@/components/zona-negocio";

type Order = {
  id: string; contactId: string; contactName: string; status: string;
  conversationId: string | null;
  currency: string; subtotalMinor: number; taxMinor: number; totalMinor: number;
  /** Aditivos: GET /api/orders los trae; un pedido antiguo sin `deliveryType` es retiro. */
  deliveryType?: string | null; deliveryAddress: string | null; deliveryDate?: string | null;
  createdAt: string;
  /** 095 — fecha civil de seguimiento de cobro (`AAAA-MM-DD`) o null. */
  paymentFollowUpDate?: string | null;
  cobro: ResumenDeCobro;
  /** 109 — resumen derivado de devolución (aditivo; ausente en respuestas viejas). */
  devolucion?: { estado: EstadoDeDevolucion; abonadoMinor: number; devueltoMinor: number; porDevolverMinor: number };
};
const STATUS_LABEL: Record<string, string> = {
  borrador: "Borrador", confirmado: "Confirmado", preparando: "Preparando",
  entregado: "Entregado", cancelado: "Cancelado",
};

const ESTADOS = Object.keys(STATUS_LABEL);
const FILTROS = [
  { valor: FILTRO_TODOS, etiqueta: "Todos los estados" },
  ...ESTADOS.map((valor) => ({ valor, etiqueta: STATUS_LABEL[valor]! })),
];

function BadgeEstado({ status }: { status: string }) {
  return (
    <Chip tono={esEstado(status) ? TONO_ESTADO[status] : "neutral"}>
      {STATUS_LABEL[status] ?? status}
    </Chip>
  );
}

const textoTotal = (order: Order) =>
  order.status === "borrador" ? "Por confirmar" : formatMoneyCents(order.totalMinor, order.currency);

function PagoEnLista({ order, conSaldo, hoy }: { order: Order; conSaldo: boolean; hoy: string }) {
  const pago = pagoEnLista(order.status, order.cobro);
  // Borrador (o cancelado sin abonos): no hay nada que cobrar ni que conciliar.
  if (!pago) return null;
  if (pago.tipo === "cancelado") {
    const dev = order.devolucion;
    const etiquetaDev = dev && dev.estado !== "sin_devolucion"
      ? ETIQUETA_ESTADO_DE_DEVOLUCION[dev.estado] : null;
    return (
      <span className="flex flex-wrap items-center gap-x-1.5 text-xs tabular-nums text-text-2">
        <span>Cancelado · {formatMoneyCents(pago.pagadoMinor, order.currency)} registrados</span>
        {etiquetaDev && (
          <>
            <span aria-hidden>·</span>
            <span>{etiquetaDev}</span>
            {dev!.porDevolverMinor > 0 && (
              <span>· Por devolver {formatMoneyCents(dev!.porDevolverMinor, order.currency)}</span>
            )}
          </>
        )}
      </span>
    );
  }
  // 095 — el distintivo solo se pide en Pedidos → Con saldo y con la fecha ya llegada.
  const revisar = conSaldo && cobroPorRevisar({
    status: order.status, cobro: pago.cobro, paymentFollowUpDate: order.paymentFollowUpDate,
  }, hoy);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <ChipCobro estado={pago.cobro.estado} />
      <span className="text-xs tabular-nums text-text-2">Saldo {formatMoneyCents(pago.cobro.saldoMinor, order.currency)}</span>
      {revisar && <Chip tono="warning">{ETIQUETA_COBRO_POR_REVISAR}</Chip>}
    </span>
  );
}

/**
 * Fila R2-b de la lista (72 px). Línea 1: hora · folio (mono) · nombre (trunca con «…»). Línea 2: entrega
 * (icono + texto), estado y cobro. Columna derecha de ancho fijo (96 px; 80 px con poco ancho): total arriba y
 * «Saldo $X» ámbar abajo, con el hueco reservado cuando no hay saldo, para que ninguna fila se mueva.
 * El ritmo es de 7 px entre bloques y 16 px hasta la columna. Las medidas por ancho viven en `globals.css`
 * (`.fila-r2`, container query sobre la propia fila).
 */
function FilaPedido({ order, conSaldo, hoy }: { order: Order; conSaldo: boolean; hoy: string }) {
  const tipo = tipoEntregaDe(order);
  const Entrega = tipo === "domicilio" ? Truck : Store;
  const etiquetaEntrega = ETIQUETA_ENTREGA[tipo];
  const pago = pagoEnLista(order.status, order.cobro);
  const cobro = pago?.tipo === "cobro" ? pago.cobro : null;
  const saldo = cobro && cobro.saldoMinor > 0 ? formatMoneyCents(cobro.saldoMinor, order.currency) : null;
  const revisar = Boolean(cobro) && conSaldo && cobroPorRevisar({
    status: order.status, cobro: cobro!, paymentFollowUpDate: order.paymentFollowUpDate,
  }, hoy);
  const estado = esEstado(order.status) ? order.status : null;
  return (
    <div className="fila-r2 grid h-full w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4">
      <div className="flex min-w-0 flex-col justify-center gap-[7px]">
        <div className="flex h-[18px] min-w-0 items-center gap-2.5">
          <time dateTime={order.createdAt} className="r2-hora flex-none font-mono text-[12.5px] tabular-nums leading-[18px] text-text-3">{horaDePedido(order.createdAt)}</time>
          <strong className="flex-none font-mono text-xs font-bold leading-[18px] text-foreground">{folioPedido(order.id)}</strong>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold leading-[18px] text-foreground">{order.contactName}</span>
        </div>
        <div className="flex h-5 min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap [&>*]:shrink-0">
          <ChipConIcono icono={Entrega} className="r2-entrega-texto">{etiquetaEntrega}</ChipConIcono>
          <span role="img" aria-label={etiquetaEntrega} title={etiquetaEntrega}
            className="r2-entrega-icono h-5 w-5 place-items-center rounded-full bg-subtle text-text-2">
            <Entrega className="h-3 w-3" aria-hidden />
          </span>
          {estado
            ? <ChipConIcono icono={ICONO_ESTADO[estado]} tono={TONO_ESTADO[estado]} rotulo="Pedido">{STATUS_LABEL[estado] ?? estado}</ChipConIcono>
            : <ChipConIcono icono={Package} rotulo="Pedido">{order.status}</ChipConIcono>}
          {cobro && (
            <ChipConIcono icono={ICONO_COBRO[cobro.estado]} tono={TONO_COBRO[cobro.estado]} rotulo="Cobro" className="r2-cobro">
              {ETIQUETA_COBRO[cobro.estado]}
            </ChipConIcono>
          )}
          {pago?.tipo === "cancelado" && (
            <span className="text-xs tabular-nums text-text-2">Cancelado · {formatMoneyCents(pago.pagadoMinor, order.currency)} registrados</span>
          )}
          {revisar && <Chip tono="warning">{ETIQUETA_COBRO_POR_REVISAR}</Chip>}
        </div>
      </div>
      <div className="r2-lado flex w-24 min-w-0 flex-col items-end justify-center gap-[7px] text-right tabular-nums">
        <span className="r2-total block h-[18px] max-w-full truncate text-sm font-bold leading-[18px] text-foreground">{textoTotal(order)}</span>
        {/* Sin saldo, el hueco se reserva: la línea mide lo mismo aunque no tenga texto. */}
        <span aria-hidden={saldo ? undefined : true}
          className={cn("r2-saldo block h-4 max-w-full truncate text-xs font-bold leading-4 text-warning-text", !saldo && "invisible")}>
          {saldo ? `Saldo ${saldo}` : null}
        </span>
      </div>
    </div>
  );
}

type VistaDePedidos = "pedidos" | "envios";
const COLUMNAS_ORDENABLES = ["id", "cliente", "fecha", "estado", "entrega", "pago", "total"] as const;

export function OrdersClient({ puedeCrearPedido = true, puedeVerEnvios = true }: {
  puedeCrearPedido?: boolean;
  puedeVerEnvios?: boolean;
} = {}) {
  const zona = useZonaNegocio();
  // 092 — «Pedidos» | «Envíos». `?vista=envios` abre Envíos (y vuelve a ella tras imprimir etiquetas).
  const [vista, setVista] = useState<VistaDePedidos>("pedidos");
  const [versionEnvios, setVersionEnvios] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState(FILTRO_TODOS);
  const [filtroEntrega, setFiltroEntrega] = useState<FiltroEntrega>(FILTRO_ENTREGA_TODOS);
  const [conSaldo, setConSaldo] = useState(false);
  const [fecha, setFecha] = useState<FiltroFecha>({ tipo: "todas" });
  const [nuevoAbierto, setNuevoAbierto] = useState(false);
  const [repitiendo, setRepitiendo] = useState(false);
  /** 111 — Pendientes internos de crédito para la persona de la sesión (solo folios, sin importes). */
  const [avisosCredito, setAvisosCredito] = useState<Array<{ tipo: "cobro_por_revisar"; pedidoId: string }>>([]);
  const [versionAvisos, setVersionAvisos] = useState(0);
  const { id: selectedId, abrir: abrirHash, cerrar, retorno } = useDetalleHash("pedido");
  const { orden, alternar: alternarOrden } = useOrdenUrl(COLUMNAS_ORDENABLES);
  /** Pestaña en la que entra el cajón: la dirección de Envíos abre directo en Entrega. */
  const pestanaInicialDetalle = useRef<PestanaDeVuelta>("pedido");
  const abrir = useCallback((id: string, origen?: HTMLElement | null, pestana: PestanaDeVuelta = "pedido") => {
    pestanaInicialDetalle.current = pestana;
    abrirHash(id, origen);
  }, [abrirHash]);
  const abrirEnvio = useCallback((id: string, origen?: HTMLElement | null, pestana: PestanaDeVuelta = "pedido") => {
    pestanaInicialDetalle.current = pestana;
    abrirHash(id, origen);
  }, [abrirHash]);
  const retornoNuevo = useRef<HTMLElement | null>(null);

  const ahora = new Date();
  const rangoFecha = useMemo(() => rangoDeFiltro(fecha.tipo, {
    ahora: new Date(), desde: fecha.desde, hasta: fecha.hasta,
  }), [fecha]);
  const consulta = useMemo(() => {
    const params = new URLSearchParams();
    // 102 — Los filtros y la búsqueda se resuelven en el servidor antes de paginar.
    if (conSaldo) params.set("conSaldo", "true");
    if (texto.trim()) params.set("q", texto.trim());
    if (filtro !== FILTRO_TODOS) params.set("estado", filtro);
    if (filtroEntrega !== FILTRO_ENTREGA_TODOS) params.set("entrega", filtroEntrega);
    if (rangoFecha) {
      if (Number.isFinite(rangoFecha.desde)) params.set("desde", new Date(rangoFecha.desde).toISOString());
      if (Number.isFinite(rangoFecha.hasta)) params.set("hasta", new Date(rangoFecha.hasta).toISOString());
    }
    if (orden) {
      params.set("orden", orden.id);
      params.set("dir", orden.dir);
    }
    return params.toString();
  }, [conSaldo, texto, filtro, filtroEntrega, rangoFecha, orden]);
  const {
    datos: paginaPedidos, cargando, error: errorCarga, obsoleto, irA, recargar, reiniciar,
  } = useListaPaginada<Order>({
    url: "/api/orders",
    consulta,
    limite: PEDIDOS_POR_PAGINA,
    onReferenciaVencida: () => setFeedback("La consulta se actualizó. Vuelve a la página 1."),
  });
  const orders = paginaPedidos?.orders ?? [];
  const moneda = paginaPedidos?.currency ?? null;
  const cargado = paginaPedidos !== null;
  const totalFiltrado = paginaPedidos?.total ?? 0;
  const totalGeneral = paginaPedidos?.totalGeneral ?? 0;
  useEffect(() => {
    if (errorCarga) setFeedback("No se pudieron cargar los pedidos.");
  }, [errorCarga]);
  useEffect(() => {
    let vivo = true;
    void fetch("/api/orders/collection-alerts", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { alerts?: Array<{ tipo: "cobro_por_revisar"; pedidoId: string }> } | null) => {
        if (!vivo || !data || !Array.isArray(data.alerts)) return;
        setAvisosCredito(data.alerts.filter((a) => a.tipo === "cobro_por_revisar" && typeof a.pedidoId === "string"));
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [versionAvisos]);
  useEffect(() => {
    if (puedeVerEnvios && new URLSearchParams(window.location.search).get("vista") === "envios") setVista("envios");
  }, [puedeVerEnvios]);
  // El filtro de fecha se recuerda por pantalla; llega tras montar.
  useEffect(() => { setFecha(leerFiltroFecha("pedidos")); }, []);
  // Compatibilidad: `?pedido=` abre el mismo cajón que el hash.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("pedido");
    // `tab` solo vale si está en la allowlist (retorno desde etiquetas); sin él, abre «pedido».
    if (fromUrl && !window.location.hash) abrir(fromUrl, null, pestanaDeVuelta(params.get("tab")) ?? "pedido");
  }, [abrir]);

  const cargarCatalogo = useCallback(
    (): Promise<ArticuloPedidoDto[] | null> => cacheCatalogoPedidos.obtener(), []);
  // Una carga del catálogo por apertura del cajón de detalle.
  useEffect(() => { if (selectedId) cacheCatalogoPedidos.invalidar(); }, [selectedId]);

  /** Un pedido cambió: relee la lista y, como el stock pudo moverse, el catálogo. */
  const alCambiar = useCallback(() => {
    cacheCatalogoPedidos.invalidar();
    setVersionEnvios((v) => v + 1);
    setVersionAvisos((v) => v + 1);
    recargar();
  }, [recargar]);

  function cambiarVista(siguiente: VistaDePedidos) {
    setVista(siguiente);
    const url = new URL(window.location.href);
    if (siguiente === "envios") url.searchParams.set("vista", "envios"); else url.searchParams.delete("vista");
    window.history.replaceState(window.history.state, "", url);
  }

  async function repetir(id: string) {
    const origen = orders.find((o) => o.id === id) ?? await fetch(`/api/orders/${encodeURIComponent(id)}`)
      .then(async (r) => r.ok ? (await r.json() as { order: Order }).order : null).catch(() => null);
    if (!origen) { setFeedback("No se pudo repetir el pedido. Vuelve a intentar."); return; }
    setRepitiendo(true); setFeedback("");
    try {
      // Sin conversación: Pedidos no crea ni liga chats.
      const r = await repetirPedido({ id, contactId: origen.contactId, cargarCatalogo });
      setFeedback(r.aviso);
      if (!r.ok) return;
      cacheCatalogoPedidos.invalidar();
      reiniciar();
      abrir(r.id);
    } finally {
      setRepitiendo(false);
    }
  }

  function abrirNuevo(e: React.MouseEvent<HTMLButtonElement>) {
    retornoNuevo.current = e.currentTarget;
    setFeedback("");
    setNuevoAbierto(true);
  }

  async function alCrear(id: string) {
    setNuevoAbierto(false);
    setFeedback(`Borrador creado: ${folioPedido(id)}`);
    reiniciar();
    // El nuevo borrador se abre en el mismo cajón de detalle (con su enlace #pedido=…).
    abrir(id, retornoNuevo.current);
  }

  function cambiarFecha(siguiente: FiltroFecha) {
    setFecha(siguiente);
    guardarFiltroFecha(siguiente, "pedidos");
  }

  function limpiarFiltros() {
    setTexto(""); setFiltro(FILTRO_TODOS); setFiltroEntrega(FILTRO_ENTREGA_TODOS); setConSaldo(false);
    cambiarFecha({ tipo: "todas" });
  }

  const hoy = fechaDeHoy(ahora, zona);
  const columnas: ColumnaVista<Order>[] = [
    { id: "id", titulo: "Pedido", orden: (a, b) => compararTexto(a.id, b.id), celda: (o) => <span className="font-mono text-xs">{folioPedido(o.id)}</span> },
    { id: "cliente", titulo: "Cliente", orden: (a, b) => compararTexto(a.contactName, b.contactName), celda: (o) => <span className="text-text-2">{o.contactName}</span> },
    {
      id: "fecha", titulo: "Fecha y hora", orden: (a, b) => compararInstante(a.createdAt, b.createdAt),
      celda: (o) => <time dateTime={o.createdAt} className="whitespace-nowrap text-text-2">{fechaYHoraDePedido(o.createdAt, ahora, zona)}</time>,
    },
    { id: "estado", titulo: "Estado", orden: (a, b) => compararTexto(STATUS_LABEL[a.status] ?? a.status, STATUS_LABEL[b.status] ?? b.status), celda: (o) => <BadgeEstado status={o.status} /> },
    {
      id: "entrega", titulo: "Entrega",
      orden: (a, b) => compararTexto(ETIQUETA_ENTREGA[tipoEntregaDe(a)], ETIQUETA_ENTREGA[tipoEntregaDe(b)]),
      celda: (o) => <EtiquetaTipo tipo={tipoEntregaDe(o)} />,
    },
    { id: "pago", titulo: "Pago y saldo", orden: (a, b) => compararNumero(a.cobro.saldoMinor, b.cobro.saldoMinor), celda: (o) => <PagoEnLista order={o} conSaldo={conSaldo} hoy={hoy} /> },
    { id: "total", titulo: "Total", alinear: "derecha", orden: (a, b) => compararNumero(a.totalMinor, b.totalMinor), celda: (o) => <span className="text-foreground">{textoTotal(o)}</span> },
  ];

  const sinPedidos = totalGeneral === 0;
  const puedeCrear = cargado && moneda !== null;
  const vacio = sinPedidos && !conSaldo ? (
    <EmptyState icon={ClipboardList} title={cargado ? "Todavía no hay pedidos" : "Cargando pedidos…"}
      description={cargado ? "Crea un pedido para un cliente o desde los detalles de una conversación." : undefined}
      action={cargado ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {puedeCrear && (
            <Button size="sm" onClick={abrirNuevo}><Plus className="mr-1.5 h-4 w-4" aria-hidden /> Nuevo pedido</Button>
          )}
          <Link href="/inbox" className={buttonVariants({ variant: "outline", size: "sm" })}>Ir a la bandeja</Link>
        </div>
      ) : undefined} />
  ) : (
    <EmptyState icon={Search} title="Sin resultados"
      description="Ningún pedido coincide con la búsqueda, el estado, la entrega o la fecha."
      action={<Button size="sm" variant="outline" onClick={limpiarFiltros}>Limpiar filtros</Button>} />
  );

  return (
    <div className={cn("flex h-full min-h-0 flex-col", (selectedId || nuevoAbierto) && "lg:pr-[calc(var(--cajon-ancho)+24px)]")}>
      <header className="flex shrink-0 items-start justify-between gap-3 border-b px-4 py-3 sm:py-4">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Pedidos</h1>
        </div>
        {puedeCrearPedido && <Button size="sm" onClick={abrirNuevo} disabled={!puedeCrear} className="shrink-0">
          <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Nuevo pedido
        </Button>}
      </header>
      {feedback && <p role="status" className="shrink-0 border-b px-4 py-2 text-sm text-text-2">{feedback}</p>}
      <Pestanas<VistaDePedidos> activa={vista} onCambio={cambiarVista} etiqueta="Vistas de pedidos" variante="subrayada"
        className="flex min-h-0 flex-1 flex-col [&_[role=tablist]]:px-4 sm:[&_[role=tablist]]:px-6 [&_[role=tablist]]:![grid-template-columns:repeat(2,max-content)] [&>div:first-child]:shrink-0"
        pestanas={[
          { id: "pedidos", etiqueta: "Pedidos", clasePanel: "flex min-h-0 flex-1 flex-col p-4 sm:p-6 [&[hidden]]:hidden", contenido: (
        <>
        {avisosCredito.length > 0 && (
          <section aria-label="Cobro por revisar" className="mb-3 rounded-xl border border-warning-soft bg-warning-tint px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <Chip tono="warning">{ETIQUETA_COBRO_POR_REVISAR}</Chip>
              <span className="text-sm text-warning-text">Pedidos a crédito con saldo y seguimiento vencido a tu cargo:</span>
              {avisosCredito.map((aviso) => (
                <button
                  key={aviso.pedidoId}
                  type="button"
                  onClick={() => abrir(aviso.pedidoId)}
                  className="inline-flex min-h-11 items-center rounded-md px-2 font-mono text-xs font-semibold text-brand-text underline underline-offset-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {folioPedido(aviso.pedidoId)}
                </button>
              ))}
            </div>
          </section>
        )}
        <VistaConmutable
          pantalla="pedidos"
          titulo="Pedidos"
          items={orders}
          claveDe={(o) => o.id}
          instantDe={(o) => o.createdAt}
          columnas={columnas}
          idColumna="id"
          seleccionadoId={selectedId}
          onAbrir={abrir}
          vacio={vacio}
          cargando={cargando && paginaPedidos === null}
          obsoleto={obsoleto}
          esqueletos={{
            lista: <EsqueletoPedidosLista texto="Cargando pedidos…" />,
            tabla: <EsqueletoTabla texto="Cargando pedidos…" filas={8} columnas={6} />,
          }}
          sustantivo={{ singular: "pedido", plural: "pedidos" }}
          reinicio={`${texto}|${filtro}|${filtroEntrega}|${fecha.tipo}|${fecha.desde ?? ""}|${fecha.hasta ?? ""}|${conSaldo}|${orden?.id ?? ""}|${orden?.dir ?? ""}`}
          servidor={{
            total: totalFiltrado,
            totalGeneral,
            pagina: paginaPedidos?.pagina ?? 1,
            paginas: paginaPedidos?.paginas ?? 1,
            desde: paginaPedidos?.desde,
            hasta: paginaPedidos?.hasta,
            cargando,
            error: errorCarga,
            sinDatos: paginaPedidos === null && !errorCarga,
            onIr: irA,
            onReintentar: recargar,
          }}
          ordenControlado={orden}
          onCambiarOrden={alternarOrden}
          barra={({ conmutador }) => (
            <BarraPedidos
              conmutador={conmutador}
              texto={texto} onTexto={setTexto}
              filtros={FILTROS} filtro={filtro} onFiltro={setFiltro}
              filtrosEntrega={FILTROS_ENTREGA} filtroEntrega={filtroEntrega}
              onFiltroEntrega={(valor) => { if (esFiltroEntrega(valor)) setFiltroEntrega(valor); }}
              fecha={fecha} onFecha={cambiarFecha}
              conSaldo={conSaldo} onConSaldo={() => setConSaldo((v) => !v)}
              visibles={totalFiltrado} total={totalGeneral}
              sinDatos={paginaPedidos === null && !errorCarga}
              nFiltros={filtrosActivos({ filtro, filtroEntrega, fecha, valorTodos: FILTRO_TODOS, entregaTodos: FILTRO_ENTREGA_TODOS })}
              hayFiltros={Boolean(texto) || filtro !== FILTRO_TODOS || filtroEntrega !== FILTRO_ENTREGA_TODOS || fecha.tipo !== "todas" || conSaldo}
              onLimpiar={limpiarFiltros}
            />
          )}
          claseFila="h-[72px] flex-nowrap gap-x-0 py-0"
          fila={(o) => <FilaPedido order={o} conSaldo={conSaldo} hoy={hoy} />}
        />
        </>
          ) },
          ...(puedeVerEnvios ? [{ id: "envios" as const, etiqueta: "Envíos", clasePanel: "flex min-h-0 flex-1 flex-col [&[hidden]]:hidden", contenido: (
            <EnviosTab onAbrir={abrirEnvio} version={versionEnvios} />
          ) }] : []),
        ]} />
      <CajonDetalle
        abierto={Boolean(selectedId) && !nuevoAbierto}
        kicker="Pedido"
        titulo="Pedido"
        onCerrar={cerrar}
        retorno={retorno}
        sinCabecera
        sinDesplazamiento
      >
        {selectedId && (
          // El detalle trae su propia cabecera («← Pedidos», folio, estado y cancelar) y su
          // pie (total + acción): el cajón no dibuja otros, para no duplicarlos.
          <PanelPedidosDetalle
            key={selectedId}
            id={selectedId}
            estadoLista={orders.find((o) => o.id === selectedId)?.status}
            origen="lista"
            onVolver={cerrar}
            onCambio={alCambiar}
            onAviso={setFeedback}
            onRepetir={(id) => void repetir(id)}
            ocupadoGlobal={repitiendo}
            cargarCatalogo={cargarCatalogo}
            menuEnCabecera
            pestanaInicial={pestanaInicialDetalle.current}
          />
        )}
      </CajonDetalle>
      <CajonDetalle
        abierto={nuevoAbierto && moneda !== null}
        kicker="Nuevo pedido"
        titulo="Nuevo pedido"
        onCerrar={() => setNuevoAbierto(false)}
        retorno={retornoNuevo}
        sinCabecera
        sinDesplazamiento
      >
        {moneda !== null && (
          <NuevoPedidoGlobal moneda={moneda} onCreado={(id) => void alCrear(id)} onCerrar={() => setNuevoAbierto(false)} />
        )}
      </CajonDetalle>
    </div>
  );
}
