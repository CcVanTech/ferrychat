import { esFechaCivilValida } from "@/lib/fechas";

/**
 * Reglas puras de `CampoFecha`: máscara de entrada `AAAA-MM-DD`, borrado que
 * atraviesa los guiones y revisión de fecha real + límites. Sin React ni DOM,
 * para probarlas directo.
 */

export function soloDigitosFecha(texto: string): string {
  return texto.replace(/\D/g, "").slice(0, 8);
}

/** Inserta los guiones de `AAAA-MM-DD` mientras se teclea o se pega. */
export function formatearMascaraFecha(crudo: string): string {
  const d = soloDigitosFecha(crudo);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
}

/** Posición del cursor después de `n` dígitos dentro de la máscara. */
export function posicionTrasDigitos(n: number): number {
  if (n <= 4) return n;
  if (n <= 6) return n + 1;
  return n + 2;
}

export type EstadoRevisionFecha =
  | "vacia"
  | "incompleta"
  | "invalida"
  | "antes-de-min"
  | "despues-de-max"
  | "valida";

export type RevisionFecha = {
  estado: EstadoRevisionFecha;
  /** Texto ya enmascarado que debe verse en el campo. */
  texto: string;
  /** Solo cuando `estado === "valida"`. */
  iso: string;
};

/** Aplica máscara y valida fecha real, `min` y `max` (fechas civiles ISO). */
export function revisarFecha(
  textoCrudo: string,
  limites: { min?: string; max?: string } = {}
): RevisionFecha {
  const texto = formatearMascaraFecha(textoCrudo);
  const digitos = soloDigitosFecha(texto);
  if (digitos.length === 0) return { estado: "vacia", texto, iso: "" };
  if (digitos.length < 8) return { estado: "incompleta", texto, iso: "" };
  if (!esFechaCivilValida(texto)) return { estado: "invalida", texto, iso: "" };
  if (limites.min && esFechaCivilValida(limites.min) && texto < limites.min) {
    return { estado: "antes-de-min", texto, iso: "" };
  }
  if (limites.max && esFechaCivilValida(limites.max) && texto > limites.max) {
    return { estado: "despues-de-max", texto, iso: "" };
  }
  return { estado: "valida", texto, iso: texto };
}

/**
 * Si el cursor está justo después de un guion y se pulsa Retroceso (o justo
 * antes y se pulsa Supr), borra el dígito vecino en vez de quedarse atorado en
 * el separador. Devuelve `null` si no aplica (que el navegador haga lo suyo).
 */
export function borrarEnFecha(
  texto: string,
  inicio: number,
  fin: number,
  tecla: "Backspace" | "Delete"
): { texto: string; cursor: number } | null {
  if (inicio !== fin) return null;
  const digitos = soloDigitosFecha(texto);
  const antes = texto.slice(0, inicio).replace(/\D/g, "").length;
  if (tecla === "Backspace") {
    // Posiciones 5 y 8: el cursor está inmediatamente después de un guion.
    if (inicio !== 5 && inicio !== 8) return null;
    if (antes <= 0) return null;
    const restantes = digitos.slice(0, antes - 1) + digitos.slice(antes);
    return { texto: formatearMascaraFecha(restantes), cursor: posicionTrasDigitos(antes - 1) };
  }
  // Delete en las posiciones 4 y 7: el cursor está inmediatamente antes de un guion.
  if (inicio !== 4 && inicio !== 7) return null;
  if (antes >= digitos.length) return null;
  const restantes = digitos.slice(0, antes) + digitos.slice(antes + 1);
  return { texto: formatearMascaraFecha(restantes), cursor: posicionTrasDigitos(antes) };
}
