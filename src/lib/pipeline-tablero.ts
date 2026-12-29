import { z } from "zod";
import type { PriorityValue } from "@/lib/types";
import {
  ORIGEN_VALUES,
  type FiltrosPipeline,
  type OrigenValue,
} from "@/lib/pipeline-filtros";

/**
 * 120 — Tablero de Pipeline por partes.
 *
 * Módulo puro (sin BD, sin React): los cuatro órdenes del tablero, los
 * parámetros de consulta con Zod, los cursores opacos `(clave, id)` con
 * microsegundos como texto, el estado de búsqueda/filtros que vive en la URL
 * y la preferencia de orden que se recuerda por navegador. El servidor SQL y
 * la pantalla consumen exactamente estas reglas.
 */

export const ORDENES_PIPELINE = [
  {
    valor: "importantes",
    etiqueta: "Más importantes",
    explicacion: "Alta, media y baja; dentro de cada una, la actividad más reciente.",
  },
  {
    valor: "recientes",
    etiqueta: "Más recientes",
    explicacion: "Los que tuvieron actividad hace menos tiempo, primero.",
  },
  {
    valor: "antiguos",
    etiqueta: "Más antiguos",
    explicacion: "Los tratos creados hace más tiempo, primero.",
  },
  {
    valor: "monto",
    etiqueta: "Mayor monto",
    explicacion: "El importe más alto en la moneda del negocio; sin monto y otras monedas al final.",
  },
] as const;

export type OrdenPipeline = (typeof ORDENES_PIPELINE)[number]["valor"];
export const ORDEN_POR_DEFECTO: OrdenPipeline = "importantes";
export const ORDENES_VALORES = ORDENES_PIPELINE.map((o) => o.valor) as readonly OrdenPipeline[];

export function esOrdenPipeline(v: unknown): v is OrdenPipeline {
  return typeof v === "string" && (ORDENES_VALORES as readonly string[]).includes(v);
}

export function opcionDeOrden(orden: OrdenPipeline) {
  return ORDENES_PIPELINE.find((o) => o.valor === orden)!;
}

/** Clave de `localStorage`; el orden es una preferencia del navegador, no del negocio. */
export const CLAVE_ORDEN_PIPELINE = "ferrychat.pipeline.orden";

type Almacen = Pick<Storage, "getItem" | "setItem">;

export function leerOrdenGuardado(almacen: Almacen | null): OrdenPipeline {
  try {
    const valor = almacen?.getItem(CLAVE_ORDEN_PIPELINE);
    return esOrdenPipeline(valor) ? valor : ORDEN_POR_DEFECTO;
  } catch {
    return ORDEN_POR_DEFECTO;
  }
}

export function guardarOrden(almacen: Almacen | null, orden: OrdenPipeline): void {
  try {
    almacen?.setItem(CLAVE_ORDEN_PIPELINE, orden);
  } catch {
    // sin almacenamiento: el orden vale para esta visita
  }
}

/* ---------- Cursor ---------- */

const TIEMPO_CURSOR_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}(\d{3})?Z$/;
const ID_CURSOR_RE = /^[\w-]{1,64}$/;
const ID_RE = z.string().regex(ID_CURSOR_RE, "id inválido");

function tiempoCursorValido(t: string): boolean {
  if (!TIEMPO_CURSOR_RE.test(t) || Number.isNaN(Date.parse(t))) return false;
  const segundos = t.slice(0, 19);
  return new Date(`${segundos}Z`).toISOString().slice(0, 19) === segundos;
}

const tiempoCursor = z.string().refine(tiempoCursorValido, "fecha-hora del cursor inválida");
const tiempoCursorONull = tiempoCursor.nullable();

const cursorSchema = z.discriminatedUnion("o", [
  z
    .object({
      v: z.literal(1),
      c: z.literal("pipeline"),
      o: z.literal("importantes"),
      e: ID_RE,
      k: z.object({ r: z.number().int().min(0).max(3), t: tiempoCursorONull, id: ID_RE }).strict(),
    })
    .strict(),
  z
    .object({
      v: z.literal(1),
      c: z.literal("pipeline"),
      o: z.literal("recientes"),
      e: ID_RE,
      k: z.object({ t: tiempoCursorONull, id: ID_RE }).strict(),
    })
    .strict(),
  z
    .object({
      v: z.literal(1),
      c: z.literal("pipeline"),
      o: z.literal("antiguos"),
      e: ID_RE,
      k: z.object({ t: tiempoCursor, id: ID_RE }).strict(),
    })
    .strict(),
  z
    .object({
      v: z.literal(1),
      c: z.literal("pipeline"),
      o: z.literal("monto"),
      e: ID_RE,
      k: z
        .object({ r: z.union([z.literal(0), z.literal(1)]), a: z.number().int().nullable(), id: ID_RE })
        .strict(),
    })
    .strict(),
]);

export type ClaveCursorPipeline =
  | { orden: "importantes"; e: string; k: { r: number; t: string | null; id: string } }
  | { orden: "recientes"; e: string; k: { t: string | null; id: string } }
  | { orden: "antiguos"; e: string; k: { t: string; id: string } }
  | { orden: "monto"; e: string; k: { r: 0 | 1; a: number | null; id: string } };

export type CursorPipeline = {
  orden: OrdenPipeline;
  etapa: string;
  clave: ClaveCursorPipeline["k"];
};

function codificar(valor: object): string {
  return Buffer.from(JSON.stringify(valor)).toString("base64url");
}

function decodificar(token: string): unknown {
  try {
    return JSON.parse(Buffer.from(token, "base64url").toString());
  } catch {
    return null;
  }
}

export function crearCursorPipeline(c: ClaveCursorPipeline): string {
  return codificar({ v: 1, c: "pipeline", o: c.orden, e: c.e, k: c.k });
}

export function leerCursorPipeline(token: string): CursorPipeline | null {
  const leido = cursorSchema.safeParse(decodificar(token));
  if (!leido.success) return null;
  const d = leido.data;
  return { orden: d.o, etapa: d.e, clave: d.k } as CursorPipeline;
}

/** El cursor debe ser de la misma etapa y el mismo orden que la página pedida. */
export function cursorPipelineCoincide(
  cursor: CursorPipeline,
  orden: OrdenPipeline,
  etapa: string
): boolean {
  return cursor.orden === orden && cursor.etapa === etapa;
}

/* ---------- Parámetros del tablero ---------- */

export const TABLERO_POR_PAGINA = 20;
export const TABLERO_LIMITE_MAX = 50;

export type FiltrosTablero = FiltrosPipeline;

export type ParametrosTablero =
  | { modo: "completo" }
  | {
      modo: "partes";
      orden: OrdenPipeline;
      q?: string;
      filtros: FiltrosTablero;
      soloResumen: boolean;
      /** Página siguiente de UNA etapa. */
      etapa?: string;
      cursor?: string;
      limite: number;
    };

export type ErrorParametrosTablero = {
  code: "parametros_invalidos" | "cursor_invalido" | "parametros_incompatibles";
  message: string;
};

function err(code: ErrorParametrosTablero["code"], message: string): {
  ok: false;
  error: ErrorParametrosTablero;
} {
  return { ok: false, error: { code, message } };
}

const PARAMS_NUEVOS = [
  "partes",
  "orden",
  "etapa",
  "cursor",
  "limite",
  "soloResumen",
  "q",
  "prioridades",
  "sinPrioridad",
  "origenes",
  "sinOrigen",
] as const;

function listaCsv(crudo: string | null): string[] {
  if (crudo === null) return [];
  return [...new Set(crudo.split(",").map((x) => x.trim()).filter(Boolean))];
}

function leerBooleano(crudo: string | null): boolean {
  return crudo === "1" || crudo === "true";
}

/**
 * Sin ninguno de los parámetros nuevos devuelve `{ modo: "completo" }`: la
 * respuesta del tablero sigue siendo exactamente la de antes para la API v1,
 * el MCP y los guiones. Con cualquiera de ellos entra el modo por partes.
 */
export function leerParametrosTablero(
  url: URL
): { ok: true; parametros: ParametrosTablero } | { ok: false; error: ErrorParametrosTablero } {
  const p = url.searchParams;
  if (!PARAMS_NUEVOS.some((nombre) => p.get(nombre) !== null)) {
    return { ok: true, parametros: { modo: "completo" } };
  }

  const partesRaw = p.get("partes");
  if (partesRaw !== null && !leerBooleano(partesRaw)) {
    return err("parametros_invalidos", "«partes» debe ser 1.");
  }

  const ordenRaw = p.get("orden");
  let orden: OrdenPipeline = ORDEN_POR_DEFECTO;
  if (ordenRaw !== null) {
    if (!esOrdenPipeline(ordenRaw)) {
      return err(
        "parametros_invalidos",
        "El orden debe ser importantes, recientes, antiguos o monto."
      );
    }
    orden = ordenRaw;
  }

  const qRaw = p.get("q");
  let q: string | undefined;
  if (qRaw !== null && qRaw.trim() !== "") {
    const leido = z.string().trim().max(200).safeParse(qRaw);
    if (!leido.success) return err("parametros_invalidos", "La búsqueda es demasiado larga.");
    q = leido.data;
  }

  const prioridadesRaw = listaCsv(p.get("prioridades"));
  const prioridadesLeidas = z
    .array(z.enum(["alta", "media", "baja"]))
    .safeParse(prioridadesRaw);
  if (!prioridadesLeidas.success) {
    return err("parametros_invalidos", "Las prioridades deben ser alta, media o baja.");
  }
  const origenesLeidos = z.array(z.enum(ORIGEN_VALUES)).safeParse(listaCsv(p.get("origenes")));
  if (!origenesLeidos.success) {
    return err("parametros_invalidos", "Alguno de los orígenes no es válido.");
  }
  const filtros: FiltrosTablero = {
    prioridades: [...new Set(prioridadesLeidas.data)] as PriorityValue[],
    sinPrioridad: leerBooleano(p.get("sinPrioridad")),
    origenes: [...new Set(origenesLeidos.data)] as OrigenValue[],
    sinOrigen: leerBooleano(p.get("sinOrigen")),
  };

  const limiteRaw = p.get("limite");
  let limite = TABLERO_POR_PAGINA;
  if (limiteRaw !== null) {
    const leido = z.coerce.number().int().min(1).max(TABLERO_LIMITE_MAX).safeParse(limiteRaw);
    if (!leido.success) {
      return err("parametros_invalidos", `El límite debe ser un entero entre 1 y ${TABLERO_LIMITE_MAX}.`);
    }
    limite = leido.data;
  }

  const soloResumen = leerBooleano(p.get("soloResumen"));
  const etapaRaw = p.get("etapa");
  let etapa: string | undefined;
  if (etapaRaw !== null) {
    const leido = ID_RE.safeParse(etapaRaw);
    if (!leido.success) return err("parametros_invalidos", "La etapa no es válida.");
    etapa = leido.data;
  }
  const cursorRaw = p.get("cursor");
  let cursor: string | undefined;
  if (cursorRaw !== null) {
    if (!etapa) return err("parametros_incompatibles", "El cursor requiere una etapa.");
    const leido = leerCursorPipeline(cursorRaw);
    if (!leido) return err("cursor_invalido", "El cursor del tablero no es válido.");
    if (!cursorPipelineCoincide(leido, orden, etapa)) {
      return err("cursor_invalido", "El cursor no corresponde a esta etapa o este orden.");
    }
    cursor = cursorRaw;
  }
  if (soloResumen && (etapa || cursor)) {
    return err("parametros_incompatibles", "«soloResumen» no se combina con una página.");
  }

  return {
    ok: true,
    parametros: {
      modo: "partes",
      orden,
      ...(q ? { q } : {}),
      filtros,
      soloResumen,
      ...(etapa ? { etapa } : {}),
      ...(cursor ? { cursor } : {}),
      limite,
    },
  };
}

/* ---------- Estado de pantalla (URL + localStorage) ---------- */

export type EstadoTablero = {
  q: string;
  filtros: FiltrosTablero;
};

export const ESTADO_TABLERO_VACIO: EstadoTablero = {
  q: "",
  filtros: { prioridades: [], sinPrioridad: false, origenes: [], sinOrigen: false },
};

function csv(valores: readonly string[]): string | null {
  return valores.length ? valores.join(",") : null;
}

/** Parámetros de consulta para el fetch del tablero (sin `vista`). */
export function consultaTablero(
  estado: EstadoTablero,
  orden: OrdenPipeline,
  extra?: { etapa?: string; cursor?: string | null; soloResumen?: boolean; limite?: number }
): string {
  const p = new URLSearchParams();
  p.set("partes", "1");
  p.set("orden", orden);
  if (estado.q.trim()) p.set("q", estado.q.trim());
  const pr = csv(estado.filtros.prioridades);
  if (pr) p.set("prioridades", pr);
  if (estado.filtros.sinPrioridad) p.set("sinPrioridad", "1");
  const or = csv(estado.filtros.origenes);
  if (or) p.set("origenes", or);
  if (estado.filtros.sinOrigen) p.set("sinOrigen", "1");
  if (extra?.soloResumen) p.set("soloResumen", "1");
  if (extra?.etapa) p.set("etapa", extra.etapa);
  if (extra?.etapa && extra.cursor) p.set("cursor", extra.cursor);
  if (extra?.limite) p.set("limite", String(extra.limite));
  return p.toString();
}

/** Lee búsqueda y filtros de la URL; valores desconocidos se ignoran. */
export function leerEstadoTablero(search: string): EstadoTablero {
  const p = new URLSearchParams(search);
  const q = (p.get("q") ?? "").slice(0, 200);
  const prioridades = listaCsv(p.get("prioridades")).filter(
    (v): v is PriorityValue => v === "alta" || v === "media" || v === "baja"
  );
  const origenes = listaCsv(p.get("origenes")).filter(
    (v): v is OrigenValue => (ORIGEN_VALUES as readonly string[]).includes(v)
  );
  return {
    q,
    filtros: {
      prioridades: [...new Set(prioridades)],
      sinPrioridad: leerBooleano(p.get("sinPrioridad")),
      origenes: [...new Set(origenes)],
      sinOrigen: leerBooleano(p.get("sinOrigen")),
    },
  };
}

/**
 * Escribe búsqueda y filtros en la URL conservando `vista=promociones` y
 * cualquier otro parámetro ajeno a la pantalla (p. ej. `?vista=promociones`).
 */
export function escribirEstadoTablero(search: string, estado: EstadoTablero): string {
  const p = new URLSearchParams(search);
  for (const nombre of ["q", "prioridades", "sinPrioridad", "origenes", "sinOrigen"]) {
    p.delete(nombre);
  }
  if (estado.q.trim()) p.set("q", estado.q.trim());
  const pr = csv(estado.filtros.prioridades);
  if (pr) p.set("prioridades", pr);
  if (estado.filtros.sinPrioridad) p.set("sinPrioridad", "1");
  const or = csv(estado.filtros.origenes);
  if (or) p.set("origenes", or);
  if (estado.filtros.sinOrigen) p.set("sinOrigen", "1");
  return p.toString();
}

/** Estado de la URL al cambiar `vista=promociones` sin tocar búsqueda/filtros. */
export function leerVistaTablero(search: string): "pipeline" | "promociones" {
  return new URLSearchParams(search).get("vista") === "promociones" ? "promociones" : "pipeline";
}

/* ---------- Orden puro y totales (espejo de las reglas SQL) ---------- */

export type LeadOrdenable = {
  id: string;
  priority: PriorityValue | null;
  lastActivityAt: string | null;
  createdAt: string;
  amountCents: number | null;
  currency: string | null;
};

const RANGO_PRIORIDAD: Record<PriorityValue, number> = { alta: 0, media: 1, baja: 2 };

function rangoPrioridad(p: PriorityValue | null): number {
  return p === null ? 3 : RANGO_PRIORIDAD[p];
}

function tiempo(v: string | null): number | null {
  if (v === null) return null;
  const n = Date.parse(v);
  return Number.isNaN(n) ? null : n;
}

function esSumable(lead: Pick<LeadOrdenable, "amountCents" | "currency">, currency: string): boolean {
  return lead.amountCents !== null && (lead.currency ?? currency) === currency;
}

function compararTiempoDescNulosAlFinal(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return b - a;
}

function compararId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Orden exacto del tablero, con desempate por `id` ascendente. Replica las
 * reglas de `src/server/pipeline/board.ts` para las pruebas unitarias.
 */
export function ordenarLeads<T extends LeadOrdenable>(
  leads: readonly T[],
  orden: OrdenPipeline,
  currency: string
): T[] {
  const copia = [...leads];
  copia.sort((a, b) => {
    if (orden === "importantes") {
      const ra = rangoPrioridad(a.priority);
      const rb = rangoPrioridad(b.priority);
      if (ra !== rb) return ra - rb;
      const ta = compararTiempoDescNulosAlFinal(tiempo(a.lastActivityAt), tiempo(b.lastActivityAt));
      if (ta !== 0) return ta;
      return compararId(a.id, b.id);
    }
    if (orden === "recientes") {
      const ta = compararTiempoDescNulosAlFinal(tiempo(a.lastActivityAt), tiempo(b.lastActivityAt));
      if (ta !== 0) return ta;
      return compararId(a.id, b.id);
    }
    if (orden === "antiguos") {
      const ta = tiempo(a.createdAt);
      const tb = tiempo(b.createdAt);
      if (ta !== tb) return (ta ?? 0) - (tb ?? 0);
      return compararId(a.id, b.id);
    }
    const sa = esSumable(a, currency) ? 0 : 1;
    const sb = esSumable(b, currency) ? 0 : 1;
    if (sa !== sb) return sa - sb;
    if (sa === 0 && a.amountCents !== b.amountCents) {
      return (b.amountCents ?? 0) - (a.amountCents ?? 0);
    }
    return compararId(a.id, b.id);
  });
  return copia;
}

/** Suma de una etapa con las reglas de `sumable`: nunca mezcla monedas. */
export function totalesDeEtapa(
  leads: readonly { amountCents: number | null; currency: string | null }[],
  businessCurrency: string
): { totalCents: number; sinMonto: number; otraMoneda: number } {
  let totalCents = 0;
  let sinMonto = 0;
  let otraMoneda = 0;
  for (const l of leads) {
    if (l.amountCents === null) {
      sinMonto++;
      continue;
    }
    if ((l.currency ?? businessCurrency) !== businessCurrency) {
      otraMoneda++;
      continue;
    }
    totalCents += l.amountCents;
  }
  return { totalCents, sinMonto, otraMoneda };
}

export type ResumenEtapa = {
  cantidad: number;
  filtrados: number;
  totalCents: number;
  sinMonto: number;
  otraMoneda: number;
};

export const RESUMEN_VACIO: ResumenEtapa = {
  cantidad: 0,
  filtrados: 0,
  totalCents: 0,
  sinMonto: 0,
  otraMoneda: 0,
};

/**
 * Mueve un trato entre resúmenes al instante (optimista). El servidor lo
 * reconcilia después; si falla, se vuelve a aplicar el contraste inverso.
 */
export function moverEnResumenes(
  resumenes: Record<string, ResumenEtapa>,
  lead: { amountCents: number | null; currency: string | null },
  desde: string,
  hacia: string,
  businessCurrency: string
): Record<string, ResumenEtapa> {
  const delta = totalesDeEtapa([lead], businessCurrency);
  const ajustar = (id: string, signo: 1 | -1): ResumenEtapa => {
    const r = resumenes[id] ?? RESUMEN_VACIO;
    return {
      cantidad: Math.max(0, r.cantidad + signo),
      filtrados: Math.max(0, r.filtrados + signo),
      totalCents: r.totalCents + signo * delta.totalCents,
      sinMonto: Math.max(0, r.sinMonto + signo * delta.sinMonto),
      otraMoneda: Math.max(0, r.otraMoneda + signo * delta.otraMoneda),
    };
  };
  return { ...resumenes, [desde]: ajustar(desde, -1), [hacia]: ajustar(hacia, 1) };
}

/** Fusiona una página nueva por id, sin duplicar, conservando el orden. */
export function fusionarPorId<T extends { id: string }>(previos: readonly T[], nuevos: readonly T[]): T[] {
  const vistos = new Set(previos.map((x) => x.id));
  return [...previos, ...nuevos.filter((x) => !vistos.has(x.id))];
}

/** Escapa comodines de LIKE para la búsqueda SQL. */
export function escaparLike(texto: string): string {
  return texto.replace(/[\\%_]/g, "\\$&");
}
