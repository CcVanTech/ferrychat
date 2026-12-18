/** Laboratorio: reglas puras de segmentos y mensajes masivos personalizados. */

export const VARIABLES = ["{nombre}", "{primer_nombre}", "{ciudad}", "{segmento}"] as const;
export const COLORES_SEGMENTO = ["emerald", "sky", "indigo", "purple", "amber", "rose", "teal", "slate"] as const;
export type ColorSegmento = (typeof COLORES_SEGMENTO)[number];

const VENTANA_WHATSAPP_MS = 24 * 60 * 60 * 1000;

export type DestinatarioBase = { name: string; city: string | null };
export type ModoEnvio = "texto_libre" | "plantilla" | "omitido";

export const primerNombre = (nombre: string): string => nombre.trim().split(/\s+/)[0] ?? "";

/** Reemplaza las variables. Una ciudad vacía deja la variable sin texto sobrante. */
export function personalizar(texto: string, d: DestinatarioBase, segmento: string): string {
  const valores: Record<string, string> = {
    "{nombre}": d.name.trim(),
    "{primer_nombre}": primerNombre(d.name),
    "{ciudad}": d.city?.trim() ?? "",
    "{segmento}": segmento,
  };
  return texto.replace(/\{(nombre|primer_nombre|ciudad|segmento)\}/g, (v) => valores[v] ?? v);
}

/** ¿Se puede escribir texto libre? Solo si el cliente escribió hace menos de 24 h. */
export function dentroDeVentana(ultimoEntrante: Date | null, ahora: Date, ventanaMs = VENTANA_WHATSAPP_MS): boolean {
  if (!ultimoEntrante) return false;
  const pasado = ahora.getTime() - ultimoEntrante.getTime();
  return Number.isFinite(pasado) && pasado >= 0 && pasado < ventanaMs;
}

/** Cómo saldría el mensaje: texto libre dentro de la ventana; fuera, solo con plantilla. */
export function modoDeEnvio(dentro: boolean, hayPlantilla: boolean): ModoEnvio {
  if (dentro) return "texto_libre";
  return hayPlantilla ? "plantilla" : "omitido";
}

export function resumenDeEnvio(destinatarios: ReadonlyArray<{ dentro: boolean }>, hayPlantilla: boolean) {
  const modos = destinatarios.map((d) => modoDeEnvio(d.dentro, hayPlantilla));
  return {
    total: modos.length,
    textoLibre: modos.filter((m) => m === "texto_libre").length,
    plantilla: modos.filter((m) => m === "plantilla").length,
    omitidos: modos.filter((m) => m === "omitido").length,
  };
}
