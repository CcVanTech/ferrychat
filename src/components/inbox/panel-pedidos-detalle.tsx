"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Ban, Check, Copy, History, ListChecks, Lock, Package, Printer, RotateCcw, Store, Truck, Undo2 } from "lucide-react";
import { registroMenuPedido, type RegistroPedidoDetalle } from "@/lib/pedido-abierto-menu";
import { cacheCatalogoPedidos } from "@/lib/cache-pedidos";
import { cn } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import { MENSAJE_MOTIVO_AUTORIZACION, motivoAutorizacionValido, normalizarMotivoAutorizacion } from "@/lib/motivo-autorizacion";
import { totalDeLinea, totalesDePedido } from "@/lib/pedidos";
import { MENSAJE_ENVIO_EN_CAMINO } from "@/lib/envios";
import { fechaCortaRelativa } from "@/lib/pedidos-fechas";
import { useZonaNegocio } from "@/components/zona-negocio";
import { Button, buttonVariants } from "@/components/ui/button";
import { esEnvioElegible, hrefEtiquetaDePedido } from "@/lib/envios";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Tooltip } from "@/components/ui/tooltip";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import { PistaProgreso } from "@/components/ui/pista-progreso";
import { SeccionPlegable } from "@/components/ui/seccion-plegable";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { AvisoDeshacer } from "@/components/ui/aviso-deshacer";
import {
  ETIQUETA_ACCION_EN_CURSO, etiquetaAccion, textoSoloLectura, DIALOGO_VOLVER_BORRADOR, detalleDeRespuesta, folioPedido, accionesDeBarra, cambiosDelPedido, direccionValida, metaDeLineas,
  permisosDeEdicion, puedeCancelar, guardarLuegoAccion, copiarTexto, esGuardarYPreparar, ETIQUETA_GUARDAR_Y_PREPARAR, ETIQUETA_GUARDANDO_Y_PREPARANDO, vistaDeArticulos, seccionDireccionAbierta, textoStockInsuficiente,
  type AccionPedido, type EstadoPedido, type EventoCambio, type EventoEstado, type TipoEntrega,
} from "@/lib/pedidos-ui";
import { avisosDeCambio, ajustarAlStock, conCantidad, type ArticuloCatalogo, type AvisoCambio, type Mostrado, type Renglon } from "@/lib/pedidos-catalogo";
import { CatalogoPedido } from "./catalogo-articulos";
import { alEscape } from "@/components/lista/barra-de-lote";
import { useEscapeSinFoco } from "@/components/lista/use-escape-sin-foco";
import { BarraSeleccion, FranjaAvisos, RenglonesPedido, useSeleccionRenglones, useVistaCajon, type FilaRenglon } from "./renglones-pedido";
import { textoQuitado } from "@/lib/pedidos-renglones";
import {
  AREA_44, ChipEstadoPedido, ControlTipoEntrega, EncabezadoSeccion, leerError, type ArticuloPedidoDto,
} from "./panel-pedidos-partes";
import { MenuMasPanel, type AccionMenuPanel } from "./menu-mas-panel";
import { servidorCambioDesde } from "@/lib/borrador-pedido-local";
import { useBorradorLocal } from "./use-borrador-local";
import { Chip } from "@/components/ui/chip";
import {
  direccionCambio as cambioDeDireccion, etiquetaDeFecha, fragmentoDeDireccion, nombreDeDireccion, nuevaDireccionValida, resumenDeEntrega,
  resumenEntregaPedido, textoEfectivoDeDireccion, type NuevaDireccion,
} from "@/lib/pedidos-entrega";
import { SelectorDireccionEntrega, SelectorFechaEntrega } from "./entrega-pedido";
import { useDireccionesContacto } from "./use-direcciones-contacto";
import { Skeleton, SkeletonRegion, useDiferido } from "@/components/ui/skeleton";
import { ETIQUETA_ESTADO, TONO_ESTADO } from "@/lib/pedidos-ui";
import { Pestanas } from "@/components/ui/pestanas";
import { CobroPedido } from "@/components/orders/cobro-pedido";
import { VerEnElChat } from "@/components/orders/ver-en-el-chat";
import { DetallePromocionesPreview, PromoDelPedido, ResumenImportes } from "@/components/orders/promo-pedido";
import { FiscalDelPedido, ImportesFotografia } from "@/components/orders/fiscal-pedido";
import type { FiscalPedidoDto } from "@/lib/fiscal-pedido";
import { DialogoModal } from "@/components/ui/dialogo-modal";
import { causaSinAbono, CAMBIO_DE_COBRO, MENSAJE_ABONOS_ACTIVOS, type AbonoDto, type ResumenDeCobro } from "@/lib/cobro";
import type { AjustesDePagos } from "@/lib/negocio-ajustes";
import type { PromoPreviewDto, PromoRedemptionDto } from "@/lib/promos";
import type { DevolucionRegistrada } from "@/components/orders/devoluciones";
import type { ResumenDeDevolucion } from "@/lib/devoluciones";

type OrderDto = {
  id: string; status: EstadoPedido; currency: string; createdAt: string; updatedAt: string;
  subtotalMinor: number; taxMinor: number; totalMinor: number;
  /** 094 — descuento confirmado y código propuesto/aplicado. */
  discountMinor?: number; promoCode?: string | null;
  deliveryType: TipoEntrega; deliveryAddress: string | null; note: string | null;
  /** 135 — Chat en el que se creó, si lo hubo. */
  conversationId?: string | null;
  /** 087 */
  contactId: string; deliveryDate: string | null; deliveryAddressId: string | null; cobro: ResumenDeCobro;
  /** 095 */
  paymentFollowUpDate?: string | null;
  paymentFollowUpNote?: string | null;
  /** 111 — modalidad de cobro, estado de envío y responsable del aviso de crédito. */
  collectionMode?: "anticipado" | "credito" | "contraentrega" | null;
  shipmentState?: string | null;
  collectionResponsibleMemberId?: string | null;
  /** 109 — estado derivado de devolución; aditivo, ausente en respuestas viejas. */
  devolucion?: ResumenDeDevolucion;
};
type LineDto = {
  id: string; inventoryItemId: string; sku: string; name: string; unit: string; quantity: number;
  unitPriceMinor: number; taxRateBps: number | null; lineSubtotalMinor: number;
  lineDiscountMinor?: number; lineTaxMinor: number;
  /** Aditivos del servidor para la miniatura; ausentes en respuestas viejas. */
  imageUrl?: string | null; icon?: string | null; imageFit?: string | null; imageBg?: string | null;
};
type DetalleDto = {
  order: OrderDto; lines: LineDto[]; history: EventoEstado[]; changes?: EventoCambio[];
  payments: AbonoDto[]; paymentMethods: AjustesDePagos["methods"]; puedeAnular: boolean;
  /** 109 — detalle de devoluciones solo para owner/admin; el resumen vive en `order.devolucion`. */
  refunds?: DevolucionRegistrada[];
  puedeRegistrarDevolucion?: boolean;
  puedeAnularDevolucion?: boolean;
  /** 094 — vista previa del borrador y canjes históricos del pedido. */
  promo?: { preview: PromoPreviewDto | null; redemptions: PromoRedemptionDto[]; puedeAutorizarCosto?: boolean; puedeVerCosto?: boolean };
  fiscal?: FiscalPedidoDto;
};
const TEXTO_ANULA_ABONOS = "Anula los abonos para volver a borrador";
type PestanaDetalle = "pedido" | "entrega" | "cobro";

/** ¿Mismos artículos con las mismas cantidades (sin importar el orden)? */
function igualesLineas(a: ReadonlyArray<Renglon>, b: ReadonlyArray<Renglon>): boolean {
  return a.length === b.length && a.every((x) => b.some((y) => y.inventoryItemId === x.inventoryItemId && y.quantity === x.quantity));
}

/** Base de los ids de la sección Entrega del detalle. */
const ID_ENTREGA = (id: string) => `ped-entrega-${id}`;

const PASOS = [
  { id: "borrador", etiqueta: "Borrador" }, { id: "confirmado", etiqueta: "Confirmado" },
  { id: "preparando", etiqueta: "Preparando" }, { id: "entregado", etiqueta: "Entregado" },
];

const MENSAJE_PATCH: Record<string, string> = {
  invalid_state: "El pedido es de solo lectura en este estado.",
  field_locked: "Ese campo no se puede editar en este estado.",
  address_required: "El domicilio necesita una dirección.",
  invalid_lines: "Artículos inválidos o repetidos.",
  invalid_address: "La dirección elegida ya no existe. Elige otra.",
};

/**
 * Resumen compacto y de solo lectura de la entrega en la pestaña Pedido:
 * tipo, fecha amigable y dirección (1–2 líneas). Refleja el estado efectivo
 * (incluidos cambios locales de Entrega sin guardar) y lleva el botón de texto
 * «Editar en Entrega» que cambia a la pestaña Entrega.
 */
function TarjetaResumenEntrega({
  tipo, etiquetaTipo, etiquetaFecha, direccion, faltaDireccion, sinGuardar, onEditar,
}: {
  tipo: TipoEntrega; etiquetaTipo: string; etiquetaFecha: string;
  direccion: string; faltaDireccion: boolean; sinGuardar: boolean; onEditar: () => void;
}) {
  const Icono = tipo === "domicilio" ? Truck : Store;
  return (
    <section
      aria-label="Resumen de entrega"
      className={cn(
        "mt-3 rounded-xl border px-3 py-2",
        faltaDireccion ? "border-warning-soft bg-warning-tint" : "border-border bg-card"
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
          <span className={cn("inline-flex items-center gap-1.5 font-semibold", faltaDireccion ? "text-warning-text" : "text-foreground")}>
            <Icono className="h-4 w-4 shrink-0" aria-hidden />
            {etiquetaTipo}
          </span>
          <span aria-hidden className="text-text-3">·</span>
          <span className={faltaDireccion ? "text-warning-text" : "text-text-2"}>{etiquetaFecha}</span>
          {sinGuardar && <span className="text-xs font-semibold text-warning-text">Sin guardar</span>}
        </div>
        <button
          type="button"
          onClick={onEditar}
          className={cn(
            AREA_44,
            "inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-[13px] font-semibold text-brand-text underline underline-offset-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          )}
        >
          Editar en Entrega
        </button>
      </div>
      {tipo === "domicilio" && (
        faltaDireccion
          ? <p className="mt-0.5 text-[13px] font-semibold text-warning-text">Falta la dirección</p>
          : <p className="mt-0.5 line-clamp-2 break-words text-xs leading-5 text-text-2">{direccion}</p>
      )}
    </section>
  );
}

export function PanelPedidosDetalle({
  id, estadoLista, origen, onVolver, onCambio, onAviso, onRepetir, ocupadoGlobal, cargarCatalogo, onRegistroMenu, menuEnCabecera, pestanaInicial = "pedido",
}: {
  id: string;
  /** Estado del pedido según la lista: si cambia fuera, se relee el detalle. */
  estadoLista: string | undefined;
  origen: "lista" | "historial";
  onVolver: () => void;
  /** Tras cualquier cambio: que el panel relea la lista. */
  onCambio: () => void;
  onAviso: (texto: string) => void;
  onRepetir: (id: string) => void;
  ocupadoGlobal: boolean;
  cargarCatalogo: () => Promise<ArticuloPedidoDto[] | null>;
  /** Ofrece (o retira, con null) «Cancelar pedido…» al menú ⋮ del panel. */
  onRegistroMenu?: (r: RegistroPedidoDetalle | null) => void;
  /** 086 — Dibuja el menú ⋮ (copiar folio, repetir, cancelar) a la derecha de «Volver». Solo `/orders`; la Bandeja ya tiene el suyo. */
  menuEnCabecera?: boolean;
  pestanaInicial?: PestanaDetalle;
}) {
  const zona = useZonaNegocio();
  const [pestana, setPestana] = useState<PestanaDetalle>(pestanaInicial);
  const [registroAbierto, setRegistroAbierto] = useState(false);
  const [detalle, setDetalle] = useState<DetalleDto | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [catalogo, setCatalogo] = useState<ArticuloCatalogo[]>([]);
  const [edicion, setEdicion] = useState<{ lineas: Renglon[]; forzar: boolean } | null>(null);
  const [selector, setSelector] = useState(false);
  const [avisos, setAvisos] = useState<AvisoCambio[]>([]);
  const [pendiente, setPendiente] = useState<"cancelado" | "borrador" | "volver_borrador" | null>(null);
  const [quitado, setQuitado] = useState<{ clave: string; texto: string; lineas: { inventoryItemId: string; quantity: number }[] } | null>(null);
  const [cancelado, setCancelado] = useState<string | null>(null);
  const [vista, setVista] = useVistaCajon();
  const esqueletoVisible = useDiferido(!detalle && !error);
  /** Lo que el cajón muestra: las líneas del servidor con las ediciones locales encima. */
  const lineasVista = useMemo<LineDto[]>(() => {
    const base = detalle?.lines ?? [];
    if (!edicion) return base;
    const porId = new Map(base.map((l) => [l.inventoryItemId, l]));
    const salida: LineDto[] = [];
    for (const r of edicion.lineas) {
      const l = porId.get(r.inventoryItemId);
      const a = catalogo.find((x) => x.id === r.inventoryItemId);
      if (l) {
        salida.push({ ...l, quantity: r.quantity, ...(edicion.forzar && a && a.priceMinor != null ? { unitPriceMinor: a.priceMinor } : {}) });
      } else if (a) {
        salida.push({
          id: `local:${a.id}`, inventoryItemId: a.id, sku: a.sku, name: a.name, unit: a.unit, quantity: r.quantity,
          unitPriceMinor: (a.priceMinor ?? null) as number, taxRateBps: (a as { taxRateBps?: number | null }).taxRateBps ?? null,
          lineSubtotalMinor: 0, lineTaxMinor: 0, imageUrl: a.imageUrl, icon: a.icon, imageFit: a.imageFit, imageBg: a.imageBg,
        });
      } // un artículo que ya no existe en el catálogo se descarta de la copia
    }
    return salida;
  }, [detalle, edicion, catalogo]);
  const lineasEfectivas: Renglon[] = lineasVista.map((l) => ({ inventoryItemId: l.inventoryItemId, quantity: l.quantity }));
  const { sel, alternar, limpiar, cancelar } = useSeleccionRenglones(lineasVista.map((l) => l.inventoryItemId));
  const [tipoLocal, setTipoLocal] = useState<TipoEntrega | null>(null);
  const [direccion, setDireccion] = useState("");
  /** 087 — Fecha de entrega (o retiro), dirección guardada elegida y dirección nueva en línea. */
  const [fecha, setFecha] = useState<string | null>(null);
  const [direccionId, setDireccionId] = useState<string | null>(null);
  const [nueva, setNueva] = useState<NuevaDireccion | null>(null);
  const [nota, setNota] = useState("");
  const encabezadoRef = useRef<HTMLHeadingElement>(null);
  const raizRef = useRef<HTMLDivElement>(null);
  useEscapeSinFoco(sel.size > 0 && pestana === "pedido", limpiar, raizRef);
  const [accionEnCurso, setAccionEnCurso] = useState<AccionPedido | null>(null);
  const [guardandoYPreparando, setGuardandoYPreparando] = useState(false);
  /** 094 — confirmación explícita cuando el borrador lleva código de descuento. */
  const [confirmacionPromo, setConfirmacionPromo] = useState(false);
  /** 117 — motivo corto para autorizar una venta con descuento bajo costo. */
  const [motivoAutorizacion, setMotivoAutorizacion] = useState("");
  const [errorMotivo, setErrorMotivo] = useState("");
  /** Error del guardado de dirección/nota: se muestra junto a los campos, no arriba. */
  const [errorEdicion, setErrorEdicion] = useState("");
  const [folioCopiado, setFolioCopiado] = useState(false);
  /** Cerrojo síncrono: `ocupado` es estado y no frena un segundo clic en el mismo tick. */
  const enVuelo = useRef(false);
  /**
   * Ediciones locales del borrador: nada viaja al servidor hasta «Guardar cambios».
   * `lineas` reemplaza a las del servidor; `forzar` (tras «Actualizar» un aviso) las
   * reenvía aunque las cantidades no cambien, para que el servidor releva el precio.
   */
  /** true desde la primera edición hasta guardar o descartar: mientras tanto el servidor no pisa los campos. */
  const sucio = useRef(false);
  const [salirPendiente, setSalirPendiente] = useState(false);
  const borradorLocal = useBorradorLocal(id);
  const temporizadorCopia = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (temporizadorCopia.current) clearTimeout(temporizadorCopia.current); }, []);
  /** Número de la última lectura aplicada: una respuesta vieja nunca pisa a una más nueva. */
  const secuencia = useRef({ pedida: 0, aplicada: 0 });
  /** Estado del último detalle aplicado: la lista solo fuerza otra lectura si discrepa de él. */
  const estadoAplicado = useRef<string | null>(null);
  const detalleAplicado = useRef<DetalleDto | null>(null);

  /** Aplica un detalle (de una lectura o de la respuesta de una acción) salvo que ya haya uno más nuevo. */
  const aplicar = useCallback((nuevo: DetalleDto, numero: number) => {
    if (numero < secuencia.current.aplicada) return;
    secuencia.current.aplicada = numero;
    estadoAplicado.current = nuevo.order.status;
    detalleAplicado.current = nuevo;
    setDetalle(nuevo);
  }, []);

  const cargar = useCallback(async () => {
    const numero = ++secuencia.current.pedida;
    const r = await fetch(`/api/orders/${encodeURIComponent(id)}`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) { setError("No se pudo cargar el pedido."); return; }
    aplicar(await r.json() as DetalleDto, numero);
  }, [id, aplicar]);

  /**
   * Toma el detalle que el servidor devolvió con la acción y lo muestra al
   * instante; si no vino (o vino torcido), relee. Después pide al panel
   * recargar la lista. Nada depende de que llegue el SSE.
   */
  const aplicarRespuesta = useCallback(async (r: Response, notificar = true) => {
    const nuevo = detalleDeRespuesta<DetalleDto>(await r.json().catch(() => null));
    if (nuevo) aplicar(nuevo, ++secuencia.current.pedida);
    else await cargar();
    if (notificar) {
      onCambio();
      window.dispatchEvent(new Event(CAMBIO_DE_COBRO));
    }
  }, [aplicar, cargar, onCambio]);

  // El panel monta este componente con `key={id}`: lectura inicial una sola vez.
  useEffect(() => { void cargar(); }, [cargar]);
  // Si la lista dice otro estado que el detalle (cambió fuera de aquí), se relee.
  // Tras una acción propia el detalle ya viene en la respuesta y coincide: no se relee.
  useEffect(() => {
    if (estadoLista && estadoAplicado.current !== null && estadoLista !== estadoAplicado.current) void cargar();
  }, [estadoLista, cargar]);
  useEffect(() => { encabezadoRef.current?.focus(); }, [id]);
  // Los campos de entrega siguen al servidor solo mientras la persona no haya editado nada:
  // una recarga ajena no debe pisar lo que está escribiendo (ni dejar cantidades y campos desparejos).
  const pedidoDetalle = detalle?.order;
  useEffect(() => {
    if (!pedidoDetalle || sucio.current) return;
    setDireccion(pedidoDetalle.deliveryAddress ?? "");
    setFecha(pedidoDetalle.deliveryDate ?? null);
    setDireccionId(null); // solo una elección explícita; la copia del pedido es `deliveryAddress`
    setNueva(null);
    setNota(pedidoDetalle.note ?? "");
    setTipoLocal(null);
  }, [pedidoDetalle]);

  const estado = detalle?.order.status;
  const esBorrador = estado === "borrador";
  const direcciones = useDireccionesContacto(detalle?.order.contactId ?? null, !!estado && permisosDeEdicion(estado).direccionNota);
  useEffect(() => {
    if (!esBorrador) return;
    let vivo = true;
    void cargarCatalogo().then((items) => { if (vivo && items) setCatalogo(items); });
    return () => { vivo = false; };
  }, [esBorrador, cargarCatalogo]);

  /** Lo que los renglones muestran hoy: el precio guardado y el stock que se vio la última vez. */
  function loMostrado(): Map<string, Mostrado> {
    const m = new Map<string, Mostrado>();
    for (const l of lineasVista) {
      m.set(l.inventoryItemId, { name: l.name, priceMinor: l.unitPriceMinor, stock: catalogo.find((a) => a.id === l.inventoryItemId)?.stock });
    }
    return m;
  }

  // Al abrir el borrador: ¿el precio de algún renglón ya no coincide con el catálogo recién cargado?
  const avisadoInicial = useRef(false);
  useEffect(() => {
    if (avisadoInicial.current || !esBorrador || !detalle || catalogo.length === 0) return;
    avisadoInicial.current = true;
    const m = loMostrado();
    for (const v of m.values()) v.stock = undefined; // sin lectura previa del stock: solo precio
    setAvisos(avisosDeCambio(m, catalogo, (c) => formatMoneyCents(c, detalle.order.currency) ?? ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esBorrador, detalle, catalogo]);

  /** Siempre recarga el catálogo al abrir y avisa si cambió el precio o el stock de lo que hay en el borrador. */
  async function abrirCatalogo() {
    const nuevos = await cargarCatalogo();
    if (nuevos) {
      setAvisos(avisosDeCambio(loMostrado(), nuevos, (c) => formatMoneyCents(c, detalle?.order.currency ?? "") ?? ""));
      setCatalogo(nuevos);
    }
    setSelector(true);
  }

  /** «Actualizar» un aviso: las líneas locales se acotan al stock actual y se marcan para que el servidor relea el precio al guardar. */
  function actualizarAviso(aviso: AvisoCambio) {
    fijarLineas(ajustarAlStock(lineasEfectivas, catalogo), true);
    setAvisos((prev) => prev.filter((a) => a.clave !== aviso.clave));
  }

  /** «Actualizar inventario»: invalida la caché, relee el catálogo y deja que `avisos` diga qué cambió. Lanza si falla. */
  async function recargarInventario() {
    cacheCatalogoPedidos.invalidar();
    const nuevos = await cargarCatalogo();
    if (!nuevos) throw new Error("catalogo");
    setAvisos(avisosDeCambio(loMostrado(), nuevos, (c) => formatMoneyCents(c, detalle?.order.currency ?? "") ?? ""));
    setCatalogo(nuevos);
  }

  /** «Actualizar» del encabezado y del pie: aplica todos los avisos a la copia local de una vez. */
  function actualizarTodos() {
    fijarLineas(ajustarAlStock(lineasEfectivas, catalogo), true);
    setAvisos([]);
  }

  const permisos = estado ? permisosDeEdicion(estado) : null;
  const aliasDeDireccion = (idDir: string | null) => {
    const d = idDir ? direcciones.lista?.find((x) => x.id === idDir) : undefined;
    return d ? nombreDeDireccion(d) : null;
  };
  const ahora = new Date();

  const totales = detalle
    ? totalesDePedido({ estado: detalle.order.status, lineas: lineasVista, snapshot: detalle.order })
    : null;
  const dinero = (c: number) => (detalle ? formatMoneyCents(c, detalle.order.currency) : null);
  /** 094 — vista previa del código (se evalúa vigente tras declarar `hayCambios`). */
  const promoPreview = detalle?.promo?.preview ?? null;
  const requiereAutorizacionPreview = promoPreview?.status === "valida" && Boolean(promoPreview.requiereAutorizacion);
  const puedeAutorizarPreview = Boolean(detalle?.promo?.puedeAutorizarCosto);
  const puedeVerCostoPreview = Boolean(detalle?.promo?.puedeVerCosto);
  const codigoAplicadoPreview = promoPreview?.status === "valida" && Boolean(detalle?.order.promoCode)
    && (promoPreview.ganadoresPorLinea ?? []).some((g) => g.origin === "codigo" && g.code === detalle?.order.promoCode);
  const motivoId = `ped-motivo-${id}`;
  const fiscalPreview = detalle?.fiscal?.preview ?? null;

  /** Marca la primera edición y guarda las líneas locales. `forzar` reenvía aunque las cantidades no cambien. */
  function fijarLineas(nuevas: Renglon[], forzar = false) {
    sucio.current = true;
    setEdicion((prev) => ({ lineas: nuevas, forzar: forzar || (prev?.forzar ?? false) }));
  }

  /** Cantidad al instante y sin red: el total y los subtotales se recalculan solos. */
  const cambiarCantidad = (itemId: string, cantidad: number) => {
    const nuevas = conCantidad(lineasEfectivas, itemId, cantidad);
    if (nuevas.length > 0) fijarLineas(nuevas);
  };

  /** Quita lo seleccionado de la copia local; «Deshacer» devuelve las líneas previas. Sin PATCH. */
  function quitarSeleccion() {
    const previas = lineasEfectivas;
    const idsQuitar = new Set(sel);
    const nombres = lineasVista.filter((l) => idsQuitar.has(l.inventoryItemId)).map((l) => l.name);
    const restantes = previas.filter((l) => !idsQuitar.has(l.inventoryItemId));
    if (nombres.length === 0 || restantes.length === 0) return;
    fijarLineas(restantes);
    limpiar();
    setAvisos((prev) => prev.filter((a) => restantes.some((r) => r.inventoryItemId === a.itemId)));
    setQuitado({ clave: `${[...idsQuitar].join(",")}:${Date.now()}`, texto: textoQuitado(nombres), lineas: previas });
  }

  function deshacerQuitar() {
    if (!quitado) return;
    const { lineas } = quitado;
    setQuitado(null);
    fijarLineas(lineas);
  }

  /** «Listo» del catálogo: el resultado reemplaza las líneas locales (si cambió algo). */
  function confirmarCatalogo(nuevas: Renglon[]) {
    setSelector(false);
    if (nuevas.length > 0 && !igualesLineas(nuevas, lineasEfectivas)) fijarLineas(nuevas);
  }

  function cambiarTipo(t: TipoEntrega) {
    sucio.current = true;
    setTipoLocal(t);
    // Domicilio sin dirección no se puede guardar: se preselecciona la principal o se pide una.
    if (t === "domicilio") setTimeout(() => document.getElementById(`${ID_ENTREGA(id)}-dir`)?.focus(), 0);
  }

  const lineasDelServidor: Renglon[] = (detalle?.lines ?? []).map((l) => ({ inventoryItemId: l.inventoryItemId, quantity: l.quantity }));
  const lineasCambio = !!edicion && (edicion.forzar || !igualesLineas(lineasEfectivas, lineasDelServidor));
  const tipo: TipoEntrega = tipoLocal ?? detalle?.order.deliveryType ?? "retiro";
  const textoEfectivo = textoEfectivoDeDireccion({ direccion, nueva });
  const eleccionDireccion = { copiaPedido: detalle?.order.deliveryAddress ?? null, textoEfectivo, direccionId, nueva };
  const direccionCambio = tipo === "domicilio" && cambioDeDireccion(eleccionDireccion);
  const fechaCambio = fecha !== (detalle?.order.deliveryDate ?? null);
  const notaCambio = (detalle?.order.note ?? "") !== nota.trim();
  const tipoCambio = tipoLocal !== null && tipoLocal !== detalle?.order.deliveryType;
  /** Cambios locales propios de Entrega (tipo, fecha o dirección), sin guardar todavía. */
  const hayCambioEntrega = direccionCambio || tipoCambio || fechaCambio;
  const camposCambio = hayCambioEntrega || notaCambio;
  const hayCambios = lineasCambio || camposCambio;
  const promoValida = esBorrador && !hayCambios && promoPreview?.status === "valida" ? promoPreview : null;
  const promoInvalida = esBorrador && Boolean(detalle?.order.promoCode) && promoPreview?.status === "invalida";
  const direccionOk = direccionValida(tipo, textoEfectivo) && (tipo !== "domicilio" || !nueva || nuevaDireccionValida(nueva));
  const puedeGuardar = hayCambios && direccionOk && !ocupado;

  // Copia local: se escribe (con debounce) mientras haya cambios y se borra al volver a coincidir con el servidor.
  const huboCambios = useRef(false);
  const datosLocales = {
    actualizadoServidor: detalle?.order.updatedAt ?? "", lineas: lineasEfectivas, deliveryType: tipo, direccion: textoEfectivo,
    fecha, direccionId: nueva ? null : direccionId, nota,
  };
  const claveLocal = JSON.stringify(datosLocales);
  const { programar: programarLocal, borrar: borrarLocal, olvidarHallada } = borradorLocal;
  useEffect(() => {
    if (!detalle) return;
    if (hayCambios) { huboCambios.current = true; olvidarHallada(); programarLocal(JSON.parse(claveLocal)); }
    else if (huboCambios.current) { huboCambios.current = false; borrarLocal(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hayCambios, claveLocal]);

  // Cerrar la pestaña con cambios sin guardar pide confirmación (la copia local ya queda escrita al ocultarse).
  useEffect(() => {
    if (!hayCambios) return;
    const aviso = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [hayCambios]);

  /** La dirección nueva ya se guardó para próximos pedidos aunque el pedido no se haya guardado. */
  const dirGuardada = useRef(false);
  /** El cuerpo del PATCH con lo editado; null si una dirección nueva «para próximos pedidos» no se pudo guardar. */
  async function cuerpoGuardado(): Promise<Record<string, unknown> | null> {
    const body: Record<string, unknown> = {};
    if (lineasCambio) body.lines = lineasEfectivas;
    if (tipoCambio) body.deliveryType = tipoLocal;
    if (fechaCambio) body.deliveryDate = fecha;
    if (direccionCambio) {
      if (nueva?.guardar) {
        const guardada = await direcciones.crear(nueva);
        if (!guardada) { setErrorEdicion("No se pudo guardar la dirección. Revisa los datos y vuelve a intentar."); return null; }
        // Si el PATCH falla después, el reintento usa la guardada y no la vuelve a crear.
        dirGuardada.current = true;
        setDireccion(textoEfectivo); setDireccionId(guardada.id); setNueva(null);
        Object.assign(body, fragmentoDeDireccion(eleccionDireccion, guardada.id));
      } else Object.assign(body, fragmentoDeDireccion(eleccionDireccion));
    }
    if (notaCambio) body.note = nota.trim() || null;
    return body;
  }

  /** Descarta lo editado y la copia local (guardado con éxito o «Descartar»). */
  function limpiarLocal() {
    sucio.current = false;
    setEdicion(null);
    setTipoLocal(null);
    setErrorEdicion("");
    borrarLocal();
  }

  /**
   * Un solo PATCH con todo lo editado. Si el servidor rechaza, se muestra el
   * error y los cambios locales se conservan. `intermedio`: la lista se relee
   * tras la acción siguiente, no entre las dos.
   */
  async function guardarTodo(opc: { intermedio?: boolean } = {}): Promise<boolean> {
    setOcupado(true); setError(""); setErrorEdicion("");
    const body = await cuerpoGuardado();
    if (!body) { setOcupado(false); return false; }
    if (Object.keys(body).length === 0) { setOcupado(false); return true; }
    const r = await fetch(`/api/orders/${encodeURIComponent(id)}`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }).catch(() => null);
    setOcupado(false);
    if (!r?.ok) {
      const { code } = await leerError(r);
      const texto = ((code && MENSAJE_PATCH[code]) || "No se pudo guardar el cambio. Vuelve a intentar.")
        + (dirGuardada.current ? " La dirección nueva sí quedó guardada en el cliente." : "");
      if (lineasCambio) setError(texto); else setErrorEdicion(texto);
      return false;
    }
    dirGuardada.current = false;
    limpiarLocal();
    await aplicarRespuesta(r, !opc.intermedio);
    return true;
  }

  async function guardarCambios() {
    if (enVuelo.current) return;
    enVuelo.current = true;
    try { await guardarTodo(); } finally { enVuelo.current = false; }
  }

  /** Guarda lo editado y, solo si se guardó, pasa a «preparando». Los campos no se tocan si falla. */
  async function guardarYPreparar() {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setGuardandoYPreparando(true);
    try {
      const ok = await guardarLuegoAccion(
        () => guardarTodo({ intermedio: true }),
        () => transicionar("preparando"),
      );
      if (!ok) {
        const el = document.getElementById(tipo === "domicilio" && !textoEfectivo ? `${ID_ENTREGA(id)}-dir` : `ped-nota-${id}`);
        el?.focus();
      }
    } finally { enVuelo.current = false; setGuardandoYPreparando(false); }
  }

  /** «Volver a la lista»: con cambios sin guardar pregunta primero. */
  function volver() {
    if (hayCambios) setSalirPendiente(true); else onVolver();
  }

  /** «Editar en Entrega» de la pestaña Pedido: cambia de pestaña y lleva el foco a la pestaña activa. */
  function irAEntrega() {
    setPestana("entrega");
    requestAnimationFrame(() => {
      raizRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    });
  }

  async function guardarYSalir() {
    if (enVuelo.current) return;
    enVuelo.current = true;
    try {
      if (!(await guardarTodo())) { setSalirPendiente(false); return; }
      setSalirPendiente(false);
      onVolver();
    } finally { enVuelo.current = false; }
  }

  /** «Recuperar»: aplica la copia de otra sesión. Si el servidor cambió, se recalculan los avisos de stock y precio. */
  function recuperar() {
    const b = borradorLocal.hallada;
    if (!b) return;
    sucio.current = true;
    if (permisos?.articulos) setEdicion({ lineas: b.lineas, forzar: false });
    if (permisos?.tipo) setTipoLocal(b.deliveryType);
    setDireccion(b.direccion);
    // Una copia de la versión 1 no traía fecha ni dirección elegida: no pisa la del servidor.
    if (b.version >= 2) { setFecha(b.fecha); setDireccionId(b.direccionId); }
    setNueva(null);
    setNota(b.nota);
    olvidarHallada();
    if (detalle && servidorCambioDesde(b, detalle.order.updatedAt)) void recargarInventario().catch(() => {});
  }

  function descartarHallada() {
    borrarLocal();
    olvidarHallada();
  }

  async function copiarFolio() {
    if (!(await copiarTexto(folio))) return;
    setFolioCopiado(true);
    if (temporizadorCopia.current) clearTimeout(temporizadorCopia.current);
    temporizadorCopia.current = setTimeout(() => setFolioCopiado(false), 2000);
  }

  async function ejecutar(accion: AccionPedido) {
    if (accion === "repetir") { onRepetir(id); return; }
    if (accion === "reabrir") { setPendiente("borrador"); return; }
    if (accion === "volver_borrador") { setPendiente("volver_borrador"); return; }
    if (enVuelo.current) return;
    enVuelo.current = true;
    try {
      // Confirmar (o avanzar) guarda primero lo editado, en un solo PATCH; si falla, la acción no corre.
      if (hayCambios && !(await guardarTodo({ intermedio: true }))) return;
      const guardado = detalleAplicado.current;
      if (accion === "confirmar" && (guardado?.order.promoCode || guardado?.fiscal?.preview || guardado?.promo?.preview?.status === "valida")) {
        // Primero se revisa la vista vigente devuelta después del último guardado.
        setMotivoAutorizacion("");
        setErrorMotivo("");
        setConfirmacionPromo(true);
        return;
      }
      await transicionar(accion);
    } finally { enVuelo.current = false; }
  }

  async function transicionar(accion: AccionPedido, motivo?: string) {
    setOcupado(true); setError(""); setErrorMotivo(""); setAccionEnCurso(accion);
    const preview = detalle?.promo?.preview;
    const promoToken = preview?.status === "valida" ? preview.previewToken : undefined;
    const fiscalToken = fiscalPreview?.estado === "revisable" ? fiscalPreview.token : undefined;
    const motivoAutorizacion = motivo?.trim() || undefined;
    // Lo que se estaba viendo al confirmar; con token de promo o fiscal manda el token.
    const totalVisto = !promoToken && !fiscalToken && totales && !totales.faltaPrecio ? totales.totalMinor : undefined;
    const r = accion === "confirmar"
      ? await fetch(`/api/orders/${encodeURIComponent(id)}/confirm`, {
          method: "POST",
          ...(promoToken || fiscalToken || motivoAutorizacion || totalVisto !== undefined ? {
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ promoToken, fiscalToken, totalVisto, ...(motivoAutorizacion ? { motivoAutorizacion } : {}) }),
          } : {}),
        }).catch(() => null)
      : await fetch(`/api/orders/${encodeURIComponent(id)}/status`, {
          method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: accion }),
        }).catch(() => null);
    setOcupado(false); setAccionEnCurso(null);
    if (accion === "confirmar") setConfirmacionPromo(false);
    if (!r?.ok) {
      const { code, items, message } = await leerError(r);
      if (code === "promo_requiere_revision" || code === "promo_invalida" ||
          code === "promo_requiere_autorizacion" || code === "precio_requiere_autorizacion" ||
          code === "fiscal_incoherente" || code === "fiscal_requiere_revision") {
        // El descuento cambió o ya no es válido: se queda en borrador y se muestra la vista nueva.
        setError(message ?? "La vista previa cambió; revísala antes de confirmar.");
        await cargar();
        return;
      }
      if (code === "importe_requiere_revision") {
        // Reenviar las líneas guardadas relee precio e IVA: se muestra el importe nuevo sin confirmar.
        const lines = detalleAplicado.current?.lines.map((l) => ({ inventoryItemId: l.inventoryItemId, quantity: l.quantity }));
        const nuevo = await fetch(`/api/orders/${encodeURIComponent(id)}`, {
          method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ lines }),
        }).catch(() => null);
        setError(message ?? "El importe cambió; revísalo y confirma de nuevo.");
        if (nuevo?.ok) await aplicarRespuesta(nuevo);
        else await cargar();
        return;
      }
      if (code === "motivo_autorizacion_requerido") {
        setErrorMotivo(message ?? MENSAJE_MOTIVO_AUTORIZACION);
        requestAnimationFrame(() => document.getElementById(`ped-motivo-${id}`)?.focus());
        return;
      }
      setError(code === "insufficient_stock"
        ? textoStockInsuficiente(items)
        : "No se pudo cambiar el pedido. Revisa su estado y vuelve a intentar.");
      return;
    }
    onAviso(accion === "confirmar" ? "Pedido confirmado y stock descontado." : accion === "preparando" ? "Pedido en preparación." : "Pedido entregado.");
    await aplicarRespuesta(r);
  }

  /** 094/117 — Confirma con la vista previa vigente (y motivo si autoriza bajo costo). */
  async function ejecutarConfirmacionPromo(motivo?: string) {
    if (enVuelo.current) return;
    if (requiereAutorizacionPreview && puedeAutorizarPreview) {
      const limpio = normalizarMotivoAutorizacion(motivo);
      if (!motivoAutorizacionValido(limpio)) {
        setErrorMotivo(MENSAJE_MOTIVO_AUTORIZACION);
        requestAnimationFrame(() => document.getElementById(motivoId)?.focus());
        return;
      }
    }
    enVuelo.current = true;
    try { await transicionar("confirmar", motivo); } finally { enVuelo.current = false; }
  }

  async function cambiarEstado(a: "cancelado" | "borrador") {
    setOcupado(true); setError("");
    const r = await fetch(`/api/orders/${encodeURIComponent(id)}/status`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: a }),
    }).catch(() => null);
    setOcupado(false); setPendiente(null);
    if (!r?.ok) {
      const { code } = await leerError(r);
      setError(code === "envio_en_camino" ? MENSAJE_ENVIO_EN_CAMINO
        : code === "abonos_activos" ? MENSAJE_ABONOS_ACTIVOS : "No se pudo cambiar el pedido. Revisa su estado y vuelve a intentar.");
      return null;
    }
    // PROVISIONAL PROV-01: usa el monto bajo bloqueo, no la copia del diálogo.
    const { abonadoAlCancelarMinor = 0 } = a === "cancelado"
      ? await r.clone().json() as { abonadoAlCancelarMinor?: number }
      : {};
    if (abonadoAlCancelarMinor > 0) onAviso(`Pedido cancelado. Hay ${dinero(abonadoAlCancelarMinor)} registrados; la devolución se hace por fuera.`);
    await aplicarRespuesta(r);
    return { abonadoAlCancelarMinor };
  }

  /** Confirmado → borrador: repone el stock. `desde` evita pisar un cambio ajeno. */
  async function volverABorrador() {
    setOcupado(true); setError("");
    const r = await fetch(`/api/orders/${encodeURIComponent(id)}/status`, {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "borrador", desde: "confirmado" }),
    }).catch(() => null);
    setOcupado(false); setPendiente(null);
    if (!r?.ok) {
      const { code } = await leerError(r);
      if (code === "invalid_state") {
        setError(""); onAviso(DIALOGO_VOLVER_BORRADOR.conflicto);
        await cargar(); onCambio();
      } else setError(code === "envio_en_camino" ? MENSAJE_ENVIO_EN_CAMINO : code === "abonos_activos" ? MENSAJE_ABONOS_ACTIVOS : DIALOGO_VOLVER_BORRADOR.error);
      return;
    }
    cacheCatalogoPedidos.invalidar(); // el stock cambió
    onAviso(DIALOGO_VOLVER_BORRADOR.aviso);
    await aplicarRespuesta(r);
  }

  async function confirmarPendiente() {
    if (!pendiente) return;
    if (pendiente === "volver_borrador") { await volverABorrador(); return; }
    const a = pendiente;
    const resultado = await cambiarEstado(a);
    if (resultado && a === "cancelado" && resultado.abonadoAlCancelarMinor === 0) setCancelado(`${id}:${Date.now()}`);
    if (resultado && a === "borrador") { setCancelado(null); onAviso("Pedido reabierto como borrador."); }
  }

  async function deshacerCancelacion() {
    setCancelado(null);
    await cambiarEstado("borrador");
  }

  const stockDe = (itemId: string) => catalogo.find((a) => a.id === itemId)?.stock;
  const acciones = estado ? accionesDeBarra(estado) : null;
  const deshabilitado = ocupado || ocupadoGlobal;

  // El menú ⋮ del panel ofrece «Cancelar pedido…» solo mientras este pedido está
  // cargado y es cancelable; cualquier cambio de pedido, estado o desmontaje lo retira.
  const registroRef = useRef(onRegistroMenu);
  useEffect(() => { registroRef.current = onRegistroMenu; });
  useEffect(() => {
    registroRef.current?.(registroMenuPedido({
      id, estado, deshabilitado,
      onCancelar: () => { if (!enVuelo.current) setPendiente("cancelado"); },
    }));
    return () => registroRef.current?.(null);
  }, [id, estado, deshabilitado]);
  // Un diálogo de cancelación abierto no sobrevive a un estado que ya no permite cancelar.
  useEffect(() => {
    if (pendiente === "cancelado" && (!estado || !puedeCancelar(estado))) setPendiente(null);
  }, [pendiente, estado]);

  const folio = folioPedido(id);

  // 086 — Menú ⋮ de la cabecera (solo /orders): las acciones que el detalle ya tiene, sin lógica nueva.
  const accionesMenu: AccionMenuPanel[] = [];
  // 092 — Etiqueta de envío: solo pedidos a domicilio confirmados o en preparación (con lo GUARDADO).
  const hrefEtiqueta = estado && detalle && esEnvioElegible({ status: estado, deliveryType: detalle.order.deliveryType })
    // En /orders (cajón) «Volver» regresa a este pedido y a esta pestaña; desde la Bandeja no hay /orders al que reabrir.
    ? (menuEnCabecera ? hrefEtiquetaDePedido(id, pestana) : `/imprimir/etiquetas?ids=${encodeURIComponent(id)}`) : null;
  if (menuEnCabecera && estado) {
    accionesMenu.push({
      clave: "copiar-folio", etiqueta: "Copiar folio", icono: <Copy className="h-4 w-4 text-text-3" />,
      onSelect: () => void copiarFolio(),
    });
    if (estado !== "borrador") {
      accionesMenu.push({
        clave: "repetir", etiqueta: "Repetir pedido", icono: <RotateCcw className="h-4 w-4 text-text-3" />,
        deshabilitada: deshabilitado, onSelect: () => onRepetir(id),
      });
    }
    if (hrefEtiqueta) {
      accionesMenu.push({
        clave: "imprimir-etiqueta", etiqueta: "Imprimir etiqueta", icono: <Printer className="h-4 w-4 text-text-3" />, href: hrefEtiqueta,
      });
    }
    accionesMenu.push({
      clave: "cancelar", etiqueta: "Cancelar pedido…", icono: <Ban className="h-4 w-4" />, destructiva: true,
      deshabilitada: deshabilitado || !puedeCancelar(estado),
      onSelect: () => { if (!enVuelo.current) setPendiente("cancelado"); },
    });
  }

  // Dos filas: la navegación («← Volver a la lista») y, debajo, el folio completo
  // con su botón de copiar. Cancelar vive en el menú ⋮ del panel.
  const cabecera = (
    <div className="border-b px-2 pb-2 pt-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
      <button
        type="button"
        onClick={volver}
        aria-label={origen === "historial" ? "Volver al historial de pedidos" : "Volver a la lista de pedidos"}
        className={cn(AREA_44, "inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-[13px] font-semibold hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
      >
        <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
        {origen === "historial" ? "Volver al historial" : "Volver a la lista"}
      </button>
      <div className="ml-auto flex items-center gap-1">
        {detalle?.order.conversationId && <VerEnElChat orderId={detalle.order.id} />}
        {accionesMenu.length > 0 && <MenuMasPanel acciones={accionesMenu} alcance={`${id}|${estado ?? ""}`} />}
      </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2">
      <h3 ref={encabezadoRef} tabIndex={-1} className="min-w-0 font-mono text-base font-semibold tracking-tight text-foreground outline-none focus:outline-none focus-visible:outline-none">
        <button
          type="button"
          onClick={() => void copiarFolio()}
          aria-label={`Copiar folio ${folio}`}
          title="Copiar folio"
          className="inline-flex min-h-11 max-w-full flex-wrap items-center gap-x-1.5 rounded-md px-1 text-left font-mono [overflow-wrap:anywhere] hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>{folio}</span>
          {folioCopiado ? <Check className="h-4 w-4 shrink-0 text-success-text" aria-hidden /> : <Copy className="h-4 w-4 shrink-0 text-text-3" aria-hidden />}
        </button>
        <span role="status" className="sr-only">{folioCopiado ? "Folio copiado" : ""}</span>
      </h3>
      {estado && <Chip tono={TONO_ESTADO[estado]} className="ml-auto">{ETIQUETA_ESTADO[estado]}</Chip>}
      </div>
    </div>
  );

  if (!detalle || !estado || !permisos || !totales || !acciones) {
    return (
      <div>
        {cabecera}
        {!error && esqueletoVisible ? (
          <SkeletonRegion texto="Cargando pedido…" className="flex flex-col gap-3 px-4 py-3">
            <div className="flex items-center gap-3">
              <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-3.5 w-40" />
                <Skeleton className="h-3 w-56" />
              </div>
            </div>
            <Skeleton className="h-16 w-full rounded-xl" />
            <div className="flex flex-col gap-2">
              {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
            </div>
            <Skeleton className="h-24 w-full rounded-xl" />
          </SkeletonRegion>
        ) : (
          <p role="status" className="px-4 py-6 text-sm text-text-3">{error || "Cargando pedido…"}</p>
        )}
      </div>
    );
  }

  const filas: FilaRenglon[] = lineasVista.map((l) => {
    const stock = stockDe(l.inventoryItemId);
    const a = catalogo.find((x) => x.id === l.inventoryItemId);
    return {
      id: l.inventoryItemId, nombre: l.name, sku: l.sku, unidad: l.unit, cantidad: l.quantity,
      max: stock !== undefined ? Math.max(stock, 1) : undefined, stock, precioMinor: l.unitPriceMinor,
      imagenUrl: l.imageUrl, icono: l.icon, imageFit: l.imageFit, imageBg: l.imageBg, iconoCategoria: a?.category?.icon ?? null, nombreCategoria: a?.category?.name ?? null,
      // Lo guardado: la cantidad del servidor para esa línea; 0 si es un artículo agregado y aún sin guardar.
      cantidadGuardada: esBorrador ? (detalle.lines.find((x) => x.inventoryItemId === l.inventoryItemId)?.quantity ?? 0) : undefined,
      precioPendiente: avisos.some((v) => v.itemId === l.inventoryItemId && v.tipo === "precio"),
    };
  });
  const seleccionaTodo = sel.size > 0 && sel.size >= lineasVista.length;
  const cambios = cambiosDelPedido(detalle.history, detalle.changes);
  const ultimo = cambios[0];
  const lecturaDireccion = permisos.soloLectura;
  const resumenEntrega = resumenEntregaPedido({ tipo, fecha, direccion: textoEfectivo, ahora, zona });
  // Con la sección plegada, lo accionable (error de guardado o dirección pendiente) sigue a la vista.
  const avisoEntrega = errorEdicion
    ? <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] text-danger-text">{errorEdicion}</p>
    : tipoCambio && tipo === "domicilio" && !textoEfectivo
      ? <p role="status" className="px-1 text-xs text-warning-text">Abre Entrega y elige o escribe la dirección para entregar a domicilio.</p>
      : null;
  const cobro = detalle.order.cobro;
  // Sin causa se puede abonar; con causa, la pestaña Cobro la dice y el pie conserva la acción del estado.
  const causaSinAbonar = causaSinAbono(estado, cobro, detalle.paymentMethods.some((m) => m.active));
  const botonAbonoActivo = causaSinAbonar === null;
  // PROVISIONAL PROV-01: con abonos activos no se vuelve a borrador (el servidor ya lo impide).
  const abonosBloqueanBorrador = cobro.pagadoMinor > 0;

  return (
    <div ref={raizRef} className="flex min-h-0 flex-1 flex-col"
      // El primer Escape limpia la selección y no llega al cajón.
      onKeyDown={(ev) => {
        // Desde la barra, que desaparece, el foco pasa antes a la casilla.
        const salir = (ev.target as Element).closest("[data-barra-seleccion]") ? cancelar : limpiar;
        if (alEscape(ev, pestana === "pedido" && permisos.articulos ? sel.size : 0, salir)) ev.nativeEvent.stopImmediatePropagation();
      }}>
      {/* Cabecera y pista quedan fijas arriba, el medio se desplaza y el pie
          (Total + acción) queda fijo abajo, como en la maqueta. */}
      <div className="shrink-0">{cabecera}</div>
      {/* Sin relleno arriba en el scroll: el encabezado `sticky` de «Artículos» se pega a la cabecera
          fija (top 0 es el borde del contenedor, no su contenido). El aire de arriba lo da la pista.
          Entre secciones, el mismo paso (`space-y-5`). */}
      {error && <p role="alert" className="mx-4 mt-2 rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] text-danger-text">{error}</p>}
      <Pestanas<PestanaDetalle> activa={pestana} onCambio={setPestana} etiqueta="Detalle del pedido"
        variante="subrayada" className="flex min-h-0 flex-1 flex-col [&>div:first-child]:shrink-0"
        pestanas={[
          { id: "pedido", etiqueta: "Pedido", clasePanel: "min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4", contenido: <>
        <TarjetaResumenEntrega
          tipo={resumenEntrega.tipo}
          etiquetaTipo={resumenEntrega.etiquetaTipo}
          etiquetaFecha={resumenEntrega.etiquetaFecha}
          direccion={resumenEntrega.direccion}
          faltaDireccion={resumenEntrega.faltaDireccion}
          sinGuardar={hayCambioEntrega}
          onEditar={irAEntrega}
        />
        <section aria-labelledby="ped-estado">
          <EncabezadoSeccion id="ped-estado" icono={<ListChecks className="h-4 w-4" />}>Estado del pedido</EncabezadoSeccion>
          {/* Cancelado no está en la pista: se dice con su chip. El resto lo expresa la pista. */}
          {estado === "cancelado"
            ? <div className="mt-5"><ChipEstadoPedido status={estado} /></div>
            : <PistaProgreso className="mt-5" pasos={PASOS} actual={estado} etiqueta={`Progreso de ${folio}`} />}
        </section>
        {borradorLocal.hallada && !hayCambios && (permisos.articulos || permisos.direccionNota) && (
          <div role="status" className="flex flex-col gap-2 rounded-xl border border-warning-soft bg-warning-tint px-3 py-2 text-[13px] text-warning-text">
            <p>
              Hay cambios sin guardar de esta sesión.
              {servidorCambioDesde(borradorLocal.hallada, detalle.order.updatedAt) && " El pedido cambió desde entonces."}
            </p>
            <div className="flex gap-2">
              <Button size="sm" className="h-8 rounded-full px-3" disabled={permisos.articulos && catalogo.length === 0} onClick={recuperar}>Recuperar</Button>
              <Button size="sm" variant="outline" className="h-8 rounded-full px-3" onClick={descartarHallada}>Descartar</Button>
            </div>
          </div>
        )}

        {vistaDeArticulos(estado) === "tarjetas" ? (
          <RenglonesPedido
            idTitulo="ped-art" filas={filas} dinero={(c) => dinero(c) ?? ""} vista={vista} onVista={setVista}
            seleccion={sel} onAlternar={alternar} onCantidad={cambiarCantidad} deshabilitado={deshabilitado}
            avisos={avisos} onActualizarTodo={actualizarTodos}
            onAgregar={() => void abrirCatalogo()} agregarDeshabilitado={deshabilitado}
            onRecargar={esBorrador ? recargarInventario : undefined}
            vacio={<p className="text-sm text-text-3">Sin artículos en el pedido.</p>}
          />
        ) : (
        <section aria-labelledby="ped-art">
          <div className="flex items-center justify-between">
            <EncabezadoSeccion id="ped-art" icono={<Package className="h-4 w-4" />}>Artículos</EncabezadoSeccion>
            <span className="inline-flex items-center gap-1 text-xs text-text-3"><Lock className="h-3 w-3" aria-hidden /> Solo lectura</span>
          </div>
          <div className="mt-2 overflow-hidden rounded-2xl border bg-card">
              <table className="w-full table-fixed border-collapse text-left">
                <caption className="sr-only">Artículos del pedido</caption>
                <colgroup><col /><col className="w-12" /><col className="w-[5.5rem]" /></colgroup>
                <thead>
                  <tr className="border-b text-[11px] font-semibold uppercase tracking-wide text-text-2">
                    <th scope="col" className="px-3 py-2 font-semibold">Artículo</th>
                    <th scope="col" className="px-1 py-2 text-center font-semibold">Cant.</th>
                    <th scope="col" className="px-3 py-2 text-right font-semibold">Importe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {lineasVista.map((l) => {
                    const total = totalDeLinea(l, estado);
                    return (
                      <tr key={l.id}>
                        <td className="px-3 py-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <MiniaturaArticulo
                              nombre={l.name}
                              imagenUrl={l.imageUrl}
                              apariencia={{ icon: l.icon ?? null, imageFit: l.imageFit ?? null, imageBg: l.imageBg ?? null }}
                              tamano="xs"
                              className="shrink-0 rounded-[10px]"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-[13px] font-medium" title={l.name}>{l.name}</p>
                              <p className="truncate font-mono text-[11px] text-text-3">{l.sku}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-1 py-2 text-center text-[13px] tabular-nums">{l.quantity}</td>
                        <td className="px-3 py-2 text-right text-[13px] font-semibold tabular-nums">{total === null ? "Sin precio" : dinero(total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
          </div>
          <p className="mt-2 flex items-start gap-1.5 text-xs text-text-3"><Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />{textoSoloLectura(estado)}</p>
        </section>
        )}

        <PromoDelPedido
          orderId={id}
          estado={estado}
          editable={permisos.articulos}
          hayCambios={hayCambios}
          ocupado={ocupado}
          currency={detalle.order.currency}
          promoCode={detalle.order.promoCode ?? null}
          promo={detalle.promo}
          nombres={new Map(detalle.lines.map((l) => [l.id, l.name]))}
          puedeAutorizarCosto={detalle.promo?.puedeAutorizarCosto ?? false}
          puedeVerCosto={detalle.promo?.puedeVerCosto ?? false}
          onRespuesta={aplicarRespuesta}
          onAviso={onAviso}
        />
        {detalle.fiscal && <FiscalDelPedido fiscal={detalle.fiscal} hayCambios={hayCambios} ocupado={ocupado}
          onActualizar={() => void cargar()}
          nombres={new Map(detalle.lines.map((l) => [l.id, l.name]))} />}

        <SeccionPlegable
          alRas
          resumenSoloPlegada
          titulo="Cambios del pedido"
          icono={<History className="h-4 w-4" />}
          resumen={ultimo ? `Último: ${ultimo.texto}` : undefined}
          clave={`pedido-cambios-${id}`}
        >
          <ol aria-label={`Cambios de ${folio}`} className="space-y-2 pb-2 pt-2">
            {cambios.map((c) => (
              <li key={c.id} className="flex justify-between gap-2 text-[13px] text-text-2">
                <span>{c.texto}</span>
                <time dateTime={c.occurredAt} className="shrink-0 text-xs text-text-3">{fechaCortaRelativa(c.occurredAt, ahora, zona)}</time>
              </li>
            ))}
          </ol>
        </SeccionPlegable>
          </> },
          { id: "entrega", etiqueta: "Entrega", clasePanel: "min-h-0 flex-1 overflow-y-auto p-4", contenido: <><SeccionPlegable
          titulo="Entrega"
          icono={tipo === "domicilio" ? <Truck className="h-4 w-4" /> : <Store className="h-4 w-4" />}
          resumen={(
            <span className="inline-flex items-center gap-1">
              {!permisos.tipo && <Lock className="h-3 w-3" aria-hidden />}
              {resumenDeEntrega({
                tipo, fecha, ahora, zona,
                alias: nueva ? (nueva.label.trim() || null) : aliasDeDireccion(direccionId ?? detalle?.order.deliveryAddressId ?? null),
              })}
            </span>
          )}
          defaultOpen={seccionDireccionAbierta(estado)}
          clave={`pedido-dir-${id}`}
          avisoPlegada={avisoEntrega}
        >
          <div className="space-y-3 px-1 pb-2 pt-2">
            {permisos.tipo && (
              <ControlTipoEntrega valor={tipo} onCambio={cambiarTipo} deshabilitado={deshabilitado} />
            )}
            {lecturaDireccion ? (
              <>
                <p className="text-sm text-text-2">
                  {detalle.order.deliveryType === "domicilio" ? "Fecha de entrega" : "Fecha de retiro"}: {etiquetaDeFecha(detalle.order.deliveryDate, ahora, zona)}
                </p>
                {detalle.order.deliveryType === "domicilio" && <p className="whitespace-pre-wrap text-sm text-text-2">{detalle.order.deliveryAddress || "Sin dirección"}</p>}
                <p className="whitespace-pre-wrap text-sm text-text-2">{detalle.order.note || "Sin notas"}</p>
              </>
            ) : (
              <>
                <SelectorFechaEntrega fecha={fecha} onCambio={(f) => { sucio.current = true; setFecha(f); }}
                  rotulo={tipo === "domicilio" ? "Fecha de entrega" : "Fecha de retiro"} deshabilitado={deshabilitado} />
                {tipo === "domicilio" && (
                  <SelectorDireccionEntrega id={ID_ENTREGA(id)} copia={detalle.order.deliveryAddress} direcciones={direcciones.lista} direccion={direccion} direccionId={direccionId}
                    nueva={nueva} deshabilitado={deshabilitado}
                    onNueva={(n) => { sucio.current = true; setNueva(n); }}
                    onElegir={(texto, idElegida) => { sucio.current = true; setDireccion(texto); setDireccionId(idElegida); }} />
                )}
                <label className="block text-xs font-semibold text-text-2">
                  Nota del pedido
                  <Textarea id={`ped-nota-${id}`} rows={2} maxLength={500} className="mt-1 text-sm" value={nota} onChange={(e) => setNota(e.target.value)} />
                </label>
                {tipo === "domicilio" && !textoEfectivo && (
                  <p className="text-xs text-warning-text">Elige o escribe la dirección para entregar a domicilio.</p>
                )}
                {estado !== "borrador" && (
                  <p className="text-xs text-text-3">Se registra el cambio en la conversación.</p>
                )}
                {errorEdicion && <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] text-danger-text">{errorEdicion}</p>}
              </>
            )}
          </div>
        </SeccionPlegable>
        {hrefEtiqueta && (
          <div className="mt-3 space-y-1 px-1">
            <Link href={hrefEtiqueta} className={cn(buttonVariants({ variant: "outline" }), "min-h-11 w-full sm:w-auto")}>
              <Printer className="mr-1.5 h-4 w-4" aria-hidden /> Imprimir etiqueta
            </Link>
            <p className="text-xs text-text-3">Se imprime con la dirección guardada en el pedido.</p>
          </div>
        )}
        </> },
          { id: "cobro", etiqueta: "Cobro", clasePanel: "min-h-0 flex-1 overflow-y-auto p-4", contenido:
            <CobroPedido orderId={id} folio={folio} currency={detalle.order.currency} total={promoValida ? promoValida.totalMinor : totales.totalMinor}
              estado={estado} paymentFollowUpDate={detalle.order.paymentFollowUpDate ?? null}
              paymentFollowUpNote={detalle.order.paymentFollowUpNote ?? null}
              modalidad={detalle.order.collectionMode ?? null}
              shipmentState={detalle.order.shipmentState ?? null}
              responsableMiembroId={detalle.order.collectionResponsibleMemberId ?? null}
              cobro={cobro} abonos={detalle.payments} metodos={detalle.paymentMethods} puedeAnular={detalle.puedeAnular}
              devolucion={detalle.order.devolucion} refunds={detalle.refunds}
              puedeRegistrarDevolucion={detalle.puedeRegistrarDevolucion}
              puedeAnularDevolucion={detalle.puedeAnularDevolucion}
              causaSinAbono={causaSinAbonar} registroAbierto={registroAbierto} cerrarRegistro={() => setRegistroAbierto(false)}
              alCambiar={async (r, aviso) => {
                await aplicarRespuesta(r);
                onAviso(aviso);
              }} /> },
        ]}
      />

      {pestana === "pedido" && permisos.articulos && (
        <BarraSeleccion cantidad={sel.size} onQuitar={quitarSeleccion} onCancelar={cancelar} deshabilitado={deshabilitado}
          motivoBloqueo={seleccionaTodo ? "El pedido necesita al menos un artículo" : undefined} />
      )}
      <div
        role="region"
        aria-label="Total y acción del pedido"
        className="shrink-0 border-t bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-2px_12px_color-mix(in_srgb,var(--text)_8%,transparent)]"
      >
        {hayCambios && (
          <div className="mb-2 flex items-center justify-between gap-2">
            <span role="status" className="inline-flex items-center gap-1.5 text-xs font-semibold text-warning-text">
              <span aria-hidden className="h-2 w-2 rounded-full bg-warning-text" />Cambios sin guardar
            </span>
            <Button variant={esGuardarYPreparar(acciones.primaria, hayCambios, permisos.direccionNota) ? "outline" : "secondary"} className="h-9 rounded-full px-4"
              disabled={!puedeGuardar || guardandoYPreparando} onClick={() => void guardarCambios()}>
              {ocupado && accionEnCurso === null ? "Guardando…" : "Guardar cambios"}
            </Button>
          </div>
        )}
        {permisos.articulos && <FranjaAvisos avisos={avisos} onActualizar={actualizarTodos} deshabilitado={deshabilitado} />}
        {totales.faltaPrecio && <p className="mb-1 text-xs text-warning-text">Algún artículo no tiene precio: el total no está completo.</p>}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-text-3">{totales.estimado ? "Total estimado" : "Total"}</p>
            <p className="text-lg font-bold leading-tight tabular-nums">{dinero(promoValida ? promoValida.totalMinor : totales.totalMinor)}</p>
            {(promoValida || (!esBorrador && (detalle.order.discountMinor ?? 0) > 0)) && (
              <p className="truncate text-[11px] tabular-nums text-text-3">
                Subtotal {dinero(promoValida ? promoValida.subtotalMinor : totales.subtotalMinor)} · Desc. −{dinero(promoValida ? promoValida.discountMinor : totales.discountMinor)} · IVA {dinero(promoValida ? promoValida.taxMinor : totales.taxMinor)}
              </p>
            )}
            <p className="truncate text-xs text-text-3">{metaDeLineas(lineasVista)}</p>
          </div>
          <div className="flex shrink-0 flex-col items-stretch gap-1.5">
            {pestana === "cobro" && botonAbonoActivo ? (
              <Button className="h-11 px-5" disabled={deshabilitado} onClick={() => setRegistroAbierto(true)}>Registrar abono</Button>
            ) : esGuardarYPreparar(acciones.primaria, hayCambios, permisos.direccionNota) ? (
              <Button className="h-11 px-5" disabled={deshabilitado || !puedeGuardar || guardandoYPreparando} onClick={() => void guardarYPreparar()}>
                {guardandoYPreparando ? ETIQUETA_GUARDANDO_Y_PREPARANDO : ETIQUETA_GUARDAR_Y_PREPARAR}
              </Button>
            ) : (
              <Button className="h-11 px-5"
                disabled={deshabilitado || (hayCambios && !direccionOk) || (promoInvalida && !hayCambios)}
                onClick={() => void ejecutar(acciones.primaria)}>
                {acciones.primaria === "reabrir" && <RotateCcw className="h-4 w-4" aria-hidden />}
                {etiquetaAccion(acciones.primaria, accionEnCurso === acciones.primaria)}
              </Button>
            )}
            {!(pestana === "cobro" && botonAbonoActivo) && acciones.secundaria && (
              acciones.secundaria === "volver_borrador" ? (
                <Tooltip texto={abonosBloqueanBorrador ? TEXTO_ANULA_ABONOS : DIALOGO_VOLVER_BORRADOR.pista}>
                  {(d) => (
                    // `aria-disabled` (no `disabled`): sigue enfocable y el tooltip explica por qué no se puede.
                    <Button variant="ghost" className="h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-50" aria-describedby={d}
                      aria-disabled={abonosBloqueanBorrador || undefined} disabled={deshabilitado}
                      onClick={() => { if (!abonosBloqueanBorrador) void ejecutar("volver_borrador"); }}>
                      <Undo2 className="h-4 w-4" aria-hidden />
                      {etiquetaAccion("volver_borrador", false)}
                    </Button>
                  )}
                </Tooltip>
              ) : (
                <Button variant="ghost" className="h-11" disabled={deshabilitado} onClick={() => void ejecutar(acciones.secundaria!)}>
                  {etiquetaAccion(acciones.secundaria, false)}
                </Button>
              )
            )}
          </div>
        </div>
      </div>

      {confirmacionPromo && esBorrador && (
        <DialogoModal role="alertdialog"
          etiqueta={requiereAutorizacionPreview ? "Autorizar venta con descuento" : fiscalPreview ? "Revisar impuestos del pedido" : "Confirmar pedido"}
          onCerrar={() => { if (!ocupado) { setConfirmacionPromo(false); setErrorMotivo(""); } }}
          focoInicial={requiereAutorizacionPreview && puedeAutorizarPreview ? `#${motivoId}` : undefined}
          className="max-h-[85dvh] max-w-md overflow-y-auto p-5">
          {requiereAutorizacionPreview && promoPreview?.status === "valida" ? (
            <>
              <h3 className="font-semibold text-foreground">Confirmar pedido</h3>
              <p className="mt-1 text-[13px] leading-relaxed text-text-2">
                {puedeAutorizarPreview && puedeVerCostoPreview
                  ? "Con este descuento, algún artículo se vende por debajo de su costo."
                  : "Este pedido necesita que una persona autorizada lo confirme. Queda guardado en borrador."}
              </p>
              <div className="mt-3">
                <DetallePromocionesPreview preview={promoPreview}
                  nombres={new Map(detalle.lines.map((l) => [l.id, l.name]))}
                  currency={detalle.order.currency}
                  puedeAutorizarCosto={puedeAutorizarPreview} puedeVerCosto={puedeVerCostoPreview} ocultarAviso />
              </div>
              <div className="mt-3">
                <ResumenImportes currency={promoPreview.currency}
                  subtotalMinor={promoPreview.subtotalMinor} discountMinor={promoPreview.discountMinor}
                  taxMinor={promoPreview.taxMinor} totalMinor={promoPreview.totalMinor} />
              </div>
              {!puedeAutorizarPreview ? (
                <div className="mt-4 flex justify-end">
                  <Button className="min-h-11 sm:min-h-0 sm:h-9" onClick={() => { setConfirmacionPromo(false); setErrorMotivo(""); }}>
                    Entendido
                  </Button>
                </div>
              ) : (
                <>
                  <div className="mt-3 space-y-1.5">
                    <label htmlFor={motivoId} className="block text-sm font-medium text-foreground">Motivo de la autorización *</label>
                    <Input id={motivoId} className="h-11 sm:h-9" maxLength={200}
                      value={motivoAutorizacion}
                      onChange={(e) => { setMotivoAutorizacion(e.target.value); if (errorMotivo) setErrorMotivo(""); }}
                      aria-invalid={Boolean(errorMotivo)}
                      aria-describedby={errorMotivo ? `${motivoId}-err` : `${motivoId}-ayuda`}
                      placeholder="Ej. Liquidación aprobada por gerencia" />
                    {errorMotivo && <p id={`${motivoId}-err`} role="alert" className="text-[11px] leading-snug text-danger-text">{errorMotivo}</p>}
                    <p id={`${motivoId}-ayuda`} className="text-[11px] leading-snug text-text-3">
                      {puedeVerCostoPreview ? "Escribe el motivo para autorizarlo. " : ""}Queda registrada con tu nombre, la fecha y el motivo.
                    </p>
                  </div>
                  {error && <p role="alert" className="mt-2 rounded-lg border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] text-danger-text">{error}</p>}
                  <div className="mt-4 flex flex-wrap justify-end gap-2">
                    <Button variant="ghost" className="min-h-11 sm:min-h-0 sm:h-9" disabled={ocupado}
                      onClick={() => { setConfirmacionPromo(false); setErrorMotivo(""); }}>Volver</Button>
                    <Button className="min-h-11 sm:min-h-0 sm:h-9" disabled={deshabilitado}
                      onClick={() => void ejecutarConfirmacionPromo(motivoAutorizacion)}>
                      {ocupado ? "Confirmando…" : "Autorizar y confirmar"}
                    </Button>
                  </div>
                </>
              )}
            </>
          ) : fiscalPreview ? <>
            <h3 className="font-semibold text-foreground">Revisar impuestos del pedido</h3>
            <p className="mb-3 mt-1 text-sm text-text-2">
              {promoPreview?.status === "valida"
                ? (codigoAplicadoPreview ? `Descuento ${detalle.order.promoCode} aplicado antes del IVA. ` : "Descuento aplicado antes del IVA. ")
                : ""}
              Es una estimación comparada con el IVA comercial, no un documento fiscal.
            </p>
            {fiscalPreview.estado === "bloqueada" && <p role="alert" className="mb-2 text-sm text-danger-text">{fiscalPreview.mensaje}</p>}
            {fiscalPreview.fotografia && <ImportesFotografia foto={fiscalPreview.fotografia}
              nombres={new Map(detalle.lines.map((l) => [l.id, l.name]))} />}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Button variant="ghost" disabled={ocupado} onClick={() => setConfirmacionPromo(false)}>Volver</Button>
              {fiscalPreview.estado === "revisable" && <Button disabled={deshabilitado} onClick={() => void ejecutarConfirmacionPromo()}>
                {ocupado ? "Confirmando…" : "Confirmar pedido revisado"}
              </Button>}
            </div>
          </> : <>
          <h3 className="font-semibold text-foreground">
            {promoPreview?.status === "valida"
              ? (codigoAplicadoPreview ? `Confirmar con el código ${detalle.order.promoCode}` : "Confirmar pedido")
              : "Revisar código de descuento"}
          </h3>
          {promoPreview?.status === "valida" ? (
            <>
              <p className="mt-1 text-[13px] leading-relaxed text-text-2">
                Revisa el descuento antes de confirmar. Si el cupo, la vigencia o el cálculo cambiaron, el pedido seguirá en borrador y te pedirá revisar de nuevo.
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
                <div><dt className="text-xs text-text-3">Código</dt><dd className="break-all font-mono font-semibold">
                  {detalle.order.promoCode
                    ? (codigoAplicadoPreview ? detalle.order.promoCode : "No aplicado")
                    : (promoPreview.ganadoresPorLinea?.length ? "Automática" : "No aplicado")}
                </dd></div>
                <div><dt className="text-xs text-text-3">Descuento</dt><dd className="font-semibold tabular-nums text-success-text">−{dinero(promoPreview.discountMinor)}</dd></div>
                <div><dt className="text-xs text-text-3">Subtotal</dt><dd className="font-semibold tabular-nums">{dinero(promoPreview.subtotalMinor)}</dd></div>
                <div><dt className="text-xs text-text-3">IVA</dt><dd className="font-semibold tabular-nums">{dinero(promoPreview.taxMinor)}</dd></div>
                <div><dt className="text-xs text-text-3">Total</dt><dd className="font-bold tabular-nums">{dinero(promoPreview.totalMinor)}</dd></div>
              </dl>
              <div className="mt-3">
                <DetallePromocionesPreview preview={promoPreview}
                  nombres={new Map(detalle.lines.map((l) => [l.id, l.name]))}
                  currency={detalle.order.currency}
                  puedeAutorizarCosto={puedeAutorizarPreview} puedeVerCosto={puedeVerCostoPreview} ocultarAviso />
              </div>
              {error && <p role="alert" className="mt-2 rounded-lg border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] text-danger-text">{error}</p>}
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <Button variant="ghost" className="min-h-11 sm:min-h-0 sm:h-9" disabled={ocupado} onClick={() => setConfirmacionPromo(false)}>Volver</Button>
                <Button className="min-h-11 sm:min-h-0 sm:h-9" disabled={deshabilitado} onClick={() => void ejecutarConfirmacionPromo()}>
                  {ocupado ? "Confirmando…" : codigoAplicadoPreview ? "Confirmar con este descuento" : "Confirmar pedido"}
                </Button>
              </div>
            </>
          ) : (
            <>
              <p role="alert" className="mt-2 text-[13px] text-danger-text">
                {promoPreview?.status === "invalida" ? promoPreview.mensaje : "El código ya no está disponible. Quítalo o corrige el pedido antes de confirmar."}
              </p>
              <div className="mt-4 flex justify-end">
                <Button variant="outline" onClick={() => setConfirmacionPromo(false)}>Volver y corregir</Button>
              </div>
            </>
          )}
          </>}
        </DialogoModal>
      )}
      {salirPendiente && (
        <ConfirmDialog titulo="¿Salir sin guardar?" etiquetaConfirmar="Guardar ahora" etiquetaOcupado="Guardando…" ocupado={ocupado}
          onCancelar={() => setSalirPendiente(false)} onConfirmar={() => void guardarYSalir()}
          etiquetaSecundaria="Salir" onSecundaria={() => { setSalirPendiente(false); onVolver(); }}>
          <p>Tus cambios quedan guardados en este equipo y podrás recuperarlos.</p>
        </ConfirmDialog>
      )}
      {selector && (
        <CatalogoPedido items={catalogo} renglones={lineasEfectivas} avisos={avisos}
          dinero={(c) => dinero(c) ?? ""} onActualizar={actualizarAviso}
          onCancelar={() => setSelector(false)} onConfirmar={confirmarCatalogo} onRecargar={recargarInventario} />
      )}
      {pendiente === "cancelado" && (
        <ConfirmDialog titulo="¿Cancelar el pedido?" etiquetaConfirmar="Cancelar pedido" destructivo ocupado={ocupado} etiquetaOcupado={ETIQUETA_ACCION_EN_CURSO.cancelar}
          onCancelar={() => setPendiente(null)} onConfirmar={() => void confirmarPendiente()}>
          <p className="mb-2 font-mono font-semibold [overflow-wrap:anywhere]">{folio}</p>
          {/* PROVISIONAL PROV-01 */}
          {cobro.pagadoMinor > 0 ? <>
            <p>Hay {dinero(cobro.pagadoMinor)} registrados; la devolución se hace por fuera.</p>
            <p className="mt-2">Si el pedido ya estaba confirmado, el inventario se repone. No podrás reabrirlo mientras tenga abonos activos.</p>
          </> : <p>Si el pedido ya estaba confirmado, el inventario se repone. Podrás deshacerlo unos segundos después o reabrirlo como borrador más tarde.</p>}
        </ConfirmDialog>
      )}
      {pendiente === "borrador" && (
        <ConfirmDialog titulo="¿Reabrir como borrador?" etiquetaConfirmar="Reabrir como borrador" ocupado={ocupado} etiquetaOcupado={ETIQUETA_ACCION_EN_CURSO.reabrir}
          onCancelar={() => setPendiente(null)} onConfirmar={() => void confirmarPendiente()}>
          <p>El pedido vuelve a borrador sin tocar el inventario. Al confirmarlo otra vez se descontará de nuevo, si hay existencias.</p>
        </ConfirmDialog>
      )}
      {pendiente === "volver_borrador" && (
        <ConfirmDialog titulo={DIALOGO_VOLVER_BORRADOR.titulo} etiquetaConfirmar={DIALOGO_VOLVER_BORRADOR.confirmar} ocupado={ocupado} etiquetaOcupado={DIALOGO_VOLVER_BORRADOR.ocupado}
          onCancelar={() => setPendiente(null)} onConfirmar={() => void confirmarPendiente()}>
          <p>{DIALOGO_VOLVER_BORRADOR.texto}</p>
        </ConfirmDialog>
      )}
      {quitado && (
        <AvisoDeshacer clave={quitado.clave} mensaje={quitado.texto} ocupado={ocupado}
          onDeshacer={deshacerQuitar} onCerrar={() => setQuitado(null)} />
      )}
      {cancelado && (
        <AvisoDeshacer clave={cancelado} mensaje={`Pedido ${folio} cancelado.`} ocupado={ocupado}
          onDeshacer={() => void deshacerCancelacion()} onCerrar={() => setCancelado(null)} />
      )}
    </div>
  );
}
