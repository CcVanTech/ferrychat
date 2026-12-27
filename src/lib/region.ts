/**
 * Valores de una instalación nueva: Ecuador. Todo se puede cambiar por negocio
 * (zona, moneda, idioma de plantilla); esto es solo el punto de partida y nada
 * ya guardado depende de ello. La moneda vive en `lib/money` (USD).
 */

/** Idioma de fechas y nombres de días. No decide separadores de números. */
export const LOCALE_FECHAS = "es-EC";

/**
 * Formato de números e importes que se MUESTRAN: `1,234.50`. Es el único sitio
 * que lo decide. No es `es-EC` a propósito: ese usa `1.234,50` y el negocio
 * pidió conservar el punto decimal en pantalla, entrada, impresión y mensajes.
 */
export const LOCALE_NUMEROS = "es-MX";

/** Zona IANA cuando el negocio no tiene una guardada. */
export const ZONA_POR_DEFECTO = "America/Guayaquil";

/**
 * Teléfono tecleado o importado → solo dígitos, completando el código de Ecuador
 * cuando es un número nacional inequívoco: celular `09` + 8 dígitos o fijo
 * `02`–`07` + 7. Todo lo demás queda igual (un número que empieza por 0 no es
 * internacional, así que no puede pisar el de otro país). Solo para altas
 * nuevas: las identidades guardadas no se reescriben.
 */
export function telefonoInternacional(raw: string): string {
  const digitos = raw.replace(/\D/g, "");
  const nacional = /^(?:593)?0(9\d{8}|[2-7]\d{7})$/.exec(digitos);
  return nacional ? `593${nacional[1]}` : digitos;
}
