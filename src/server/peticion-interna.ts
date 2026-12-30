import type { Ejecutor } from "@/server/actividad/constancia";

/**
 * 137 — Marcas que solo el propio servidor puede poner sobre una petición que
 * él mismo construye (el MCP al llamar a la v1). Van atadas al OBJETO
 * `Request`: nada que llegue por HTTP las puede imitar, así que no forman parte
 * de ningún contrato.
 */

/** La construyó el MCP para llamar a un handler v1: entra por el canal `mcp`. */
export const llamadaDelMcp = new WeakSet<Request>();

/** La cuota de esta petición ya se cobró: la puerta de la v1 no la cobra otra vez. */
export const cuotaYaCobrada = new WeakSet<Request>();

/** Lo que tiene que seguir siendo cierto en el momento de mutar. */
export type Precondicion = (tx: Ejecutor) => Promise<void>;

export class PrecondicionIncumplida extends Error {
  constructor() {
    super("El estado cambió desde que se aprobó");
    this.name = "PrecondicionIncumplida";
  }
}

const precondiciones = new WeakMap<Request, Precondicion>();

export const conPrecondicion = (req: Request, p: Precondicion) => void precondiciones.set(req, p);

/**
 * La llama cada mutación sensible DENTRO de su transacción, antes de escribir.
 * Sin precondición (pantalla, API v1) no hace nada.
 */
export async function exigirPrecondicion(req: Request, tx: Ejecutor): Promise<void> {
  await precondiciones.get(req)?.(tx);
}
