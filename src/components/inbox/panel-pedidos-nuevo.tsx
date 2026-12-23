"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Store, Truck } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip } from "@/components/ui/tooltip";
import { AvisoDeshacer } from "@/components/ui/aviso-deshacer";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { formatMoneyCents } from "@/lib/money";
import { direccionValida, metaDeLineas, type TipoEntrega } from "@/lib/pedidos-ui";
import { nuevaDireccionValida, textoEfectivoDeDireccion, type NuevaDireccion } from "@/lib/pedidos-entrega";
import {
  ajustarAlStock, avisosDeCambio, conCantidad, mostradoDesdeCatalogo, topeDeStock, totalesDeBandeja,
  type ArticuloCatalogo, type AvisoCambio, type Mostrado, type Renglon,
} from "@/lib/pedidos-catalogo";
import { quitarSeleccionados, restaurarQuitados, textoQuitado, type RenglonQuitado } from "@/lib/pedidos-renglones";
import { AREA_44, ControlTipoEntrega, EncabezadoSeccion, leerError, type ArticuloPedidoDto } from "./panel-pedidos-partes";
import { cacheCatalogoPedidos } from "@/lib/cache-pedidos";
import { alEscape } from "@/components/lista/barra-de-lote";
import { useEscapeSinFoco } from "@/components/lista/use-escape-sin-foco";
import { CatalogoPedido, EnlaceInventario } from "./catalogo-articulos";
import { SelectorDireccionEntrega, SelectorFechaEntrega } from "./entrega-pedido";
import { useDireccionesContacto } from "./use-direcciones-contacto";
import { BarraSeleccion, FranjaAvisos, RenglonesPedido, useSeleccionRenglones, useVistaCajon, type FilaRenglon } from "./renglones-pedido";

/** Formulario «Nuevo pedido» (borrador). Los artículos se eligen en «Buscar en catálogo». */
export function PanelPedidosNuevo({
  contactId, conversationId, moneda, cargarCatalogo, onCreado, onCancelar,
}: {
  contactId: string;
  /** Solo en la Bandeja; sin ella el pedido no se liga a ningún chat. */
  conversationId?: string;
  /** Moneda de la organización: la misma con la que el servidor guarda el pedido. */
  moneda: string;
  cargarCatalogo: () => Promise<ArticuloPedidoDto[] | null>;
  onCreado: (id: string) => void;
  onCancelar: () => void;
}) {
  const [inventario, setInventario] = useState<ArticuloCatalogo[]>([]);
  const [cargado, setCargado] = useState(false);
  const [lineas, setLineas] = useState<Renglon[]>([]);
  const [mostrado, setMostrado] = useState<Map<string, Mostrado>>(new Map());
  const [avisos, setAvisos] = useState<AvisoCambio[]>([]);
  const [tipo, setTipo] = useState<TipoEntrega>("retiro");
  const [direccion, setDireccion] = useState("");
  /** 087 — Fecha de entrega (o de retiro), dirección guardada elegida y dirección nueva en línea. */
  const [fecha, setFecha] = useState<string | null>(null);
  const [direccionId, setDireccionId] = useState<string | null>(null);
  const [nueva, setNueva] = useState<NuevaDireccion | null>(null);
  const direcciones = useDireccionesContacto(contactId);
  const [nota, setNota] = useState("");
  const [catalogoAbierto, setCatalogoAbierto] = useState(false);
  const [quitado, setQuitado] = useState<{ clave: string; texto: string; registros: RenglonQuitado<Renglon>[] } | null>(null);
  const [vista, setVista] = useVistaCajon();
  const { sel, alternar, limpiar, cancelar } = useSeleccionRenglones(lineas.map((l) => l.inventoryItemId));
  const formulario = useRef<HTMLFormElement>(null);
  useEscapeSinFoco(sel.size > 0, limpiar, formulario);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");

  const [descartando, setDescartando] = useState(false);

  const dinero = (c: number) => formatMoneyCents(c, moneda) ?? "";

  /** Con renglones en el borrador, salir pide confirmar para no perder lo armado. */
  const salir = () => { if (lineas.length > 0) setDescartando(true); else onCancelar(); };

  useEffect(() => {
    let vivo = true;
    void cargarCatalogo().then((items) => {
      if (!vivo) return;
      setCargado(true);
      if (!items) { setMensaje("No se pudo cargar el catálogo. Revisa que tenga artículos."); return; }
      setInventario(items);
    });
    return () => { vivo = false; };
  }, [cargarCatalogo]);

  /** Recarga SIEMPRE al abrir el catálogo y avisa de lo que cambió en el borrador. */
  async function abrirCatalogo() {
    setMensaje("");
    const nuevos = await cargarCatalogo();
    if (!nuevos) { setMensaje("No se pudo actualizar el catálogo. Mostrando lo último que se cargó."); setCatalogoAbierto(true); return; }
    setAvisos(avisosDeCambio(mostrado, nuevos, dinero));
    setInventario(nuevos);
    setCatalogoAbierto(true);
  }

  /** «Actualizar inventario»: invalida la caché, relee el catálogo y deja que `avisos` diga qué cambió. Lanza si falla. */
  async function recargarInventario() {
    cacheCatalogoPedidos.invalidar();
    const nuevos = await cargarCatalogo();
    if (!nuevos) throw new Error("catalogo");
    setAvisos(avisosDeCambio(mostrado, nuevos, dinero));
    setInventario(nuevos);
  }

  function actualizar(aviso: AvisoCambio) {
    const hoy = mostradoDesdeCatalogo(lineas, inventario).get(aviso.itemId);
    if (hoy) setMostrado((prev) => new Map(prev).set(aviso.itemId, hoy));
    setLineas((prev) => ajustarAlStock(prev, inventario));
    setAvisos((prev) => prev.filter((a) => a.clave !== aviso.clave));
  }

  function confirmarCatalogo(nuevas: Renglon[]) {
    const lo_de_hoy = mostradoDesdeCatalogo(nuevas, inventario);
    setMostrado((prev) => {
      const m = new Map<string, Mostrado>();
      for (const r of nuevas) {
        const v = prev.get(r.inventoryItemId) ?? lo_de_hoy.get(r.inventoryItemId);
        if (v) m.set(r.inventoryItemId, v);
      }
      return m;
    });
    setAvisos((prev) => prev.filter((a) => nuevas.some((r) => r.inventoryItemId === a.itemId)));
    setLineas(nuevas);
    setCatalogoAbierto(false);
  }

  const cambiar = (itemId: string, n: number) => setLineas((prev) => conCantidad(prev, itemId, n));

  /** Quita todo lo seleccionado de una vez; «Deshacer» lo devuelve a su posición. */
  function quitarSeleccion() {
    const { restantes, quitados } = quitarSeleccionados(lineas, (l) => l.inventoryItemId, sel);
    if (quitados.length === 0) return;
    const nombres = quitados.map((q) => inventario.find((a) => a.id === q.item.inventoryItemId)?.name ?? "artículo");
    setQuitado({ clave: `${quitados.map((q) => q.item.inventoryItemId).join(",")}:${Date.now()}`, texto: textoQuitado(nombres), registros: quitados });
    setAvisos((prev) => prev.filter((a) => restantes.some((r) => r.inventoryItemId === a.itemId)));
    setLineas(restantes);
    limpiar();
  }

  function deshacer() {
    if (!quitado) return;
    const { registros } = quitado;
    setQuitado(null);
    setLineas((prev) => restaurarQuitados(prev, registros, (l) => l.inventoryItemId));
  }

  /** «Actualizar» del encabezado y del pie: aplica todos los avisos a la vez. */
  function actualizarTodos() {
    const hoy = mostradoDesdeCatalogo(lineas, inventario);
    setMostrado((prev) => {
      const m = new Map(prev);
      for (const a of avisos) { const v = hoy.get(a.itemId); if (v) m.set(a.itemId, v); }
      return m;
    });
    setLineas((prev) => ajustarAlStock(prev, inventario));
    setAvisos([]);
  }

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (lineas.length === 0) { setMensaje("Agrega al menos un artículo."); return; }
    if (tipo === "domicilio" && nueva && !nuevaDireccionValida(nueva)) { setMensaje("Escribe la calle y número de la dirección nueva."); return; }
    if (!direccionValida(tipo, textoEfectivoDeDireccion({ direccion, nueva }))) { setMensaje("Elige o escribe la dirección para entregar a domicilio."); return; }
    setGuardando(true); setMensaje("");
    // «Guardar para próximos pedidos»: la dirección se guarda primero; sin la casilla va solo al pedido.
    let idGuardada = tipo === "domicilio" && !nueva ? direccionId : null;
    let dirGuardada = false;
    if (tipo === "domicilio" && nueva?.guardar) {
      const guardada = await direcciones.crear(nueva);
      if (!guardada) { setGuardando(false); setMensaje("No se pudo guardar la dirección. Revisa los datos y vuelve a intentar."); return; }
      idGuardada = guardada.id;
      // Si el pedido falla después, un reintento no vuelve a guardar la misma dirección.
      setDireccion(textoEfectivoDeDireccion({ direccion, nueva })); setDireccionId(guardada.id); setNueva(null);
      dirGuardada = true;
    }
    const r = await fetch("/api/orders", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contactId, ...(conversationId ? { conversationId } : {}), deliveryType: tipo,
        // Con una dirección guardada el servidor copia su texto; si no, va el texto escrito.
        ...(idGuardada ? { deliveryAddressId: idGuardada }
          : tipo === "domicilio" ? { deliveryAddress: textoEfectivoDeDireccion({ direccion, nueva }) } : {}),
        ...(fecha ? { deliveryDate: fecha } : {}),
        note: nota.trim() || undefined, lines: lineas,
      }),
    }).catch(() => null);
    setGuardando(false);
    if (!r?.ok) {
      const { code } = await leerError(r);
      setMensaje((code === "sandbox_violation"
        ? "Las conversaciones de prueba no crean pedidos."
        : "No se pudo crear el borrador. Revisa el catálogo y vuelve a intentar.")
        + (dirGuardada ? " La dirección nueva sí quedó guardada en el cliente." : ""));
      return;
    }
    const data = await r.json() as { order: { id: string } };
    onCreado(data.order.id);
  }

  // H3: el precio que se ve (renglón y total) es el último aplicado; cambia solo con «Actualizar».
  const precioVisto = (a: ArticuloCatalogo) => { const m = mostrado.get(a.id); return m ? m.priceMinor ?? null : a.priceMinor ?? null; };
  const catalogoVisto = inventario.map((a) => ({ ...a, priceMinor: precioVisto(a) }));
  const totales = totalesDeBandeja(lineas, catalogoVisto);
  const filas: FilaRenglon[] = lineas.map((l) => {
    const a = inventario.find((x) => x.id === l.inventoryItemId);
    return {
      id: l.inventoryItemId, nombre: a?.name ?? "Artículo", sku: a?.sku ?? "", unidad: a?.unit ?? "",
      cantidad: l.quantity, max: a ? Math.max(topeDeStock(a.stock), 1) : undefined, stock: a?.stock, precioMinor: a ? precioVisto(a) : null,
      imagenUrl: a?.imageUrl, icono: a?.icon, imageFit: a?.imageFit, imageBg: a?.imageBg, iconoCategoria: a?.category?.icon ?? null, nombreCategoria: a?.category?.name ?? null,
      precioPendiente: avisos.some((v) => v.itemId === l.inventoryItemId && v.tipo === "precio"),
    };
  });
  const catalogoVacio = cargado && inventario.length === 0;

  return (
    <>
    <form ref={formulario} onSubmit={crear} className="flex min-h-0 flex-1 flex-col"
      // El primer Escape limpia la selección y no llega al cajón. `Immediate`: React escucha en `document`, igual que
      // el cajón, y `stopPropagation` no frena a un vecino del mismo nodo.
      onKeyDown={(ev) => {
        // Desde la barra, que desaparece, el foco pasa antes a la casilla.
        const salir = (ev.target as Element).closest("[data-barra-seleccion]") ? cancelar : limpiar;
        if (alEscape(ev, sel.size, salir)) ev.nativeEvent.stopImmediatePropagation();
      }}>
      <div className="flex shrink-0 items-center gap-1 border-b px-2 py-2">
        <Tooltip texto="Volver a la lista de pedidos" alinear="inicio">
          {(d) => (
            <button type="button" onClick={salir} aria-label="Volver a la lista de pedidos" aria-describedby={d}
              className={cn(AREA_44, "grid h-9 w-9 place-items-center rounded-full hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
              <ArrowLeft className="h-4 w-4" aria-hidden />
            </button>
          )}
        </Tooltip>
        <h3 className="text-sm font-bold tracking-tight">Nuevo pedido</h3>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-4">
        {mensaje && <p role="status" className="break-words text-xs text-text-2">{mensaje}</p>}
        <RenglonesPedido
          idTitulo="nuevo-articulos" className="pt-2" filas={filas} dinero={dinero} vista={vista} onVista={setVista}
          seleccion={sel} onAlternar={alternar} onCantidad={cambiar} deshabilitado={guardando}
          avisos={avisos} onActualizarTodo={actualizarTodos}
          onAgregar={() => void abrirCatalogo()} agregarDeshabilitado={catalogoVacio || guardando}
          onRecargar={recargarInventario}
          vacio={(
            <div className="rounded-2xl border border-dashed p-4 text-center text-sm text-text-2">
              {catalogoVacio ? (
                <>
                  <p>Agrega artículos desde Inventario.</p>
                  <EnlaceInventario texto="Ir a Inventario" />
                </>
              ) : <p>Aún no hay artículos en el pedido.</p>}
            </div>
          )}
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <EncabezadoSeccion icono={tipo === "domicilio" ? <Truck className="h-4 w-4" /> : <Store className="h-4 w-4" />}>Entrega</EncabezadoSeccion>
          <ControlTipoEntrega valor={tipo} onCambio={setTipo} />
        </div>
        <SelectorFechaEntrega fecha={fecha} onCambio={setFecha} deshabilitado={guardando}
          rotulo={tipo === "domicilio" ? "Fecha de entrega" : "Fecha de retiro"} />
        {tipo === "domicilio" && (
          <SelectorDireccionEntrega id="nuevo-entrega" direcciones={direcciones.lista} direccion={direccion} direccionId={direccionId}
            nueva={nueva} deshabilitado={guardando} onNueva={setNueva}
            onElegir={(texto, id) => { setDireccion(texto); setDireccionId(id); }} />
        )}
        <label className="block text-xs font-semibold text-text-2">
          Nota del pedido (opcional)
          <Textarea rows={2} maxLength={500} className="mt-1 text-sm" value={nota} onChange={(e) => setNota(e.target.value)} />
        </label>
      </div>
      <BarraSeleccion cantidad={sel.size} onQuitar={quitarSeleccion} onCancelar={cancelar} deshabilitado={guardando} />
      <div
        role="region"
        aria-label="Total y acción del pedido"
        className="shrink-0 border-t bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-2px_12px_color-mix(in_srgb,var(--text)_8%,transparent)]"
      >
        <FranjaAvisos avisos={avisos} onActualizar={actualizarTodos} deshabilitado={guardando} />
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-text-3">{totales.sinPrecio ? "Total estimado" : "Total"}</p>
            <p className="text-lg font-bold leading-tight tabular-nums">{dinero(totales.totalMinor)}</p>
            <p className="truncate text-xs text-text-3">{lineas.length === 0 ? "Sin artículos" : metaDeLineas(lineas)}</p>
          </div>
          <Button type="submit" className="h-11 shrink-0 px-5" disabled={guardando || lineas.length === 0}>{guardando ? "Creando…" : "Crear borrador"}</Button>
        </div>
      </div>
      {catalogoAbierto && (
        <CatalogoPedido items={inventario} renglones={lineas} dinero={dinero} avisos={avisos} onActualizar={actualizar}
          onCancelar={() => setCatalogoAbierto(false)} onConfirmar={confirmarCatalogo} onRecargar={recargarInventario} />
      )}
      {quitado && (
        <AvisoDeshacer clave={quitado.clave} mensaje={quitado.texto} ocupado={false}
          onDeshacer={deshacer} onCerrar={() => setQuitado(null)} />
      )}
    </form>
      {/* Fuera del <form>: los botones del diálogo no deben enviarlo. */}
      {descartando && (
        <ConfirmDialog titulo="¿Descartar el borrador?" etiquetaConfirmar="Descartar borrador" destructivo
          onCancelar={() => setDescartando(false)} onConfirmar={onCancelar}>
          <p>Los artículos que agregaste no se guardarán. Todavía no se creó ningún pedido.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
