"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Package, Plus, Store, Truck } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip } from "@/components/ui/tooltip";
import { AvisoDeshacer } from "@/components/ui/aviso-deshacer";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { formatMoneyCents } from "@/lib/money";
import { direccionValida, metaDeLineas, type TipoEntrega } from "@/lib/pedidos-ui";
import {
  ajustarAlStock, avisosDeCambio, conCantidad, mostradoDesdeCatalogo, textoResumen, totalesDeBandeja,
  type ArticuloCatalogo, type AvisoCambio, type Mostrado, type Renglon,
} from "@/lib/pedidos-catalogo";
import { AREA_44, ControlTipoEntrega, EncabezadoSeccion, leerError, type ArticuloPedidoDto } from "./panel-pedidos-partes";
import { AvisosCatalogo, CatalogoPedido, EnlaceInventario } from "./catalogo-articulos";
import { ListaRenglones } from "./bandeja-pedido";
import { DireccionesCliente, leerExtra, type ExtraContacto } from "./direcciones-cliente";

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
  const [extra, setExtra] = useState<ExtraContacto | null>(null);
  useEffect(() => { void leerExtra(contactId).then(setExtra); }, [contactId]);
  const [nota, setNota] = useState("");
  const [catalogoAbierto, setCatalogoAbierto] = useState(false);
  const [quitado, setQuitado] = useState<{ clave: string; nombre: string; itemId: string; cantidad: number } | null>(null);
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

  function cambiar(itemId: string, n: number) {
    const previo = lineas.find((l) => l.inventoryItemId === itemId)?.quantity ?? 0;
    if (n <= 0 && previo > 0) {
      const nombre = inventario.find((a) => a.id === itemId)?.name ?? "artículo";
      setQuitado({ clave: `${itemId}:${Date.now()}`, nombre, itemId, cantidad: previo });
      setAvisos((prev) => prev.filter((a) => a.itemId !== itemId));
    }
    setLineas((prev) => conCantidad(prev, itemId, n));
  }

  function deshacer() {
    if (!quitado) return;
    const { itemId, cantidad } = quitado;
    setQuitado(null);
    setLineas((prev) => (prev.some((l) => l.inventoryItemId === itemId) ? prev : conCantidad(prev, itemId, cantidad)));
  }

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (lineas.length === 0) { setMensaje("Agrega al menos un artículo."); return; }
    if (!direccionValida(tipo, direccion)) { setMensaje("Escribe la dirección para entregar a domicilio."); return; }
    setGuardando(true); setMensaje("");
    const r = await fetch("/api/orders", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contactId, ...(conversationId ? { conversationId } : {}), deliveryType: tipo,
        deliveryAddress: tipo === "domicilio" ? direccion.trim() : undefined,
        note: nota.trim() || undefined, lines: lineas,
      }),
    }).catch(() => null);
    setGuardando(false);
    if (!r?.ok) {
      const { code } = await leerError(r);
      setMensaje(code === "sandbox_violation"
        ? "Las conversaciones de prueba no crean pedidos."
        : "No se pudo crear el borrador. Revisa el catálogo y vuelve a intentar.");
      return;
    }
    const data = await r.json() as { order: { id: string } };
    onCreado(data.order.id);
  }

  const totales = totalesDeBandeja(lineas, inventario);
  const resumen = textoResumen(totales, totales.sinPrecio && totales.totalMinor === 0 ? null : dinero(totales.totalMinor));
  const catalogoVacio = cargado && inventario.length === 0;

  return (
    <>
    <form onSubmit={crear} className="flex min-h-0 flex-1 flex-col">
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
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {mensaje && <p role="status" className="break-words text-xs text-text-2">{mensaje}</p>}
        <AvisosCatalogo avisos={avisos} onActualizar={actualizar} />

        <section aria-labelledby="nuevo-articulos" className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <EncabezadoSeccion id="nuevo-articulos" icono={<Package className="h-4 w-4" />}>Artículos</EncabezadoSeccion>
            {lineas.length > 0 && <span className="text-xs tabular-nums text-text-2">{resumen}</span>}
          </div>
          {lineas.length === 0 ? (
            <div className="rounded-2xl border border-dashed p-4 text-center text-sm text-text-2">
              {catalogoVacio ? (
                <>
                  <p>Agrega artículos desde Inventario.</p>
                  <EnlaceInventario texto="Ir a Inventario" />
                </>
              ) : <p>Aún no hay artículos en el pedido.</p>}
            </div>
          ) : (
            <ListaRenglones renglones={lineas} catalogo={inventario} dinero={dinero} onCantidad={cambiar}
              onQuitar={(id) => cambiar(id, 0)} className="rounded-2xl border bg-card px-3" />
          )}
          <Button type="button" variant="outline" className="h-11 w-full" disabled={catalogoVacio} onClick={() => void abrirCatalogo()}>
            <Plus className="h-4 w-4" aria-hidden /> {lineas.length === 0 ? "Buscar en catálogo" : "Agregar artículos"}
          </Button>
          {!catalogoVacio && <div className="text-center"><EnlaceInventario /></div>}
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <EncabezadoSeccion icono={tipo === "domicilio" ? <Truck className="h-4 w-4" /> : <Store className="h-4 w-4" />}>Entrega</EncabezadoSeccion>
          <ControlTipoEntrega valor={tipo} onCambio={setTipo} />
        </div>
        {tipo === "domicilio" && extra && (
          <DireccionesCliente contactId={contactId} direcciones={extra.addresses}
            onGuardada={setExtra} onElegir={setDireccion} actual={direccion} />
        )}
        {tipo === "domicilio" && (
          <label className="block text-xs font-semibold text-text-2">
            Dirección de entrega
            <Textarea rows={2} maxLength={1000} className="mt-1 text-sm" value={direccion} onChange={(e) => setDireccion(e.target.value)} />
          </label>
        )}
        <label className="block text-xs font-semibold text-text-2">
          Nota del pedido (opcional)
          <Textarea rows={2} maxLength={500} className="mt-1 text-sm" value={nota} onChange={(e) => setNota(e.target.value)} />
        </label>
      </div>
      <div
        role="region"
        aria-label="Total y acción del pedido"
        className="shrink-0 border-t bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-2px_12px_color-mix(in_srgb,var(--text)_8%,transparent)]"
      >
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
          onCancelar={() => setCatalogoAbierto(false)} onConfirmar={confirmarCatalogo} />
      )}
      {quitado && (
        <AvisoDeshacer clave={quitado.clave} mensaje={`Quitado: ${quitado.nombre}`} ocupado={false}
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
