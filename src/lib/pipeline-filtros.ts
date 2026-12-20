import type { PriorityValue } from "@/lib/types";

/**
 * Filtros del tablero del Pipeline.
 *
 * Cada dimensión es un conjunto de valores elegidos más un «sin X» que casa el
 * NULL (sin prioridad / sin origen). Una dimensión vacía NO filtra: así el
 * dueño puede filtrar solo por origen sin que la prioridad le esconda tratos,
 * y viceversa. El cálculo es puro y vive en `lib/` para que el cliente filtre
 * sin arrastrar la BD al bundle y las pruebas unitarias no necesiten Postgres.
 */

/** 086 — Origen del cliente (`contact.origin`). Fijado por el CHECK de la base. */
export const ORIGEN_VALUES = [
  "whatsapp",
  "instagram",
  "facebook",
  "tiktok",
  "otro",
] as const;

export type OrigenValue = (typeof ORIGEN_VALUES)[number];

export const ORIGEN_LABELS: Record<OrigenValue, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  otro: "Otro",
};

export function isOrigen(v: unknown): v is OrigenValue {
  return typeof v === "string" && (ORIGEN_VALUES as readonly string[]).includes(v);
}

export type FiltrosPipeline = {
  /** Prioridades elegidas; vacío = todas. */
  prioridades: PriorityValue[];
  /** Incluye los tratos sin prioridad (NULL). */
  sinPrioridad: boolean;
  /** Orígenes elegidos; vacío = todos. */
  origenes: OrigenValue[];
  /** Incluye los contactos sin origen (NULL). */
  sinOrigen: boolean;
};

export const FILTROS_VACIOS: FiltrosPipeline = {
  prioridades: [],
  sinPrioridad: false,
  origenes: [],
  sinOrigen: false,
};

export function hayFiltros(f: FiltrosPipeline): boolean {
  return (
    f.prioridades.length > 0 ||
    f.sinPrioridad ||
    f.origenes.length > 0 ||
    f.sinOrigen
  );
}

/**
 * ¿Este trato queda dentro de los filtros? Las dos dimensiones se combinan en
 * Y (un trato debe pasar ambas); dentro de cada dimensión, los chips elegidos
 * se combinan en O (alta O media O sin prioridad). Una dimensión sin nada
 * elegido no esconde a nadie.
 */
export function cumpleFiltros(
  lead: { priority: PriorityValue | null; origin: OrigenValue | null },
  f: FiltrosPipeline
): boolean {
  const prioridadActiva = f.prioridades.length > 0 || f.sinPrioridad;
  if (prioridadActiva) {
    const pasa =
      (lead.priority !== null && f.prioridades.includes(lead.priority)) ||
      (lead.priority === null && f.sinPrioridad);
    if (!pasa) return false;
  }

  const origenActivo = f.origenes.length > 0 || f.sinOrigen;
  if (origenActivo) {
    const pasa =
      (lead.origin !== null && f.origenes.includes(lead.origin)) ||
      (lead.origin === null && f.sinOrigen);
    if (!pasa) return false;
  }

  return true;
}
