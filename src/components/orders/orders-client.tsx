"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ClipboardList, Plus, Search, Store, Truck } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import { TONO_ESTADO, esEstado, folioPedido } from "@/lib/pedidos-ui";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import { fechaYHoraDePedido, horaDePedido } from "@/lib/pedidos-fechas";
import {
  FILTRO_ENTREGA_TODOS, FILTRO_TODOS, FILTROS_ENTREGA, esFiltroEntrega, filtrarListado, filtrarPorEntrega,
  tipoEntregaDe, type FiltroEntrega,
} from "@/lib/listado";
import { compararInstante, compararNumero, compararTexto } from "@/lib/orden-listado";
import { cacheCatalogoPedidos } from "@/lib/cache-pedidos";
import { BarraListado } from "@/components/lista/barra-listado";
import { CajonDetalle, useDetalleHash } from "@/components/lista/cajon-detalle";
import { FiltroFechaSelector } from "@/components/lista/filtro-fecha";
import { VistaConmutable, type ColumnaVista } from "@/components/lista/vista-conmutable";
import { dentroDeRango, rangoDeFiltro, type FiltroFecha } from "@/lib/filtro-fechas";
import { guardarFiltroFecha, leerFiltroFecha } from "@/lib/pedidos-vista";
import { PanelPedidosDetalle } from "@/components/inbox/panel-pedidos-detalle";
import { EtiquetaTipo, type ArticuloPedidoDto } from "@/components/inbox/panel-pedidos-partes";
import { NuevoPedidoGlobal } from "./nuevo-pedido-global";
import { repetirPedido } from "./repetir-pedido";
import { ChipCobro } from "./cobro-pedido";
import { CasillaSeleccion } from "@/components/ui/casilla";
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

/** Indicador discreto de entrega en la vista Lista (icono + nombre accesible). */
function IndicadorEntrega({ order }: { order: Order }) {
  const tipo = tipoEntregaDe(order);
  const Icono = tipo === "domicilio" ? Truck : Store;
  const etiqueta = ETIQUETA_ENTREGA[tipo];
  return (
    <span
      role="img"
      aria-label={etiqueta}
      title={etiqueta}
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-subtle text-text-2"
    >
      <Icono className="h-3.5 w-3.5" aria-hidden />
    </span>
  );
}

const textoTotal = (order: Order) =>
  order.status === "borrador" ? "Por confirmar" : formatMoneyCents(order.totalMinor, order.currency);

function PagoEnLista({ order, conSaldo, hoy }: { order: Order; conSaldo: boolean; hoy: string }) {
  const pago = pagoEnLista(order.status, order.cobro);
  // Borrador (o cancelado sin abonos): no hay nada que cobrar ni que conciliar.
  if (!pago) return null;
  if (pago.tipo === "cancelado") {
    return <span className="text-xs tabular-nums text-text-2">Cancelado · {formatMoneyCents(pago.pagadoMinor, order.currency)} registrados</span>;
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

type VistaDePedidos = "pedidos" | "envios";

export function OrdersClient() {
  const zona = useZonaNegocio();
  // 092 — «Pedidos» | «Envíos». `?vista=envios` abre Envíos (y vuelve a ella tras imprimir etiquetas).
  const [vista, setVista] = useState<VistaDePedidos>("pedidos");
  const [versionEnvios, setVersionEnvios] = useState(0);
  const [orders, setOrders] = useState<Order[]>([]);
  const [cargado, setCargado] = useState(false);
  /** Moneda de la organización (viaja con la lista, aunque no haya pedidos). */
  const [moneda, setMoneda] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState(FILTRO_TODOS);
  const [filtroEntrega, setFiltroEntrega] = useState<FiltroEntrega>(FILTRO_ENTREGA_TODOS);
  const [conSaldo, setConSaldo] = useState(false);
  const [fecha, setFecha] = useState<FiltroFecha>({ tipo: "todas" });
  const [nuevoAbierto, setNuevoAbierto] = useState(false);
  const [repitiendo, setRepitiendo] = useState(false);
  const { id: selectedId, abrir: abrirHash, cerrar, retorno } = useDetalleHash("pedido");
  /** Pestaña en la que entra el cajón: la dirección de Envíos abre directo en Entrega. */
  const pestanaInicialDetalle = useRef<"pedido" | "entrega">("pedido");
  const abrir = useCallback((id: string, origen?: HTMLElement | null) => {
    pestanaInicialDetalle.current = "pedido";
    abrirHash(id, origen);
  }, [abrirHash]);
  const abrirEnvio = useCallback((id: string, origen?: HTMLElement | null, pestana: "pedido" | "entrega" = "pedido") => {
    pestanaInicialDetalle.current = pestana;
    abrirHash(id, origen);
  }, [abrirHash]);
  const retornoNuevo = useRef<HTMLElement | null>(null);
  const lectura = useRef(0);

  const loadOrders = useCallback(async () => {
    const turno = ++lectura.current;
    const response = await fetch(conSaldo ? "/api/orders?conSaldo=true" : "/api/orders").catch(() => null);
    if (turno !== lectura.current) return;
    if (!response?.ok) {
      setFeedback("No se pudieron cargar los pedidos.");
      return;
    }
    const data = await response.json() as { orders: Order[]; currency?: string };
    if (turno !== lectura.current) return;
    setOrders(data.orders);
    setMoneda(data.currency ?? null);
    setCargado(true);
  }, [conSaldo]);

  useEffect(() => { void loadOrders(); }, [loadOrders]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("vista") === "envios") setVista("envios");
  }, []);
  // El filtro de fecha se recuerda por pantalla; llega tras montar.
  useEffect(() => { setFecha(leerFiltroFecha("pedidos")); }, []);
  // Compatibilidad: `?pedido=` abre el mismo cajón que el hash.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("pedido");
    if (fromUrl && !window.location.hash) abrir(fromUrl);
  }, [abrir]);

  const cargarCatalogo = useCallback(
    (): Promise<ArticuloPedidoDto[] | null> => cacheCatalogoPedidos.obtener(), []);
  // Una carga del catálogo por apertura del cajón de detalle.
  useEffect(() => { if (selectedId) cacheCatalogoPedidos.invalidar(); }, [selectedId]);

  /** Un pedido cambió: relee la lista y, como el stock pudo moverse, el catálogo. */
  const alCambiar = useCallback(() => {
    cacheCatalogoPedidos.invalidar();
    setVersionEnvios((v) => v + 1);
    void loadOrders();
  }, [loadOrders]);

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
      await loadOrders();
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
    await loadOrders();
    // El nuevo borrador se abre en el mismo cajón de detalle (con su enlace #pedido=…).
    abrir(id, retornoNuevo.current);
  }

  function cambiarFecha(siguiente: FiltroFecha) {
    setFecha(siguiente);
    guardarFiltroFecha(siguiente, "pedidos");
  }

  const visibles = useMemo(() => {
    const porTextoYEstado = filtrarListado(orders, {
      texto, filtro,
      textosDe: (o) => [o.id, folioPedido(o.id), o.contactName],
      filtroDe: (o) => o.status,
    });
    const conEntrega = filtrarPorEntrega(porTextoYEstado, filtroEntrega);
    const rango = rangoDeFiltro(fecha.tipo, {
      ahora: new Date(), desde: fecha.desde, hasta: fecha.hasta,
    });
    return rango ? conEntrega.filter((o) => dentroDeRango(o.createdAt, rango)) : conEntrega;
  }, [orders, texto, filtro, filtroEntrega, fecha]);

  const ahora = new Date();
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

  const sinPedidos = orders.length === 0;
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
      action={<Button size="sm" variant="outline" onClick={() => { setTexto(""); setFiltro(FILTRO_TODOS); setFiltroEntrega(FILTRO_ENTREGA_TODOS); setConSaldo(false); cambiarFecha({ tipo: "todas" }); }}>Limpiar filtros</Button>} />
  );

  return (
    <div className={cn("flex h-full min-h-0 flex-col transition-[padding]", (selectedId || nuevoAbierto) && "lg:pr-[444px]")}>
      <header className="flex shrink-0 items-start justify-between gap-3 border-b p-4">
        <div>
          <p className="kicker">Trabajo</p>
          <h1 className="mt-1 text-xl font-semibold text-foreground">Pedidos</h1>
        </div>
        <Button size="sm" onClick={abrirNuevo} disabled={!puedeCrear} className="shrink-0">
          <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Nuevo pedido
        </Button>
      </header>
      {feedback && <p role="status" className="shrink-0 border-b px-4 py-2 text-sm text-text-2">{feedback}</p>}
      <Pestanas<VistaDePedidos> activa={vista} onCambio={cambiarVista} etiqueta="Vistas de pedidos" variante="subrayada"
        className="flex min-h-0 flex-1 flex-col [&_[role=tablist]]:px-4 sm:[&_[role=tablist]]:px-6 [&_[role=tablist]]:![grid-template-columns:repeat(2,max-content)] [&>div:first-child]:shrink-0"
        pestanas={[
          { id: "pedidos", etiqueta: "Pedidos", clasePanel: "flex min-h-0 flex-1 flex-col p-4 sm:p-6 [&[hidden]]:hidden", contenido: (
        <>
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
          reinicio={`${texto}|${filtro}|${filtroEntrega}|${fecha.tipo}|${fecha.desde ?? ""}|${fecha.hasta ?? ""}|${conSaldo}`}
          barra={
            <>
            <BarraListado
              placeholder="Buscar por ID o cliente"
              valor={texto}
              onCambio={setTexto}
              filtros={FILTROS}
              filtro={filtro}
              onFiltro={setFiltro}
              etiquetaFiltro="Filtrar por estado"
              filtrosExtra={[{
                etiqueta: "Filtrar por entrega",
                valor: filtroEntrega,
                opciones: FILTROS_ENTREGA,
                onCambio: (valor) => { if (esFiltroEntrega(valor)) setFiltroEntrega(valor); },
              }]}
              conteo={{ visibles: visibles.length, total: orders.length }}
              fecha={<FiltroFechaSelector valor={fecha} onCambio={cambiarFecha} />}
            />
            <label className="flex min-h-11 items-center gap-2 px-1 text-sm font-medium">
              <CasillaSeleccion checked={conSaldo} etiqueta="Con saldo" onChange={() => setConSaldo((v) => !v)} />
              Con saldo
            </label>
            </>
          }
          fila={(o) => (
            <>
              <time dateTime={o.createdAt} className="w-[50px] flex-none font-mono text-[13px] tabular-nums text-text-3">{horaDePedido(o.createdAt)}</time>
              <span className="flex min-w-0 flex-[1_1_180px] flex-col">
                <strong className="truncate font-mono text-xs font-semibold text-foreground">{folioPedido(o.id)}</strong>
                <span className="truncate text-sm text-text-2">{o.contactName}</span>
                <PagoEnLista order={o} conSaldo={conSaldo} hoy={hoy} />
              </span>
              <IndicadorEntrega order={o} />
              <BadgeEstado status={o.status} />
              <span className="min-w-[88px] text-right text-sm font-bold tabular-nums text-foreground">{textoTotal(o)}</span>
            </>
          )}
        />
        </>
          ) },
          { id: "envios", etiqueta: "Envíos", clasePanel: "flex min-h-0 flex-1 flex-col [&[hidden]]:hidden", contenido: (
            <EnviosTab onAbrir={abrirEnvio} version={versionEnvios} />
          ) },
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
