/**
 * Copia local de las ediciones de un pedido en borrador (cajón de pedido).
 *
 * Las ediciones (cantidades, entrega, dirección, nota) viven en el cajón y no
 * viajan al servidor hasta «Guardar cambios». Para que cerrar el cajón, recargar
 * o perder la pestaña no las pierda, se guardan en `localStorage` con
 * `ferrychat:pedido-borrador:{orderId}`. Vence a los 7 días (se borra al leer).
 *
 * Todo es tolerante: sin almacenamiento, con cuota llena o con JSON roto nada
 * lanza; una copia ilegible se ignora y se borra. Lógica pura: el almacén se
 * inyecta, así se prueba sin navegador.
 */

export const PREFIJO_BORRADOR_PEDIDO = "ferrychat:pedido-borrador:";
export const VERSION_BORRADOR_PEDIDO = 1;
export const VIGENCIA_BORRADOR_PEDIDO_MS = 7 * 24 * 60 * 60 * 1000;
export const RETRASO_ESCRITURA_BORRADOR_MS = 400;

export type LineaLocal = { inventoryItemId: string; quantity: number };
export type TipoEntregaLocal = "retiro" | "domicilio";

export type BorradorPedidoLocal = {
  version: number;
  /** Epoch ms de la última escritura. */
  guardadoEn: number;
  /** `order.updatedAt` del servidor cuando se empezó a editar. */
  actualizadoServidor: string;
  lineas: LineaLocal[];
  deliveryType: TipoEntregaLocal;
  direccion: string;
  nota: string;
};

type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type AlmacenConLlaves = Almacen & Pick<Storage, "key" | "length">;

export const claveBorradorPedido = (orderId: string): string => `${PREFIJO_BORRADOR_PEDIDO}${orderId}`;

function esLinea(v: unknown): v is LineaLocal {
  if (!v || typeof v !== "object") return false;
  const l = v as Record<string, unknown>;
  return typeof l.inventoryItemId === "string" && l.inventoryItemId.length > 0
    && typeof l.quantity === "number" && Number.isInteger(l.quantity) && l.quantity > 0;
}

/** Valida la forma de un valor leído; null si no es una copia utilizable. */
export function normalizarBorradorPedido(valor: unknown): BorradorPedidoLocal | null {
  if (!valor || typeof valor !== "object") return null;
  const b = valor as Record<string, unknown>;
  if (b.version !== VERSION_BORRADOR_PEDIDO) return null;
  if (typeof b.guardadoEn !== "number" || !Number.isFinite(b.guardadoEn)) return null;
  if (typeof b.actualizadoServidor !== "string") return null;
  if (!Array.isArray(b.lineas) || !b.lineas.every(esLinea)) return null;
  if (b.deliveryType !== "retiro" && b.deliveryType !== "domicilio") return null;
  if (typeof b.direccion !== "string" || typeof b.nota !== "string") return null;
  return {
    version: VERSION_BORRADOR_PEDIDO, guardadoEn: b.guardadoEn, actualizadoServidor: b.actualizadoServidor,
    lineas: b.lineas.map((l) => ({ inventoryItemId: l.inventoryItemId, quantity: l.quantity })),
    deliveryType: b.deliveryType, direccion: b.direccion, nota: b.nota,
  };
}

export function borrarBorradorPedido(almacen: Almacen | null | undefined, orderId: string): void {
  try { almacen?.removeItem(claveBorradorPedido(orderId)); } catch { /* sin almacenamiento */ }
}

/** Escribe la copia (con `guardadoEn` = `ahora`). false si no se pudo. */
export function guardarBorradorPedido(
  almacen: Almacen | null | undefined,
  orderId: string,
  datos: Omit<BorradorPedidoLocal, "version" | "guardadoEn">,
  ahora: number = Date.now(),
): boolean {
  if (!almacen) return false;
  try {
    const valor: BorradorPedidoLocal = { version: VERSION_BORRADOR_PEDIDO, guardadoEn: ahora, ...datos };
    almacen.setItem(claveBorradorPedido(orderId), JSON.stringify(valor));
    return true;
  } catch {
    return false; // cuota llena o modo privado
  }
}

/** Lee la copia vigente. Vencida, rota o de otra versión: se borra y devuelve null. */
export function leerBorradorPedido(
  almacen: Almacen | null | undefined,
  orderId: string,
  ahora: number = Date.now(),
): BorradorPedidoLocal | null {
  if (!almacen) return null;
  let crudo: string | null;
  try { crudo = almacen.getItem(claveBorradorPedido(orderId)); } catch { return null; }
  if (crudo === null) return null;
  let valor: BorradorPedidoLocal | null = null;
  try { valor = normalizarBorradorPedido(JSON.parse(crudo)); } catch { valor = null; }
  if (!valor || ahora - valor.guardadoEn > VIGENCIA_BORRADOR_PEDIDO_MS || valor.guardadoEn > ahora + 60_000) {
    borrarBorradorPedido(almacen, orderId);
    return null;
  }
  return valor;
}

/** ¿El servidor cambió el pedido desde que se guardó la copia? */
export const servidorCambioDesde = (b: Pick<BorradorPedidoLocal, "actualizadoServidor">, actualEnServidor: string): boolean =>
  b.actualizadoServidor !== actualEnServidor;

/** Borra todas las copias (cierre de sesión en un equipo compartido). */
export function limpiarBorradoresPedido(almacen: AlmacenConLlaves | null | undefined): void {
  if (!almacen) return;
  try {
    const llaves: string[] = [];
    for (let i = 0; i < almacen.length; i++) {
      const k = almacen.key(i);
      if (k && k.startsWith(PREFIJO_BORRADOR_PEDIDO)) llaves.push(k);
    }
    for (const k of llaves) almacen.removeItem(k);
  } catch { /* nada que limpiar */ }
}

function almacenDelNavegador(): Storage | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}

export const limpiarBorradoresPedidoDelNavegador = (): void => limpiarBorradoresPedido(almacenDelNavegador());

export { almacenDelNavegador as almacenBorradorPedido };
