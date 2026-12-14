/**
 * Reglas del alta manual de un contacto, compartidas por «Nuevo contacto»
 * (Contactos) y el registro en línea de «Nuevo pedido» (Pedidos).
 *
 * El teléfono ES la identidad en WhatsApp: se exige con código de país
 * (11 dígitos o más). Sin él, el contacto jamás casaría con los mensajes
 * entrantes y la persona acabaría con dos fichas.
 */
export const MIN_DIGITOS_TELEFONO = 11;

/** ¿El teléfono tecleado trae al menos el código de país y el número? */
export function telefonoConCodigoDePais(phone: string): boolean {
  return phone.replace(/\D/g, "").length >= MIN_DIGITOS_TELEFONO;
}

/** ¿Se puede guardar el alta manual con estos datos? */
export function altaManualLista(name: string, phone: string): boolean {
  return name.trim().length > 0 && telefonoConCodigoDePais(phone);
}
