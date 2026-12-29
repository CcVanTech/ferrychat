/**
 * 080 — Errores tipados del servicio de pedidos que la ruta traduce a HTTP.
 * Vive aparte para poder probarlo sin base de datos.
 */

/** Un pedido no se crea sobre una conversación del Laboratorio (`is_test`). */
export class PedidoEnPruebaError extends Error {
  readonly code = "sandbox_violation" as const;
  constructor() {
    super("Conversación de prueba del Laboratorio: no se crean pedidos ahí");
    this.name = "PedidoEnPruebaError";
  }
}

export class DireccionRequeridaError extends Error {
  readonly code = "address_required" as const;
  constructor() {
    super("El domicilio exige una dirección");
    this.name = "DireccionRequeridaError";
  }
}

/** 087 — La dirección guardada elegida no existe o no es de este cliente. */
export class DireccionGuardadaInvalidaError extends Error {
  readonly code = "invalid_address" as const;
  constructor() {
    super("La dirección elegida no existe para este cliente");
    this.name = "DireccionGuardadaInvalidaError";
  }
}

/** Traduce el error del servicio a su respuesta HTTP; null si no es uno de los tipados. */
export function respuestaDeErrorDePedido(error: unknown): { status: number; code: string; message: string } | null {
  if (error instanceof PedidoEnPruebaError) {
    return { status: 409, code: error.code, message: error.message };
  }
  if (error instanceof DireccionRequeridaError || error instanceof DireccionGuardadaInvalidaError) {
    return { status: 422, code: error.code, message: error.message };
  }
  return null;
}
