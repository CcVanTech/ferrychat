"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Copy, History, ListChecks, Lock, Package, Plus, RotateCcw, Store, Truck, Undo2, X } from "lucide-react";
import { registroMenuPedido, type RegistroPedidoDetalle } from "@/lib/pedido-abierto-menu";
import { cacheCatalogoPedidos } from "@/lib/cache-pedidos";
import { cn } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import { resumenDeCobro, type MetodoCobro, type ResumenCobro } from "@/lib/cobro";
import { PanelCobro, type AbonoDto } from "./panel-pedidos-cobro";
import { DireccionesCliente, leerExtra, type ExtraContacto } from "./direcciones-cliente";
import { RecordatorioCobro } from "./recordatorio-cobro";
import { CodigoDescuento } from "./codigo-descuento";
import { ResumenPedido } from "./resumen-pedido";
import { refrescarSaldos } from "@/components/use-saldos";
import { alertaDeSaldo } from "@/lib/saldos";
import { totalDeLinea, totalesDePedido } from "@/lib/pedidos";
import { fechaCortaRelativa } from "@/lib/pedidos-fechas";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Stepper } from "@/components/ui/stepper";
import { Tooltip } from "@/components/ui/tooltip";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import { PistaProgreso } from "@/components/ui/pista-progreso";
import { SeccionPlegable } from "@/components/ui/seccion-plegable";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { AvisoDeshacer } from "@/components/ui/aviso-deshacer";
import {
  ETIQUETA_ACCION_EN_CURSO, etiquetaAccion, textoSoloLectura, DIALOGO_VOLVER_BORRADOR, detalleDeRespuesta, folioPedido, accionesDeBarra, cambiosDelPedido, direccionValida, metaDeLineas,
  permisosDeEdicion, puedeCancelar, guardarLuegoAccion, copiarTexto, esGuardarYPreparar, ETIQUETA_GUARDAR_Y_PREPARAR, ETIQUETA_GUARDANDO_Y_PREPARANDO, vistaDeArticulos, textoStockInsuficiente,
  type AccionPedido, type EstadoPedido, type EventoCambio, type EventoEstado, type TipoEntrega,
} from "@/lib/pedidos-ui";
import { avisosDeCambio, ajustarAlStock, type ArticuloCatalogo, type AvisoCambio, type Mostrado, type Renglon } from "@/lib/pedidos-catalogo";
import { AvisosCatalogo, CatalogoPedido, EnlaceInventario } from "./catalogo-articulos";
import {
  AREA_44, AREA_44_CUADRADO, ChipEstadoPedido, ControlTipoEntrega, EncabezadoSeccion, leerError, type ArticuloPedidoDto,
} from "./panel-pedidos-partes";

type OrderDto = {
  id: string; status: EstadoPedido; currency: string; createdAt: string;
  subtotalMinor: number; taxMinor: number; totalMinor: number;
  deliveryType: TipoEntrega; deliveryAddress: string | null; note: string | null;
  contactId: string; discountMinor?: number; promoCode?: string | null; paymentReminderAt?: string | null; paymentReminderNote?: string | null;
};
type LineDto = {
  id: string; inventoryItemId: string; sku: string; name: string; unit: string; quantity: number;
  unitPriceMinor: number; taxRateBps: number | null; lineSubtotalMinor: number; lineTaxMinor: number;
  /** Aditivos del servidor para la miniatura; ausentes en respuestas viejas. */
  imageUrl?: string | null; icon?: string | null; imageFit?: string | null; imageBg?: string | null;
};
type DetalleDto = {
  order: OrderDto; lines: LineDto[]; history: EventoEstado[]; changes?: EventoCambio[];
  /** Cobro y abonos; ausentes en respuestas viejas. */
  payments?: AbonoDto[]; cobro?: ResumenCobro;
};
type Vista = "pedido" | "entrega" | "cobro";
const VISTAS: ReadonlyArray<{ id: Vista; etiqueta: string }> = [
  { id: "pedido", etiqueta: "Pedido" }, { id: "entrega", etiqueta: "Entrega" }, { id: "cobro", etiqueta: "Cobro" },
];

const PASOS = [
  { id: "borrador", etiqueta: "Borrador" }, { id: "confirmado", etiqueta: "Confirmado" },
  { id: "preparando", etiqueta: "Preparando" }, { id: "entregado", etiqueta: "Entregado" },
];

const MENSAJE_PATCH: Record<string, string> = {
  invalid_state: "El pedido es de solo lectura en este estado.",
  field_locked: "Ese campo no se puede editar en este estado.",
  address_required: "El domicilio necesita una dirección.",
  invalid_lines: "Artículos inválidos o repetidos.",
};

export function PanelPedidosDetalle({
  id, estadoLista, origen, onVolver, onCambio, onAviso, onRepetir, ocupadoGlobal, cargarCatalogo, onRegistroMenu, vistaInicial, vistaFija, onVista, extras,
}: {
  /** Bloque extra al inicio de la pestaña Entrega (Pedidos: fecha de envío y etiqueta). */
  extras?: React.ReactNode;
  /** En la Bandeja las pestañas Pedido/Entrega/Cobro las pone el panel. */
  vistaFija?: Vista;
  onVista?: (v: Vista) => void;
  id: string;
  /** Pestaña con la que abre (p. ej. Cobro desde «Registrar abono»). */
  vistaInicial?: Vista;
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
}) {
  const [detalle, setDetalle] = useState<DetalleDto | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [catalogo, setCatalogo] = useState<ArticuloCatalogo[]>([]);
  const [selector, setSelector] = useState(false);
  const [avisos, setAvisos] = useState<AvisoCambio[]>([]);
  const [pendiente, setPendiente] = useState<"cancelado" | "borrador" | "volver_borrador" | null>(null);
  const [quitado, setQuitado] = useState<{ clave: string; nombre: string; lineas: { inventoryItemId: string; quantity: number }[] } | null>(null);
  const [cancelado, setCancelado] = useState<string | null>(null);
  const [tipoLocal, setTipoLocal] = useState<TipoEntrega | null>(null);
  // Vistas del pedido, como la maqueta de la Bandeja: Pedido, Entrega y Cobro.
  const [vistaPropia, setVistaPropia] = useState<Vista>(vistaInicial ?? "pedido");
  const vista = vistaFija ?? vistaPropia;
  const setVista = (v: Vista) => { setVistaPropia(v); onVista?.(v); };
  const pestanasRef = useRef(new Map<Vista, HTMLButtonElement>());
  const [direccion, setDireccion] = useState("");
  const [nota, setNota] = useState("");
  const encabezadoRef = useRef<HTMLHeadingElement>(null);
  const [accionEnCurso, setAccionEnCurso] = useState<AccionPedido | null>(null);
  const [guardandoYPreparando, setGuardandoYPreparando] = useState(false);
  /** Error del guardado de dirección/nota: se muestra junto a los campos, no arriba. */
  const [errorEdicion, setErrorEdicion] = useState("");
  const [folioCopiado, setFolioCopiado] = useState(false);
  /** Cerrojo síncrono: `ocupado` es estado y no frena un segundo clic en el mismo tick. */
  const enVuelo = useRef(false);
  const temporizadorCopia = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (temporizadorCopia.current) clearTimeout(temporizadorCopia.current); }, []);
  /** Número de la última lectura aplicada: una respuesta vieja nunca pisa a una más nueva. */
  const secuencia = useRef({ pedida: 0, aplicada: 0 });
  /** Estado del último detalle aplicado: la lista solo fuerza otra lectura si discrepa de él. */
  const estadoAplicado = useRef<string | null>(null);

  /** Aplica un detalle (de una lectura o de la respuesta de una acción) salvo que ya haya uno más nuevo. */
  const aplicar = useCallback((nuevo: DetalleDto, numero: number) => {
    if (numero < secuencia.current.aplicada) return;
    secuencia.current.aplicada = numero;
    estadoAplicado.current = nuevo.order.status;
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
    if (notificar) onCambio();
  }, [aplicar, cargar, onCambio]);

  // El panel monta este componente con `key={id}`: lectura inicial una sola vez.
  useEffect(() => { void cargar(); }, [cargar]);
  // Si la lista dice otro estado que el detalle (cambió fuera de aquí), se relee.
  // Tras una acción propia el detalle ya viene en la respuesta y coincide: no se relee.
  useEffect(() => {
    if (estadoLista && estadoAplicado.current !== null && estadoLista !== estadoAplicado.current) void cargar();
  }, [estadoLista, cargar]);
  useEffect(() => { encabezadoRef.current?.focus(); }, [id]);
  useEffect(() => {
    if (!detalle) return;
    setDireccion(detalle.order.deliveryAddress ?? "");
    setNota(detalle.order.note ?? "");
    setTipoLocal(null);
    // Cualquier cambio del pedido puede mover la alerta de saldo.
    void refrescarSaldos();
  }, [detalle]);

  const contactoDelPedido = detalle?.order.contactId;
  const [extra, setExtra] = useState<ExtraContacto | null>(null);
  useEffect(() => {
    if (contactoDelPedido) void leerExtra(contactoDelPedido).then(setExtra);
  }, [contactoDelPedido]);

  const estado = detalle?.order.status;
  const esBorrador = estado === "borrador";
  useEffect(() => {
    if (!esBorrador) return;
    let vivo = true;
    void cargarCatalogo().then((items) => { if (vivo && items) setCatalogo(items); });
    return () => { vivo = false; };
  }, [esBorrador, cargarCatalogo]);

  /** Lo que los renglones muestran hoy: el precio guardado y el stock que se vio la última vez. */
  function loMostrado(): Map<string, Mostrado> {
    const m = new Map<string, Mostrado>();
    for (const l of detalle?.lines ?? []) {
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

  /** «Actualizar»: se reenvían los renglones (el servidor recalcula el precio) acotados al stock actual. */
  async function actualizarAviso(aviso: AvisoCambio) {
    const ok = await editar({ lines: ajustarAlStock(lineasActuales(), catalogo) });
    if (ok) setAvisos((prev) => prev.filter((a) => a.clave !== aviso.clave));
  }

  const permisos = estado ? permisosDeEdicion(estado) : null;
  const tipo: TipoEntrega = tipoLocal ?? detalle?.order.deliveryType ?? "retiro";
  const ahora = new Date();

  const totales = detalle
    ? totalesDePedido({ estado: detalle.order.status, lineas: detalle.lines, snapshot: detalle.order })
    : null;
  const dinero = (c: number) => (detalle ? formatMoneyCents(c, detalle.order.currency) : null);

  /** PATCH /api/orders/[id]; devuelve true si se aplicó. */
  async function editar(body: Record<string, unknown>, opc: { intermedio?: boolean; enCampos?: boolean } = {}): Promise<boolean> {
    setOcupado(true); setError(""); setErrorEdicion("");
    const r = await fetch(`/api/orders/${encodeURIComponent(id)}`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }).catch(() => null);
    setOcupado(false);
    if (!r?.ok) {
      const { code } = await leerError(r);
      const texto = (code && MENSAJE_PATCH[code]) || "No se pudo guardar el cambio. Vuelve a intentar.";
      if (opc.enCampos) setErrorEdicion(texto); else setError(texto);
      return false;
    }
    // Intermedio (guardar y luego preparar): la lista se relee tras la transición, no entre las dos.
    await aplicarRespuesta(r, !opc.intermedio);
    return true;
  }

  const lineasActuales = () => (detalle?.lines ?? []).map((l) => ({ inventoryItemId: l.inventoryItemId, quantity: l.quantity }));

  const cambiarCantidad = (lineId: string, cantidad: number) =>
    void editar({ lines: (detalle?.lines ?? []).map((l) => ({ inventoryItemId: l.inventoryItemId, quantity: l.id === lineId ? cantidad : l.quantity })) });

  async function quitar(linea: LineDto) {
    const previas = lineasActuales();
    const ok = await editar({ lines: previas.filter((l) => l.inventoryItemId !== linea.inventoryItemId) });
    if (ok) setQuitado({ clave: `${linea.id}:${Date.now()}`, nombre: linea.name, lineas: previas });
  }

  async function deshacerQuitar() {
    if (!quitado) return;
    const { lineas } = quitado;
    setQuitado(null);
    await editar({ lines: lineas });
  }

  /** «Listo» del catálogo: el resultado reemplaza los renglones (si cambió algo). */
  function confirmarCatalogo(nuevas: Renglon[]) {
    setSelector(false);
    const actuales = lineasActuales();
    const igual = nuevas.length === actuales.length
      && nuevas.every((n) => actuales.some((a) => a.inventoryItemId === n.inventoryItemId && a.quantity === n.quantity));
    if (!igual && nuevas.length > 0) void editar({ lines: nuevas });
  }

  async function cambiarTipo(t: TipoEntrega) {
    if (t === "retiro") {
      setTipoLocal(null);
      await editar({ deliveryType: "retiro" });
      return;
    }
    // Domicilio sin dirección no se puede guardar: queda pendiente hasta escribirla.
    setTipoLocal("domicilio");
    setTimeout(() => document.getElementById(`ped-dir-${id}`)?.focus(), 0);
  }

  const direccionCambio = (detalle?.order.deliveryAddress ?? "") !== direccion.trim() && tipo === "domicilio";
  const notaCambio = (detalle?.order.note ?? "") !== nota.trim();
  const tipoCambio = tipoLocal !== null && tipoLocal !== detalle?.order.deliveryType;
  const hayCambios = direccionCambio || notaCambio || tipoCambio;
  const puedeGuardar = hayCambios && direccionValida(tipo, direccion) && !ocupado;

  function cuerpoDireccionNota(): Record<string, unknown> {
    const body: Record<string, unknown> = {};
    if (tipoCambio) body.deliveryType = tipoLocal;
    if (direccionCambio) body.deliveryAddress = direccion.trim() || null;
    if (notaCambio) body.note = nota.trim() || null;
    return body;
  }

  async function guardarDireccionNota() {
    if (enVuelo.current) return;
    enVuelo.current = true;
    try { await editar(cuerpoDireccionNota(), { enCampos: true }); } finally { enVuelo.current = false; }
  }

  /** Guarda dirección/nota y, solo si se guardó, pasa a «preparando». Los campos no se tocan si falla. */
  async function guardarYPreparar() {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setGuardandoYPreparando(true);
    try {
      const ok = await guardarLuegoAccion(
        () => editar(cuerpoDireccionNota(), { intermedio: true, enCampos: true }),
        () => transicionar("preparando"),
      );
      if (!ok) {
        const el = document.getElementById(tipo === "domicilio" && !direccion.trim() ? `ped-dir-${id}` : `ped-nota-${id}`);
        el?.focus();
      }
    } finally { enVuelo.current = false; setGuardandoYPreparando(false); }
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
    try { await transicionar(accion); } finally { enVuelo.current = false; }
  }

  /** Registra un abono; devuelve el texto del error o null si salió bien. */
  async function abonar(amountMinor: number, method: MetodoCobro, reference: string): Promise<string | null> {
    const r = await fetch(`/api/orders/${encodeURIComponent(id)}/payments`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ amountMinor, method, ...(reference ? { reference } : {}) }),
    }).catch(() => null);
    if (!r?.ok) {
      const data = await r?.json().catch(() => null) as { error?: { message?: string } } | null;
      return data?.error?.message ?? "No se pudo registrar el abono. Vuelve a intentar.";
    }
    onAviso("Abono registrado.");
    await aplicarRespuesta(r);
    return null;
  }

  async function anularAbono(paymentId: string): Promise<string | null> {
    const r = await fetch(`/api/orders/${encodeURIComponent(id)}/payments/${encodeURIComponent(paymentId)}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) return "No se pudo anular el abono. Vuelve a intentar.";
    onAviso("Abono anulado.");
    await aplicarRespuesta(r);
    return null;
  }

  async function aplicarCodigo(code: string | null): Promise<string | null> {
    const r = await fetch(`/api/orders/${encodeURIComponent(id)}/promo`, {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }),
    }).catch(() => null);
    if (!r?.ok) {
      const d = await r?.json().catch(() => null) as { error?: { message?: string } } | null;
      return d?.error?.message ?? "No se pudo aplicar el código.";
    }
    onAviso(code ? "Código aplicado." : "Código quitado.");
    await aplicarRespuesta(r);
    return null;
  }

  async function guardarRecordatorio(at: string | null, note: string | null): Promise<string | null> {
    const r = await fetch(`/api/orders/${encodeURIComponent(id)}/recordatorio`, {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ at, note }),
    }).catch(() => null);
    if (!r?.ok) return "No se pudo guardar el recordatorio.";
    await aplicarRespuesta(r, false);
    return null;
  }

  async function transicionar(accion: AccionPedido) {
    setOcupado(true); setError(""); setAccionEnCurso(accion);
    const r = accion === "confirmar"
      ? await fetch(`/api/orders/${encodeURIComponent(id)}/confirm`, { method: "POST" }).catch(() => null)
      : await fetch(`/api/orders/${encodeURIComponent(id)}/status`, {
          method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: accion }),
        }).catch(() => null);
    setOcupado(false); setAccionEnCurso(null);
    if (!r?.ok) {
      const { code, items } = await leerError(r);
      setError(code === "insufficient_stock"
        ? textoStockInsuficiente(items)
        : "No se pudo cambiar el pedido. Revisa su estado y vuelve a intentar.");
      return;
    }
    onAviso(accion === "confirmar" ? "Pedido confirmado y stock descontado." : accion === "preparando" ? "Pedido en preparación." : "Pedido entregado.");
    await aplicarRespuesta(r);
  }

  async function cambiarEstado(a: "cancelado" | "borrador") {
    setOcupado(true); setError("");
    const r = await fetch(`/api/orders/${encodeURIComponent(id)}/status`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: a }),
    }).catch(() => null);
    setOcupado(false); setPendiente(null);
    if (!r?.ok) { setError("No se pudo cambiar el pedido. Revisa su estado y vuelve a intentar."); return false; }
    await aplicarRespuesta(r);
    return true;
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
      } else setError(DIALOGO_VOLVER_BORRADOR.error);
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
    const ok = await cambiarEstado(a);
    if (ok && a === "cancelado") setCancelado(`${id}:${Date.now()}`);
    if (ok && a === "borrador") { setCancelado(null); onAviso("Pedido reabierto como borrador."); }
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

  // Dos filas: la navegación («← Volver a la lista») y, debajo, el folio completo
  // con su botón de copiar. Cancelar vive en el menú ⋮ del panel.
  const cabecera = vistaFija ? (
    <div className="border-b px-4 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 ref={encabezadoRef} tabIndex={-1} className="min-w-0 truncate text-sm font-bold focus:outline-none">Pedido {folio}</h3>
        {detalle && <ChipEstadoPedido status={detalle.order.status} />}
      </div>
      <div className="mt-1 flex items-center justify-between gap-2">
        {detalle && detalle.order.status !== "cancelado" && (
          <p className="text-xs text-text-2">
            {PASOS.map((p, i) => (
              <span key={p.id}>{i > 0 && " → "}<span className={p.id === detalle.order.status ? "font-bold text-foreground" : undefined}>{p.etiqueta}</span></span>
            ))}
          </p>
        )}
        <button type="button" onClick={onVolver} className="ml-auto shrink-0 text-xs font-semibold text-brand-ink underline underline-offset-2">Ver todos</button>
      </div>
    </div>
  ) : (
    <div className="border-b px-2 pb-2 pt-1">
      <button
        type="button"
        onClick={onVolver}
        aria-label={origen === "historial" ? "Volver al historial de pedidos" : "Volver a la lista de pedidos"}
        className={cn(AREA_44, "inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-[13px] font-semibold hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
      >
        <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
        {origen === "historial" ? "Volver al historial" : "Volver a la lista"}
      </button>
      <h3 ref={encabezadoRef} tabIndex={-1} className="px-2 font-mono text-base font-semibold tracking-tight text-foreground focus:outline-none">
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
    </div>
  );

  if (!detalle || !estado || !permisos || !totales || !acciones) {
    return (
      <div>
        {cabecera}
        <p role="status" className="px-4 py-6 text-sm text-text-3">{error || "Cargando pedido…"}</p>
      </div>
    );
  }

  const cobro = detalle.cobro ?? resumenDeCobro(detalle.order.totalMinor, detalle.payments ?? []);
  const debe = alertaDeSaldo(detalle.order.status, cobro.saldoMinor);
  const cambios = cambiosDelPedido(detalle.history, detalle.changes);
  const ultimo = cambios[0];
  const lecturaDireccion = permisos.soloLectura;
  // Con la sección plegada, lo accionable (error de guardado o dirección pendiente) sigue a la vista.
  const avisoEntrega = errorEdicion
    ? <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] text-danger-text">{errorEdicion}</p>
    : tipoCambio && tipo === "domicilio" && !direccion.trim()
      ? <p role="status" className="px-1 text-xs text-warning-text">Abre Entrega y escribe la dirección para entregar a domicilio.</p>
      : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Cabecera y pista quedan fijas arriba, el medio se desplaza y el pie
          (Total + acción) queda fijo abajo, como en la maqueta. */}
      <div className="shrink-0">
        {cabecera}
        <section aria-labelledby="ped-estado" hidden={Boolean(vistaFija)} className="border-b px-4 pb-6 pt-4">
          <EncabezadoSeccion id="ped-estado" icono={<ListChecks className="h-4 w-4" />}>Estado del pedido</EncabezadoSeccion>
          {/* Cancelado no está en la pista: se dice con su chip. El resto lo expresa la pista. */}
          {estado === "cancelado"
            ? <div className="mt-3"><ChipEstadoPedido status={estado} /></div>
            : <PistaProgreso className="mt-4" pasos={PASOS} actual={estado} etiqueta={`Progreso de ${folio}`} />}
        </section>
        <div role="tablist" aria-label="Vistas del pedido" hidden={Boolean(vistaFija)} className={cn(!vistaFija && "flex", "border-b")}>
          {VISTAS.map((v, i) => (
            <button
              key={v.id}
              ref={(el) => { if (el) pestanasRef.current.set(v.id, el); else pestanasRef.current.delete(v.id); }}
              id={`ped-tab-${v.id}`}
              type="button"
              role="tab"
              aria-selected={vista === v.id}
              aria-controls={`ped-vista-${v.id}`}
              tabIndex={vista === v.id ? 0 : -1}
              onClick={() => setVista(v.id)}
              onKeyDown={(e) => {
                const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : e.key === "Home" ? -i : e.key === "End" ? VISTAS.length - 1 - i : 0;
                if (!d) return;
                e.preventDefault();
                const sig = VISTAS[(i + d + VISTAS.length) % VISTAS.length]!;
                setVista(sig.id);
                pestanasRef.current.get(sig.id)?.focus();
              }}
              className={cn(
                "h-11 flex-1 border-b-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                vista === v.id ? "border-brand text-brand-ink" : "border-transparent text-text-2 hover:text-foreground"
              )}
            >
              {v.etiqueta}
              {v.id === "cobro" && debe && (
                <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-danger align-middle"><span className="sr-only">: falta cobrar</span></span>
              )}
            </button>
          ))}
        </div>
      </div>
      {/* Maqueta: ≈24 px bajo la pista + ≈32 px antes de «Artículos» (≈60 visuales). */}
      <div className={cn("min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4", "pt-4")}>
        {error && <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] text-danger-text">{error}</p>}

        {debe && vista === "pedido" && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-danger-soft bg-danger-tint px-3 py-2">
            <p className="text-[13px] font-semibold text-danger-text">Falta cobrar {dinero(cobro.saldoMinor)}</p>
            <Button variant="outline" className="h-9 shrink-0 px-3" onClick={() => setVista("cobro")}>Registrar abono</Button>
          </div>
        )}

        {vista === "pedido" && (esBorrador || detalle.order.promoCode) && (
          <CodigoDescuento codigo={detalle.order.promoCode ?? null} editable={esBorrador && permisos.articulos} onAplicar={aplicarCodigo} />
        )}

        <section id="ped-vista-pedido" role="tabpanel" aria-labelledby="ped-tab-pedido" hidden={vista !== "pedido"}>
          <div className="flex items-center justify-between">
            <EncabezadoSeccion id="ped-art" icono={<Package className="h-4 w-4" />}>Artículos</EncabezadoSeccion>
            {!permisos.articulos && (
              <span className="inline-flex items-center gap-1 text-xs text-text-3"><Lock className="h-3 w-3" aria-hidden /> Solo lectura</span>
            )}
          </div>
          {vistaFija && vistaDeArticulos(estado) === "tabla" && (
            <ResumenPedido
              lineas={detalle.lines.map((l) => ({ ...l, total: totalDeLinea(l, estado) }))}
              totalMinor={totales.totalMinor}
              ivaMinor={detalle.order.taxMinor}
              descuento={{ monto: detalle.order.discountMinor ?? 0, codigo: detalle.order.promoCode ?? null }}
              subtotalMinor={detalle.order.subtotalMinor}
              cobro={cobro}
              conCobro={estado !== "borrador"}
              recordatorio={detalle.order.paymentReminderAt ?? null}
              dinero={(c) => dinero(c) ?? ""}
            />
          )}
          {!vistaFija && vistaDeArticulos(estado) === "tabla" && (
            <div className="mt-2 overflow-hidden rounded-2xl border bg-card">
              <table className="w-full table-fixed border-collapse text-left">
                <caption className="sr-only">Artículos del pedido</caption>
                <colgroup><col /><col className="w-12" /><col className="w-[5.5rem]" /></colgroup>
                <thead>
                  <tr className="border-b text-xs font-semibold uppercase tracking-wide text-text-2">
                    <th scope="col" className="px-3 py-2 font-semibold">Artículo</th>
                    <th scope="col" className="px-1 py-2 text-center font-semibold">Cant.</th>
                    <th scope="col" className="px-3 py-2 text-right font-semibold">Importe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {detalle.lines.map((l) => {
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
                              <p className="truncate font-mono text-xs text-text-3">{l.sku}</p>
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
          )}
          {vistaDeArticulos(estado) === "tarjetas" && (
          <ul className="mt-2 divide-y rounded-2xl border bg-card">
            {detalle.lines.map((l) => {
              const total = totalDeLinea(l, estado);
              return (
                <li key={l.id} className="space-y-2 p-3">
                  <div className="flex items-start gap-3">
                    <MiniaturaArticulo
                      nombre={l.name}
                      imagenUrl={l.imageUrl}
                      apariencia={{ icon: l.icon ?? null, imageFit: l.imageFit ?? null, imageBg: l.imageBg ?? null }}
                      tamano="xs"
                      className="rounded-[10px]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium">{l.name}</p>
                      <p className="mt-0.5 text-xs text-text-3">
                        <span className="font-mono">{l.sku}</span> · {formatMoneyCents(l.unitPriceMinor, detalle.order.currency)} / {l.unit}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">{total === null ? "Sin precio" : dinero(total)}</span>
                  </div>
                  {permisos.articulos ? (
                    <div className="flex items-center justify-between gap-2">
                      <Stepper
                        valor={l.quantity} min={1} max={stockDe(l.inventoryItemId) !== undefined ? Math.max(stockDe(l.inventoryItemId)!, 1) : undefined}
                        etiqueta={`Cantidad de ${l.name}`} deshabilitado={deshabilitado}
                        onCambio={(n) => cambiarCantidad(l.id, n)}
                      />
                      <Tooltip texto={`Quitar ${l.name}`}>
                        {(d) => (
                          <button
                            type="button"
                            aria-label={detalle.lines.length === 1 ? `Quitar ${l.name} (el pedido necesita al menos un artículo)` : `Quitar ${l.name}`}
                            aria-describedby={d}
                            disabled={deshabilitado || detalle.lines.length === 1}
                            onClick={() => void quitar(l)}
                            className={cn(AREA_44_CUADRADO, "grid h-9 w-9 place-items-center rounded-full border border-input text-text-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40")}
                          >
                            <X className="h-4 w-4" aria-hidden />
                          </button>
                        )}
                      </Tooltip>
                    </div>
                  ) : (
                    <p className="text-xs text-text-2">{l.quantity} {l.unit}</p>
                  )}
                </li>
              );
            })}
          </ul>
          )}
          {permisos.articulos ? (
            <>
              <AvisosCatalogo avisos={avisos} onActualizar={(a) => void actualizarAviso(a)} className="mt-2" />
              <Button variant="outline" className="mt-2 h-11 w-full" disabled={deshabilitado} onClick={() => void abrirCatalogo()}>
                <Plus className="h-4 w-4" aria-hidden /> Buscar en catálogo
              </Button>
              <div className="text-center"><EnlaceInventario /></div>
            </>
          ) : (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-text-3"><Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />{textoSoloLectura(estado)}</p>
          )}
        </section>

        {/* Entrega es el único desplegable: método en el resumen, control y campos dentro. */}
        <div id="ped-vista-entrega" role="tabpanel" aria-labelledby="ped-tab-entrega" hidden={vista !== "entrega"}>
        {extras}
        <SeccionPlegable
          titulo="Entrega"
          icono={tipo === "domicilio" ? <Truck className="h-4 w-4" /> : <Store className="h-4 w-4" />}
          resumen={(
            <span className="inline-flex items-center gap-1">
              {!permisos.tipo && <Lock className="h-3 w-3" aria-hidden />}
              {tipo === "domicilio" ? "Entrega a domicilio" : "Retiro en tienda"}
            </span>
          )}
          defaultOpen
          clave={`pedido-dir-${id}`}
          avisoPlegada={avisoEntrega}
        >
          <div className="space-y-3 px-1 pb-2 pt-2">
            {permisos.tipo && (
              <ControlTipoEntrega valor={tipo} onCambio={(t) => void cambiarTipo(t)} deshabilitado={deshabilitado} />
            )}
            {lecturaDireccion ? (
              <>
                {detalle.order.deliveryType === "domicilio" && <p className="whitespace-pre-wrap text-sm text-text-2">{detalle.order.deliveryAddress || "Sin dirección"}</p>}
                <p className="whitespace-pre-wrap text-sm text-text-2">{detalle.order.note || "Sin notas"}</p>
              </>
            ) : (
              <>
                {tipo === "domicilio" && (
                  <Button type="button" variant="outline" className="h-9 px-3" onClick={() => window.dispatchEvent(new CustomEvent("ferrychat:pedir-datos"))}>
                    Pedir datos al cliente
                  </Button>
                )}
                {tipo === "domicilio" && extra && (
                  <DireccionesCliente contactId={detalle.order.contactId} direcciones={extra.addresses}
                    onGuardada={setExtra} onElegir={setDireccion} actual={direccion} />
                )}
                {tipo === "domicilio" && (
                  <label className="block text-xs font-semibold text-text-2">
                    Dirección de entrega
                    <Textarea id={`ped-dir-${id}`} rows={2} maxLength={1000} className="mt-1 text-sm" value={direccion} onChange={(e) => setDireccion(e.target.value)} />
                  </label>
                )}
                <label className="block text-xs font-semibold text-text-2">
                  Nota del pedido
                  <Textarea id={`ped-nota-${id}`} rows={2} maxLength={500} className="mt-1 text-sm" value={nota} onChange={(e) => setNota(e.target.value)} />
                </label>
                {tipo === "domicilio" && !direccion.trim() && (
                  <p className="text-xs text-warning-text">Escribe la dirección para entregar a domicilio.</p>
                )}
                {estado !== "borrador" && (
                  <p className="text-xs text-text-3">Se registra el cambio en la conversación.</p>
                )}
                {errorEdicion && <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] text-danger-text">{errorEdicion}</p>}
                <Button variant={esGuardarYPreparar(acciones.primaria, hayCambios, permisos.direccionNota) ? "outline" : "default"} className="h-11" disabled={!puedeGuardar || guardandoYPreparando} onClick={() => void guardarDireccionNota()}>
                  {ocupado && accionEnCurso === null ? "Guardando…" : "Guardar cambios"}
                </Button>
              </>
            )}
          </div>
        </SeccionPlegable>
        </div>

        <div hidden={vista !== "pedido"}>
        <SeccionPlegable
          secundaria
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
                <time dateTime={c.occurredAt} className="shrink-0 text-xs text-text-3">{fechaCortaRelativa(c.occurredAt, ahora)}</time>
              </li>
            ))}
          </ol>
        </SeccionPlegable>
        </div>
        <div id="ped-vista-cobro" role="tabpanel" aria-labelledby="ped-tab-cobro" hidden={vista !== "cobro"}>
          <dl aria-label="Detalle del total" className="mb-4 space-y-1 text-[13px]">
            <div className="flex justify-between"><dt className="text-text-2">Subtotal</dt><dd className="tabular-nums">{dinero(detalle.order.subtotalMinor ?? totales.totalMinor - detalle.order.taxMinor)}</dd></div>
            {(detalle.order.discountMinor ?? 0) > 0 && (
              <div className="flex justify-between text-success-text"><dt>Descuento {detalle.order.promoCode}</dt><dd className="tabular-nums">−{dinero(detalle.order.discountMinor ?? 0)}</dd></div>
            )}
            <div className="flex justify-between"><dt className="text-text-2">IVA</dt><dd className="tabular-nums">{dinero(detalle.order.taxMinor)}</dd></div>
            <div className="flex justify-between font-bold"><dt>Total</dt><dd className="tabular-nums">{dinero(totales.totalMinor)}</dd></div>
          </dl>
          <PanelCobro
            estadoPedido={estado}
            moneda={detalle.order.currency}
            cobro={cobro}
            abonos={detalle.payments ?? []}
            onAbonar={abonar}
            onAnular={anularAbono}
          />
          {debe && (
            <div className="mt-4">
              <RecordatorioCobro
                key={detalle.order.paymentReminderAt ?? "sin"}
                at={detalle.order.paymentReminderAt ?? null}
                nota={detalle.order.paymentReminderNote ?? null}
                onGuardar={guardarRecordatorio}
              />
            </div>
          )}
        </div>
      </div>

      <div
        role="region"
        aria-label="Total y acción del pedido"
        className="shrink-0 border-t bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-2px_12px_color-mix(in_srgb,var(--text)_8%,transparent)]"
      >
        {totales.faltaPrecio && <p className="mb-1 text-xs text-warning-text">Algún artículo no tiene precio: el total no está completo.</p>}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-text-3">{totales.estimado ? "Total estimado" : "Total"}</p>
            <p className="text-lg font-bold leading-tight tabular-nums">{dinero(totales.totalMinor)}</p>
            {debe
              ? <p className="text-[13px] font-bold tabular-nums text-danger-text">Saldo {dinero(cobro.saldoMinor)}</p>
              : <p className="truncate text-xs text-text-3">{metaDeLineas(detalle.lines)}</p>}
          </div>
          <div className="flex shrink-0 flex-col items-stretch gap-1.5">
            {esGuardarYPreparar(acciones.primaria, hayCambios, permisos.direccionNota) ? (
              <Button className="h-11 px-5" disabled={deshabilitado || !puedeGuardar || guardandoYPreparando} onClick={() => void guardarYPreparar()}>
                {guardandoYPreparando ? ETIQUETA_GUARDANDO_Y_PREPARANDO : ETIQUETA_GUARDAR_Y_PREPARAR}
              </Button>
            ) : (
              <Button className="h-11 px-5" disabled={deshabilitado} onClick={() => void ejecutar(acciones.primaria)}>
                {acciones.primaria === "reabrir" && <RotateCcw className="h-4 w-4" aria-hidden />}
                {etiquetaAccion(acciones.primaria, accionEnCurso === acciones.primaria)}
              </Button>
            )}
            {acciones.secundaria && (
              acciones.secundaria === "volver_borrador" ? (
                <Tooltip texto={DIALOGO_VOLVER_BORRADOR.pista}>
                  {(d) => (
                    <Button variant="ghost" className="h-11" aria-describedby={d} disabled={deshabilitado} onClick={() => void ejecutar("volver_borrador")}>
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

      {selector && (
        <CatalogoPedido items={catalogo} renglones={lineasActuales()} avisos={avisos}
          dinero={(c) => dinero(c) ?? ""} onActualizar={(a) => void actualizarAviso(a)}
          onCancelar={() => setSelector(false)} onConfirmar={confirmarCatalogo} />
      )}
      {pendiente === "cancelado" && (
        <ConfirmDialog titulo="¿Cancelar el pedido?" etiquetaConfirmar="Cancelar pedido" destructivo ocupado={ocupado} etiquetaOcupado={ETIQUETA_ACCION_EN_CURSO.cancelar}
          onCancelar={() => setPendiente(null)} onConfirmar={() => void confirmarPendiente()}>
          <p className="mb-2 font-mono font-semibold [overflow-wrap:anywhere]">{folio}</p>
          <p>Si el pedido ya estaba confirmado, el inventario se repone. Podrás deshacerlo unos segundos después o reabrirlo como borrador más tarde.</p>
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
        <AvisoDeshacer clave={quitado.clave} mensaje={`Quitado: ${quitado.nombre}`} ocupado={ocupado}
          onDeshacer={() => void deshacerQuitar()} onCerrar={() => setQuitado(null)} />
      )}
      {cancelado && (
        <AvisoDeshacer clave={cancelado} mensaje={`Pedido ${folio} cancelado.`} ocupado={ocupado}
          onDeshacer={() => void deshacerCancelacion()} onCerrar={() => setCancelado(null)} />
      )}
    </div>
  );
}
