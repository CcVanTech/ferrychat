/**
 * 080 — Lógica pura del panel «Pedidos» de la Bandeja (sin React ni red).
 *
 * Agrupar/filtrar/ordenar la lista, qué acción primaria toca por estado, qué
 * se puede editar, cómo se repite un pedido y los textos que se derivan de
 * los datos. Vive en `lib/` para probarla sin navegador.
 */
import { camposEditables, esSoloLectura, puedeVolverABorrador } from "@/lib/pedidos-edicion";
import { puedeTransicionar, type EstadoPedido } from "@/lib/pedidos-transiciones";
import { fechaCortaRelativa } from "@/lib/pedidos-fechas";

export type { EstadoPedido };
/** Folio único de un pedido en toda la UI («PED-AB12CD»). */
export { folioPedido } from "@/lib/eventos-hilo";
export type TipoEntrega = "retiro" | "domicilio";
export type TonoEstado = "neutral" | "success" | "warning" | "danger" | "info";

export const ESTADOS_PEDIDO: readonly EstadoPedido[] = [
  "borrador", "confirmado", "preparando", "entregado", "cancelado",
];

export const ETIQUETA_ESTADO: Record<EstadoPedido, string> = {
  borrador: "Borrador", confirmado: "Confirmado", preparando: "Preparando",
  entregado: "Entregado", cancelado: "Cancelado",
};

/** Confirmado y Entregado comparten verde: el texto y el icono los distinguen. */
export const TONO_ESTADO: Record<EstadoPedido, TonoEstado> = {
  borrador: "neutral", confirmado: "success", preparando: "warning",
  entregado: "success", cancelado: "danger",
};

export const ETIQUETA_TIPO: Record<TipoEntrega, string> = {
  retiro: "Retiro en tienda", domicilio: "Entrega a domicilio",
};
export const ETIQUETA_TIPO_CORTA: Record<TipoEntrega, string> = {
  retiro: "Retiro", domicilio: "A domicilio",
};

export const TEXTO_SOLO_LECTURA = "Para cambiarlos, reabre o crea otro pedido";
export const TEXTO_SOLO_LECTURA_CONFIRMADO = "Para cambiarlos, vuelve a borrador";
/** Pista de «solo lectura» según el estado: un confirmado se corrige volviendo a borrador. */
export const textoSoloLectura = (estado: string): string =>
  estado === "confirmado" ? TEXTO_SOLO_LECTURA_CONFIRMADO : TEXTO_SOLO_LECTURA;

/** Diálogo de «Volver a borrador» (solo desde confirmado). */
export const DIALOGO_VOLVER_BORRADOR = {
  titulo: "¿Volver el pedido a borrador?",
  texto: "Se devuelve el stock de los artículos y podrás editar artículos, tipo de entrega y dirección. Tendrás que confirmarlo de nuevo.",
  confirmar: "Volver a borrador",
  cancelar: "Cancelar",
  ocupado: "Volviendo a borrador…",
  pista: "Devuelve el stock y te deja editar artículos y entrega",
  aviso: "Pedido vuelto a borrador.",
  conflicto: "El pedido ya cambió de estado; se actualizó la vista.",
  error: "No se pudo volver el pedido a borrador. Vuelve a intentar.",
} as const;

export function plural(n: number, singular: string, plurales: string): string {
  return `${n} ${n === 1 ? singular : plurales}`;
}

export function esEstado(valor: string): valor is EstadoPedido {
  return (ESTADOS_PEDIDO as readonly string[]).includes(valor);
}

export const esEnCurso = (estado: string): boolean =>
  estado === "borrador" || estado === "confirmado" || estado === "preparando";

export type PedidoListado = {
  id: string;
  status: string;
  totalMinor: number;
  currency: string;
  createdAt: string;
  deliveryType?: string | null;
  lineCount?: number;
};

export const tipoDe = (p: { deliveryType?: string | null }): TipoEntrega =>
  p.deliveryType === "domicilio" ? "domicilio" : "retiro";

// ---------- filtros ----------

export type PeriodoFiltro = "hoy" | "7" | "30" | "todo";
export type TipoFiltro = "todos" | TipoEntrega;
export type FiltrosPedidos = {
  estados: EstadoPedido[];
  tipo: TipoFiltro;
  periodo: PeriodoFiltro;
};

export const FILTROS_DEFECTO: Readonly<FiltrosPedidos> = {
  estados: ["borrador", "confirmado", "preparando"],
  tipo: "todos",
  periodo: "todo",
};

export const filtrosPorDefecto = (): FiltrosPedidos => ({
  estados: [...FILTROS_DEFECTO.estados], tipo: "todos", periodo: "todo",
});

const mismoConjunto = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

/** Cuántos filtros difieren del valor por defecto (la insignia del botón «Filtros»). */
export function filtrosActivos(f: FiltrosPedidos): number {
  return (mismoConjunto(f.estados, FILTROS_DEFECTO.estados) ? 0 : 1)
    + (f.tipo !== FILTROS_DEFECTO.tipo ? 1 : 0)
    + (f.periodo !== FILTROS_DEFECTO.periodo ? 1 : 0);
}

/** Lee lo guardado en sessionStorage; cualquier forma rara vuelve al defecto. */
export function leerFiltros(crudo: string | null | undefined): FiltrosPedidos {
  if (!crudo) return filtrosPorDefecto();
  try {
    const j = JSON.parse(crudo) as Partial<FiltrosPedidos> | null;
    if (
      j && Array.isArray(j.estados) && j.estados.every((e) => typeof e === "string" && esEstado(e))
      && (j.tipo === "todos" || j.tipo === "retiro" || j.tipo === "domicilio")
      && (j.periodo === "hoy" || j.periodo === "7" || j.periodo === "30" || j.periodo === "todo")
    ) {
      return { estados: [...new Set(j.estados)] as EstadoPedido[], tipo: j.tipo, periodo: j.periodo };
    }
  } catch { /* JSON inválido */ }
  return filtrosPorDefecto();
}

export const guardarFiltrosTexto = (f: FiltrosPedidos): string => JSON.stringify(f);

const MS_DIA = 86_400_000;

function dentroDelPeriodo(creado: string, periodo: PeriodoFiltro, ahora: Date): boolean {
  if (periodo === "todo") return true;
  const t = new Date(creado);
  if (Number.isNaN(t.getTime())) return false;
  if (periodo === "hoy") return t.toDateString() === ahora.toDateString();
  const dias = periodo === "7" ? 7 : 30;
  const diff = ahora.getTime() - t.getTime();
  return diff <= dias * MS_DIA;
}

export function cumpleFiltros(p: PedidoListado, f: FiltrosPedidos, ahora: Date): boolean {
  return f.estados.some((e) => e === p.status)
    && (f.tipo === "todos" || tipoDe(p) === f.tipo)
    && dentroDelPeriodo(p.createdAt, f.periodo, ahora);
}

/** Más reciente primero; fecha ilegible al final. No muta. */
export function ordenarPorInstante<T>(items: readonly T[], instante: (item: T) => string): T[] {
  const ms = (s: string) => { const n = Date.parse(s); return Number.isNaN(n) ? -Infinity : n; };
  return [...items].sort((a, b) => ms(instante(b)) - ms(instante(a)));
}

export const ordenarRecientes = <T extends { createdAt: string }>(items: readonly T[]): T[] =>
  ordenarPorInstante(items, (i) => i.createdAt);

export type ListaAgrupada<T extends PedidoListado> = {
  enCurso: T[];
  anteriores: T[];
  /** Pedidos que pasan los filtros / pedidos totales. */
  visibles: number;
  total: number;
};

export function agruparPedidos<T extends PedidoListado>(
  pedidos: readonly T[], filtros: FiltrosPedidos, ahora: Date
): ListaAgrupada<T> {
  const pasan = ordenarRecientes(pedidos.filter((p) => cumpleFiltros(p, filtros, ahora)));
  return {
    enCurso: pasan.filter((p) => esEnCurso(p.status)),
    anteriores: pasan.filter((p) => !esEnCurso(p.status)),
    visibles: pasan.length,
    total: pedidos.length,
  };
}

/** Todos los pedidos ya terminados (entregado/cancelado), sin filtros. */
export const pedidosAnteriores = <T extends PedidoListado>(pedidos: readonly T[]): T[] =>
  ordenarRecientes(pedidos.filter((p) => !esEnCurso(p.status)));

/** Filtro por estado del historial (los pedidos anteriores ya no están en curso). */
export type FiltroHistorial = "todos" | "entregado" | "cancelado";
export const FILTROS_HISTORIAL: ReadonlyArray<{ valor: FiltroHistorial; etiqueta: string }> = [
  { valor: "todos", etiqueta: "Todos" },
  { valor: "entregado", etiqueta: "Entregados" },
  { valor: "cancelado", etiqueta: "Cancelados" },
];

/** Aplica el filtro del historial; «todos» deja la lista tal cual. */
export function filtrarHistorial<T extends { status: string }>(pedidos: readonly T[], filtro: FiltroHistorial): T[] {
  return filtro === "todos" ? [...pedidos] : pedidos.filter((p) => p.status === filtro);
}

/** Cuántos pedidos cae en cada chip del historial. */
export function conteosHistorial(pedidos: readonly { status: string }[]): Record<FiltroHistorial, number> {
  return {
    todos: pedidos.length,
    entregado: pedidos.filter((p) => p.status === "entregado").length,
    cancelado: pedidos.filter((p) => p.status === "cancelado").length,
  };
}

export const hayBorrador = (pedidos: readonly { status: string }[]): boolean =>
  pedidos.some((p) => p.status === "borrador");

/** Con exactamente 1 pedido en curso, la pestaña abre directo su detalle. */
export function pedidoQueAbreDirecto(pedidos: readonly PedidoListado[]): string | null {
  const vivos = pedidos.filter((p) => esEnCurso(p.status));
  return vivos.length === 1 ? vivos[0]!.id : null;
}

/**
 * ¿Debe la pestaña abrir directo el único pedido en curso? Se reevalúa cada
 * vez que cambian los datos, pero jamás si la persona ya navegó a mano.
 */
export function idAperturaDirecta(pedidos: readonly PedidoListado[], navegado: boolean): string | null {
  return navegado ? null : pedidoQueAbreDirecto(pedidos);
}

/** Pedidos en curso, el más reciente primero («Pedidos actuales»). */
export const pedidosActuales = <T extends PedidoListado>(pedidos: readonly T[]): T[] =>
  ordenarRecientes(pedidos.filter((p) => esEnCurso(p.status)));

// ---------- minipista de progreso ----------

export const FLUJO_PEDIDO: readonly EstadoPedido[] = ["borrador", "confirmado", "preparando", "entregado"];

/**
 * Minipista de 4 tramos: cuántos están encendidos y el texto accesible
 * («paso 2 de 4»). Un pedido cancelado no enciende ninguno.
 */
export function minipista(estado: string): {
  encendidos: boolean[]; paso: number; total: number; texto: string; etiquetaPaso: string;
} {
  const total = FLUJO_PEDIDO.length;
  const i = (FLUJO_PEDIDO as readonly string[]).indexOf(estado);
  if (i < 0) {
    return {
      encendidos: FLUJO_PEDIDO.map(() => false), paso: 0, total,
      texto: estado === "cancelado" ? "cancelado" : "sin progreso",
      etiquetaPaso: esEstado(estado) ? ETIQUETA_ESTADO[estado] : "",
    };
  }
  return {
    encendidos: FLUJO_PEDIDO.map((_, n) => n <= i), paso: i + 1, total, texto: `paso ${i + 1} de ${total}`,
    etiquetaPaso: ETIQUETA_ESTADO[FLUJO_PEDIDO[i]!],
  };
}

/** Texto del botón de acción mientras la petición está en vuelo. */
export const ETIQUETA_ACCION_EN_CURSO: Record<string, string> = {
  confirmar: "Confirmando…", preparando: "Preparando…", entregado: "Entregando…", reabrir: "Reabriendo…",
  cancelar: "Cancelando…", volver_borrador: "Volviendo a borrador…",
};

/** Etiqueta del botón primario: la de la acción, o su gerundio mientras la petición está en vuelo. */
export function etiquetaAccion(accion: AccionPedido, enVuelo: boolean): string {
  return enVuelo ? (ETIQUETA_ACCION_EN_CURSO[accion] ?? "Un momento…") : ETIQUETA_ACCION[accion];
}

/**
 * Detalle que el servidor devuelve junto a una transición o edición. Si la
 * respuesta no lo trae (servidor viejo) o viene torcido, null y la pantalla
 * relee el pedido. Así cada acción refresca al instante con lo que dijo el
 * servidor, sin esperar al SSE.
 */
export function detalleDeRespuesta<T extends { order: { status: string }; lines: unknown[] }>(data: unknown): T | null {
  if (!data || typeof data !== "object") return null;
  const d = (data as { detalle?: unknown }).detalle ?? data;
  if (!d || typeof d !== "object") return null;
  const { order, lines } = d as { order?: { status?: unknown }; lines?: unknown };
  if (!order || typeof order.status !== "string" || !esEstado(order.status) || !Array.isArray(lines)) return null;
  return d as T;
}

/**
 * Qué decir cuando la lista no muestra pedidos: con filtros de la persona,
 * «no hay con estos filtros»; sin filtros pero con pedidos terminados,
 * «sin pedidos en curso» y se ofrece ver los anteriores.
 */
export function vacioDeLista(
  filtrosActivosN: number, visibles: number, nAnteriores: number, total: number
): "filtros" | "sin-en-curso" | null {
  if (visibles > 0 || total === 0) return null;
  if (filtrosActivosN === 0 && nAnteriores > 0) return "sin-en-curso";
  return "filtros";
}

const MS_DIA_RESUMEN = 86_400_000;

/**
 * «3 pedidos · $1,200.00 · último hace 2 días · suele a domicilio». Cuenta los
 * pedidos no cancelados; el total suma lo ya confirmado (un borrador aún no
 * tiene total). Vacío si no hay pedidos que contar.
 */
export function resumenPedidos(
  pedidos: readonly PedidoListado[], ahora: Date, formato: (centavos: number, moneda: string) => string
): string {
  const ps = pedidos.filter((p) => p.status !== "cancelado");
  if (ps.length === 0) return "";
  const total = ps.filter((p) => p.status !== "borrador").reduce((s, p) => s + p.totalMinor, 0);
  const tiempos = ps.map((p) => Date.parse(p.createdAt)).filter((t) => !Number.isNaN(t));
  let ultimo = "";
  if (tiempos.length) {
    const dias = Math.max(0, Math.floor((ahora.getTime() - Math.max(...tiempos)) / MS_DIA_RESUMEN));
    ultimo = dias === 0 ? "último hoy" : dias < 99 ? `último hace ${plural(dias, "día", "días")}` : "";
  }
  const domicilios = ps.filter((p) => tipoDe(p) === "domicilio").length;
  const suele = domicilios > ps.length - domicilios ? "suele a domicilio" : "suele a retiro";
  return [plural(ps.length, "pedido", "pedidos"), formato(total, ps[0]!.currency), ultimo, suele]
    .filter(Boolean).join(" · ");
}

export function paginar<T>(items: readonly T[], tamano = 10): { visibles: T[]; total: number; hayMas: boolean } {
  return { visibles: items.slice(0, tamano), total: items.length, hayMas: items.length > tamano };
}

/**
 * Línea 2 de una fila: «Retiro · Hoy · 09:40 · 3 artículos». Con `conTipo`
 * en false se omite «Retiro» (la fila lo pinta aparte, con su icono).
 */
export function textoLinea2(p: PedidoListado, ahora: Date, conTipo = true, zona?: string): string {
  const partes = [conTipo ? ETIQUETA_TIPO_CORTA[tipoDe(p)] : "", fechaCortaRelativa(p.createdAt, ahora, zona)];
  if (typeof p.lineCount === "number") partes.push(plural(p.lineCount, "artículo", "artículos"));
  return partes.filter(Boolean).join(" · ");
}

export function textoTotal(p: { status: string; totalMinor: number }, formato: (c: number) => string): string {
  return p.status === "borrador" ? "Por confirmar" : formato(p.totalMinor);
}

// ---------- acciones por estado ----------

export type AccionPedido = "confirmar" | "preparando" | "entregado" | "repetir" | "reabrir" | "volver_borrador";

/** Una acción primaria por estado, con una secundaria cuando corresponde. */
export function accionesDeBarra(estado: EstadoPedido): { primaria: AccionPedido; secundaria?: AccionPedido } {
  switch (estado) {
    case "borrador": return { primaria: "confirmar" };
    case "confirmado": return puedeVolverABorrador(estado)
      ? { primaria: "preparando", secundaria: "volver_borrador" }
      : { primaria: "preparando" };
    case "preparando": return { primaria: "entregado" };
    case "entregado": return { primaria: "repetir" };
    case "cancelado": return { primaria: "reabrir", secundaria: "repetir" };
  }
}

export const ETIQUETA_ACCION: Record<AccionPedido, string> = {
  confirmar: "Confirmar pedido", preparando: "Preparar pedido", entregado: "Entregar pedido",
  repetir: "Repetir pedido", reabrir: "Reabrir como borrador", volver_borrador: "Volver a borrador",
};

export const puedeCancelar = (estado: EstadoPedido): boolean => puedeTransicionar(estado, "cancelado");

export type PermisosEdicion = {
  articulos: boolean; tipo: boolean; direccionNota: boolean; soloLectura: boolean;
};

export function permisosDeEdicion(estado: EstadoPedido): PermisosEdicion {
  const campos = camposEditables(estado);
  return {
    articulos: campos.includes("lines"),
    tipo: campos.includes("deliveryType"),
    direccionNota: campos.includes("deliveryAddress") || campos.includes("note"),
    soloLectura: esSoloLectura(estado),
  };
}

/** Borrador (editable): tarjetas con stepper; el resto (solo lectura): tabla compacta. */
export const vistaDeArticulos = (estado: EstadoPedido): "tarjetas" | "tabla" =>
  permisosDeEdicion(estado).articulos ? "tarjetas" : "tabla";

/** La dirección y notas arrancan abiertas si el pedido sigue vivo. */
export const seccionDireccionAbierta = (estado: EstadoPedido): boolean => esEnCurso(estado);

export const tituloDireccion = (tipo: TipoEntrega): string =>
  tipo === "domicilio" ? "Dirección y notas" : "Notas";

/** Domicilio sin dirección no se puede guardar (el servidor responde 422). */
export const direccionValida = (tipo: TipoEntrega, direccion: string): boolean =>
  tipo === "retiro" || direccion.trim().length > 0;

// ---------- renglones y totales ----------

export function metaDeLineas(lineas: readonly { quantity: number }[]): string {
  const unidades = lineas.reduce((s, l) => s + l.quantity, 0);
  return `${plural(lineas.length, "artículo", "artículos")} · ${plural(unidades, "unidad", "unidades")}`;
}

export type ArticuloCatalogo = { id: string; name: string; stock: number; active: boolean };
export type LineaParaRepetir = { inventoryItemId: string; name: string; quantity: number };

/**
 * «Repetir pedido»: copia los renglones cuyo artículo sigue activo y con
 * existencia. Lo inactivo/agotado/borrado se descarta y se nombra; si hay
 * menos de lo que pedía el pedido original, la cantidad se ajusta al stock.
 */
export function lineasParaRepetir(
  lineas: readonly LineaParaRepetir[], catalogo: readonly ArticuloCatalogo[]
): { lines: { inventoryItemId: string; quantity: number }[]; sinStock: string[]; ajustados: string[] } {
  const porId = new Map(catalogo.map((a) => [a.id, a]));
  const lines: { inventoryItemId: string; quantity: number }[] = [];
  const sinStock: string[] = [];
  const ajustados: string[] = [];
  const vistos = new Set<string>();
  for (const l of lineas) {
    const a = porId.get(l.inventoryItemId);
    if (!a || !a.active || a.stock < 1) { sinStock.push(l.name); continue; }
    if (vistos.has(l.inventoryItemId)) continue;
    vistos.add(l.inventoryItemId);
    const quantity = Math.min(l.quantity, a.stock);
    if (quantity < l.quantity) ajustados.push(l.name);
    lines.push({ inventoryItemId: l.inventoryItemId, quantity });
  }
  return { lines, sinStock, ajustados };
}

export function avisoRepetir(r: { sinStock: string[]; ajustados: string[] }): string {
  const partes: string[] = [];
  if (r.sinStock.length) partes.push(`Sin stock: ${r.sinStock.join(", ")} (no se agregó)`);
  if (r.ajustados.length) partes.push(`Cantidad ajustada al stock: ${r.ajustados.join(", ")}`);
  return partes.join(". ");
}

/** Texto del 409 `insufficient_stock` nombrando el artículo (`error.details.items`). */
export function textoStockInsuficiente(
  items: readonly { name: string; disponible: number; pedido: number }[] | undefined
): string {
  const it = items?.[0];
  if (!it) return "No hay existencias suficientes; el pedido no se confirmó.";
  return `No hay suficiente de «${it.name}»: quedan ${it.disponible}, el pedido pide ${it.pedido}.`;
}

// ---------- cambios del pedido ----------

export type EventoEstado = { id: string; fromStatus: string | null; toStatus: string; occurredAt: string };
export type EventoCambio = { id: string; kind: string; occurredAt: string };
export type CambioDePedido = { id: string; texto: string; occurredAt: string };

const TEXTO_CAMBIO: Record<string, string> = {
  direccion: "Dirección cambiada", fecha: "Fecha de entrega cambiada", nota: "Nota cambiada",
  tipo: "Tipo de entrega cambiado", lineas: "Artículos cambiados",
  modalidad: "Modalidad de cobro cambiada",
  responsable_cobro: "Responsable de cobro cambiado",
  abono_registrado: "Abono registrado", abono_anulado: "Abono anulado",
  devolucion_registrada: "Devolución registrada", devolucion_anulada: "Devolución anulada",
};

/** Historial de estados + cambios de campos, el más reciente primero. */
export function cambiosDelPedido(
  history: readonly EventoEstado[], changes: readonly EventoCambio[] | undefined
): CambioDePedido[] {
  const deEstado = history.map((h) => ({
    id: `e:${h.id}`, occurredAt: h.occurredAt,
    texto: h.fromStatus === null && h.toStatus === "borrador"
      ? "Borrador creado"
      : (ETIQUETA_ESTADO[h.toStatus as EstadoPedido] ?? h.toStatus),
  }));
  const deCampo = (changes ?? []).map((c) => ({
    id: `c:${c.id}`, occurredAt: c.occurredAt, texto: TEXTO_CAMBIO[c.kind] ?? "Pedido editado",
  }));
  return ordenarPorInstante([...deEstado, ...deCampo], (c) => c.occurredAt);
}

// ---------- pestaña recordada ----------

export type PestanaPanel = "detalles" | "pedidos";
export const leerPestana = (v: string | null | undefined): PestanaPanel =>
  v === "pedidos" ? "pedidos" : "detalles";

/** «Guardar y preparar»: la transición solo corre si el guardado salió bien. */
export async function guardarLuegoAccion(guardar: () => Promise<boolean>, luego: () => Promise<void>): Promise<boolean> {
  if (!(await guardar())) return false;
  await luego();
  return true;
}

/** Copia texto; true solo si el portapapeles lo aceptó (sin éxito no hay aviso). */
export async function copiarTexto(
  texto: string,
  escribir: ((t: string) => Promise<void>) | undefined = typeof navigator !== "undefined" ? navigator.clipboard?.writeText?.bind(navigator.clipboard) : undefined,
): Promise<boolean> {
  if (!escribir) return false;
  try { await escribir(texto); return true; } catch { return false; }
}

/** El primario pasa a «Guardar y preparar» con cambios pendientes de dirección/nota y preparar permitido. */
export function esGuardarYPreparar(primaria: AccionPedido, hayCambios: boolean, direccionNotaEditable: boolean): boolean {
  return primaria === "preparando" && hayCambios && direccionNotaEditable;
}

export const ETIQUETA_GUARDAR_Y_PREPARAR = "Guardar y preparar";
export const ETIQUETA_GUARDANDO_Y_PREPARANDO = "Guardando…";
export const RUTA_TODOS_LOS_PEDIDOS = "/orders";
