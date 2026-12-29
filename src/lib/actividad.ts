import { z } from "zod";

/**
 * 124 — Actividad del negocio: lo que comparten la pantalla y el servicio.
 * Puro. La respuesta lleva solo lo que se pinta.
 */

export const AREAS_ACTIVIDAD = ["pedidos", "inventario", "contactos", "pipeline", "equipo", "configuracion"] as const;
export type AreaActividad = (typeof AREAS_ACTIVIDAD)[number];

export const ETIQUETA_AREA: Record<AreaActividad, string> = {
  pedidos: "Pedidos y cobros",
  inventario: "Inventario",
  contactos: "Contactos",
  pipeline: "Pipeline",
  equipo: "Equipo",
  configuracion: "Configuración",
};

export const PERIODOS_ACTIVIDAD = ["todas", "hoy", "ayer", "7d", "mes", "mes-pasado", "personalizado"] as const;

export type EventoNegocio = {
  id: string;
  /** Instante ISO. */
  hora: string;
  area: AreaActividad;
  quien: string;
  /** Frase completa: quién, qué y sobre qué. */
  frase: string;
  /** La acción en corto: título del detalle. */
  titulo: string;
  /** En un rechazo, lo que se intentó. */
  permiso?: string;
  antes?: string;
  despues?: string;
  importante?: true;
  rechazado?: true;
  enlace?: { href: string; etiqueta: string };
};

export type PaginaActividad = {
  eventos: EventoNegocio[];
  siguiente: string | null;
  /** Solo en la primera página. */
  personas?: { id: string; nombre: string }[];
  areas?: AreaActividad[];
};

const fechaCivil = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const actividadQuerySchema = z.object({
  cursor: z.string().max(300).optional(),
  limite: z.coerce.number().int().min(1).max(100).default(30),
  persona: z.string().max(160).optional(),
  area: z.enum(AREAS_ACTIVIDAD).optional(),
  periodo: z.enum(PERIODOS_ACTIVIDAD).default("todas"),
  desde: fechaCivil.optional(),
  hasta: fechaCivil.optional(),
  importantes: z.enum(["1"]).optional(),
  q: z.string().trim().max(80).optional(),
});
export type ConsultaActividad = z.infer<typeof actividadQuerySchema>;

/** Posición estable entre fuentes: hora (microsegundos, UTC), fuente e id. */
export type CursorActividad = { hora: string; fuente: number; id: string };

const cursorSchema = z.tuple([
  z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}$/),
  z.number().int().min(0).max(50),
  z.string().min(1).max(160),
]);

export function codificarCursor(c: CursorActividad): string {
  return btoa(JSON.stringify([c.hora, c.fuente, c.id])).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

export function leerCursor(texto: string): CursorActividad | null {
  try {
    const leido = cursorSchema.safeParse(JSON.parse(atob(texto.replace(/-/g, "+").replace(/_/g, "/"))));
    if (!leido.success) return null;
    const [hora, fuente, id] = leido.data;
    return { hora, fuente, id };
  } catch {
    return null;
  }
}

/** Lo que va en una sola fila: los rechazos de una persona, o la misma frase repetida. Nunca entre días. */
export function claveGrupo(e: Pick<EventoNegocio, "frase" | "quien" | "rechazado">, dia: string): string {
  return e.rechazado ? `${dia}|rechazo|${e.quien}` : `${dia}|${e.frase}`;
}
