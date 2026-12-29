import { fechaCivilEnZona } from "@/lib/fechas";
import { z } from "zod";
import { CsvSinCerrar, parseCsv } from "@/lib/contact-import";
import { armarPlantilla, esNotacionCientifica } from "@/lib/csv-archivo";
import { leerTarifa } from "@/lib/inventario-iva";
import { parseMoneyToCents } from "@/lib/money";

/**
 * 080 — Exportar e importar el catálogo de inventario en CSV: la parte PURA.
 * La usan el servidor (que decide y escribe) y el diálogo (límites del archivo).
 *
 * Decisión: la importación es una CARGA DE CATÁLOGO, no un movimiento de stock.
 * La columna `existencia` solo vale como existencia INICIAL de un SKU nuevo y
 * no crea movimiento; en un SKU que ya existe se ignora (se avisa en la fila),
 * porque cambiar su existencia sin movimiento rompería la trazabilidad.
 * La existencia de lo existente solo cambia con ajustes.
 */

export const IMPORT_INVENTARIO_MAX_FILAS = 5000;
export const IMPORT_INVENTARIO_MAX_BYTES = 1_000_000;

/* ───────────── Exportar ───────────── */

export const CABECERA_CATALOGO = [
  "sku", "nombre", "unidad", "precio", "iva_puntos_base", "existencia", "minimo", "activo", "actualizado",
] as const;
export const CABECERA_MOVIMIENTOS = [
  "fecha", "articulo", "sku", "tipo", "delta", "saldo", "motivo", "usuario",
] as const;

/**
 * Una celda de texto. Una celda que empieza con `= + - @` (o tab/CR) la
 * interpretaría Excel como fórmula: se antepone `'`. Los números (columnas
 * numéricas) no pasan por aquí, así que un delta negativo sale intacto.
 * Si el texto ya traía comillas delante (`'-10`) se suma otra, y al importar
 * se quita solo esa: ida y vuelta exacta.
 *
 * Límite: el separador es `;` y la coma no se entrecomilla; un Excel que separe
 * por comas partiría `a,=1+1` y podría leer el segundo trozo como fórmula. El
 * dato no se altera para cubrir ese caso.
 */
export function celdaTexto(valor: string): string {
  const seguro = /^'*[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return /[";\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

/** Al importar se quita la comilla que puso `celdaTexto`: no es parte del texto. */
export const sinGuardaDeFormula = (valor: string): string => valor.replace(/^'(?='*[=+\-@\t\r])/, "");

export function filaCsv(celdas: Array<string | number | boolean | null | undefined>): string[] {
  return celdas.map((c) => {
    if (c === null || c === undefined) return "";
    if (typeof c === "number") return String(c);
    if (typeof c === "boolean") return c ? "si" : "no";
    return celdaTexto(c);
  });
}

/** El mismo formato que la plantilla (131): Excel en español lo abre en columnas. */
export function armarCsv(cabecera: readonly string[], filas: string[][]): string {
  return armarPlantilla([[...cabecera], ...filas]);
}

/** Unidades mayores con coma y dos decimales ("125,50"), sin separador de millares. */
export const precioDeCentavos = (cents: number): string => (cents / 100).toFixed(2).replace(".", ",");

export type ArticuloCsv = {
  sku: string; name: string; unit: string; priceMinor: number; taxRateBps: number | null;
  stock: number; minimumStock: number; active: boolean; updatedAt: Date | string;
};

export function catalogoACsv(items: ArticuloCsv[]): string {
  return armarCsv(CABECERA_CATALOGO, items.map((i) => filaCsv([
    // Sin permiso de precios el artículo llega sin ellos: celda vacía, no «NaN».
    i.sku, i.name, i.unit, Number.isFinite(i.priceMinor) ? precioDeCentavos(i.priceMinor) : "", i.taxRateBps ?? null,
    i.stock, i.minimumStock, i.active, new Date(i.updatedAt).toISOString(),
  ])));
}

export type MovimientoCsv = {
  createdAt: Date | string; itemName: string; itemSku: string; kind: string;
  quantityDelta: number; stockAfter: number; reason: string; actor: string | null;
};

export function movimientosACsv(rows: MovimientoCsv[]): string {
  return armarCsv(CABECERA_MOVIMIENTOS, rows.map((m) => filaCsv([
    new Date(m.createdAt).toISOString(), m.itemName, m.itemSku, m.kind,
    m.quantityDelta, m.stockAfter, m.reason, m.actor,
  ])));
}

/** El día del nombre es el del negocio: en Ecuador, desde las 19:00 el de UTC ya es mañana. */
export const nombreArchivoConFecha = (base: string, ahora = new Date(), zona?: string): string =>
  `${base}-${(zona && fechaCivilEnZona(ahora, zona)) || ahora.toISOString().slice(0, 10)}.csv`;

/* ───────────── Importar: lectura ───────────── */

/** Mayúsculas/minúsculas y espacios sobrantes no distinguen un SKU de otro al comparar. */
export const normalizarSku = (raw: string): string => raw.replace(/\s+/g, " ").trim();
export const claveSku = (raw: string): string => normalizarSku(raw).toLowerCase();

const plano = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/[\s-]+/g, "_");

const ALIAS = {
  sku: ["sku", "codigo", "clave"],
  name: ["nombre", "name", "producto", "articulo", "descripcion"],
  unit: ["unidad", "unit"],
  price: ["precio", "price"],
  // 128 — La unidad la dice la cabecera: nunca se adivina por el valor.
  tax: ["iva_puntos_base", "iva_bps"],
  taxPercent: ["iva", "impuesto"],
  stock: ["existencia", "stock", "cantidad"],
  minimum: ["minimo", "stock_minimo", "min"],
  active: ["activo", "active", "estado"],
} as const;
type Campo = keyof typeof ALIAS;
const OBLIGATORIAS = ["sku", "name", "price"] as const;

/**
 * 131 — Las columnas de la plantilla, en orden. El nombre de cada una es el
 * primer alias con el que se importa y «obligatoria» sale de `OBLIGATORIAS`.
 */
const PLANTILLA: ReadonlyArray<{ campo: Campo; ejemplos: [string, string]; nota: string }> = [
  { campo: "sku", ejemplos: ["EJEMPLO-1", "EJEMPLO-2"], nota: "Tu código. Si lleva ceros a la izquierda o es un código de barras, pon la columna como Texto en Excel." },
  { campo: "name", ejemplos: ["Tubería de ejemplo (borra esta fila)", "Servicio de ejemplo (borra esta fila)"], nota: "Nombre del artículo." },
  { campo: "unit", ejemplos: ["pieza", "hora"], nota: "Vacía: «pieza»." },
  { campo: "price", ejemplos: ["8,50", "12,00"], nota: "Precio antes de IVA, por unidad." },
  { campo: "taxPercent", ejemplos: ["15", ""], nota: "En porcentaje: 15 = 15 %. Vacía: sin definir." },
  { campo: "stock", ejemplos: ["10", "0"], nota: "Solo cuenta en artículos nuevos; en los que ya existen se ignora." },
  { campo: "minimum", ejemplos: ["2", "0"], nota: "Existencia mínima." },
  { campo: "active", ejemplos: ["si", "si"], nota: "si o no." },
];

export const COLUMNAS_INVENTARIO = PLANTILLA.map((c) => ({
  ...c, columna: ALIAS[c.campo][0], obligatoria: (OBLIGATORIAS as readonly Campo[]).includes(c.campo),
}));

/** Va bajo la tabla de columnas: «Exportar» sale con el IVA en puntos base. */
export const PIE_COLUMNAS_INVENTARIO = "¿Vienes de «Exportar»? Su columna iva_puntos_base también sirve; no uses las dos.";

export const plantillaInventario = (): string =>
  armarPlantilla([
    COLUMNAS_INVENTARIO.map((c) => c.columna),
    ...[0, 1].map((n) => COLUMNAS_INVENTARIO.map((c) => c.ejemplos[n]!)),
  ]);

/** Los SKU exactos de la plantilla se omiten: nadie importa los ejemplos sin querer. */
const SKU_DE_EJEMPLO = new Set(PLANTILLA[0]!.ejemplos.map((s) => s.toLowerCase()));

export type FilaCruda = {
  linea: number; valores: Partial<Record<Campo, string>>;
  /** Nombre de la columna de IVA en porcentaje, para nombrarla en el error. */
  columnaPorcentaje?: string;
};

export type LecturaCsv =
  | { ok: true; filas: FilaCruda[]; columnas: Campo[] }
  | { ok: false; error: string };

export function leerCsvInventario(texto: string): LecturaCsv {
  if (!texto.trim()) return { ok: false, error: "El archivo está vacío." };
  let tabla: string[][];
  try {
    tabla = parseCsv(texto);
  } catch (err) {
    if (err instanceof CsvSinCerrar) return { ok: false, error: err.message };
    throw err;
  }
  if (tabla.length === 0) return { ok: false, error: "El archivo está vacío." };
  const cabecera = tabla[0]!.map(plano);
  const indice = {} as Partial<Record<Campo, number>>;
  for (const campo of Object.keys(ALIAS) as Campo[]) {
    const i = cabecera.findIndex((c) => (ALIAS[campo] as readonly string[]).includes(c));
    if (i >= 0) indice[campo] = i;
  }
  const faltan = OBLIGATORIAS.filter((c) => indice[c] === undefined);
  if (faltan.length) {
    const nombres = { sku: "sku", name: "nombre", price: "precio" } as const;
    return { ok: false, error: `Faltan columnas obligatorias en la primera fila: ${faltan.map((c) => nombres[c]).join(", ")}.` };
  }
  if (indice.tax !== undefined && indice.taxPercent !== undefined) {
    return { ok: false, error: `El archivo trae el IVA en porcentaje («${cabecera[indice.taxPercent]}») y en puntos base («${cabecera[indice.tax]}»). Deja solo una de las dos columnas.` };
  }
  const columnaPorcentaje = indice.taxPercent === undefined ? undefined : cabecera[indice.taxPercent];
  const cuerpo = tabla.slice(1);
  if (cuerpo.length === 0) return { ok: false, error: "El archivo solo trae la cabecera, sin artículos." };
  if (cuerpo.length > IMPORT_INVENTARIO_MAX_FILAS) {
    return { ok: false, error: `El archivo trae ${cuerpo.length} filas; el máximo por importación es ${IMPORT_INVENTARIO_MAX_FILAS}.` };
  }
  const filas = cuerpo.map((r, n): FilaCruda => {
    const valores: FilaCruda["valores"] = {};
    for (const [campo, i] of Object.entries(indice) as [Campo, number][]) valores[campo] = sinGuardaDeFormula((r[i] ?? "").trim());
    return { linea: n + 2, valores, ...(columnaPorcentaje && { columnaPorcentaje }) };
  });
  return { ok: true, filas, columnas: Object.keys(indice) as Campo[] };
}

/* ───────────── Importar: validación ───────────── */

export type DatosArticulo = {
  sku: string; name: string; unit: string; priceMinor: number; taxRateBps: number | null;
  stock: number; minimumStock: number; active: boolean;
};
/** Lo que una fila dice: solo los campos que la fila trae con valor. */
export type CamposFila = Partial<Omit<DatosArticulo, "sku">> & { sku: string };

const entero = (max: number) => z.number().int().min(0).max(max);
const esquemaFila = z.object({
  sku: z.string().min(1, "falta el SKU").max(80, "SKU de más de 80 caracteres"),
  name: z.string().min(1).max(160, "nombre de más de 160 caracteres").optional(),
  unit: z.string().min(1).max(32, "unidad de más de 32 caracteres").optional(),
  priceMinor: z.number().int().min(0, "precio negativo").max(Number.MAX_SAFE_INTEGER).optional(),
  taxRateBps: z.number().int().min(0).max(10_000, "IVA fuera de 0–10000 puntos base").nullable().optional(),
  stock: entero(2_000_000_000).optional(),
  minimumStock: entero(2_000_000_000).optional(),
  active: z.boolean().optional(),
}).strict();

const SI = new Set(["si", "sí", "1", "true", "yes", "activo", "s"]);
const NO = new Set(["no", "0", "false", "inactivo", "n"]);

/** Texto de celda a campos tipados; el motivo si una celda no se entiende. */
export function interpretarFila(fila: FilaCruda): { ok: true; campos: CamposFila } | { ok: false; error: string } {
  const v = fila.valores;
  const crudo: Record<string, unknown> = { sku: normalizarSku(v.sku ?? "") };
  if (v.name) crudo.name = v.name.replace(/\s+/g, " ").trim();
  if (v.unit) crudo.unit = v.unit.trim();
  if (v.price) {
    if (!/\d/.test(v.price)) return { ok: false, error: `precio ilegible: «${v.price}»` };
    const c = parseMoneyToCents(v.price);
    if (c === null) return { ok: false, error: `precio ilegible: «${v.price}»` };
    crudo.priceMinor = c;
  }
  const enteroDe = (campo: "tax" | "stock" | "minimum", etiqueta: string): number | undefined | { error: string } => {
    const t = v[campo];
    if (!t) return undefined;
    if (!/^\d+$/.test(t)) return { error: `${etiqueta} debe ser un entero: «${t}»` };
    return Number(t);
  };
  for (const [campo, destino, etiqueta] of [
    ["tax", "taxRateBps", "IVA (puntos base)"], ["stock", "stock", "existencia"], ["minimum", "minimumStock", "mínimo"],
  ] as const) {
    const n = enteroDe(campo, etiqueta);
    if (typeof n === "object") return { ok: false, error: n.error };
    if (n !== undefined) crudo[destino] = n;
  }
  if (v.taxPercent) {
    const bps = leerTarifa(v.taxPercent.replace(/\s*%$/, ""));
    if (bps === null) {
      return { ok: false, error: `«${fila.columnaPorcentaje}» va en porcentaje (0 a 100, hasta 2 decimales): «${v.taxPercent}». Para puntos base usa la columna «iva_puntos_base».` };
    }
    crudo.taxRateBps = bps;
  }
  if (v.active) {
    const t = v.active.toLowerCase();
    if (SI.has(t)) crudo.active = true;
    else if (NO.has(t)) crudo.active = false;
    else return { ok: false, error: `activo debe ser si/no: «${v.active}»` };
  }
  const parsed = esquemaFila.safeParse(crudo);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues.map((i) => i.message).join("; ") };
  }
  return { ok: true, campos: parsed.data };
}

/* ───────────── Importar: decisión ───────────── */

export type Accion = "crear" | "actualizar" | "omitir" | "error";
export type Cambio = { campo: string; actual: string | number | boolean | null; nuevo: string | number | boolean | null };
export type FilaPlan = {
  linea: number; sku: string; accion: Accion; cambios: Cambio[]; error?: string;
  /** Por qué se omite, o qué parte de la fila se ignoró. */
  aviso?: string;
  /** Solo en crear/actualizar: lo que se escribe. */
  datos?: DatosArticulo;
  /** Solo en actualizar: id del artículo existente. */
  itemId?: string;
};
export type ResumenPlan = { nuevas: number; actualizan: number; omitidas: number; invalidas: number; filas: number };
export type ArticuloActual = DatosArticulo & { id: string };

const ETIQUETA: Record<string, string> = {
  name: "nombre", unit: "unidad", priceMinor: "precio", taxRateBps: "iva",
  minimumStock: "mínimo", active: "activo",
};
const CAMPOS_ACTUALIZABLES = ["name", "unit", "priceMinor", "taxRateBps", "minimumStock", "active"] as const;

/**
 * Decide qué hace cada fila. `existentes` se indexa por `claveSku`.
 * `actualizarExistentes: false` deja las filas de SKU existente en «omitir»
 * (la vista previa las propone como «actualizar» pasando `true`).
 */
export function planificarImportacion(
  filas: FilaCruda[],
  existentes: Map<string, ArticuloActual>,
  opciones: { actualizarExistentes: boolean }
): { filas: FilaPlan[]; resumen: ResumenPlan } {
  const vistos = new Map<string, number>();
  const plan = filas.map((fila): FilaPlan => {
    const sku = normalizarSku(fila.valores.sku ?? "");
    const base = { linea: fila.linea, sku, cambios: [] as Cambio[] };
    if (SKU_DE_EJEMPLO.has(claveSku(sku))) {
      return { ...base, accion: "omitir", aviso: "fila de ejemplo de la plantilla: no se importa" };
    }
    if (esNotacionCientifica(sku)) {
      return { ...base, accion: "error", error: "Excel convirtió el código en notación científica; pon la columna «sku» como Texto y vuelve a escribirlo" };
    }
    const leida = interpretarFila(fila);
    if (!leida.ok) return { ...base, accion: "error", error: leida.error };
    const clave = claveSku(sku);
    const previa = vistos.get(clave);
    if (previa !== undefined) {
      return { ...base, accion: "error", error: `SKU repetido en el archivo (ya aparece en la fila ${previa})` };
    }
    vistos.set(clave, fila.linea);
    const c = leida.campos;
    const actual = existentes.get(clave);
    if (!actual) {
      if (c.name === undefined) return { ...base, accion: "error", error: "falta el nombre" };
      if (c.priceMinor === undefined) return { ...base, accion: "error", error: "falta el precio" };
      const datos: DatosArticulo = {
        sku, name: c.name, unit: c.unit ?? "pieza", priceMinor: c.priceMinor,
        taxRateBps: c.taxRateBps ?? null, stock: c.stock ?? 0, minimumStock: c.minimumStock ?? 0, active: c.active ?? true,
      };
      return { ...base, accion: "crear", datos, cambios: [
        { campo: "nombre", actual: null, nuevo: datos.name },
        { campo: "precio", actual: null, nuevo: datos.priceMinor },
        { campo: "existencia", actual: null, nuevo: datos.stock },
      ] };
    }
    const cambios: Cambio[] = [];
    for (const k of CAMPOS_ACTUALIZABLES) {
      const nuevo = c[k];
      if (nuevo !== undefined && nuevo !== actual[k]) cambios.push({ campo: ETIQUETA[k]!, actual: actual[k], nuevo });
    }
    const ignoraStock = c.stock !== undefined && c.stock !== actual.stock;
    const aviso = ignoraStock ? "la existencia del archivo se ignora en un SKU existente (cámbiala con un ajuste)" : undefined;
    if (cambios.length === 0) return { ...base, sku: actual.sku, accion: "omitir", aviso: aviso ?? "sin cambios" };
    if (!opciones.actualizarExistentes) {
      return { ...base, sku: actual.sku, accion: "omitir", cambios, aviso: "SKU existente: se omite sin «actualizar existentes»" };
    }
    const { id: itemId, ...previo } = actual;
    const datos: DatosArticulo = { ...previo };
    for (const k of CAMPOS_ACTUALIZABLES) {
      const nuevo = c[k];
      if (nuevo !== undefined) (datos as Record<string, unknown>)[k] = nuevo;
    }
    return { ...base, sku: actual.sku, accion: "actualizar", cambios, datos, itemId, aviso };
  });
  return { filas: plan, resumen: resumirPlan(plan) };
}

export function resumirPlan(plan: FilaPlan[]): ResumenPlan {
  const n = (a: Accion) => plan.filter((f) => f.accion === a).length;
  return { nuevas: n("crear"), actualizan: n("actualizar"), omitidas: n("omitir"), invalidas: n("error"), filas: plan.length };
}
