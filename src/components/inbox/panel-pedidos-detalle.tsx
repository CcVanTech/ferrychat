"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Ban, History, Lock, MapPin, Package, Plus, RotateCcw, StickyNote, Store, Truck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import { totalDeLinea, totalesDePedido } from "@/lib/pedidos";
import { fechaCortaRelativa } from "@/lib/pedidos-fechas";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Stepper } from "@/components/ui/stepper";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import { PistaProgreso } from "@/components/ui/pista-progreso";
import { SeccionPlegable } from "@/components/ui/seccion-plegable";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { AvisoDeshacer } from "@/components/ui/aviso-deshacer";
import {
  ETIQUETA_ACCION_EN_CURSO, etiquetaAccion, TEXTO_SOLO_LECTURA, detalleDeRespuesta, folioPedido, accionesDeBarra, cambiosDelPedido, direccionValida, metaDeLineas,
  permisosDeEdicion, puedeCancelar, vistaDeArticulos, seccionDireccionAbierta, textoStockInsuficiente, tituloDireccion,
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
};
type LineDto = {
  id: string; inventoryItemId: string; sku: string; name: string; unit: string; quantity: number;
  unitPriceMinor: number; taxRateBps: number | null; lineSubtotalMinor: number; lineTaxMinor: number;
  /** Aditivos del servidor para la miniatura; ausentes en respuestas viejas. */
  imageUrl?: string | null; icon?: string | null; imageFit?: string | null; imageBg?: string | null;
};
type DetalleDto = { order: OrderDto; lines: LineDto[]; history: EventoEstado[]; changes?: EventoCambio[] };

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
  id, estadoLista, origen, onVolver, onCambio, onAviso, onRepetir, ocupadoGlobal, cargarCatalogo,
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
}) {
  const [detalle, setDetalle] = useState<DetalleDto | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [catalogo, setCatalogo] = useState<ArticuloCatalogo[]>([]);
  const [selector, setSelector] = useState(false);
  const [avisos, setAvisos] = useState<AvisoCambio[]>([]);
  const [pendiente, setPendiente] = useState<"cancelado" | "borrador" | null>(null);
  const [quitado, setQuitado] = useState<{ clave: string; nombre: string; lineas: { inventoryItemId: string; quantity: number }[] } | null>(null);
  const [cancelado, setCancelado] = useState<string | null>(null);
  const [tipoLocal, setTipoLocal] = useState<TipoEntrega | null>(null);
  const [direccion, setDireccion] = useState("");
  const [nota, setNota] = useState("");
  const encabezadoRef = useRef<HTMLHeadingElement>(null);
  const [accionEnCurso, setAccionEnCurso] = useState<AccionPedido | null>(null);
  /** Número de la última lectura aplicada: una respuesta vieja nunca pisa a una más nueva. */
  const secuencia = useRef({ pedida: 0, aplicada: 0 });

  /** Aplica un detalle (de una lectura o de la respuesta de una acción) salvo que ya haya uno más nuevo. */
  const aplicar = useCallback((nuevo: DetalleDto, numero: number) => {
    if (numero < secuencia.current.aplicada) return;
    secuencia.current.aplicada = numero;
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
  const aplicarRespuesta = useCallback(async (r: Response) => {
    const nuevo = detalleDeRespuesta<DetalleDto>(await r.json().catch(() => null));
    if (nuevo) aplicar(nuevo, ++secuencia.current.pedida);
    else await cargar();
    onCambio();
  }, [aplicar, cargar, onCambio]);

  // El panel monta este componente con `key={id}`: al cambiar el estado en la lista solo se relee.
  useEffect(() => { void cargar(); }, [cargar, estadoLista]);
  useEffect(() => { encabezadoRef.current?.focus(); }, [id]);
  useEffect(() => {
    if (!detalle) return;
    setDireccion(detalle.order.deliveryAddress ?? "");
    setNota(detalle.order.note ?? "");
    setTipoLocal(null);
  }, [detalle]);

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
      setAvisos(avisosDeCambio(loMostrado(), nuevos, (c) => formatMoneyCents(c, detalle?.order.currency ?? "MXN") ?? ""));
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
  const dinero = (c: number) => formatMoneyCents(c, detalle?.order.currency ?? "MXN");

  /** PATCH /api/orders/[id]; devuelve true si se aplicó. */
  async function editar(body: Record<string, unknown>): Promise<boolean> {
    setOcupado(true); setError("");
    const r = await fetch(`/api/orders/${encodeURIComponent(id)}`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }).catch(() => null);
    setOcupado(false);
    if (!r?.ok) {
      const { code } = await leerError(r);
      setError((code && MENSAJE_PATCH[code]) || "No se pudo guardar el cambio. Vuelve a intentar.");
      return false;
    }
    await aplicarRespuesta(r);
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

  async function guardarDireccionNota() {
    const body: Record<string, unknown> = {};
    if (tipoCambio) body.deliveryType = tipoLocal;
    if (direccionCambio) body.deliveryAddress = direccion.trim() || null;
    if (notaCambio) body.note = nota.trim() || null;
    await editar(body);
  }

  async function ejecutar(accion: AccionPedido) {
    if (accion === "repetir") { onRepetir(id); return; }
    if (accion === "reabrir") { setPendiente("borrador"); return; }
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

  async function confirmarPendiente() {
    if (!pendiente) return;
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

  const folio = folioPedido(id);

  // UNA fila: «← Pedidos», folio, chip y, a la derecha, «Cancelar pedido». En un
  // panel de ~340 px no cabe con texto: es un botón solo de icono con nombre
  // accesible y `title`.
  const cabecera = (
    <div className="flex items-center gap-1.5 border-b px-2 py-2">
      <button
        type="button"
        onClick={onVolver}
        aria-label={origen === "historial" ? "Volver al historial de pedidos" : "Volver a la lista de pedidos"}
        className={cn(AREA_44, "inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full px-1.5 text-[13px] font-semibold hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        {origen === "historial" ? "Historial" : "Pedidos"}
      </button>
      <h3 ref={encabezadoRef} tabIndex={-1} className="min-w-[9ch] truncate font-mono text-base font-semibold tracking-tight text-foreground focus:outline-none">{folio}</h3>
      {estado && <ChipEstadoPedido status={estado} />}
      {estado && puedeCancelar(estado) && (
        <button
          type="button"
          disabled={deshabilitado}
          onClick={() => setPendiente("cancelado")}
          aria-label="Cancelar pedido"
          title="Cancelar pedido"
          className={cn(AREA_44_CUADRADO, "ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-full text-danger-text hover:bg-danger-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50")}
        >
          <Ban className="h-4 w-4" aria-hidden />
        </button>
      )}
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

  const cambios = cambiosDelPedido(detalle.history, detalle.changes);
  const ultimo = cambios[0];
  const resumenDir = tipo === "domicilio" ? (detalle.order.deliveryAddress || "Sin dirección") : (detalle.order.note || "Sin notas");
  const lecturaDireccion = permisos.soloLectura;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Cabecera y pista quedan fijas arriba, el medio se desplaza y el pie
          (Total + acción) queda fijo abajo, como en la maqueta. */}
      <div className="shrink-0">
        {cabecera}
        {/* Un cancelado ya lo dice el chip de la cabecera: no se repite en el cuerpo. */}
        {estado !== "cancelado" && (
          <div className="border-b px-4 pb-6 pt-5">
            <PistaProgreso pasos={PASOS} actual={estado} etiqueta={`Progreso de ${folio}`} />
          </div>
        )}
      </div>
      {/* Maqueta: ≈24 px bajo la pista + ≈32 px antes de «Artículos» (≈60 visuales). */}
      <div className={cn("min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4", estado === "cancelado" ? "pt-4" : "pt-8")}>
        {error && <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint px-3 py-2 text-[13px] text-danger-text">{error}</p>}

        <section aria-labelledby="ped-art">
          <div className="flex items-center justify-between">
            <EncabezadoSeccion id="ped-art" icono={<Package className="h-4 w-4" />}>Artículos</EncabezadoSeccion>
            {!permisos.articulos && (
              <span className="inline-flex items-center gap-1 text-xs text-text-3"><Lock className="h-3 w-3" aria-hidden /> Solo lectura</span>
            )}
          </div>
          {vistaDeArticulos(estado) === "tabla" && (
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
                      <button
                        type="button"
                        aria-label={detalle.lines.length === 1 ? `Quitar ${l.name} (el pedido necesita al menos un artículo)` : `Quitar ${l.name}`}
                        disabled={deshabilitado || detalle.lines.length === 1}
                        onClick={() => void quitar(l)}
                        className={cn(AREA_44_CUADRADO, "grid h-9 w-9 place-items-center rounded-full border border-input text-text-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40")}
                      >
                        <X className="h-4 w-4" aria-hidden />
                      </button>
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
            <p className="mt-2 flex items-start gap-1.5 text-xs text-text-3"><Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />{TEXTO_SOLO_LECTURA}</p>
          )}
        </section>

        <section aria-labelledby="ped-entrega">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <EncabezadoSeccion id="ped-entrega" icono={tipo === "domicilio" ? <Truck className="h-4 w-4" /> : <Store className="h-4 w-4" />}>Entrega</EncabezadoSeccion>
            {permisos.tipo ? (
              <ControlTipoEntrega valor={tipo} onCambio={(t) => void cambiarTipo(t)} deshabilitado={deshabilitado} />
            ) : (
              <span className="inline-flex items-center gap-1 text-[13px] text-text-2"><Lock className="h-3 w-3" aria-hidden />{tipo === "domicilio" ? "Entrega a domicilio" : "Retiro en tienda"}</span>
            )}

          </div>
          <SeccionPlegable
          className="mt-1 pl-3"
          titulo={tituloDireccion(tipo)}
          icono={tipo === "domicilio" ? <MapPin className="h-4 w-4" /> : <StickyNote className="h-4 w-4" />}
          resumen={resumenDir}
          defaultOpen={seccionDireccionAbierta(estado)}
          clave={`pedido-dir-${id}`}
        >
          <div className="space-y-3 pb-2 pt-2">
            {lecturaDireccion ? (
              <>
                {detalle.order.deliveryType === "domicilio" && <p className="whitespace-pre-wrap text-sm text-text-2">{detalle.order.deliveryAddress || "Sin dirección"}</p>}
                <p className="whitespace-pre-wrap text-sm text-text-2">{detalle.order.note || "Sin notas"}</p>
              </>
            ) : (
              <>
                {tipo === "domicilio" && (
                  <label className="block text-xs font-semibold text-text-2">
                    Dirección de entrega
                    <Textarea id={`ped-dir-${id}`} rows={2} maxLength={1000} className="mt-1 text-sm" value={direccion} onChange={(e) => setDireccion(e.target.value)} />
                  </label>
                )}
                <label className="block text-xs font-semibold text-text-2">
                  Nota del pedido
                  <Textarea rows={2} maxLength={500} className="mt-1 text-sm" value={nota} onChange={(e) => setNota(e.target.value)} />
                </label>
                {tipo === "domicilio" && !direccion.trim() && (
                  <p className="text-xs text-warning-text">Escribe la dirección para entregar a domicilio.</p>
                )}
                {estado !== "borrador" && (
                  <p className="text-xs text-text-3">Se registra el cambio en la conversación.</p>
                )}
                <Button className="h-11" disabled={!puedeGuardar} onClick={() => void guardarDireccionNota()}>
                  {ocupado && accionEnCurso === null ? "Guardando…" : "Guardar cambios"}
                </Button>
              </>
            )}
          </div>
        </SeccionPlegable>
        </section>

        <SeccionPlegable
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
            <p className="truncate text-xs text-text-3">{metaDeLineas(detalle.lines)}</p>
          </div>
          <div className="flex shrink-0 flex-col items-stretch gap-1.5">
            <Button className="h-11 px-5" disabled={deshabilitado} onClick={() => void ejecutar(acciones.primaria)}>
              {acciones.primaria === "reabrir" && <RotateCcw className="h-4 w-4" aria-hidden />}
              {etiquetaAccion(acciones.primaria, accionEnCurso === acciones.primaria)}
            </Button>
            {acciones.secundaria && (
              <Button variant="ghost" className="h-11" disabled={deshabilitado} onClick={() => void ejecutar(acciones.secundaria!)}>
                {etiquetaAccion(acciones.secundaria, false)}
              </Button>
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
          <p>Si el pedido ya estaba confirmado, el inventario se repone. Podrás deshacerlo unos segundos después o reabrirlo como borrador más tarde.</p>
        </ConfirmDialog>
      )}
      {pendiente === "borrador" && (
        <ConfirmDialog titulo="¿Reabrir como borrador?" etiquetaConfirmar="Reabrir como borrador" ocupado={ocupado} etiquetaOcupado={ETIQUETA_ACCION_EN_CURSO.reabrir}
          onCancelar={() => setPendiente(null)} onConfirmar={() => void confirmarPendiente()}>
          <p>El pedido vuelve a borrador sin tocar el inventario. Al confirmarlo otra vez se descontará de nuevo, si hay existencias.</p>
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
