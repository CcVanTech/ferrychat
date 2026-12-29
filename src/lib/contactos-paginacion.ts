import type { PriorityValue } from "@/lib/types";
import { paginaEfectiva, totalDePaginas } from "@/lib/movimientos-pagina";

/**
 * 119 — Directorio de Contactos paginado en servidor.
 *
 * Puro, sin React ni red: tamaño de página, filtros de la URL y la forma de
 * los chips activos. El orden de trabajo (Alta, Media, Baja, sin prioridad;
 * después `updatedAt` descendente e `id` ascendente) lo aplica el SQL antes
 * de cortar la página, nunca el cliente sobre la página ya recibida.
 */

export const CONTACTOS_POR_PAGINA = 25;
export const CONTACTOS_LIMITE_HISTORICO = 200;

export type PrioridadFiltro = PriorityValue | "ninguna";
export const PRIORIDADES_FILTRO: readonly PrioridadFiltro[] = ["alta", "media", "baja", "ninguna"];
export const ETIQUETA_PRIORIDAD_FILTRO: Record<PrioridadFiltro, string> = {
  alta: "Alta",
  media: "Media",
  baja: "Baja",
  ninguna: "Sin prioridad",
};

export function esPrioridadFiltro(v: string): v is PrioridadFiltro {
  return (PRIORIDADES_FILTRO as readonly string[]).includes(v);
}

export type FiltrosContactos = {
  q: string;
  stage: string;
  priority: readonly PrioridadFiltro[];
  conSaldo: boolean;
  incluirArchivados: boolean;
};

export const FILTROS_CONTACTOS_VACIOS: FiltrosContactos = {
  q: "",
  stage: "",
  priority: [],
  conSaldo: false,
  incluirArchivados: false,
};

export type EstadoDirectorio = FiltrosContactos & { pagina: number };

export const ESTADO_DIRECTORIO_VACIO: EstadoDirectorio = {
  ...FILTROS_CONTACTOS_VACIOS,
  pagina: 1,
};

/** Lista de prioridades normalizada: sin repetidas, en orden fijo de trabajo. */
export function normalizarPrioridades(valores: readonly string[] | undefined): PrioridadFiltro[] {
  if (!valores?.length) return [];
  const set = new Set(valores.filter(esPrioridadFiltro));
  return PRIORIDADES_FILTRO.filter((p) => set.has(p));
}

export function parsearListaPrioridades(texto: string | null | undefined): PrioridadFiltro[] {
  if (!texto) return [];
  return normalizarPrioridades(texto.split(",").map((t) => t.trim()).filter(Boolean));
}

/**
 * Lee la URL con tolerancia: un valor roto o desconocido cae a su defecto (no
 * a una pantalla vacía ni a un 422 en una recarga vieja). Solo se conservan
 * los parámetros que la pantalla entiende.
 */
export function leerEstadoDirectorio(search: string | URLSearchParams): EstadoDirectorio {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  const q = (params.get("q") ?? "").trim();
  const stage = (params.get("stage") ?? "").trim();
  const paginaCruda = Number(params.get("page") ?? "");
  const pagina = Number.isInteger(paginaCruda) && paginaCruda >= 1 ? paginaCruda : 1;
  const esVerdadero = (v: string | null) => v === "true" || v === "1";
  return {
    q,
    stage,
    priority: parsearListaPrioridades(params.get("priority")),
    conSaldo: esVerdadero(params.get("conSaldo")),
    incluirArchivados: esVerdadero(params.get("archived")),
    pagina,
  };
}

/** Query estable de la URL: solo lo distinto del defecto, `page` al final. */
export function escribirEstadoDirectorio(estado: EstadoDirectorio): string {
  const params = new URLSearchParams();
  const q = estado.q.trim();
  if (q) params.set("q", q);
  if (estado.stage) params.set("stage", estado.stage);
  if (estado.priority.length) params.set("priority", normalizarPrioridades(estado.priority).join(","));
  if (estado.conSaldo) params.set("conSaldo", "true");
  if (estado.incluirArchivados) params.set("archived", "true");
  if (estado.pagina > 1) params.set("page", String(Math.floor(estado.pagina)));
  return params.toString();
}

/** Query de la API (sin página ni estado de vista): los filtros sí viajan al servidor. */
export function consultaDirectorioApi(filtros: FiltrosContactos): string {
  return escribirEstadoDirectorio({ ...filtros, pagina: 1 });
}

export type ChipFiltroActivo = {
  clave: "stage" | `priority:${PrioridadFiltro}` | "conSaldo" | "archived";
  texto: string;
};

/** Chips removibles: etapa, cada prioridad, «Con saldo» e «Incluir archivados». */
export function chipsDeFiltrosContactos(filtros: FiltrosContactos): ChipFiltroActivo[] {
  const chips: ChipFiltroActivo[] = [];
  if (filtros.stage) chips.push({ clave: "stage", texto: `Etapa: ${filtros.stage}` });
  for (const p of normalizarPrioridades(filtros.priority)) {
    chips.push({ clave: `priority:${p}`, texto: `Prioridad: ${ETIQUETA_PRIORIDAD_FILTRO[p]}` });
  }
  if (filtros.conSaldo) chips.push({ clave: "conSaldo", texto: "Con saldo" });
  if (filtros.incluirArchivados) chips.push({ clave: "archived", texto: "Incluir archivados" });
  return chips;
}

/** Cantidad de filtros activos (sin la búsqueda): la insignia del botón «Filtros». */
export function contarFiltrosContactos(filtros: FiltrosContactos): number {
  return chipsDeFiltrosContactos(filtros).length;
}

export function quitarFiltroContacto(
  filtros: FiltrosContactos,
  clave: ChipFiltroActivo["clave"]
): FiltrosContactos {
  if (clave === "stage") return { ...filtros, stage: "" };
  if (clave === "conSaldo") return { ...filtros, conSaldo: false };
  if (clave === "archived") return { ...filtros, incluirArchivados: false };
  const prioridad = clave.slice("priority:".length);
  return { ...filtros, priority: filtros.priority.filter((p) => p !== prioridad) };
}

export function limpiarFiltrosContactos(): FiltrosContactos {
  return { ...FILTROS_CONTACTOS_VACIOS, priority: [] };
}

/** Página servida: la pedida si existe, o la última si se pasó. */
export function paginaDeContactos(pedida: number, total: number): {
  pagina: number; paginas: number; desde: number; hasta: number;
} {
  const paginas = totalDePaginas(total, CONTACTOS_POR_PAGINA);
  const pagina = paginaEfectiva(pedida, total, CONTACTOS_POR_PAGINA);
  if (total === 0) return { pagina: 1, paginas, desde: 0, hasta: 0 };
  const inicio = (pagina - 1) * CONTACTOS_POR_PAGINA;
  return {
    pagina,
    paginas,
    desde: inicio + 1,
    hasta: Math.min(inicio + CONTACTOS_POR_PAGINA, total),
  };
}

export type RespuestaDirectorioPagina = {
  contacts: unknown[];
  currency: string;
  total: number;
  totalGeneral: number;
  pagina: number;
  paginas: number;
  desde: number;
  hasta: number;
};
