"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowDownUp, Download, Package, Pencil, PanelLeftClose, PanelLeftOpen, Plus, Search, SlidersHorizontal, Upload } from "lucide-react";
import {
  MODOS_AJUSTE, MOTIVOS_AJUSTE, calcularAjuste, motivoParaEnviar, motivoPorDefecto,
  textoBoton, textoVistaPrevia, type ModoAjuste,
} from "@/lib/ajuste-inventario";
import { Button } from "@/components/ui/button";
import { StatusChip, type TonoStatus } from "@/components/ui/status-chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import { ETIQUETA_ESTADO_DE_STOCK, estadoDeStock, type EstadoDeStock } from "@/lib/inventario";
import { fechaCortaConAnio, fechaYHoraDePedido, horaDePedido } from "@/lib/pedidos-fechas";
import { compararInstante, compararNumero, compararTexto } from "@/lib/orden-listado";
import { BarraListado } from "@/components/lista/barra-listado";
import { CajonDetalle, useDetalleHash } from "@/components/lista/cajon-detalle";
import { VistaConmutable, type ColumnaVista } from "@/components/lista/vista-conmutable";
import { EnlaceDescarga, ImportarInventarioDialog } from "@/components/inventory/importar-inventario-dialog";
import { CrearArticuloDialog } from "@/components/inventory/crear-articulo-dialog";
import { DatosArticulo } from "@/components/inventory/editar-articulo-inline";
import { BarraSeleccion } from "@/components/inventory/barra-seleccion";
import { ConfirmarEliminarDialog, type ArticuloAEliminar } from "@/components/inventory/confirmar-eliminar-dialog";
import { MenuFila } from "@/components/inventory/menu-fila";
import { MenuTabla } from "@/components/inventory/menu-tabla";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import { BotonAgregarFoto, FotoArticulo } from "@/components/inventory/foto-articulo";
import { BarraChips, HojaFiltros, PanelFiltros } from "@/components/inventory/panel-filtros";
import {
  FILTROS_INICIALES, PARAMETRO_CATEGORIA, aplicarFiltros, cantidadFiltrosActivos, chipsActivos, contarFacetas,
  depurarCategorias, guardarPanelVisible, hayFiltros as hayFiltrosActivos, leerCategoriasDeUrl, leerPanelVisible,
  limpiarTodo, quitarChip, valorUrlDeCategorias,
  type FiltrosInventario,
} from "@/lib/inventario-filtros";
import { Categorias, type EstadoCategorias } from "@/components/inventory/categorias";
import { cargarCategoriasApi } from "@/components/inventory/acciones-categoria";
import { MosaicoCategoria } from "@/components/inventory/selector-icono";
import { nombreDeCategoria, type CategoriaDto } from "@/lib/inventario-categorias-ui";
import {
  OPCIONES_ORDEN, ORDEN_POR_DEFECTO, esOrdenInventario, guardarOrden, leerOrden, ordenarArticulos,
  type OrdenInventario,
} from "@/lib/inventario-orden";
import { fijarActivo, fijarActivoDetallado } from "@/components/inventory/acciones-articulo";
import { MENSAJE_SOLO_ADMIN_ACTIVO } from "@/server/orders/permisos";
import { MovimientosGlobal, TrazabilidadArticulo } from "@/components/inventory/movimientos";
import type { FiltroFecha } from "@/lib/filtro-fechas";
import { guardarFiltroFecha, leerFiltroFecha, type VistaPedidos } from "@/lib/pedidos-vista";
import {
  alternarColumna, guardarColumnas, leerColumnas, COLUMNAS_INVENTARIO_POR_DEFECTO,
  type ColumnaInventarioId,
} from "@/lib/inventario-columnas";
import { nombreArchivoConFecha } from "@/lib/inventario-csv";
import { csvDeSeleccion, resumenDesactivacion } from "@/lib/inventario-seleccion";

type Articulo = {
  id: string; sku: string; name: string; unit: string; priceMinor: number;
  taxRateBps: number | null; stock: number; minimumStock: number; active: boolean;
  updatedAt: string;
  /** 081 — categoría, vista previa y foto (la foto llega en la fase F3). */
  categoryId?: string | null;
  category?: { id: string; name: string; icon: string | null; active: boolean } | null;
  imageAssetId?: string | null;
  imageUrl?: string | null;
};

const ETIQUETA_ESTADO: Record<EstadoDeStock, string> = {
  normal: "Disponible",
  bajo: ETIQUETA_ESTADO_DE_STOCK.bajo ?? "Stock bajo",
  agotado: ETIQUETA_ESTADO_DE_STOCK.agotado ?? "Agotado",
};
/** Del más urgente al más holgado: ordenar por estado agrupa lo que pide atención. */
const RANGO_ESTADO: Record<EstadoDeStock, number> = { agotado: 0, bajo: 1, normal: 2 };

/** «Disponible» va en azul info; bajo en ámbar y agotado en rojo. */
const TONO_STOCK: Record<EstadoDeStock, TonoStatus> = {
  normal: "info",
  bajo: "warning",
  agotado: "danger",
};

function BadgeStock({ estado }: { estado: EstadoDeStock }) {
  return <StatusChip tono={TONO_STOCK[estado]}>{ETIQUETA_ESTADO[estado]}</StatusChip>;
}

type Pestana = "articulos" | "movimientos" | "categorias";

export function InventoryClient({ currency, puedeAdministrar }: { currency: string; puedeAdministrar: boolean }) {
  const [items, setItems] = useState<Articulo[]>([]);
  const [cargado, setCargado] = useState(false);
  // 081 — las categorías se cargan una vez por pantalla y las comparten pestaña, selectores y filtro.
  const [categorias, setCategorias] = useState<CategoriaDto[]>([]);
  const [sinCategoria, setSinCategoria] = useState(0);
  const [estadoCategorias, setEstadoCategorias] = useState<EstadoCategorias>("cargando");
  const [urlLista, setUrlLista] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const [pestana, setPestana] = useState<Pestana>("articulos");
  // El enlace de Exportar de Movimientos depende de sus filtros; lo reporta su pestaña.
  const [hrefExportMovimientos, setHrefExportMovimientos] = useState("/api/inventory/movements/export.csv");
  const [creating, setCreating] = useState(false);
  const [importando, setImportando] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [filtros, setFiltros] = useState<FiltrosInventario>(FILTROS_INICIALES);
  const [orden, setOrden] = useState<OrdenInventario>(ORDEN_POR_DEFECTO);
  const [panelVisible, setPanelVisible] = useState(true);
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const [modo, setModo] = useState<ModoAjuste>("agregar");
  const [cantidad, setCantidad] = useState("");
  const [motivo, setMotivo] = useState(motivoPorDefecto("agregar"));
  const [nota, setNota] = useState("");
  const [mensajeAjuste, setMensajeAjuste] = useState("");
  const [tocado, setTocado] = useState(false);
  const cantidadRef = useRef<HTMLInputElement>(null);
  const [columnasVis, setColumnasVis] = useState<ColumnaInventarioId[]>([...COLUMNAS_INVENTARIO_POR_DEFECTO]);
  const [vista, setVista] = useState<VistaPedidos>("lista");
  const [seleccionMultiple, setSeleccionMultiple] = useState(false);
  const [seleccion, setSeleccion] = useState<ReadonlySet<string>>(new Set());
  const [loteOcupado, setLoteOcupado] = useState(false);
  const [eliminando, setEliminando] = useState<ArticuloAEliminar[] | null>(null);
  const [editando, setEditando] = useState(false);
  // Lo que pidió el «⋯» de una fila para el cajón: editar o ajustar existencia.
  const [intencion, setIntencion] = useState<{ id: string; tipo: "editar" | "ajustar" } | null>(null);
  const { id: selectedId, abrir, cerrar, retorno } = useDetalleHash("articulo");

  function reiniciarAjuste(siguiente: ModoAjuste = "agregar") {
    setModo(siguiente);
    setCantidad("");
    setMotivo(motivoPorDefecto(siguiente));
    setNota("");
    setTocado(false);
  }
  function elegirModo(siguiente: ModoAjuste) {
    setModo(siguiente);
    setMotivo(motivoPorDefecto(siguiente));
    setMensajeAjuste("");
  }

  // Si falla, el resto de Inventario sigue sin la sección (y se conservan las ya cargadas).
  const cargarCategorias = useCallback(async () => {
    const datos = await cargarCategoriasApi();
    if (!datos) {
      setEstadoCategorias((actual) => (actual === "ok" ? "ok" : "error"));
      return;
    }
    setCategorias(datos.categories);
    setSinCategoria(datos.uncategorized);
    setEstadoCategorias("ok");
  }, []);

  const load = useCallback(async () => {
    const response = await fetch("/api/inventory").catch(() => null);
    if (!response?.ok) {
      setFeedback("No se pudo cargar el inventario.");
      return;
    }
    const data = await response.json() as { items: Articulo[] };
    setItems(data.items);
    setCargado(true);
    void cargarCategorias();
  }, [cargarCategorias]);

  useEffect(() => { void load(); }, [load]);
  // El filtro de fecha se recuerda por pantalla; llega tras montar.
  useEffect(() => { setFiltros((f) => ({ ...f, fecha: leerFiltroFecha("inventario") })); }, []);
  // El orden y el panel también son preferencias del navegador.
  useEffect(() => { setOrden(leerOrden()); setPanelVisible(leerPanelVisible()); }, []);
  useEffect(() => { reiniciarAjuste(); setMensajeAjuste(""); setEditando(false); }, [selectedId]);
  // Las columnas elegidas son del navegador: llegan tras montar.
  useEffect(() => { setColumnasVis(leerColumnas()); }, []);
  // La pestaña vive en la URL (`?vista=movimientos|categorias`) y se lee tras montar;
  // lo mismo el filtro de categoría (`?categoria=id,id,sin`).
  useEffect(() => {
    const params = new URL(window.location.href).searchParams;
    const vista = params.get("vista");
    setPestana(vista === "movimientos" || vista === "categorias" ? vista : "articulos");
    const delUrl = leerCategoriasDeUrl(params.get(PARAMETRO_CATEGORIA));
    if (delUrl.categorias.length > 0 || delUrl.sinCategoria) setFiltros((f) => ({ ...f, ...delUrl }));
  }, []);
  function elegirPestana(siguiente: Pestana) {
    setPestana(siguiente);
    const url = new URL(window.location.href);
    if (siguiente === "articulos") url.searchParams.delete("vista");
    else url.searchParams.set("vista", siguiente);
    window.history.replaceState(null, "", url);
  }

  // Un id que ya no existe (o que no se puede comprobar) sale del filtro; con eso la URL queda limpia.
  useEffect(() => {
    if (estadoCategorias === "cargando") return;
    const conocidos = new Set(estadoCategorias === "ok" ? categorias.map((c) => c.id) : []);
    setFiltros((f) => depurarCategorias(f, conocidos));
    setUrlLista(true);
  }, [estadoCategorias, categorias]);
  useEffect(() => {
    if (!urlLista) return;
    const url = new URL(window.location.href);
    const valor = valorUrlDeCategorias(filtros);
    if (valor === url.searchParams.get(PARAMETRO_CATEGORIA)) return;
    if (valor) url.searchParams.set(PARAMETRO_CATEGORIA, valor);
    else url.searchParams.delete(PARAMETRO_CATEGORIA);
    window.history.replaceState(null, "", url);
  }, [urlLista, filtros]);

  function altaGuardada(aviso?: string) {
    setCreating(false);
    setFeedback(aviso ?? "Artículo agregado al catálogo.");
    void load();
  }

  function precioGuardado() {
    setEditando(false);
    setFeedback("Precio, IVA y mínimo actualizados.");
    void load();
  }

  /** Abre el cajón del artículo; el foco vuelve al botón de su fila al cerrar. */
  function abrirArticulo(id: string, intento: "editar" | "ajustar" | null) {
    const disparador = document.querySelector<HTMLElement>(`[data-detalle-id="${CSS.escape(id)}"]`);
    abrir(id, disparador);
    if (intento) setIntencion({ id, tipo: intento });
  }

  async function alternarActivo(item: Articulo) {
    const activar = !item.active;
    const r = await fijarActivoDetallado(item.id, activar);
    setFeedback(r.ok
      ? (activar ? "Artículo reactivado." : "Artículo desactivado.")
      : r.prohibido ? MENSAJE_SOLO_ADMIN_ACTIVO : "No se pudo actualizar el artículo. Intenta de nuevo.");
    if (r.ok) void load();
  }

  function eliminacionTerminada(mensaje: string) {
    const ids = new Set((eliminando ?? []).map((a) => a.id));
    setEliminando(null);
    if (selectedId && ids.has(selectedId)) cerrar();
    setSeleccion(new Set());
    setFeedback(mensaje);
    void load();
  }

  async function desactivarSeleccion() {
    setLoteOcupado(true);
    const resultados = await Promise.allSettled([...seleccion].map((id) => fijarActivo(id, false)));
    setLoteOcupado(false);
    setFeedback(`${resumenDesactivacion(resultados.map((r) => r.status === "fulfilled" && r.value))}`);
    setSeleccion(new Set());
    void load();
  }

  function exportarSeleccion() {
    const csv = csvDeSeleccion(items, seleccion);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = nombreArchivoConFecha("inventario-seleccion");
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    URL.revokeObjectURL(url);
  }

  function alternarSeleccion(id: string) {
    setSeleccion((prev) => {
      const siguiente = new Set(prev);
      if (!siguiente.delete(id)) siguiente.add(id);
      return siguiente;
    });
  }

  function seleccionarVarios(ids: string[], marcar: boolean) {
    setSeleccion((prev) => {
      const siguiente = new Set(prev);
      for (const id of ids) { if (marcar) siguiente.add(id); else siguiente.delete(id); }
      return siguiente;
    });
  }

  function alternarColumnaVisible(id: ColumnaInventarioId) {
    const siguiente = alternarColumna(columnasVis, id);
    setColumnasVis(siguiente);
    guardarColumnas(siguiente);
  }

  async function adjust(item: Articulo) {
    setTocado(true);
    const calculo = calcularAjuste(modo, cantidad, item.stock);
    if (!calculo.ok) {
      cantidadRef.current?.focus();
      return;
    }
    setSaving(true);
    setFeedback("");
    setMensajeAjuste("Guardando ajuste…");
    const response = await fetch(`/api/inventory/${item.id}/adjust`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        delta: calculo.delta, reason: motivoParaEnviar(motivo, nota), idempotencyKey: crypto.randomUUID(),
      }),
    }).catch(() => null);
    setSaving(false);
    if (!response?.ok) {
      setMensajeAjuste(response?.status === 409
        ? "El ajuste dejaría la existencia debajo de cero. Actualiza e intenta de nuevo."
        : "No se pudo aplicar el ajuste. Intenta de nuevo.");
      cantidadRef.current?.focus();
      return;
    }
    reiniciarAjuste(modo);
    setMensajeAjuste(`Ajuste registrado: existencia ${item.stock} → ${calculo.despues}.`);
    cantidadRef.current?.focus();
    // La fila y la trazabilidad se actualizan con el cajón abierto.
    await load();
    setRecarga((n) => n + 1);
  }

  function cambiarFecha(siguiente: FiltroFecha) {
    setFiltros((f) => ({ ...f, fecha: siguiente }));
    guardarFiltroFecha(siguiente, "inventario");
  }

  function limpiarFiltros() {
    setFiltros(limpiarTodo());
    guardarFiltroFecha(FILTROS_INICIALES.fecha, "inventario");
  }

  function quitarFiltro(id: string) {
    const siguiente = quitarChip(filtros, id);
    setFiltros(siguiente);
    if (id === "fecha") guardarFiltroFecha(siguiente.fecha, "inventario");
  }

  function cambiarOrden(siguiente: string) {
    if (!esOrdenInventario(siguiente)) return;
    setOrden(siguiente);
    guardarOrden(siguiente);
  }

  function alternarPanel() {
    setPanelVisible((v) => { guardarPanelVisible(!v); return !v; });
  }

  // Lo filtrado ya viene en el orden elegido: Lista y Tarjetas no se agrupan por día
  // y la Tabla parte de él hasta que se ordene por una columna.
  const visibles = useMemo(
    () => ordenarArticulos(aplicarFiltros(items, filtros, { ahora: new Date() }), orden),
    [items, filtros, orden]
  );
  const conteos = useMemo(() => contarFacetas(items, filtros, new Date()), [items, filtros]);
  const formatearPrecio = (c: number) => formatMoneyCents(c, currency) ?? "";
  const chips = chipsActivos(filtros, formatearPrecio, (id) => nombreDeCategoria(categorias, id) ?? id);
  // Con la carga fallida no hay sección «Categoría» en el panel.
  const categoriasFiltro = estadoCategorias === "ok" ? categorias : null;
  const categoriasSelector = estadoCategorias === "ok" ? categorias : null;
  const nFiltros = cantidadFiltrosActivos(filtros);
  const hayFiltros = hayFiltrosActivos(filtros);
  const seleccionado = items.find((i) => i.id === selectedId) ?? null;
  const ahora = new Date();

  // Cambiar de pestaña, filtro, búsqueda, fecha o vista descarta la selección.
  useEffect(() => { setSeleccion(new Set()); }, [pestana, filtros, vista]);
  // Lo que ya no existe (eliminado, otra carga) no cuenta como seleccionado.
  useEffect(() => {
    setSeleccion((prev) => {
      if (prev.size === 0) return prev;
      const vivos = new Set(items.filter((i) => prev.has(i.id)).map((i) => i.id));
      return vivos.size === prev.size ? prev : vivos;
    });
  }, [items]);

  // Lo que pidió el «⋯» de la fila una vez abierto el cajón.
  useEffect(() => {
    if (!intencion || intencion.id !== selectedId || !seleccionado) return;
    setIntencion(null);
    if (intencion.tipo === "editar") { setEditando(true); return; }
    requestAnimationFrame(() => {
      document.getElementById("ajustar-existencia")?.scrollIntoView({ block: "start", behavior: "smooth" });
      cantidadRef.current?.focus({ preventScroll: true });
    });
  }, [intencion, selectedId, seleccionado]);

  const todasLasColumnas: ColumnaVista<Articulo>[] = [
    // El SKU no se parte en guiones (CAB-12-100 entero): la columna toma el ancho del código.
    { id: "vista", titulo: "Vista previa", celda: (i) => <MiniaturaArticulo nombre={i.name} imagenUrl={i.imageUrl} icono={i.category?.icon} tamano="xs" className={cn(!i.active && "opacity-60")} /> },
    { id: "sku", titulo: "SKU", orden: (a, b) => compararTexto(a.sku, b.sku), celda: (i) => <span className="whitespace-nowrap font-mono text-xs">{i.sku}</span> },
    { id: "producto", titulo: "Producto", orden: (a, b) => compararTexto(a.name, b.name), celda: (i) => <span className="text-foreground">{i.name}</span> },
    {
      id: "categoria", titulo: "Categoría", orden: (a, b) => compararTexto(a.category?.name ?? "", b.category?.name ?? ""),
      celda: (i) => i.category ? (
        <span className="flex items-center gap-2 whitespace-nowrap text-text-2">
          <MosaicoCategoria icono={i.category.icon} nombre={i.category.name} className="h-6 w-6" tamanoIcono="h-3.5 w-3.5" />
          {i.category.name}{!i.category.active && <span className="text-text-3">(inactiva)</span>}
        </span>
      ) : <span className="text-text-3">—</span>,
    },
    { id: "existencia", titulo: "Existencia", alinear: "derecha", orden: (a, b) => compararNumero(a.stock, b.stock), celda: (i) => <span>{i.stock}</span> },
    { id: "minimo", titulo: "Mínimo", alinear: "derecha", orden: (a, b) => compararNumero(a.minimumStock, b.minimumStock), celda: (i) => <span className="text-text-2">{i.minimumStock}</span> },
    { id: "estado", titulo: "Estado", orden: (a, b) => compararNumero(RANGO_ESTADO[estadoDeStock(a)], RANGO_ESTADO[estadoDeStock(b)]), celda: (i) => <BadgeStock estado={estadoDeStock(i)} /> },
    { id: "precio", titulo: "Precio", alinear: "derecha", orden: (a, b) => compararNumero(a.priceMinor, b.priceMinor), celda: (i) => <span>{formatMoneyCents(i.priceMinor, currency)}</span> },
    { id: "iva", titulo: "IVA", alinear: "derecha", orden: (a, b) => compararNumero(a.taxRateBps ?? -1, b.taxRateBps ?? -1), celda: (i) => <span className="text-text-2">{i.taxRateBps === null ? "—" : `${i.taxRateBps / 100} %`}</span> },
    {
      id: "actualizado", titulo: "Actualizado", orden: (a, b) => compararInstante(a.updatedAt, b.updatedAt),
      celda: (i) => (
        <time dateTime={i.updatedAt} className="whitespace-nowrap text-text-2">
          <span className="block">{fechaCortaConAnio(i.updatedAt)}</span>
          <span className="block text-[12px] text-text-3 tabular-nums">{horaDePedido(i.updatedAt)}</span>
        </time>
      ),
    },
  ];

  const columnas = todasLasColumnas.filter((c) => (columnasVis as readonly string[]).includes(c.id));
  // El botón que abre el detalle va en el SKU; sin él, en la primera columna visible.
  // La vista previa nunca es el botón: sin SKU, la primera columna con texto.
  const idColumna = columnas.some((c) => c.id === "sku") ? "sku" : (columnas.find((c) => c.id !== "vista") ?? columnas[0])?.id;
  // La selección múltiple vale en Tabla y Tarjetas; en Lista no hay dónde poner la casilla.
  const permiteSeleccion = vista !== "lista";
  // Sin administrador no hay modo de selección (todas sus acciones, salvo exportar, son de administrador); si el rol cambia, el modo se apaga solo.
  const conSeleccion = puedeAdministrar && seleccionMultiple && permiteSeleccion;
  // El engranaje va en el encabezado de la columna «⋯» (Tabla) o junto al conmutador (Lista y Tarjetas): uno solo visible.
  const menuTabla = (
    <MenuTabla
      esTabla={vista === "tabla"}
      permiteSeleccion={permiteSeleccion}
      puedeAdministrar={puedeAdministrar}
      columnas={columnasVis}
      onColumna={alternarColumnaVisible}
      seleccionMultiple={seleccionMultiple}
      onSeleccionMultiple={(activa) => { setSeleccionMultiple(activa); setSeleccion(new Set()); }}
      onRecargar={() => { void load(); }}
    />
  );

  const vacio = items.length === 0 ? (
    <EmptyState icon={Package} title={cargado ? "Todavía no hay artículos" : "Cargando inventario…"}
      description={cargado ? "Agrega el catálogo del negocio para preparar pedidos." : undefined}
      action={cargado ? <Button size="sm" onClick={() => setCreating(true)}><Plus className="mr-1.5 h-4 w-4" /> Agregar artículo</Button> : undefined} />
  ) : (
    <EmptyState icon={Search} title="Sin resultados"
      description="Ningún artículo coincide con la búsqueda ni con los filtros."
      action={<Button size="sm" variant="outline" onClick={limpiarFiltros}>Limpiar filtros</Button>} />
  );

  const estadoSel = seleccionado ? estadoDeStock(seleccionado) : null;

  return (
    <div className={cn("flex h-full min-h-0 flex-col transition-[padding]", selectedId && pestana === "articulos" && "lg:pr-[444px]")}>
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b p-4">
        <div>
          <p className="kicker">Trabajo</p>
          <h1 className="mt-1 text-xl font-semibold text-foreground">Inventario</h1>
          <p className="mt-0.5 text-[13px] text-text-3">
            {pestana === "articulos"
              ? "Catálogo, existencias y precios de tu negocio."
              : pestana === "categorias"
                ? "Ordena tu catálogo en categorías para filtrarlo más rápido."
                : "Cada entrada, salida y ajuste de existencias, con su saldo resultante."}
          </p>
        </div>
        {/* Exportar está en ambas pestañas; Importar y Agregar solo aplican al catálogo. */}
        <div className="flex flex-wrap items-center gap-2">
          {pestana === "articulos" && puedeAdministrar && (
            <Button size="sm" variant="outline" onClick={() => setImportando(true)}>
              <Upload className="mr-1.5 h-4 w-4" /> Importar
            </Button>
          )}
          {pestana !== "categorias" && (
            <EnlaceDescarga href={pestana === "articulos" ? "/api/inventory/export.csv" : hrefExportMovimientos}>
              <Download className="mr-1.5 h-4 w-4" /> Exportar
            </EnlaceDescarga>
          )}
          {pestana === "articulos" && (
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Agregar artículo
            </Button>
          )}
        </div>
      </header>
      {importando && puedeAdministrar && (
        <ImportarInventarioDialog currency={currency} onClose={() => setImportando(false)}
          onImported={() => { setFeedback("Catálogo importado."); void load(); }} />
      )}
      {feedback && <p role="status" className="shrink-0 border-b px-4 py-2 text-sm text-text-2">{feedback}</p>}
      <div role="tablist" aria-label="Secciones de inventario" className="flex shrink-0 gap-1 border-b px-4 pt-2 sm:px-6">
        {([["articulos", "Artículos"], ["categorias", "Categorías"], ["movimientos", "Movimientos"]] as const).map(([id, etiqueta]) => (
          <button key={id} type="button" role="tab" aria-selected={pestana === id}
            onClick={() => elegirPestana(id)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-[13px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft",
              pestana === id ? "border-primary text-foreground" : "border-transparent text-text-3 hover:text-foreground"
            )}>
            {etiqueta}
          </button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1 flex-col p-4 sm:p-6">
        {pestana === "movimientos" ? <MovimientosGlobal onExportar={setHrefExportMovimientos} />
          : pestana === "categorias" ? (
            <Categorias categorias={categorias} sinCategoria={sinCategoria} estado={estadoCategorias}
              puedeAdministrar={puedeAdministrar} onMensaje={setFeedback}
              onRecargar={() => { void load(); }} />
          ) : <>
        {creating && (
          <CrearArticuloDialog currency={currency} categorias={categoriasSelector} onCerrar={() => setCreating(false)} onCreado={altaGuardada} />
        )}
        <div className="flex min-h-0 flex-1 gap-4">
        {panelVisible && (
          <PanelFiltros
            id="panel-filtros"
            categorias={categoriasFiltro}
            filtros={filtros}
            conteos={conteos}
            moneda={currency}
            onCambio={setFiltros}
            onFecha={cambiarFecha}
            hayFiltros={hayFiltros}
            onLimpiar={limpiarFiltros}
          />
        )}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <VistaConmutable
          pantalla="inventario"
          titulo="Inventario"
          agrupar={false}
          items={visibles}
          claveDe={(i) => i.id}
          instantDe={(i) => i.updatedAt}
          columnas={columnas}
          idColumna={idColumna}
          seleccionadoId={selectedId}
          onAbrir={abrir}
          onVista={setVista}
          controles={(
            <>
              {vista !== "tabla" && (
                <Select aria-label="Ordenar" value={orden} onChange={(e) => cambiarOrden(e.target.value)}
                  className="w-[212px] max-w-full">
                  {OPCIONES_ORDEN.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
                </Select>
              )}
              <button type="button" onClick={alternarPanel} aria-expanded={panelVisible} aria-controls="panel-filtros"
                className="hidden h-[30px] items-center gap-1.5 rounded-full border bg-secondary px-2.5 text-[13px] font-bold text-text-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft lg:inline-flex">
                {panelVisible ? <PanelLeftClose className="h-3.5 w-3.5" aria-hidden /> : <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden />}
                {panelVisible ? "Ocultar filtros" : "Mostrar filtros"}
              </button>
              {vista === "tabla" ? undefined : menuTabla}
            </>
          )}
          encabezadoAccion={vista === "tabla" ? menuTabla : undefined}
          seleccion={conSeleccion ? {
            ids: seleccion,
            etiqueta: (i) => `Seleccionar ${i.name}`,
            onAlternar: alternarSeleccion,
            onVarios: seleccionarVarios,
          } : undefined}
          accionFila={(i, variante) => (
            <span className="flex items-center gap-0.5">
            {variante === "tarjeta" && !i.imageUrl && (
              <BotonAgregarFoto itemId={i.id} nombre={i.name} onCambio={() => { void load(); }} className="bg-card" />
            )}
            <MenuFila
              nombre={i.name}
              activo={i.active}
              puedeAdministrar={puedeAdministrar}
              className={variante === "tabla" ? undefined : "bg-card"}
              onEditar={() => abrirArticulo(i.id, "editar")}
              onAjustar={() => abrirArticulo(i.id, "ajustar")}
              onAlternarActivo={() => void alternarActivo(i)}
              onEliminar={() => setEliminando([{ id: i.id, name: i.name }])}
            />
            </span>
          )}
          vacio={vacio}
          sustantivo={{ singular: "artículo", plural: "artículos" }}
          reinicio={`${JSON.stringify(filtros)}|${orden}`}
          barra={
            <>
              <BarraListado
                placeholder="Buscar por SKU o producto"
                valor={filtros.texto}
                onCambio={(texto) => setFiltros((f) => ({ ...f, texto }))}
                fecha={(
                  <button type="button" onClick={() => setHojaAbierta(true)} aria-haspopup="dialog"
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-[13px] font-semibold text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft lg:hidden">
                    <SlidersHorizontal className="h-4 w-4" aria-hidden />
                    {nFiltros > 0 ? `Filtros · ${nFiltros}` : "Filtros"}
                  </button>
                )}
              />
              <BarraChips
                chips={chips}
                onQuitar={quitarFiltro}
                onLimpiar={limpiarFiltros}
                hayFiltros={hayFiltros}
                visibles={visibles.length}
                total={items.length}
              />
              {conSeleccion && seleccion.size > 0 && (
                <BarraSeleccion
                  cantidad={seleccion.size}
                  ocupado={loteOcupado}
                  onDesactivar={() => void desactivarSeleccion()}
                  onExportar={exportarSeleccion}
                  onEliminar={() => setEliminando(items.filter((i) => seleccion.has(i.id)).map((i) => ({ id: i.id, name: i.name })))}
                  onCancelar={() => setSeleccion(new Set())}
                />
              )}
            </>
          }
          fila={(i) => (
            <>
              <MiniaturaArticulo nombre={i.name} imagenUrl={i.imageUrl} icono={i.category?.icon} tamano="sm" className={cn(!i.active && "opacity-60")} />
              <span className={cn("flex min-w-0 flex-[1_1_180px] flex-col", !i.active && "opacity-70")}>
                <strong className="truncate text-sm font-semibold text-foreground">{i.name}</strong>
                <span className="truncate font-mono text-xs text-text-3">{i.sku} · {i.unit}</span>
                {i.category && <span className="truncate text-xs text-text-3">{i.category.name}</span>}
              </span>
              <span className="flex-none whitespace-nowrap text-[13.5px] font-semibold tabular-nums text-foreground">
                {i.stock} <span className="text-xs font-semibold text-text-3">/ mín. {i.minimumStock}</span>
              </span>
              <BadgeStock estado={estadoDeStock(i)} />
              {!i.active && <StatusChip tono="neutral">Inactivo</StatusChip>}
              <span className="min-w-[72px] text-right text-sm font-bold tabular-nums text-foreground">{formatMoneyCents(i.priceMinor, currency)}</span>
            </>
          )}
          tarjetas={(i) => (
            <div className="flex h-full w-full flex-col">
              <div className="relative">
                <MiniaturaArticulo nombre={i.name} imagenUrl={i.imageUrl} icono={i.category?.icon} tamano="lg" className={cn(!i.active && "opacity-60")} />
                <span className="absolute bottom-2 left-2"><BadgeStock estado={estadoDeStock(i)} /></span>
                {!i.active && <span className="absolute bottom-2 right-2"><StatusChip tono="neutral">Inactivo</StatusChip></span>}
              </div>
              <div className={cn("flex flex-1 flex-col gap-1 p-3", !i.active && "opacity-70")}>
                <span className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-5 text-foreground">{i.name}</span>
                <span className="truncate font-mono text-xs text-text-3">{i.sku} · {i.unit}</span>
                {i.category && <span className="truncate text-xs text-text-3">{i.category.name}</span>}
                <span className="mt-1 text-lg font-bold tabular-nums text-foreground">{formatMoneyCents(i.priceMinor, currency)}</span>
                <span className="mt-auto flex items-center gap-1.5 text-xs text-text-2">
                  {estadoDeStock(i) !== "normal" && (
                    <AlertTriangle className={cn("h-3.5 w-3.5 shrink-0", estadoDeStock(i) === "agotado" ? "text-danger-text" : "text-warning-text")} aria-hidden />
                  )}
                  <span className="tabular-nums">{i.stock} · mín. {i.minimumStock}</span>
                </span>
              </div>
            </div>
          )}
        />
        </div>
        </div>
        {hojaAbierta && (
          <HojaFiltros
            categorias={categoriasFiltro}
            filtros={filtros}
            conteos={conteos}
            moneda={currency}
            onCambio={setFiltros}
            onFecha={cambiarFecha}
            hayFiltros={hayFiltros}
            onLimpiar={limpiarFiltros}
            resultados={visibles.length}
            onCerrar={() => setHojaAbierta(false)}
          />
        )}
        </>}
      </div>
      <CajonDetalle
        abierto={Boolean(selectedId) && pestana === "articulos"}
        kicker="Artículo"
        titulo={seleccionado ? <>{seleccionado.name}{estadoSel && <BadgeStock estado={estadoSel} />}{!seleccionado.active && <StatusChip tono="neutral">Inactivo</StatusChip>}</> : "Artículo"}
        onCerrar={cerrar}
        retorno={retorno}
        acciones={seleccionado && !editando && (
          <button
            type="button"
            aria-label="Editar artículo"
            onClick={() => setEditando(true)}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-md border bg-background text-text-3 hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft"
          >
            <Pencil className="h-4 w-4" aria-hidden />
          </button>
        )}
      >
        {!seleccionado ? (
          <p className="text-sm text-text-3">{cargado ? "No se encontró el artículo." : "Cargando artículo…"}</p>
        ) : (
          <article>
            <FotoArticulo
              key={`foto-${seleccionado.id}`}
              itemId={seleccionado.id}
              nombre={seleccionado.name}
              imagenUrl={seleccionado.imageUrl}
              icono={seleccionado.category?.icon}
              onCambio={() => { void load(); }}
            />
            <DatosArticulo
              key={seleccionado.id}
              item={seleccionado}
              categorias={categoriasSelector}
              currency={currency}
              editando={editando}
              onCancelar={() => setEditando(false)}
              onGuardado={precioGuardado}
            />
            <p className="mt-3 text-sm">
              <span className="kicker">Actualizado</span>{" "}
              <span className="text-text-2"><time dateTime={seleccionado.updatedAt}>{fechaYHoraDePedido(seleccionado.updatedAt, ahora)}</time></span>
            </p>
            <section id="ajustar-existencia" className="mt-4 border-t pt-3">
              <h3 className="mb-2 kicker">Ajustar existencia</h3>
              {(() => {
                const calculo = calcularAjuste(modo, cantidad, seleccionado.stock);
                const vista = textoVistaPrevia(modo, seleccionado.stock, calculo);
                const error = !calculo.ok && (tocado || cantidad.trim() !== "") ? calculo.motivo : null;
                const textoAccion = textoBoton(modo, calculo);
                return (
                  <form className="space-y-2" noValidate onSubmit={(e) => { e.preventDefault(); void adjust(seleccionado); }}>
                    <div role="radiogroup" aria-label="Tipo de ajuste" className="grid grid-cols-3 gap-1 rounded-full border bg-muted p-1">
                      {MODOS_AJUSTE.map(({ valor, etiqueta }) => (
                        <button key={valor} type="button" role="radio" aria-checked={modo === valor} disabled={saving}
                          onClick={() => elegirModo(valor)}
                          className={cn(
                            "inline-flex h-[30px] items-center justify-center rounded-full px-2 text-[12.5px] font-semibold leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft disabled:opacity-50",
                            modo === valor ? "bg-card text-foreground shadow-sm" : "text-text-3 hover:text-foreground"
                          )}>
                          {etiqueta}
                        </button>
                      ))}
                    </div>
                    <div>
                      <label htmlFor="ajuste-cantidad" className="text-xs text-text-2">
                        {modo === "fijar" ? "Existencia contada" : "Cantidad"} ({seleccionado.unit})
                      </label>
                      <Input id="ajuste-cantidad" ref={cantidadRef} className="mt-1 h-8 text-[13px]" inputMode="numeric" autoComplete="off"
                        placeholder={modo === "fijar" ? "Existencia real" : "Unidades"}
                        value={cantidad} disabled={saving}
                        aria-invalid={error ? true : undefined} aria-describedby="ajuste-detalle"
                        onChange={(e) => { setCantidad(e.target.value); setMensajeAjuste(""); }} />
                      <div id="ajuste-detalle" className="mt-0.5 min-h-[18px] text-[11px]">
                        {error ? <p className="text-destructive">{error}</p>
                          : vista ? <p className="font-semibold tabular-nums text-foreground">{vista}</p>
                          : <p className="text-text-3">Existencia actual: {seleccionado.stock} {seleccionado.unit}</p>}
                      </div>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="text-xs text-text-2">Motivo
                        <Select value={motivo} disabled={saving} onChange={(e) => setMotivo(e.target.value)}
                          size="xs" className="mt-1">
                          {MOTIVOS_AJUSTE[modo].map((m) => <option key={m} value={m}>{m}</option>)}
                        </Select>
                      </label>
                      <label className="text-xs text-text-2">Nota (opcional)
                        <Input className="mt-1 h-8 text-[13px]" maxLength={200} value={nota} disabled={saving}
                          onChange={(e) => setNota(e.target.value)} />
                      </label>
                    </div>
                    <p className="text-[11px] text-text-3">
                      Cada ajuste queda registrado en la trazabilidad con quién lo hizo, la hora y la existencia resultante.
                    </p>
                    <Button size="sm" type="submit" variant="secondary" disabled={saving || !calculo.ok}
                      title="Aplica el ajuste y lo registra con usuario, hora y existencia resultante">
                      <ArrowDownUp className="mr-1.5 h-4 w-4" /> {saving ? "Guardando…" : textoAccion}
                    </Button>
                    <p role="status" className="min-h-[18px] text-[11px] text-text-2">{mensajeAjuste}</p>
                  </form>
                );
              })()}
            </section>
            <section className="mt-5 border-t pt-4">
              <h3 className="mb-3 kicker">Trazabilidad</h3>
              <TrazabilidadArticulo key={seleccionado.id} itemId={seleccionado.id} recarga={recarga} />
            </section>
          </article>
        )}
      </CajonDetalle>
      {eliminando && (
        <ConfirmarEliminarDialog articulos={eliminando} onCerrar={() => setEliminando(null)} onTerminado={eliminacionTerminada} />
      )}
    </div>
  );
}
