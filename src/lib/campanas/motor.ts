/**
 * Reglas de la simulación de Campañas (C01–02, C12–14). Funciones puras: la
 * vista previa y el historial salen de la MISMA `evaluarDestinatario`, así que
 * no pueden divergir. Aquí no hay red ni envío.
 */
import type { Audiencia, Campana, Contacto, Motivo, Plantilla, Resultado, Simulacion } from "./tipos";

export const VARIABLES = ["nombre", "primer_nombre", "ciudad", "segmento"] as const;
export type Variable = (typeof VARIABLES)[number];

export const ETIQUETA_MOTIVO: Record<Motivo, string> = {
  baja: "Pidió la baja",
  sin_consentimiento: "Sin consentimiento promocional",
  frecuencia: "Superó la frecuencia permitida",
  fuera_de_ventana: "Fuera de la ventana de 24 h",
  dato_faltante: "Falta un dato del mensaje",
};

export const VENTANA_MS = 24 * 3_600_000;

const PATRON_VARIABLE = /\{\{\s*([^{}]*?)\s*\}\}/g;

const esVariable = (v: string): v is Variable => (VARIABLES as readonly string[]).includes(v);

export function variablesDesconocidas(mensaje: string): string[] {
  const desconocidas = [...mensaje.matchAll(PATRON_VARIABLE)].map((m) => m[1]!).filter((v) => !esVariable(v));
  return [...new Set(desconocidas)];
}

/** Contactos de las audiencias elegidas más los agregados a mano, menos los quitados. Sin duplicados. */
export function destinatariosDe(campana: Campana, audiencias: readonly Audiencia[], contactos: readonly Contacto[]): Contacto[] {
  const elegidos = new Set<string>(campana.agregadosIds);
  for (const audiencia of audiencias) {
    if (campana.audienciaIds.includes(audiencia.id)) audiencia.contactoIds.forEach((id) => elegidos.add(id));
  }
  campana.quitadosIds.forEach((id) => elegidos.delete(id));
  return contactos.filter((c) => elegidos.has(c.id));
}

/** `{{segmento}}`: primero las audiencias de la campaña; si se agregó a mano, las del contacto. */
export function segmentoDe(contacto: Contacto, campana: Campana, audiencias: readonly Audiencia[]): string | null {
  const propias = audiencias.filter((a) => a.contactoIds.includes(contacto.id));
  const elegida = propias.find((a) => campana.audienciaIds.includes(a.id)) ?? propias[0];
  return elegida?.nombre ?? null;
}

export function dentroDeVentana(contacto: Contacto, ahora: string): boolean {
  if (!contacto.ultimoEntranteEn) return false;
  return Date.parse(ahora) - Date.parse(contacto.ultimoEntranteEn) < VENTANA_MS;
}

/** Null si a algún dato que el texto pide le falta valor: nunca sale un hueco ni una llave cruda. */
export function personalizar(texto: string, datos: Record<Variable, string | null>): string | null {
  let completo = true;
  const resultado = texto.replace(PATRON_VARIABLE, (_, nombre: string) => {
    const valor = esVariable(nombre) ? datos[nombre] : null;
    if (!valor) completo = false;
    return valor ?? "";
  });
  return completo ? resultado : null;
}

type Contexto = { campana: Campana; audiencias: readonly Audiencia[]; plantillas: readonly Plantilla[]; ahora: string };

export function evaluarDestinatario(contacto: Contacto, { campana, audiencias, plantillas, ahora }: Contexto): Resultado {
  const base = { contactoId: contacto.id, nombre: contacto.nombre };
  const excluir = (motivo: Motivo): Resultado => ({ ...base, estado: "excluido", motivo, texto: null });

  if (contacto.baja) return excluir("baja");
  if (!contacto.consentimiento) return excluir("sin_consentimiento");
  if (contacto.campanasUltimos30Dias >= campana.topeMensual) return excluir("frecuencia");

  const libre = dentroDeVentana(contacto, ahora);
  if (!libre && campana.fueraDeVentana === "omitir") return excluir("fuera_de_ventana");

  const plantilla = plantillas.find((p) => p.id === campana.plantillaId);
  if (!libre && !plantilla) throw new Error(`Plantilla simulada inexistente: ${campana.plantillaId}`);

  const texto = personalizar(libre ? campana.mensaje : plantilla!.cuerpo, {
    nombre: contacto.nombre,
    primer_nombre: contacto.nombre.split(/\s+/)[0] ?? null,
    ciudad: contacto.ciudad,
    segmento: segmentoDe(contacto, campana, audiencias),
  });
  if (texto === null) return excluir("dato_faltante");
  return { ...base, estado: libre ? "texto_libre" : "plantilla", motivo: null, texto };
}

export function evaluarCampana(contactos: readonly Contacto[], contexto: Contexto): Resultado[] {
  return destinatariosDe(contexto.campana, contexto.audiencias, contactos).map((c) => evaluarDestinatario(c, contexto));
}

export function resumen(resultados: readonly Resultado[]) {
  const cuenta = (estado: Resultado["estado"]) => resultados.filter((r) => r.estado === estado).length;
  return { total: resultados.length, textoLibre: cuenta("texto_libre"), plantilla: cuenta("plantilla"), excluidos: cuenta("excluido") };
}

/** Por qué no se puede simular todavía; lista vacía = se puede. */
export function problemasDeCampana(campana: Campana, resultados: readonly Resultado[]): string[] {
  const problemas: string[] = [];
  if (!campana.nombre.trim()) problemas.push("Ponle un nombre a la campaña.");
  if (!campana.mensaje.trim()) problemas.push("Escribe el mensaje.");
  const desconocidas = variablesDesconocidas(campana.mensaje);
  if (desconocidas.length) problemas.push(`Variables que no existen: ${desconocidas.map((v) => `{{${v}}}`).join(", ")}.`);
  if (!resultados.length) problemas.push("Elige al menos un destinatario.");
  else if (resultados.every((r) => r.estado === "excluido")) problemas.push("Todos los destinatarios quedan excluidos.");
  return problemas;
}

/**
 * La frecuencia cuenta también las simulaciones ya guardadas en este navegador:
 * así se ve el efecto de repetir una campaña.
 */
export function contactosConHistorial(contactos: readonly Contacto[], historial: readonly Simulacion[], ahora: string): Contacto[] {
  const desde = Date.parse(ahora) - 30 * VENTANA_MS;
  const veces = new Map<string, number>();
  for (const simulacion of historial) {
    if (Date.parse(simulacion.fecha) < desde) continue;
    for (const r of simulacion.resultados) {
      if (r.estado !== "excluido") veces.set(r.contactoId, (veces.get(r.contactoId) ?? 0) + 1);
    }
  }
  return contactos.map((c) => ({ ...c, campanasUltimos30Dias: c.campanasUltimos30Dias + (veces.get(c.id) ?? 0) }));
}
