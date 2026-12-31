import { delta, type AdRowDto, type AdsBlockDto, type Comparable, type FunnelStepDto, type RateDto, type SourceRowDto } from "@/lib/analytics";
import { LOCALE_NUMEROS } from "@/lib/region";
import { etiquetaDeOrigen, titularDeOrigen } from "@/lib/anuncios";
import { MESES_CORTOS } from "@/lib/fechas";

/**
 * #14 — Lógica pura de la pantalla Resultados (se prueba sin navegador).
 *
 * Aquí viven las decisiones que la UI no debe redecidir en cada componente:
 * cómo se lee una variación, cuál es la mayor caída del embudo, qué marcas
 * caben en el eje de la gráfica, cómo se juntan origen y anuncio en una sola
 * tabla y cómo se dibuja la mini gráfica de cada cifra.
 */

/* ── Comparación en palabras ─────────────────────────────────────── */

export type Tono = "mejor" | "peor" | "neutro";
export type Direccion = "sube" | "baja" | "igual" | "sin";

export type Comparacion = {
  /** «12 % más · antes $132,400.00» */
  texto: string;
  /** Lo que cabe en la píldora: «+12 %», «−8 %», «Igual» o «antes $100». */
  corto: string;
  /** La dirección va también en icono y palabra: nunca solo en color. */
  direccion: Direccion;
  tono: Tono;
  variacion: number;
};

/**
 * El color de mejor/peor nunca es el único indicador (el texto ya dice «más»
 * o «menos» y la UI añade flecha). `invertir` es para las medidas donde bajar
 * es bueno (tratos perdidos, saldo por cobrar…): ahí un «menos» es «mejor».
 */
export function tonoDeDelta(d: number, invertir = false): Tono {
  if (d === 0) return "neutro";
  return (d > 0) !== invertir ? "mejor" : "peor";
}

/**
 * Una variación legible con su valor anterior real. Sin base previa
 * (`previous <= 0`) devuelve `null`: cada vista distingue base ausente o
 * importe anterior conocido sin porcentaje comparable.
 */
export function comparacionEnPalabras(
  c: Comparable | null | undefined,
  opts: { formatoAnterior?: (n: number) => string; invertir?: boolean } = {}
): Comparacion | null {
  if (!c || c.previous <= 0) return null;
  const d = delta(c);
  if (d === null) return null;
  const antes = opts.formatoAnterior ? opts.formatoAnterior(c.previous) : String(c.previous);
  // Pasar de positivo a negativo no se resume con un porcentaje: un -150 %
  // engaña. Se muestra el valor anterior sin porcentaje ni flecha.
  if (c.current < 0) {
    return { texto: `antes ${antes}`, corto: `antes ${antes}`, direccion: "sin", tono: "peor", variacion: 0 };
  }
  const variacion = d;
  if (variacion === 0) {
    return { texto: `igual · antes ${antes}`, corto: "Igual", direccion: "igual", tono: "neutro", variacion };
  }
  // Un 1000 % o más (o su simétrico) es más ruido que información: se muestra
  // solo el valor anterior, sin porcentaje ni flecha.
  if (Math.abs(variacion) >= 1000) {
    return { texto: `antes ${antes}`, corto: `antes ${antes}`, direccion: "sin", tono: "neutro", variacion };
  }
  const palabra = variacion > 0 ? "más" : "menos";
  return {
    texto: `${Math.abs(variacion)} % ${palabra} · antes ${antes}`,
    corto: `${variacion > 0 ? "+" : "−"}${Math.abs(variacion)} %`,
    direccion: variacion > 0 ? "sube" : "baja",
    tono: tonoDeDelta(variacion, opts.invertir),
    variacion,
  };
}

/* ── Textos y formatos ───────────────────────────────────────────── */

/** Tamaño de los importes de una fila; en teléfono cabe en media pantalla. */
export function tamanoImporteImportante(maxLongitud: number): string {
  if (maxLongitud <= 9) return "text-[21px] sm:text-[27px]";
  if (maxLongitud <= 11) return "text-[21px] sm:text-[25px]";
  if (maxLongitud <= 12) return "text-[21px] sm:text-[23px]";
  return "text-[19px] sm:text-[21px]";
}

/**
 * Separa los decimales de un importe ya formateado para pintarlos más chicos.
 * Las monedas sin decimales (y los conteos) quedan enteros.
 */
export function partesImporte(texto: string): { entero: string; decimal: string } {
  const m = /^(.*\d)([.,]\d{2})$/.exec(texto);
  return m ? { entero: m[1]!, decimal: m[2]! } : { entero: texto, decimal: "" };
}

/** «0,5 días», «1 día», «3,2 días». Coma decimal, sin depender del locale cargado. */
export function formatearDias(n: number): string {
  const redondeado = Math.round(n * 10) / 10;
  return `${String(redondeado).replace(".", ",")} ${redondeado === 1 ? "día" : "días"}`;
}

/** La muestra siempre acompaña a la tasa; con muestra chica se marca, no se calla. */
export function textoMuestra(rate: RateDto, unidad: string, unidadUno?: string): string {
  const u = rate.sample === 1 && unidadUno ? unidadUno : unidad;
  return `de ${rate.sample} ${u}${rate.reliable ? "" : " · muestra chica"}`;
}

/** Etiqueta corta de un bucket para el eje, según la granularidad del periodo. */
export function etiquetaBucket(
  bucket: string,
  granularity: "day" | "month",
  anioHoy: number
): string {
  if (granularity === "month" || /^\d{4}-\d{2}$/.test(bucket)) {
    const [anio, mes] = bucket.split("-");
    const m = Number(mes);
    return `${MESES_CORTOS[m - 1] ?? ""} ${(anio ?? "").slice(2)}`;
  }
  const [anio, mes, dia] = bucket.split("-");
  const m = Number(mes);
  const base = `${Number(dia)} ${MESES_CORTOS[m - 1] ?? ""}`;
  return Number(anio) === anioHoy ? base : `${base} ${(anio ?? "").slice(2)}`;
}

/** «9–15 dic», «24 nov – 23 dic»; el año solo aparece si el rango cruza de uno a otro. */
export function rangoCorto(from: string, to: string): string {
  const [a1, m1, d1] = from.split("-").map(Number) as [number, number, number];
  const [a2, m2, d2] = to.split("-").map(Number) as [number, number, number];
  const mes = (m: number) => MESES_CORTOS[m - 1] ?? "";
  if (from === to) return `${d1} ${mes(m1)}`;
  if (a1 !== a2) return `${d1} ${mes(m1)} ${a1} – ${d2} ${mes(m2)} ${a2}`;
  if (m1 === m2) return `${d1}–${d2} ${mes(m1)}`;
  return `${d1} ${mes(m1)} – ${d2} ${mes(m2)}`;
}

/* ── Marcas del eje ──────────────────────────────────────────────── */

/**
 * Qué etiquetas del eje caben sin tocarse, a intervalos REGULARES.
 *
 * Prueba pasos crecientes (1, 2, 3…) y devuelve los índices 0, paso, 2·paso…
 * del primer paso cuyas etiquetas no se montan entre sí. `ancho` es el ancho
 * útil del eje en píxeles; cada etiqueta mide ~6,3 px por carácter (la fuente
 * de las marcas es mono de 10,5 px).
 */
export function indicesDeMarcas(labels: string[], ancho: number, minimoPx = 10): number[] {
  const n = labels.length;
  if (n === 0) return [];
  if (n === 1) return [0];
  const anchoDe = (s: string) => s.length * 6.3;
  const x = (i: number) => (i / (n - 1)) * ancho;
  const caja = (i: number) => {
    const w = anchoDe(labels[i] ?? "");
    const xi = x(i);
    // Las marcas de las orillas se recargan hacia adentro (inicio/fin).
    if (i === 0) return { izq: xi, der: xi + w };
    if (i === n - 1) return { izq: xi - w, der: xi };
    return { izq: xi - w / 2, der: xi + w / 2 };
  };
  const choca = (a: number, b: number) => caja(a).der + minimoPx > caja(b).izq;

  for (let paso = 1; paso < n; paso += 1) {
    const indices: number[] = [];
    for (let i = 0; i < n; i += paso) indices.push(i);
    const cabe = indices.every(
      (i, k) => k === 0 || (!choca(indices[k - 1]!, i) && (k !== indices.length - 1 || i !== n - 1 || caja(i).der <= ancho + 0.5))
    );
    if (cabe) return indices;
  }
  return [n - 1];
}

/* ── Embudo ──────────────────────────────────────────────────────── */

/**
 * Fila de la mayor caída: la tasa más baja de «pasan a la siguiente» que
 * tenga muestra fiable. Sin ninguna tasa fiable no se marca nada.
 */
export function mayorCaida(steps: FunnelStepDto[]): number | null {
  let mejor: number | null = null;
  let minimo = 100;
  steps.forEach((step, i) => {
    const r = step.advanceRate;
    if (!r || r.value === null || !r.reliable) return;
    if (r.value < minimo) {
      minimo = r.value;
      mejor = i;
    }
  });
  return mejor;
}

/* ── Serie / mini gráfica ────────────────────────────────────────── */

/** Menos de dos días con datos no es una serie: no se dibuja. */
export function haySerie(valores: number[]): boolean {
  let dias = 0;
  for (const v of valores) if (Number.isFinite(v) && v !== 0) dias += 1;
  return dias >= 2;
}

export type Punto = { x: number; y: number };

export function lineaRecta(p: Punto[]): string {
  return p.map((q, i) => `${i === 0 ? "M" : "L"}${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(" ");
}

/**
 * Curva monótona (Fritsch–Carlson) por puntos equidistantes en x: suave, pero
 * sin pasar nunca de los máximos y mínimos reales de la serie.
 */
export function curvaMonotona(p: Punto[]): string {
  const n = p.length;
  if (n === 0) return "";
  const f = (v: number) => v.toFixed(1);
  const inicio = `M${f(p[0]!.x)},${f(p[0]!.y)}`;
  if (n === 1) return inicio;
  if (n === 2) return `${inicio} L${f(p[1]!.x)},${f(p[1]!.y)}`;
  // Diferencias por tramo; con paso constante no hace falta dividir entre dx.
  const d = p.slice(1).map((q, i) => q.y - p[i]!.y);
  const orilla = (a: number, b: number) => {
    const t = (3 * a - b) / 2;
    if (t * a <= 0) return 0;
    return a * b <= 0 && Math.abs(t) > 3 * Math.abs(a) ? 3 * a : t;
  };
  const m = p.map((_, i) => {
    if (i === 0) return orilla(d[0]!, d[1]!);
    if (i === n - 1) return orilla(d[n - 2]!, d[n - 3]!);
    const a = d[i - 1]!;
    const b = d[i]!;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return p.slice(1).reduce((ruta, q, i) => {
    const o = p[i]!;
    const h = (q.x - o.x) / 3;
    return `${ruta} C${f(o.x + h)},${f(o.y + m[i]! / 3)} ${f(q.x - h)},${f(q.y - m[i + 1]! / 3)} ${f(q.x)},${f(q.y)}`;
  }, inicio);
}

/**
 * Trazo de la mini gráfica (sin ejes): valores en porcentaje del alto y del
 * ancho, alineados abajo. Devuelve `null` si no hay serie que dibujar.
 */
export function trazoMini(
  valores: number[],
  ancho = 100,
  alto = 36,
  margen = 3
): { linea: string; area: string; puntos: Punto[] } | null {
  if (!haySerie(valores)) return null;
  const max = Math.max(0, ...valores);
  const min = Math.min(0, ...valores);
  if (max === 0 && min === 0) return null;
  const n = valores.length;
  const utiles = alto - margen * 2;
  const rango = max - min;
  const yDe = (v: number) => margen + utiles - ((v - min) / rango) * utiles;
  const puntos = valores.map((v, i) => ({
    x: n === 1 ? ancho : (i / (n - 1)) * ancho,
    y: yDe(v),
  }));
  const linea = curvaMonotona(puntos);
  const base = yDe(0);
  const area = `${linea} L${ancho},${base.toFixed(1)} L0,${base.toFixed(1)} Z`;
  return { linea, area, puntos };
}

/* ── De dónde llegan: origen y anuncio en una sola tabla ─────────── */

export type FilaOrigen = {
  key: string;
  tipo: "anuncio" | "origen";
  /** Titular del anuncio o nombre del origen: es lo que se lee primero. */
  titulo: string;
  /** «Anuncio», «Publicación» o «Sin anuncio». */
  etiqueta: string;
  conversations: number;
  leads: number;
  won: number;
  winRate: RateDto;
  sourceId: string | null;
  sourceType: string | null;
  imageAssetId: string | null;
};

export type FiltroOrigen = "todos" | "anuncio" | "origen";

/**
 * Una fila por origen sin anuncio y una por anuncio. La fila agregada
 * «Anuncio» de `sources` solo se usa si `ads` viene vacío: sumarla aparte
 * contaría dos veces a quienes llegaron por un anuncio.
 */
export function filasDeOrigen(data: AdsBlockDto): FilaOrigen[] {
  const filas: FilaOrigen[] = [];
  // Una publicación (sourceType "post") cuenta como origen sin anuncio («Sin
  // identificar» u otro), igual que en `sources`: no se pinta dos veces.
  const anuncios = data.ads.filter((a) => a.sourceType !== "post");
  const hayAnuncios = anuncios.length > 0;

  for (const s of data.sources) {
    if (s.value === "anuncio" && hayAnuncios) continue;
    filas.push({
      key: `origen:${s.value}`,
      tipo: s.value === "anuncio" ? "anuncio" : "origen",
      titulo: s.label,
      etiqueta: s.value === "anuncio" ? "Anuncio" : "Sin anuncio",
      conversations: s.conversations,
      leads: s.leads,
      won: s.won,
      winRate: s.winRate,
      sourceId: null,
      sourceType: null,
      imageAssetId: null,
    });
  }
  for (const a of anuncios) {
    filas.push({
      key: `anuncio:${a.key}`,
      tipo: "anuncio",
      titulo: titularDeOrigen(a.headline, a.sourceType),
      etiqueta: etiquetaDeOrigen(a.sourceType),
      conversations: a.conversations,
      leads: a.leads,
      won: a.won,
      winRate: a.winRate,
      sourceId: a.sourceId,
      sourceType: a.sourceType,
      imageAssetId: a.imageAssetId,
    });
  }
  return filas.sort(
    (a, b) =>
      b.conversations - a.conversations ||
      b.leads - a.leads ||
      a.titulo.localeCompare(b.titulo, "es")
  );
}

export function filtrarOrigen(filas: FilaOrigen[], filtro: FiltroOrigen): FilaOrigen[] {
  if (filtro === "todos") return filas;
  return filas.filter((f) => f.tipo === filtro);
}

/** Cuántas conversaciones hay de cada tipo, para los contadores del filtro. */
export function conteosOrigen(filas: FilaOrigen[]): { todos: number; anuncio: number; origen: number } {
  let anuncio = 0;
  let origen = 0;
  for (const f of filas) {
    if (f.tipo === "anuncio") anuncio += f.conversations;
    else origen += f.conversations;
  }
  return { todos: anuncio + origen, anuncio, origen };
}

// Re-export de tipos que suelen acompañar a las filas en los componentes.
export type { AdRowDto, SourceRowDto };

/* ── Escala de la gráfica ────────────────────────────────────────── */

/** Tope redondeado en 4 pasos limpios (1, 2, 2.5, 5 × 10ⁿ) que cubre `max`. */
export function techoBonito(max: number): number {
  if (!Number.isFinite(max) || max <= 0) return 4;
  const crudo = Math.max(max / 4, 1);
  const potencia = 10 ** Math.floor(Math.log10(crudo));
  const m = crudo / potencia;
  const paso = (m <= 1.1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * potencia;
  return paso * 4;
}

const UMBRAL_CANCELACION = 0.20;
const formatoImporte = new Intl.NumberFormat(LOCALE_NUMEROS, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function importeResultados(centavos: number | null, moneda: string): string {
  if (centavos === null) return "—";
  return `${moneda} ${formatoImporte.format(centavos / 100)}`;
}

export function alertaCancelacion(confirmado: number, cancelado: number): string | null {
  if (cancelado <= 0) return null;
  if (confirmado <= 0) return "Cancelaste pedidos sin confirmar otros en este periodo.";
  const parte = cancelado / confirmado;
  if (parte < UMBRAL_CANCELACION) return null;
  return `Cancelaste el ${Math.round(parte * 100)} % de lo confirmado`;
}

/** Resumen de «Hoy» plegada: cuántos avisos hay y cuántos son urgentes. */
export function resumenHoy(h: { closingWindows: unknown[]; silentCount: number; failedMessages: unknown[] }): string {
  const urgentes = h.closingWindows.length > 0 ? 1 : 0;
  const avisos = urgentes + Number(h.silentCount > 0) + Number(h.failedMessages.length > 0);
  if (avisos === 0) return "Sin alertas urgentes";
  const texto = `${avisos} ${avisos === 1 ? "aviso" : "avisos"}`;
  return urgentes ? `${texto} · ${urgentes} urgente` : texto;
}

export type OrdenProductos = "importe" | "unidades";

/** Los N primeros según el criterio y «Otros» con lo que falta para cuadrar con Vendido. */
export function topProductos(
  ranking: readonly { key: string; label: string; totalMinor: number; unidades: number }[],
  vendidoMinor: number,
  cuantos: number,
  orden: OrdenProductos
): { key: string | null; label: string; totalMinor: number; unidades: number | null }[] {
  const primeros = [...ranking]
    .sort((a, b) => (orden === "unidades" ? b.unidades - a.unidades : 0) || b.totalMinor - a.totalMinor || a.key.localeCompare(b.key))
    .slice(0, cuantos);
  const otros = vendidoMinor - primeros.reduce((s, p) => s + p.totalMinor, 0);
  return otros === 0 ? primeros : [...primeros, { key: null, label: "Otros", totalMinor: otros, unidades: null }];
}
