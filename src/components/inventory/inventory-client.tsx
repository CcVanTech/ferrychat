"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownUp, Download, Package, Pencil, Plus, Search, Upload } from "lucide-react";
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
import { fechaCortaConAnio, fechaCortaRelativa, fechaYHoraDePedido, horaDePedido } from "@/lib/pedidos-fechas";
import { FILTRO_TODOS, filtrarListado } from "@/lib/listado";
import { compararInstante, compararNumero, compararTexto } from "@/lib/orden-listado";
import { BarraListado } from "@/components/lista/barra-listado";
import { CajonDetalle, useDetalleHash } from "@/components/lista/cajon-detalle";
import { FiltroFechaSelector } from "@/components/lista/filtro-fecha";
import { VistaConmutable, type ColumnaVista } from "@/components/lista/vista-conmutable";
import { EnlaceDescarga, ImportarInventarioDialog } from "@/components/inventory/importar-inventario-dialog";
import { CrearArticuloDialog } from "@/components/inventory/crear-articulo-dialog";
import { DatosArticulo } from "@/components/inventory/editar-articulo-inline";
import { BarraSeleccion } from "@/components/inventory/barra-seleccion";
import { ConfirmarEliminarDialog, type ArticuloAEliminar } from "@/components/inventory/confirmar-eliminar-dialog";
import { MenuFila } from "@/components/inventory/menu-fila";
import { MenuTabla } from "@/components/inventory/menu-tabla";
import { fijarActivo } from "@/components/inventory/acciones-articulo";
import { MovimientosGlobal, TrazabilidadArticulo } from "@/components/inventory/movimientos";
import { dentroDeRango, rangoDeFiltro, type FiltroFecha } from "@/lib/filtro-fechas";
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
};

const ETIQUETA_ESTADO: Record<EstadoDeStock, string> = {
  normal: "Disponible",
  bajo: ETIQUETA_ESTADO_DE_STOCK.bajo ?? "Stock bajo",
  agotado: ETIQUETA_ESTADO_DE_STOCK.agotado ?? "Agotado",
};
/** Del más urgente al más holgado: ordenar por estado agrupa lo que pide atención. */
const RANGO_ESTADO: Record<EstadoDeStock, number> = { agotado: 0, bajo: 1, normal: 2 };
const FILTROS = [
  { valor: FILTRO_TODOS, etiqueta: "Todo el stock" },
  { valor: "normal", etiqueta: ETIQUETA_ESTADO.normal },
  { valor: "bajo", etiqueta: ETIQUETA_ESTADO.bajo },
  { valor: "agotado", etiqueta: ETIQUETA_ESTADO.agotado },
];

/** «Disponible» va en azul info; bajo en ámbar y agotado en rojo. */
const TONO_STOCK: Record<EstadoDeStock, TonoStatus> = {
  normal: "info",
  bajo: "warning",
  agotado: "danger",
};

function BadgeStock({ estado }: { estado: EstadoDeStock }) {
  return <StatusChip tono={TONO_STOCK[estado]}>{ETIQUETA_ESTADO[estado]}</StatusChip>;
}

type Pestana = "articulos" | "movimientos";

export function InventoryClient({ currency }: { currency: string }) {
  const [items, setItems] = useState<Articulo[]>([]);
  const [cargado, setCargado] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const [pestana, setPestana] = useState<Pestana>("articulos");
  // El enlace de Exportar de Movimientos depende de sus filtros; lo reporta su pestaña.
  const [hrefExportMovimientos, setHrefExportMovimientos] = useState("/api/inventory/movements/export.csv");
  const [creating, setCreating] = useState(false);
  const [importando, setImportando] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState(FILTRO_TODOS);
  const [fecha, setFecha] = useState<FiltroFecha>({ tipo: "todas" });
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

  const load = useCallback(async () => {
    const response = await fetch("/api/inventory").catch(() => null);
    if (!response?.ok) {
      setFeedback("No se pudo cargar el inventario.");
      return;
    }
    const data = await response.json() as { items: Articulo[] };
    setItems(data.items);
    setCargado(true);
  }, []);

  useEffect(() => { void load(); }, [load]);
  // El filtro de fecha se recuerda por pantalla; llega tras montar.
  useEffect(() => { setFecha(leerFiltroFecha("inventario")); }, []);
  useEffect(() => { reiniciarAjuste(); setMensajeAjuste(""); setEditando(false); }, [selectedId]);
  // Las columnas elegidas son del navegador: llegan tras montar.
  useEffect(() => { setColumnasVis(leerColumnas()); }, []);
  // La pestaña vive en la URL (`?vista=movimientos`) y se lee tras montar.
  useEffect(() => {
    setPestana(new URL(window.location.href).searchParams.get("vista") === "movimientos" ? "movimientos" : "articulos");
  }, []);
  function elegirPestana(siguiente: Pestana) {
    setPestana(siguiente);
    const url = new URL(window.location.href);
    if (siguiente === "movimientos") url.searchParams.set("vista", "movimientos");
    else url.searchParams.delete("vista");
    window.history.replaceState(null, "", url);
  }

  function altaGuardada() {
    setCreating(false);
    setFeedback("Artículo agregado al catálogo.");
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
    const ok = await fijarActivo(item.id, activar);
    setFeedback(ok
      ? (activar ? "Artículo reactivado." : "Artículo desactivado.")
      : "No se pudo actualizar el artículo. Intenta de nuevo.");
    if (ok) void load();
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
    setFecha(siguiente);
    guardarFiltroFecha(siguiente, "inventario");
  }

  const visibles = useMemo(() => {
    const porTextoYEstado = filtrarListado(items, {
      texto, filtro,
      textosDe: (i) => [i.sku, i.name],
      filtroDe: (i) => estadoDeStock(i),
    });
    // La columna «Actualizado» es la fecha con la que se filtra el catálogo.
    const rango = rangoDeFiltro(fecha.tipo, {
      ahora: new Date(), desde: fecha.desde, hasta: fecha.hasta,
    });
    return rango ? porTextoYEstado.filter((i) => dentroDeRango(i.updatedAt, rango)) : porTextoYEstado;
  }, [items, texto, filtro, fecha]);
  const seleccionado = items.find((i) => i.id === selectedId) ?? null;
  const ahora = new Date();

  // Cambiar de pestaña, filtro, búsqueda, fecha o vista descarta la selección.
  useEffect(() => { setSeleccion(new Set()); }, [pestana, texto, filtro, fecha, vista]);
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
    { id: "sku", titulo: "SKU", orden: (a, b) => compararTexto(a.sku, b.sku), celda: (i) => <span className="whitespace-nowrap font-mono text-xs">{i.sku}</span> },
    { id: "producto", titulo: "Producto", orden: (a, b) => compararTexto(a.name, b.name), celda: (i) => <span className="text-foreground">{i.name}</span> },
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
  const idColumna = columnas.some((c) => c.id === "sku") ? "sku" : columnas[0]?.id;
  const conSeleccion = seleccionMultiple && vista === "tabla";
  // El engranaje va en el encabezado de la columna «⋯» (Tabla) o junto al conmutador (Lista y Tarjetas): uno solo visible.
  const menuTabla = (
    <MenuTabla
      esTabla={vista === "tabla"}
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
      description="Ningún artículo coincide con la búsqueda, el estado o la fecha."
      action={<Button size="sm" variant="outline" onClick={() => { setTexto(""); setFiltro(FILTRO_TODOS); cambiarFecha({ tipo: "todas" }); }}>Limpiar búsqueda</Button>} />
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
              : "Cada entrada, salida y ajuste de existencias, con su saldo resultante."}
          </p>
        </div>
        {/* Exportar está en ambas pestañas; Importar y Agregar solo aplican al catálogo. */}
        <div className="flex flex-wrap items-center gap-2">
          {pestana === "articulos" && (
            <Button size="sm" variant="outline" onClick={() => setImportando(true)}>
              <Upload className="mr-1.5 h-4 w-4" /> Importar
            </Button>
          )}
          <EnlaceDescarga href={pestana === "articulos" ? "/api/inventory/export.csv" : hrefExportMovimientos}>
            <Download className="mr-1.5 h-4 w-4" /> Exportar
          </EnlaceDescarga>
          {pestana === "articulos" && (
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Agregar artículo
            </Button>
          )}
        </div>
      </header>
      {importando && (
        <ImportarInventarioDialog currency={currency} onClose={() => setImportando(false)}
          onImported={() => { setFeedback("Catálogo importado."); void load(); }} />
      )}
      {feedback && <p role="status" className="shrink-0 border-b px-4 py-2 text-sm text-text-2">{feedback}</p>}
      <div role="tablist" aria-label="Secciones de inventario" className="flex shrink-0 gap-1 border-b px-4 pt-2 sm:px-6">
        {([["articulos", "Artículos"], ["movimientos", "Movimientos"]] as const).map(([id, etiqueta]) => (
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
        {pestana === "movimientos" ? <MovimientosGlobal onExportar={setHrefExportMovimientos} /> : <>
        {creating && (
          <CrearArticuloDialog currency={currency} onCerrar={() => setCreating(false)} onCreado={altaGuardada} />
        )}
        <VistaConmutable
          pantalla="inventario"
          titulo="Inventario"
          items={visibles}
          claveDe={(i) => i.id}
          instantDe={(i) => i.updatedAt}
          columnas={columnas}
          idColumna={idColumna}
          seleccionadoId={selectedId}
          onAbrir={abrir}
          onVista={setVista}
          controles={vista === "tabla" ? undefined : menuTabla}
          encabezadoAccion={vista === "tabla" ? menuTabla : undefined}
          seleccion={conSeleccion ? {
            ids: seleccion,
            etiqueta: (i) => `Seleccionar ${i.name}`,
            onAlternar: alternarSeleccion,
            onVarios: seleccionarVarios,
          } : undefined}
          accionFila={(i, variante) => (
            <MenuFila
              nombre={i.name}
              activo={i.active}
              className={variante === "tabla" ? undefined : "bg-card"}
              onEditar={() => abrirArticulo(i.id, "editar")}
              onAjustar={() => abrirArticulo(i.id, "ajustar")}
              onAlternarActivo={() => void alternarActivo(i)}
              onEliminar={() => setEliminando([{ id: i.id, name: i.name }])}
            />
          )}
          vacio={vacio}
          sustantivo={{ singular: "artículo", plural: "artículos" }}
          reinicio={`${texto}|${filtro}|${fecha.tipo}|${fecha.desde ?? ""}|${fecha.hasta ?? ""}`}
          barra={
            <>
              <BarraListado
                placeholder="Buscar por SKU o producto"
                valor={texto}
                onCambio={setTexto}
                filtros={FILTROS}
                filtro={filtro}
                onFiltro={setFiltro}
                etiquetaFiltro="Filtrar por estado de stock"
                conteo={{ visibles: visibles.length, total: items.length }}
                fecha={<FiltroFechaSelector valor={fecha} onCambio={cambiarFecha} />}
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
              <time dateTime={i.updatedAt} className="w-[50px] flex-none font-mono text-[13px] tabular-nums text-text-3">{horaDePedido(i.updatedAt)}</time>
              <span className="flex min-w-0 flex-[1_1_180px] flex-col">
                <strong className="truncate text-sm font-semibold text-foreground">{i.name}</strong>
                <span className="truncate font-mono text-xs text-text-3">{i.sku} · {i.unit}</span>
              </span>
              <span className="flex-none whitespace-nowrap text-[13.5px] font-semibold tabular-nums text-foreground">
                {i.stock} <span className="text-xs font-semibold text-text-3">/ mín. {i.minimumStock}</span>
              </span>
              <BadgeStock estado={estadoDeStock(i)} />
              <span className="min-w-[72px] text-right text-sm font-bold tabular-nums text-foreground">{formatMoneyCents(i.priceMinor, currency)}</span>
            </>
          )}
          tarjetas={(i) => (
            <div className="flex h-full w-full flex-col gap-2">
              <div className="flex items-start justify-between gap-2 pr-8">
                <span className="line-clamp-2 min-w-0 text-sm font-semibold text-foreground">{i.name}</span>
                <span className="shrink-0"><BadgeStock estado={estadoDeStock(i)} /></span>
              </div>
              <span className="truncate font-mono text-xs text-text-3">{i.sku} · {i.unit}</span>
              <div className="mt-auto flex items-end justify-between gap-2">
                <span className="text-xl font-bold tabular-nums text-foreground">
                  {i.stock} <span className="text-xs font-semibold text-text-3">/ mín. {i.minimumStock}</span>
                </span>
                <span className="text-sm font-semibold tabular-nums text-foreground">{formatMoneyCents(i.priceMinor, currency)}</span>
              </div>
              <span className="text-[11px] text-text-3">Actualizado {fechaCortaRelativa(i.updatedAt, ahora)}</span>
            </div>
          )}
        />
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
            <DatosArticulo
              key={seleccionado.id}
              item={seleccionado}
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
