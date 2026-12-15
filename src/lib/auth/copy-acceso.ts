/**
 * Texto de la columna de marca de la pantalla de entrada. Puro: lo lee el
 * layout y lo prueban los unitarios.
 *
 * White-label: ni el titular ni los beneficios nombran el producto. El nombre
 * sale de la organización (`branding.name`). La única excepción es la marca de
 * origen, que conserva el titular de su landing; quien llama decide si la
 * instancia lo es y lo pasa como booleano.
 */

/** Clave del icono de un beneficio; la capa visual la traduce a un dibujo. */
export type IconoBeneficio = "bandeja" | "pipeline" | "agente";

export type Beneficio = { icono: IconoBeneficio; titulo: string; texto: string };

export const BENEFICIOS_ACCESO: readonly Beneficio[] = [
  {
    icono: "bandeja",
    titulo: "Bandeja en tiempo real",
    texto: "Cada mensaje llega al instante y ves quién espera respuesta.",
  },
  {
    icono: "pipeline",
    titulo: "Pipeline de ventas",
    texto: "Mueve cada contacto por tus etapas, de la primera charla al cierre.",
  },
  {
    icono: "agente",
    titulo: "Agente que conoce tu negocio",
    texto: "Responde con tu catálogo y tus reglas, y te pasa a una persona cuando hace falta.",
  },
];

export const SUBTITULO_ACCESO =
  "Bandeja en tiempo real, pipeline de ventas y un agente que responde con lo que sabe de tu negocio.";

/** Titular en dos trozos: el normal y el que lleva el degradado y la cursiva. */
export type TitularAcceso = { base: string; acento: string };

/** Pura: la marca de origen tiene su titular; cualquier otra instancia, uno neutral. */
export function titularDeAcceso(esMarcaDeOrigen: boolean): TitularAcceso {
  if (esMarcaDeOrigen) return { base: "El CRM ", acento: "que es tuyo." };
  return { base: "Tu WhatsApp, ordenado ", acento: "con tu agente al lado." };
}
