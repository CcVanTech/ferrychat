/**
 * 103 — La dirección de la Bandeja: `/inbox?conversation=cv_…#pedido=ord_…`.
 *
 * Puro: aquí solo se lee y se arma la dirección. El hash del pedido es el mismo
 * de la pantalla Pedidos (`hashDeDetalle` / `leerParametroHash`).
 */
import { hashDeDetalle, leerParametroHash } from "@/lib/listado";

const CLAVE_CONVERSACION = "conversation";
const CLAVE_PEDIDO = "pedido";
const CLAVE_CREACION = "creacion";

/** 135 — «Ver en el chat» dentro de la Bandeja: salta sin navegar. */
export const EVENTO_VER_EN_CHAT = "ferrychat:ver-en-el-chat";
export const AVISO_SIN_CHAT = "No se pudo ir al momento del pedido: el pedido o su chat ya no están disponibles.";

/** 135 — Enlace compartible al momento del chat en que se creó un pedido. */
export function urlVerEnElChat(conversationId: string, orderId: string): string {
  return `/inbox?${new URLSearchParams({ [CLAVE_CONVERSACION]: conversationId, [CLAVE_CREACION]: orderId })}`;
}

export function creacionDeUrl(search: string): string | null {
  const id = new URLSearchParams(search).get(CLAVE_CREACION);
  return id && /^ord_[A-Za-z0-9_-]+$/.test(id) ? id : null;
}

export const AVISO_PEDIDO_AJENO = "El pedido del enlace no existe o no es de este contacto.";
export const AVISO_PEDIDO_SIN_LEER = "No se pudo abrir el pedido del enlace. Elígelo de la lista.";

export function conversacionDeUrl(search: string): string | null {
  return new URLSearchParams(search).get(CLAVE_CONVERSACION) || null;
}

/** El pedido del hash, solo si tiene forma de id de pedido; si no, `null`. */
export function pedidoDeHash(hash: string): string | null {
  const id = leerParametroHash(hash, CLAVE_PEDIDO);
  return id && /^ord_[A-Za-z0-9]+$/.test(id) ? id : null;
}

/** ¿El hash habla de un pedido, bien o mal escrito? Otros hashes no se tocan. */
export function hashEsDePedido(hash: string): boolean {
  return hash.replace(/^#/, "").split("&").some((p) => p === CLAVE_PEDIDO || p.startsWith(`${CLAVE_PEDIDO}=`));
}

/**
 * La dirección (ruta + búsqueda + hash) que resulta de aplicar el cambio a `href`.
 * Una llave ausente no se toca; `null` la quita. Los demás parámetros se conservan.
 */
export function urlDeBandeja(
  href: string,
  cambio: { conversacion?: string | null; pedido?: string | null; sinContacto?: boolean; sinCreacion?: boolean }
): string {
  const url = new URL(href);
  if (cambio.conversacion !== undefined) {
    if (cambio.conversacion) url.searchParams.set(CLAVE_CONVERSACION, cambio.conversacion);
    else url.searchParams.delete(CLAVE_CONVERSACION);
  }
  if (cambio.sinContacto) url.searchParams.delete("contact");
  if (cambio.sinCreacion) url.searchParams.delete(CLAVE_CREACION);
  if (cambio.pedido) url.hash = hashDeDetalle(CLAVE_PEDIDO, cambio.pedido);
  else if (cambio.pedido === null && hashEsDePedido(url.hash)) url.hash = "";
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Escribe la dirección sin ensuciar el historial. Se pasa `null` como estado a
 * propósito: así Next conserva el suyo y además se entera del cambio
 * (`useSearchParams`); pasarle `history.state` lo dejaría con la dirección vieja.
 */
export function escribirUrlDeBandeja(cambio: Parameters<typeof urlDeBandeja>[1]): void {
  const actual = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  const siguiente = urlDeBandeja(window.location.href, cambio);
  if (siguiente !== actual) window.history.replaceState(null, "", siguiente);
}

/** Qué pedido debe verse en la dirección: solo el que se está mirando. */
export function pedidoVisible(e: { panelAbierto: boolean; pestana: string; detalle: string | null }): string | null {
  return e.panelAbierto && e.pestana === "pedidos" ? e.detalle : null;
}
