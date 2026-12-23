/**
 * Datos 100 % inventados de la simulación de Campañas. Los nombres llevan «Demo»
 * o «Ficticio» a propósito; los teléfonos usan el prefijo inexistente
 * «+593 00» y no hay correo ni identidad de canal: no hay a quién escribirle.
 */
import type { Audiencia, Campana, Contacto, Plantilla } from "./tipos";

/** Reloj fijo de la demo: la misma selección da siempre el mismo resultado. */
export const AHORA_DEMO = "2026-12-23T15:00:00.000Z";

const hace = (horas: number) => new Date(Date.parse(AHORA_DEMO) - horas * 3_600_000).toISOString();

export const AUDIENCIAS_INICIALES: Audiencia[] = [
  { id: "aud_mayoristas", nombre: "Mayoristas", descripcion: "Compran por volumen", contactoIds: ["c01", "c02", "c03", "c04", "c09"] },
  { id: "aud_frecuentes", nombre: "Clientes frecuentes", descripcion: "Tres o más compras en el trimestre", contactoIds: ["c01", "c03", "c05", "c06", "c10"] },
  { id: "aud_inactivos", nombre: "Inactivos 90 días", descripcion: "Sin compras recientes", contactoIds: ["c07", "c08", "c11", "c12"] },
  { id: "aud_guayaquil", nombre: "Guayaquil", descripcion: "Entrega local", contactoIds: ["c01", "c05", "c07", "c09", "c11"] },
];

type Semilla = [id: string, nombre: string, ciudad: string | null, consentimiento: boolean, baja: boolean, recientes: number, horasUltimoEntrante: number | null];

const SEMILLAS: Semilla[] = [
  ["c01", "Ana Demo Paredes", "Guayaquil", true, false, 0, 3],
  ["c02", "Bruno Ficticio Luna", "Quito", true, false, 1, 80],
  ["c03", "Carla Demo Ríos", "Cuenca", true, false, 2, 5],
  ["c04", "Diego Ficticio Sol", "Manta", false, false, 0, 10],
  ["c05", "Elena Demo Vera", "Guayaquil", true, true, 0, 2],
  ["c06", "Fabián Ficticio Mora", "Loja", true, false, 0, 30],
  ["c07", "Gloria Demo Sáenz", "Guayaquil", true, false, 0, null],
  ["c08", "Hugo Ficticio Paz", null, true, false, 0, 200],
  ["c09", "Irene Demo Cruz", "Guayaquil", true, false, 1, 23],
  ["c10", "Julián Ficticio Rey", "Quito", false, false, 1, null],
  ["c11", "Karla Demo Ibarra", "Guayaquil", true, false, 0, 24],
  ["c12", "Luis Ficticio Norte", "Ambato", true, false, 0, 500],
];

export const CONTACTOS: Contacto[] = SEMILLAS.map(
  ([id, nombre, ciudad, consentimiento, baja, campanasUltimos30Dias, horas]) => ({
    id,
    nombre,
    telefono: `+593 00 000 00${id.slice(1)}`,
    ciudad,
    consentimiento: consentimiento ? { fecha: "2026-10-05", origen: "Formulario de tienda (ficticio)" } : null,
    baja,
    campanasUltimos30Dias,
    ultimoEntranteEn: horas === null ? null : hace(horas),
  }),
);

export const PLANTILLAS: Plantilla[] = [
  {
    id: "tpl_reposicion",
    nombre: "Reposición de productos",
    cuerpo: "Hola {{primer_nombre}}, volvimos a tener existencias para {{segmento}}. Escríbenos si quieres apartar tu pedido. Responde BAJA para no recibir más avisos.",
  },
  {
    id: "tpl_promo",
    nombre: "Promoción de temporada",
    cuerpo: "{{nombre}}, tenemos una promoción de temporada con entrega en {{ciudad}}. ¿Te enviamos el detalle? Responde BAJA para no recibir más avisos.",
  },
];

export const CAMPANA_INICIAL: Campana = {
  id: "cmp_demo",
  nombre: "Reposición de fin de año",
  mensaje: "Hola {{primer_nombre}} 👋\nLlegó mercadería nueva para {{segmento}}. ¿Te la enviamos a {{ciudad}}?\nResponde BAJA para no recibir más avisos.",
  audienciaIds: ["aud_mayoristas", "aud_guayaquil"],
  agregadosIds: [],
  quitadosIds: [],
  plantillaId: "tpl_reposicion",
  fueraDeVentana: "plantilla",
  topeMensual: 2,
};
