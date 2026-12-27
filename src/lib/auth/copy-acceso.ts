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
export type IconoBeneficio = "bandeja" | "pipeline" | "agente" | "pedidos";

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
export function titularDeAcceso(esMarcaDeOrigen: boolean, agente = true): TitularAcceso {
  if (esMarcaDeOrigen) return { base: "El CRM ", acento: "que es tuyo." };
  return { base: "Tu WhatsApp, ordenado ", acento: agente ? "con tu agente al lado." : "en un solo lugar." };
}

const PEDIDOS: Beneficio = {
  icono: "pedidos",
  titulo: "Pedidos e inventario",
  texto: "Arma el pedido desde la conversación y lleva tus existencias y cobros.",
};

/** Pura: la columna de marca no promete módulos apagados. Con agente, la de siempre. */
export function columnaDeAcceso(modulos: { agente: boolean; pedidos: boolean }): {
  subtitulo: string;
  beneficios: readonly Beneficio[];
} {
  if (modulos.agente) return { subtitulo: SUBTITULO_ACCESO, beneficios: BENEFICIOS_ACCESO };
  const sinAgente = BENEFICIOS_ACCESO.filter((b) => b.icono !== "agente");
  return modulos.pedidos
    ? { subtitulo: "Bandeja en tiempo real, pipeline de ventas, pedidos e inventario.", beneficios: [...sinAgente, PEDIDOS] }
    : { subtitulo: "Bandeja en tiempo real y pipeline de ventas.", beneficios: sinAgente };
}
