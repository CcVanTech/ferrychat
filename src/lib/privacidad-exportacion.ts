import { z } from "zod";

/**
 * 118 — Solicitud interna de copia parcial de datos personales.
 * El motivo lo elige quien trabaja en el negocio como clasificación interna;
 * nunca es una justificación que deba dar la persona titular. La confirmación
 * es una declaración explícita del empleado, no una verificación automática.
 */
export const FORMATOS_COPIA = ["pdf", "json"] as const;
export type FormatoCopia = (typeof FORMATOS_COPIA)[number];

export const MOTIVOS_COPIA = [
  "solicitud_cliente",
  "requerimiento_legal",
  "revision_administrativa",
  "otro_autorizado",
] as const;
export type MotivoCopia = (typeof MOTIVOS_COPIA)[number];

export const MOTIVOS_COPIA_ETIQUETAS: Record<MotivoCopia, string> = {
  solicitud_cliente: "Solicitud del cliente",
  requerimiento_legal: "Requerimiento legal",
  revision_administrativa: "Revisión administrativa",
  otro_autorizado: "Otro autorizado",
};

export const CONFIRMACION_COPIA =
  "confirmo_identidad_o_autorizacion_interna_y_entrega_segura" as const;

/** Declaración literal cuando quien genera la copia no puede ver pedidos. */
export const DECLARACION_PEDIDOS_OMITIDOS =
  "Pedidos, abonos y devoluciones: no incluidos por los permisos de quien generó la copia";

export const TEXTO_CONFIRMACION_COPIA =
  "Confirmo que comprobé la identidad o representación de quien solicita, o que existe la autorización interna que corresponde; también avisaré por un canal seguro y verificaré que la copia la recibe la persona destinataria.";

export const esquemaSolicitudCopia = z
  .object({
    formato: z.enum(FORMATOS_COPIA),
    motivo: z.enum(MOTIVOS_COPIA),
    confirmacion: z.literal(CONFIRMACION_COPIA),
  })
  .strict();

export type SolicitudCopia = z.infer<typeof esquemaSolicitudCopia>;

export function esFormatoCopia(valor: unknown): valor is FormatoCopia {
  return typeof valor === "string" && (FORMATOS_COPIA as readonly string[]).includes(valor);
}

export function esMotivoCopia(valor: unknown): valor is MotivoCopia {
  return typeof valor === "string" && (MOTIVOS_COPIA as readonly string[]).includes(valor);
}
