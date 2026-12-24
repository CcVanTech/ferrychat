"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Download, Package, PanelLeftClose, PanelLeftOpen, Plus, Search, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip, type TonoChip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { formatMoneyCents } from "@/lib/money";
import { ETIQUETA_ESTADO_DE_STOCK, estadoDeStock, type EstadoDeStock } from "@/lib/inventario";
import { fechaCortaConAnio, horaDePedido } from "@/lib/pedidos-fechas";
import { compararInstante, compararNumero, compararTexto } from "@/lib/orden-listado";
import { BarraListado } from "@/components/lista/barra-listado";
import { alEscape } from "@/components/lista/barra-de-lote";
import { useEscapeSinFoco } from "@/components/lista/use-escape-sin-foco";
import { CLASE_BOTON_PUNTOS, CLASE_RANURA_ESQUINA } from "@/components/ui/boton-puntos";
import { CajonDetalle, useDetalleHash } from "@/components/lista/cajon-detalle";
import { VistaConmutable, type ColumnaVista } from "@/components/lista/vista-conmutable";
import { EnlaceDescarga, ImportarInventarioDialog } from "@/components/inventory/importar-inventario-dialog";
import { CrearArticuloDialog } from "@/components/inventory/crear-articulo-dialog";
import { CajonArticulo } from "@/components/inventory/cajon-articulo";
import { ConfirmarDescartarDialog } from "@/components/inventory/confirmar-descartar-dialog";
import type { Articulo } from "@/components/inventory/tipos-articulo";
import { BarraSeleccion } from "@/components/inventory/barra-seleccion";
import { BarraInventario } from "@/components/inventory/barra-inventario";
import { BotonFiltros } from "@/components/lista/boton-filtros";
import { EsqueletoInventarioLista, EsqueletoTabla, EsqueletoTarjetas } from "@/components/lista/esqueletos";
import { SkeletonDato } from "@/components/ui/skeleton";
import { ConfirmarEliminarDialog, type ArticuloAEliminar } from "@/components/inventory/confirmar-eliminar-dialog";
import { MenuFila } from "@/components/inventory/menu-fila";
import { MenuTabla } from "@/components/inventory/menu-tabla";
import { ReponerDialog } from "@/components/inventory/reponer-dialog";
import { formatearPrecioArticulo, precioConIva } from "@/lib/inventario-ficha";
import { fechaReposicionCorta } from "@/lib/inventario-reposicion";
import { MiniaturaArticulo } from "@/components/inventory/miniatura-articulo";
import { BotonAgregarFoto } from "@/components/inventory/foto-articulo";
import { BarraChips, HojaFiltros, PanelFiltros } from "@/components/inventory/panel-filtros";
import {
  FILTRO_SIN_FAMILIA, FILTROS_INICIALES, PARAMETRO_CATEGORIA, cantidadFiltrosActivos, chipsActivos,
  depurarCategorias, guardarPanelVisible, hayFiltros as hayFiltrosActivos, leerCategoriasDeUrl, leerPanelVisible,
  limpiarTodo, quitarChip, valorUrlDeCategorias,
  type ConteosInventario, type FiltrosInventario,
} from "@/lib/inventario-filtros";
import { Categorias, type EstadoCategorias } from "@/components/inventory/categorias";
import { Organizacion } from "@/components/inventory/organizacion";
import { indexarFamilias, type FamiliaDto } from "@/lib/familias";
import { cargarCategoriasApi } from "@/components/inventory/acciones-categoria";
import { MosaicoCategoria } from "@/components/inventory/selector-icono";
import { nombreDeCategoria, type CategoriaDto } from "@/lib/inventario-categorias-ui";
import {
  OPCIONES_ORDEN, ORDEN_POR_DEFECTO, esOrdenInventario, guardarOrden, leerOrden,
  type OrdenInventario,
} from "@/lib/inventario-orden";
import {
  INVENTARIO_LISTA_POR_PAGINA, INVENTARIO_TARJETAS_POR_PAGINA, consultaInventario,
  direccionDeOrdenLista, type OrdenDeInventario,
} from "@/lib/inventario-listado";
import { useListaPaginadaInventario } from "@/components/inventory/use-lista-paginada-inventario";
import { useOrdenUrl } from "@/components/lista/use-orden-url";
import { fijarActivo, fijarActivoDetallado } from "@/components/inventory/acciones-articulo";
import { MENSAJE_SOLO_ADMIN_ACTIVO } from "@/server/orders/permisos";
import { MovimientosGlobal } from "@/components/inventory/movimientos";
import { rangoDeFiltro, type FiltroFecha } from "@/lib/filtro-fechas";
import { guardarFiltroFecha, leerFiltroFecha, type VistaPedidos } from "@/lib/pedidos-vista";
import {
  alternarColumna, guardarColumnas, leerColumnas, COLUMNAS_INVENTARIO_POR_DEFECTO,
  type ColumnaInventarioId,
} from "@/lib/inventario-columnas";
import { nombreArchivoConFecha } from "@/lib/inventario-csv";
import {
  csvDeSeleccion, guardarSeleccionMultiple, leerSeleccionMultiple, resumenDesactivacion,
} from "@/lib/inventario-seleccion";
import { useZonaNegocio } from "@/components/zona-negocio";

const ETIQUETA_ESTADO: Record<EstadoDeStock, string> = {
  normal: "Disponible",
  bajo: ETIQUETA_ESTADO_DE_STOCK.bajo ?? "Stock bajo",
  agotado: ETIQUETA_ESTADO_DE_STOCK.agotado ?? "Agotado",
};
/** Del más urgente al más holgado: ordenar por estado agrupa lo que pide atención. */
const RANGO_ESTADO: Record<EstadoDeStock, number> = { agotado: 0, bajo: 1, normal: 2 };

/** «Disponible» va en azul info; bajo en ámbar y agotado en rojo. */
const TONO_STOCK: Record<EstadoDeStock, TonoChip> = {
  normal: "info",
  bajo: "warning",
  agotado: "danger",
};

function BadgeStock({ estado }: { estado: EstadoDeStock }) {
  return <Chip tono={TONO_STOCK[estado]}>{ETIQUETA_ESTADO[estado]}</Chip>;
}

function FechaReposicion({ fecha }: { fecha: string | null | undefined }) {
  const zona = useZonaNegocio();
  if (!fecha) return null;
  return <time dateTime={fecha} title={fecha} className="block whitespace-nowrap text-xs text-text-3">Reposición: {fechaReposicionCorta(fecha, { zona, hoy: new Date() })}</time>;
}

const ivaDe = (item: Articulo) => precioConIva(item.priceMinor, item.taxRateBps);

/** Columnas de la Tabla que ordena el servidor (mismo `id` que `ColumnaVista`). */
const COLUMNAS_ORDENABLES = [
  "sku", "producto", "categoria", "promo", "existencia", "minimo",
  "estado", "precio", "precioConIva", "iva", "actualizado",
] as const;

const CONTEOS_VACIOS: ConteosInventario = {
  disponibilidad: { normal: 0, bajo: 0, agotado: 0 },
  estado: { activos: 0, inactivos: 0, todos: 0 },
  iva: { con: 0, sin: 0 },
  categoria: {},
  sinCategoria: 0,
};

type Pestana = "articulos" | "movimientos" | "organizacion" | "categorias";

export function InventoryClient({ currency, puedeAdministrar, puedeEditar = true, puedeAjustar = true, puedeExportar = true, veImpuestos = true, puedeImpuestos, puedeEditarCosto = false, puedeAutorizarPrecio = false }: {
  currency: string; puedeAdministrar: boolean; puedeEditar?: boolean; puedeAjustar?: boolean; puedeExportar?: boolean;
  veImpuestos?: boolean; puedeImpuestos?: boolean; puedeEditarCosto?: boolean;
  /** 117 — permiso independiente para autorizar precio normal bajo costo. */
  puedeAutorizarPrecio?: boolean;
}) {
  const zona = useZonaNegocio();
  // 081 — las categorías se cargan una vez por pantalla y las comparten pestaña, selectores y filtro.
  const [categorias, setCategorias] = useState<CategoriaDto[]>([]);
  const [sinCategoria, setSinCategoria] = useState(0);
  const [estadoCategorias, setEstadoCategorias] = useState<EstadoCategorias>("cargando");
  const [familias, setFamilias] = useState<FamiliaDto[]>([]);
  const [estadoFamilias, setEstadoFamilias] = useState<"cargando" | "ok" | "error">("cargando");
  const versionFamilias = useRef(0);
  const [urlLista, setUrlLista] = useState(false);
  const [pestana, setPestana] = useState<Pestana>("articulos");
  // El enlace de Exportar de Movimientos depende de sus filtros; lo reporta su pestaña.
  const [hrefExportMovimientos, setHrefExportMovimientos] = useState("/api/inventory/movements/export.csv");
  const [creating, setCreating] = useState(false);
  const [importando, setImportando] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [filtros, setFiltros] = useState<FiltrosInventario>(FILTROS_INICIALES);
  const [ordenLista, setOrdenLista] = useState<OrdenInventario>(ORDEN_POR_DEFECTO);
  const { orden: ordenTabla, alternar: alternarOrdenTabla } = useOrdenUrl(COLUMNAS_ORDENABLES);
  const [panelVisible, setPanelVisible] = useState(true);
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const [columnasVis, setColumnasVis] = useState<ColumnaInventarioId[]>([...COLUMNAS_INVENTARIO_POR_DEFECTO]);
  const [vista, setVista] = useState<VistaPedidos>("lista");
  const [seleccionMultiple, setSeleccionMultiple] = useState(true);
  const [seleccion, setSeleccion] = useState<ReadonlySet<string>>(new Set());
  // Copia de las filas ya vistas para recordar nombre/CSV de seleccionados en
  // otras páginas y el artículo abierto en el cajón aunque su página cambie.
  const vistosRef = useRef<Map<string, Articulo>>(new Map());
  const [loteOcupado, setLoteOcupado] = useState(false);
  const [eliminando, setEliminando] = useState<ArticuloAEliminar[] | null>(null);
  const [reponiendo, setReponiendo] = useState<Articulo | null>(null);
  // Lo que pidió el «⋯» de una fila para el cajón: editar o ajustar existencia.
  const [intencion, setIntencion] = useState<{ id: string; tipo: "editar" | "ajustar" } | null>(null);
  const { id: selectedId, abrir: abrirDetalle, cerrar: cerrarDetalle, retorno } = useDetalleHash("articulo");
  // 081 (F3c) — «Editar» avisa si hay cambios sin guardar; salir (cerrar, otro artículo, otra pestaña) pide confirmación.
  const sucioRef = useRef(false);
  const [pendiente, setPendiente] = useState<(() => void) | null>(null);
  // Si el cajón se cierra por otra vía (p. ej. un guardado exitoso) o cambia de artículo, la
  // confirmación pendiente ya no tiene sentido: se desmonta con él.
  useEffect(() => { setPendiente(null); }, [selectedId, pestana]);
  const marcarSucio = useCallback((sucio: boolean) => { sucioRef.current = sucio; }, []);
  /** Ejecuta `accion` ya, o tras confirmar si hay cambios sin guardar. */
  const salirSiSePuede = useCallback((accion: () => void) => {
    if (sucioRef.current) setPendiente(() => accion);
    else accion();
  }, []);
  const cerrar = useCallback(() => salirSiSePuede(cerrarDetalle), [salirSiSePuede, cerrarDetalle]);
  const abrir = useCallback((id: string, disparador?: HTMLElement | null) => {
    // Volver a abrir el artículo que ya está abierto no pierde nada.
    if (id === selectedId) { abrirDetalle(id, disparador); return; }
    salirSiSePuede(() => abrirDetalle(id, disparador));
  }, [salirSiSePuede, abrirDetalle, selectedId]);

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

  const cargarFamilias = useCallback(async () => {
    const version = ++versionFamilias.current;
    const datos = await fetch("/api/inventory/families")
      .then((r) => r.ok ? r.json() as Promise<{ families: FamiliaDto[] }> : null).catch(() => null);
    if (version !== versionFamilias.current) return;
    if (!datos) { setEstadoFamilias((actual) => actual === "ok" ? "ok" : "error"); return; }
    setFamilias(datos.families);
    setEstadoFamilias("ok");
  }, []);

  // 108 — filtros, orden, totales, facetas y página se resuelven en el servidor.
  const rangoActualizado = useMemo(() => rangoDeFiltro(filtros.fecha.tipo, {
    ahora: new Date(), desde: filtros.fecha.desde, hasta: filtros.fecha.hasta,
  }), [filtros.fecha]);
  const ordenEfectivo = ordenTabla
    ? { id: ordenTabla.id as OrdenDeInventario, dir: ordenTabla.dir }
    : { id: ordenLista as OrdenDeInventario, dir: direccionDeOrdenLista(ordenLista) };
  const limiteInventario = vista === "tarjetas"
    ? INVENTARIO_TARJETAS_POR_PAGINA
    : INVENTARIO_LISTA_POR_PAGINA;
  const consulta = useMemo(() => consultaInventario({
    filtros, rangoActualizado, orden: ordenEfectivo.id, dir: ordenEfectivo.dir,
  }), [filtros, rangoActualizado, ordenEfectivo.id, ordenEfectivo.dir]);
  const {
    datos: pagina, cargando, error: errorCarga, obsoleto, irA, recargar, reiniciar,
  } = useListaPaginadaInventario<Articulo>({
    url: "/api/inventory",
    consulta,
    limite: limiteInventario,
    onReferenciaVencida: () => setFeedback("La consulta se actualizó. Vuelve a la página 1."),
  });
  const items = useMemo(() => pagina?.items ?? [], [pagina]);
  const cargado = pagina !== null;
  const totalFiltrado = pagina?.total ?? 0;
  const totalGeneral = pagina?.totalGeneral ?? 0;
  const conteos = (pagina?.facetas as ConteosInventario | undefined) ?? CONTEOS_VACIOS;

  const load = useCallback(() => {
    // Altas, ediciones y borrados renuevan el corte para verse de inmediato.
    reiniciar();
    void cargarCategorias();
    void cargarFamilias();
  }, [reiniciar, cargarCategorias, cargarFamilias]);

  useEffect(() => { void cargarCategorias(); void cargarFamilias(); }, [cargarCategorias, cargarFamilias]);
  useEffect(() => { if (errorCarga) setFeedback("No se pudo cargar el inventario."); }, [errorCarga]);
  useEffect(() => {
    for (const articulo of items) vistosRef.current.set(articulo.id, articulo);
  }, [items]);
  // El filtro de fecha se recuerda por pantalla; llega tras montar.
  useEffect(() => { setFiltros((f) => ({ ...f, fecha: leerFiltroFecha("inventario") })); }, []);
  // El orden y el panel también son preferencias del navegador.
  useEffect(() => { setOrdenLista(leerOrden()); setPanelVisible(leerPanelVisible()); }, []);
  // Las columnas elegidas son del navegador: llegan tras montar.
  useEffect(() => { setColumnasVis(leerColumnas()); }, []);
  useEffect(() => { setSeleccionMultiple(leerSeleccionMultiple()); }, []);
  // La pestaña vive en la URL y se lee tras montar; el enlace anterior a categorías se conserva.
  // lo mismo el filtro de categoría (`?categoria=id,id,sin`).
  useEffect(() => {
    const params = new URL(window.location.href).searchParams;
    const vista = params.get("vista");
    setPestana(vista === "movimientos" || vista === "categorias" || vista === "organizacion" ? vista : "articulos");
    const delUrl = leerCategoriasDeUrl(params.get(PARAMETRO_CATEGORIA));
    if (delUrl.categorias.length > 0 || delUrl.sinCategoria) setFiltros((f) => ({ ...f, ...delUrl }));
  }, []);
  function elegirPestana(siguiente: Pestana) {
    if (siguiente !== "articulos" && selectedId) { salirSiSePuede(() => aplicarPestana(siguiente)); return; }
    aplicarPestana(siguiente);
  }
  function aplicarPestana(siguiente: Pestana) {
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
    if (selectedId && ids.has(selectedId)) cerrarDetalle();
    limpiarSeleccion();
    setFeedback(mensaje);
    void load();
  }

  async function desactivarSeleccion() {
    setLoteOcupado(true);
    const resultados = await Promise.allSettled([...seleccion].map((id) => fijarActivo(id, false)));
    setLoteOcupado(false);
    setFeedback(`${resumenDesactivacion(resultados.map((r) => r.status === "fulfilled" && r.value))}`);
    limpiarSeleccion();
    void load();
  }

  function limpiarSeleccion() {
    setSeleccion(new Set());
  }

  function exportarSeleccion() {
    const elegidos = [...seleccion]
      .map((id) => vistosRef.current.get(id))
      .filter((i): i is Articulo => Boolean(i));
    const csv = csvDeSeleccion(elegidos, seleccion);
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
    const articulo = items.find((i) => i.id === id);
    if (articulo) vistosRef.current.set(id, articulo);
    setSeleccion((prev) => {
      const siguiente = new Set(prev);
      if (!siguiente.delete(id)) siguiente.add(id);
      return siguiente;
    });
  }

  function seleccionarVarios(ids: string[], marcar: boolean) {
    if (marcar) for (const i of items) vistosRef.current.set(i.id, i);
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
    setOrdenLista(siguiente);
    guardarOrden(siguiente);
  }

  function alternarPanel() {
    setPanelVisible((v) => { guardarPanelVisible(!v); return !v; });
  }

  const indiceFamilias = useMemo(() => indexarFamilias(familias), [familias]);
  const familiasSelector = estadoFamilias === "ok" ? indiceFamilias : null;
  useEffect(() => {
    if (estadoFamilias !== "ok") return;
    setFiltros((f) => f.familia && f.familia !== FILTRO_SIN_FAMILIA && !indiceFamilias.porId.has(f.familia)
      ? { ...f, familia: "" } : f);
  }, [indiceFamilias, estadoFamilias]);

  // El servidor ya filtró y ordenó: Lista y Tarjetas reciben esta página tal cual.
  const visibles = items;
  const formatearPrecio = (c: number) => formatMoneyCents(c, currency) ?? "";
  const chips = chipsActivos(filtros, formatearPrecio, (id) => nombreDeCategoria(categorias, id) ?? id, indiceFamilias.nombreRuta, { zona, hoy: new Date() });
  // Con la carga fallida no hay sección «Categoría» en el panel.
  const categoriasFiltro = estadoCategorias === "ok" ? categorias : null;
  const categoriasSelector = estadoCategorias === "ok" ? categorias : null;
  const nFiltros = cantidadFiltrosActivos(filtros);
  const hayFiltros = hayFiltrosActivos(filtros);
  const seleccionado = items.find((i) => i.id === selectedId)
    ?? (selectedId ? vistosRef.current.get(selectedId) ?? null : null);

  // Cambiar de pestaña, filtro, búsqueda, fecha, orden o vista descarta la
  // selección (la página no: navegar conserva lo marcado en otras páginas).
  useEffect(() => { limpiarSeleccion(); }, [pestana, filtros, vista, ordenEfectivo.id, ordenEfectivo.dir]);

  const todasLasColumnas: ColumnaVista<Articulo>[] = [
    // El SKU no se parte en guiones (CAB-12-100 entero): la columna toma el ancho del código.
    { id: "vista", titulo: "Vista previa", celda: (i) => <MiniaturaArticulo nombre={i.name} imagenUrl={i.imageUrl} icono={i.category?.icon} apariencia={i} tamano="xs" className={cn(!i.active && "opacity-60")} /> },
    { id: "sku", titulo: "SKU", orden: (a, b) => compararTexto(a.sku, b.sku), celda: (i) => <span className="whitespace-nowrap font-mono text-xs">{i.sku}</span> },
    { id: "producto", titulo: "Producto", orden: (a, b) => compararTexto(a.name, b.name), celda: (i) => (
      <span className="text-foreground">{i.name}<FechaReposicion fecha={i.restockDate} /></span>
    ) },
    {
      id: "categoria", titulo: "Categoría", orden: (a, b) => compararTexto(a.category?.name ?? "", b.category?.name ?? ""),
      celda: (i) => i.category ? (
        <span className="flex items-center gap-2 whitespace-nowrap text-text-2">
          <MosaicoCategoria icono={i.category.icon} nombre={i.category.name} className="h-6 w-6" tamanoIcono="h-3.5 w-3.5" />
          {i.category.name}{!i.category.active && <span className="text-text-3">(inactiva)</span>}
        </span>
      ) : <span className="text-text-3">—</span>,
    },
    {
      id: "promo", titulo: "Promo",
      orden: (a, b) => compararTexto((a.promoCodes ?? []).join(","), (b.promoCodes ?? []).join(",")),
      celda: (i) => {
        const codes = i.promoCodes ?? [];
        if (codes.length === 0) return <span className="text-text-3">—</span>;
        return (
          <span className="flex flex-wrap items-center gap-1"
            title={codes.length > 1 ? "Varios códigos cubren este artículo; el pedido no aplica ninguno automáticamente" : "Código disponible; el pedido no lo aplica automáticamente"}>
            {codes.map((code) => <Chip key={code} tono="info" className="font-mono">{code}</Chip>)}
          </span>
        );
      },
    },
    { id: "existencia", titulo: "Existencia", alinear: "derecha", orden: (a, b) => compararNumero(a.stock, b.stock), celda: (i) => <span>{i.stock}</span> },
    { id: "minimo", titulo: "Mínimo", alinear: "derecha", orden: (a, b) => compararNumero(a.minimumStock, b.minimumStock), celda: (i) => <span className="text-text-2">{i.minimumStock}</span> },
    { id: "estado", titulo: "Estado", orden: (a, b) => compararNumero(RANGO_ESTADO[estadoDeStock(a)], RANGO_ESTADO[estadoDeStock(b)]), celda: (i) => <BadgeStock estado={estadoDeStock(i)} /> },
    { id: "precio", titulo: "Precio sin IVA", alinear: "derecha", orden: (a, b) => compararNumero(a.priceMinor, b.priceMinor), celda: (i) => <span>{formatearPrecioArticulo(BigInt(i.priceMinor), currency)}</span> },
    { id: "precioConIva", titulo: "Precio con IVA", alinear: "derecha",
      orden: (a, b) => { const diferencia = ivaDe(a) - ivaDe(b); return diferencia > 0n ? 1 : diferencia < 0n ? -1 : 0; },
      celda: (i) => <span>{formatearPrecioArticulo(ivaDe(i), currency)}</span> },
    { id: "iva", titulo: "IVA", alinear: "derecha", orden: (a, b) => compararNumero(a.taxRateBps ?? -1, b.taxRateBps ?? -1), celda: (i) => <span className="text-text-2">{i.taxRateBps === null ? "—" : `${i.taxRateBps / 100} %`}</span> },
    {
      id: "actualizado", titulo: "Actualizado", orden: (a, b) => compararInstante(a.updatedAt, b.updatedAt),
      celda: (i) => (
        <time dateTime={i.updatedAt} className="whitespace-nowrap text-text-2">
          <span className="block">{fechaCortaConAnio(i.updatedAt, zona)}</span>
          <span className="block text-[12px] text-text-3 tabular-nums">{horaDePedido(i.updatedAt, zona)}</span>
        </time>
      ),
    },
  ];

  const columnas = todasLasColumnas.filter((c) => (columnasVis as readonly string[]).includes(c.id));
  // El botón que abre el detalle va en el SKU; sin él, en la primera columna visible.
  // La vista previa nunca es el botón: sin SKU, la primera columna con texto.
  const idColumna = columnas.some((c) => c.id === "sku") ? "sku" : (columnas.find((c) => c.id !== "vista") ?? columnas[0])?.id;
  // Sin administrador no hay selección (todas sus acciones, salvo exportar, son de administrador). Con «Selección
  // múltiple» encendida, en Tarjetas se selecciona tocando y la Tabla tiene casillas; en Lista no hay dónde ponerlas.
  const conSeleccion = puedeAdministrar && seleccionMultiple && vista !== "lista";
  // Una vista o un rol sin selección no puede quedarse con una invisible.
  useEffect(() => { if (!conSeleccion) setSeleccion(new Set()); }, [conSeleccion]);
  const haySeleccion = conSeleccion && seleccion.size > 0;
  /** «Cancelar»: el botón desaparece, así que antes el foco pasa a la casilla del primero. */
  function cancelarSeleccion() {
    const primero = [...seleccion][0];
    if (primero) document.querySelector<HTMLElement>(`[data-clave="${CSS.escape(primero)}"] input[type="checkbox"]`)?.focus({ preventScroll: true });
    setSeleccion(new Set());
  }
  const area = useRef<HTMLDivElement>(null);
  useEscapeSinFoco(haySeleccion, () => setSeleccion(new Set()), area);
  // El engranaje va en el encabezado de la columna «⋯» (Tabla) o junto al conmutador (Lista y Tarjetas): uno solo visible.
  const menuTabla = (
    <MenuTabla
      esTabla={vista === "tabla"}
      esLista={vista === "lista"}
      permiteSeleccion={vista !== "lista"}
      puedeAdministrar={puedeAdministrar}
      columnas={columnasVis}
      onColumna={alternarColumnaVisible}
      seleccionMultiple={seleccionMultiple}
      onSeleccionMultiple={(activa) => { setSeleccionMultiple(activa); guardarSeleccionMultiple(activa); setSeleccion(new Set()); }}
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
  const intencionAtendida = useCallback(() => setIntencion(null), []);
  const enOrganizacion = pestana === "organizacion" || pestana === "categorias";

  return (
    <div className={cn("flex h-full min-h-0 flex-col", selectedId && pestana === "articulos" && "lg:pr-[calc(var(--cajon-ancho)+24px)]")}>
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:py-4">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Inventario</h1>
          <p className="mt-0.5 text-[13px] text-text-3">
            {pestana === "articulos"
              ? "Catálogo, existencias y precios de tu negocio."
              : enOrganizacion
                ? "Organiza el catálogo en ramas de familias y categorías planas."
                : "Cada entrada, salida y ajuste de existencias, con su saldo resultante."}
          </p>
        </div>
        {/* Exportar está en ambas pestañas; Importar y Agregar solo aplican al catálogo. */}
        <div className="flex flex-wrap items-center gap-2">
          {pestana === "articulos" && puedeAdministrar && puedeEditar && puedeAjustar && (
            <Button size="sm" variant="outline" onClick={() => setImportando(true)}>
              <Upload className="mr-1.5 h-4 w-4" /> Importar
            </Button>
          )}
          {!enOrganizacion && puedeExportar && (
            <EnlaceDescarga href={pestana === "articulos" ? "/api/inventory/export.csv" : hrefExportMovimientos}>
              <Download className="mr-1.5 h-4 w-4" /> Exportar
            </EnlaceDescarga>
          )}
          {pestana === "articulos" && puedeEditar && (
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
        {([["articulos", "Artículos"], ["organizacion", "Organización"], ["movimientos", "Movimientos"]] as const)
          .filter(([id]) => id !== "movimientos" || puedeAjustar).map(([id, etiqueta]) => {
          const activa = id === "organizacion" ? enOrganizacion : pestana === id;
          return <button key={id} type="button" role="tab" aria-selected={activa}
            onClick={() => elegirPestana(id)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-[13px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-soft",
              activa ? "border-primary text-foreground" : "border-transparent text-text-3 hover:text-foreground"
            )}>
            {etiqueta}
          </button>;
        })}
      </div>
      <div className="flex min-h-0 flex-1 flex-col p-4 sm:p-6">
        {pestana === "movimientos" ? <MovimientosGlobal onExportar={setHrefExportMovimientos} />
          : enOrganizacion ? (
            <Organizacion vista={pestana} onVista={aplicarPestana} indice={indiceFamilias} estado={estadoFamilias}
              puedeAdministrar={puedeAdministrar}
              onRecargar={(aviso) => { if (aviso) setFeedback(aviso); void load(); }}
              onFiltrar={(familia) => { setFiltros((f) => ({ ...f, familia })); aplicarPestana("articulos"); }}
              categorias={<Categorias categorias={categorias} sinCategoria={sinCategoria} estado={estadoCategorias}
                puedeAdministrar={puedeAdministrar} onMensaje={setFeedback} onRecargar={() => { void load(); }} />} />
          ) : <>
        {creating && (
          <CrearArticuloDialog currency={currency} categorias={categoriasSelector} familias={familiasSelector}
            puedeEditarCosto={puedeEditarCosto}
            onCerrar={() => setCreating(false)} onCreado={altaGuardada} />
        )}
        <div className="inv-area flex min-h-0 flex-1 gap-4">
        {panelVisible && (
          <PanelFiltros
            id="panel-filtros"
            categorias={categoriasFiltro}
            familias={familiasSelector}
            filtros={filtros}
            conteos={conteos}
            sinDatos={pagina === null && !errorCarga}
            moneda={currency}
            puedeVerCostos={puedeEditarCosto}
            onCambio={setFiltros}
            onFecha={cambiarFecha}
            hayFiltros={hayFiltros}
            onLimpiar={limpiarFiltros}
          />
        )}
        <div ref={area} className="flex min-h-0 min-w-0 flex-1 flex-col"
          onKeyDown={(ev) => {
            // Desde la barra, que desaparece, el foco pasa antes a la casilla.
            const salir = (ev.target as Element).closest('[role="toolbar"]') ? cancelarSeleccion : () => setSeleccion(new Set());
            if (alEscape(ev, haySeleccion ? seleccion.size : 0, salir)) ev.nativeEvent.stopImmediatePropagation();
          }}>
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
          encabezadoAccion={vista === "tabla" ? menuTabla : undefined}
          seleccion={conSeleccion ? {
            ids: seleccion,
            etiqueta: (i) => `Seleccionar ${i.name}`,
            onAlternar: alternarSeleccion,
            onVarios: seleccionarVarios,
          } : undefined}
          accionFila={(i, variante) => {
            const menu = (
              <MenuFila
                nombre={i.name}
                activo={i.active}
                puedeAdministrar={puedeAdministrar}
                puedeEditar={puedeEditar}
                puedeAjustar={puedeAjustar}
                className={variante === "tarjeta" ? cn(CLASE_BOTON_PUNTOS, "bg-card md:h-8 md:w-8") : undefined}
                idDetalle={variante === "tarjeta" && conSeleccion ? i.id : undefined}
                onVerDetalle={variante === "tarjeta" ? (disparador) => abrir(i.id, disparador) : undefined}
                onEditar={() => abrirArticulo(i.id, "editar")}
                onAjustar={() => abrirArticulo(i.id, "ajustar")}
                onReponer={() => setReponiendo(i)}
                onAlternarActivo={() => void alternarActivo(i)}
                onEliminar={() => setEliminando([{ id: i.id, name: i.name }])}
              />
            );
            // En la tarjeta, cámara y «⋮» van cada una en su ranura: sus áreas de 44 px no se solapan.
            if (variante === "tarjeta") {
              return (
                <span className="flex items-center">
                  {!i.imageUrl && puedeEditar && (
                    <span className={CLASE_RANURA_ESQUINA}>
                      <BotonAgregarFoto itemId={i.id} nombre={i.name} onCambio={() => { void load(); }} className={cn(CLASE_BOTON_PUNTOS, "bg-card md:h-8 md:w-8")} />
                    </span>
                  )}
                  <span className={CLASE_RANURA_ESQUINA}>{menu}</span>
                </span>
              );
            }
            return (
              <span className="flex items-center gap-0.5">
                {variante === "tabla" && !columnasVis.includes("producto") && <FechaReposicion fecha={i.restockDate} />}
                {menu}
              </span>
            );
          }}
          vacio={vacio}
          cargando={cargando && pagina === null}
          obsoleto={obsoleto}
          esqueletos={{
            lista: <EsqueletoInventarioLista texto="Cargando inventario…" />,
            tabla: <EsqueletoTabla texto="Cargando inventario…" filas={8} columnas={6} />,
            tarjetas: <EsqueletoTarjetas texto="Cargando inventario…" />,
          }}
          sustantivo={{ singular: "artículo", plural: "artículos" }}
          reinicio={`${JSON.stringify(filtros)}|${ordenEfectivo.id}|${ordenEfectivo.dir}|${limiteInventario}`}
          servidor={{
            total: totalFiltrado,
            pagina: pagina?.pagina ?? 1,
            paginas: pagina?.paginas ?? 1,
            desde: pagina?.desde,
            hasta: pagina?.hasta,
            totalGeneral,
            cargando,
            error: errorCarga,
            sinDatos: pagina === null && !errorCarga,
            onIr: irA,
            onReintentar: recargar,
          }}
          ordenControlado={ordenTabla}
          onCambiarOrden={alternarOrdenTabla}
          barra={({ conmutador }) => (
            <BarraInventario
              sobreTabla={vista === "tabla"}
              buscador={(
                <BarraListado
                  className="inv-buscar"
                  placeholder="Buscar por SKU o producto"
                  valor={filtros.texto}
                  onCambio={(texto) => setFiltros((f) => ({ ...f, texto }))}
                />
              )}
              orden={vista === "tabla" ? null : (
                <Select aria-label="Ordenar" value={ordenLista} onChange={(e) => cambiarOrden(e.target.value)} className="inv-orden">
                  {OPCIONES_ORDEN.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
                </Select>
              )}
              filtros={(
                <>
                  <BotonFiltros activos={nFiltros} abierto={hojaAbierta} onClick={() => setHojaAbierta(true)} aria-haspopup="dialog"
                    className="inv-filtros-hoja text-[13px]" />
                  <button type="button" onClick={alternarPanel} aria-expanded={panelVisible} aria-controls="panel-filtros" className="inv-alternar inv-pildora">
                    {panelVisible ? <PanelLeftClose className="h-4 w-4" aria-hidden /> : <PanelLeftOpen className="h-4 w-4" aria-hidden />}
                    {panelVisible ? "Ocultar filtros" : "Mostrar filtros"}
                  </button>
                </>
              )}
              rapidos={(
                <div role="group" aria-label="Filtros rápidos de stock" className="inv-rapidos">
                  {([["todos", "Todos", null], ["bajo", "Bajo stock", conteos.disponibilidad.bajo], ["agotado", "Agotados", conteos.disponibilidad.agotado]] as const).map(([estado, etiqueta, n]) => {
                    const marcado = estado === "todos" ? filtros.disponibilidad.length === 0
                      : filtros.disponibilidad.length === 1 && filtros.disponibilidad[0] === estado;
                    return (
                      <button key={estado} type="button" aria-pressed={marcado}
                        className={cn("inv-pildora", marcado && "border-primary bg-brand-tint text-brand-ink hover:bg-brand-tint")}
                        onClick={() => setFiltros((f) => ({ ...f, disponibilidad: estado === "todos" ? [] : [estado] }))}>
                        {etiqueta}
                        {n !== null && (
                          <>
                            {" · "}
                            {cargado ? n : <SkeletonDato ancho="w-4" />}
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              contador={(
                <p role="status" aria-live="polite" className="inv-contador">
                  {cargado ? (
                    <>{totalFiltrado} de {totalGeneral}<span className="sr-only"> {totalGeneral === 1 ? "artículo" : "artículos"}</span></>
                  ) : <SkeletonDato ancho="w-[84px]" />}
                </p>
              )}
              engranaje={vista === "tabla" ? null : menuTabla}
              conmutador={conmutador}
              chips={<BarraChips chips={chips} onQuitar={quitarFiltro} onLimpiar={limpiarFiltros} hayFiltros={hayFiltros} />}
            />
          )}
          fila={(i) => (
            <>
              <MiniaturaArticulo nombre={i.name} imagenUrl={i.imageUrl} icono={i.category?.icon} apariencia={i} tamano="sm" className={cn(!i.active && "opacity-60")} />
              <span className={cn("flex min-w-0 flex-[1_1_180px] flex-col", !i.active && "opacity-70")}>
                <strong className="truncate text-sm font-semibold text-foreground">{i.name}</strong>
                <span className="truncate font-mono text-xs text-text-3">{i.sku} · {i.unit}</span>
                {i.category && <span className="truncate text-xs text-text-3">{i.category.name}</span>}
                <FechaReposicion fecha={i.restockDate} />
              </span>
              <span className="flex-none whitespace-nowrap text-[13.5px] font-semibold tabular-nums text-foreground">
                {i.stock} <span className="text-xs font-semibold text-text-3">/ mín. {i.minimumStock}</span>
              </span>
              <BadgeStock estado={estadoDeStock(i)} />
              {!i.active && <Chip tono="neutral">Inactivo</Chip>}
              <span className="min-w-[72px] text-right text-sm font-bold tabular-nums text-foreground">
                <span className="block text-xs font-normal text-text-3">Sin IVA</span>
                {formatearPrecioArticulo(BigInt(i.priceMinor), currency)}
              </span>
              {columnasVis.includes("precioConIva") && (
                <span className="min-w-[72px] text-right text-sm font-bold tabular-nums text-foreground">
                  <span className="block text-xs font-normal text-text-3">Con IVA</span>
                  {formatearPrecioArticulo(ivaDe(i), currency)}
                </span>
              )}
            </>
          )}
          tarjetas={(i) => (
            <div className="flex h-full w-full flex-col">
              <div className="relative">
                <MiniaturaArticulo nombre={i.name} imagenUrl={i.imageUrl} icono={i.category?.icon} apariencia={i} tamano="lg" className={cn(!i.active && "opacity-60")} />
                <span className="absolute bottom-2 left-2"><BadgeStock estado={estadoDeStock(i)} /></span>
                {!i.active && <span className="absolute bottom-2 right-2"><Chip tono="neutral">Inactivo</Chip></span>}
              </div>
              <div className={cn("flex flex-1 flex-col gap-1 p-3", !i.active && "opacity-70")}>
                <span className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-5 text-foreground">{i.name}</span>
                <span className="truncate font-mono text-xs text-text-3">{i.sku} · {i.unit}</span>
                {i.category && <span className="truncate text-xs text-text-3">{i.category.name}</span>}
                <FechaReposicion fecha={i.restockDate} />
                {/* `gap-1` + `pt-1`: al menos 8 px entre la última línea (SKU, categoría o reposición) y el separador. */}
                <span className="mt-auto flex flex-col pt-1">
                  <span className="flex flex-wrap items-end justify-between gap-x-2 border-t pt-2">
                    <span className="flex flex-col leading-tight">
                      <span className="text-[11.5px] text-text-3">Sin IVA</span>
                      <span className="text-base font-bold tabular-nums text-foreground">{formatearPrecioArticulo(BigInt(i.priceMinor), currency)}</span>
                    </span>
                    <span className="ml-auto flex flex-col items-end leading-tight">
                      <span className="text-[11.5px] text-text-3">Existencia</span>
                      <span className="flex items-center gap-1 text-base font-bold tabular-nums text-foreground">
                        {estadoDeStock(i) !== "normal" && (
                          <AlertTriangle className={cn("h-3.5 w-3.5 shrink-0", estadoDeStock(i) === "agotado" ? "text-danger-text" : "text-warning-text")} aria-hidden />
                        )}
                        {i.stock}
                      </span>
                    </span>
                  </span>
                </span>
              </div>
            </div>
          )}
        />
        {/* Al pie: aparece con la primera selección sin mover ninguna tarjeta. */}
        {haySeleccion && (
          <BarraSeleccion
            cantidad={seleccion.size}
            fueraDePagina={seleccion.size - items.filter((i) => seleccion.has(i.id)).length}
            totalResultados={totalFiltrado}
            ocupado={loteOcupado}
            onDesactivar={() => void desactivarSeleccion()}
            onExportar={exportarSeleccion}
            onEliminar={() => setEliminando([...seleccion].map((id) => {
              const articulo = vistosRef.current.get(id);
              return { id, name: articulo?.name ?? id };
            }))}
            onCancelar={cancelarSeleccion}
          />
        )}
        </div>
        </div>
        {hojaAbierta && (
          <HojaFiltros
            categorias={categoriasFiltro}
            familias={familiasSelector}
            filtros={filtros}
            conteos={conteos}
            sinDatos={pagina === null && !errorCarga}
            moneda={currency}
            puedeVerCostos={puedeEditarCosto}
            onCambio={setFiltros}
            onFecha={cambiarFecha}
            hayFiltros={hayFiltros}
            onLimpiar={limpiarFiltros}
            resultados={totalFiltrado}
            onCerrar={() => setHojaAbierta(false)}
          />
        )}
        </>}
      </div>
      <CajonDetalle
        abierto={Boolean(selectedId) && pestana === "articulos"}
        kicker="Artículo"
        titulo={seleccionado ? <>{seleccionado.name}{estadoSel && <BadgeStock estado={estadoSel} />}{!seleccionado.active && <Chip tono="neutral">Inactivo</Chip>}</> : "Artículo"}
        onCerrar={cerrar}
        retorno={retorno}
        sinRellenoVertical
      >
        {!seleccionado ? (
          <p className="py-4 text-sm text-text-3">{cargado ? "No se encontró el artículo." : "Cargando artículo…"}</p>
        ) : (
          <CajonArticulo
            key={seleccionado.id}
            item={seleccionado}
            puedeEditar={puedeEditar}
            puedeAjustar={puedeAjustar}
            categorias={categoriasSelector}
            familias={familiasSelector}
            currency={currency}
            puedeAdministrar={puedeImpuestos ?? puedeAdministrar}
            veImpuestos={veImpuestos}
            puedeEditarCosto={puedeEditarCosto}
            puedeAutorizarPrecio={puedeAutorizarPrecio}
            puedeEditarPrecio={puedeEditar}
            insignias={<>{estadoSel && <BadgeStock estado={estadoSel} />}{!seleccionado.active && <Chip tono="neutral">Inactivo</Chip>}</>}
            intencion={intencion?.id === seleccionado.id ? intencion.tipo : null}
            onIntencionAtendida={intencionAtendida}
            onCambio={load}
            onSucio={marcarSucio}
            onGuardado={() => {
              // Solo «Guardar» cierra el cajón; la pantalla avisa del éxito.
              sucioRef.current = false;
              setFeedback("Artículo actualizado: cambios guardados.");
              cerrarDetalle();
              void load();
            }}
          />
        )}
      </CajonDetalle>
      {pendiente && selectedId && (
        <ConfirmarDescartarDialog
          onSeguir={() => setPendiente(null)}
          onDescartar={() => { const accion = pendiente; sucioRef.current = false; setPendiente(null); accion(); }}
        />
      )}
      {eliminando && (
        <ConfirmarEliminarDialog articulos={eliminando} onCerrar={() => setEliminando(null)} onTerminado={eliminacionTerminada} />
      )}
      {reponiendo && (
        <ReponerDialog item={reponiendo} onCerrar={() => setReponiendo(null)} onGuardado={(modo) => {
          setReponiendo(null);
          setFeedback(modo === "llegada" ? "Llegada registrada. Se actualizó la existencia." : "Fecha de reposición guardada; la existencia no cambió.");
          void load();
        }} />
      )}
    </div>
  );
}
