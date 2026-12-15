import type { ArticuloPedidoDto, PedidoPanelDto } from "@/components/inbox/panel-pedidos-partes";
import { cargarJson, crearCacheCliente, type CacheCliente } from "./cache-cliente";

/**
 * Cachés del panel de pedidos (Bandeja): la lista de pedidos de cada contacto y
 * el catálogo activo de inventario. Comparten la promesa en vuelo (varias
 * pantallas que montan a la vez hacen UNA petición) y se invalidan al crear o
 * cambiar un pedido. Ver `cache-cliente.ts` para las reglas generales.
 */

export type PedidosDeContacto = { orders: PedidoPanelDto[]; currency?: string };

export const TTL_PEDIDOS_MS = 30_000;
export const TTL_CATALOGO_MS = 60_000;

const porContacto = new Map<string, CacheCliente<PedidosDeContacto>>();

/** La caché de pedidos de un contacto (una por contacto, creada una sola vez). */
export function cachePedidosDe(contactId: string): CacheCliente<PedidosDeContacto> {
  let c = porContacto.get(contactId);
  if (!c) {
    c = crearCacheCliente<PedidosDeContacto>({
      clave: `pedidos:${contactId}`,
      ttlMs: TTL_PEDIDOS_MS,
      cargar: () => cargarJson(`/api/orders?contactId=${encodeURIComponent(contactId)}`),
    });
    porContacto.set(contactId, c);
  }
  return c;
}

/** Catálogo activo (`GET /api/inventory`) compartido por «Nuevo pedido», el detalle y el catálogo. */
export const cacheCatalogoPedidos = crearCacheCliente<ArticuloPedidoDto[]>({
  clave: "catalogo-pedidos",
  ttlMs: TTL_CATALOGO_MS,
  cargar: async () => {
    const data = await cargarJson<{ items: ArticuloPedidoDto[] }>("/api/inventory");
    return data ? data.items.filter((i) => i.active) : null;
  },
});

/** Ventana mínima entre relecturas por evento cuando hay pedidos en curso. */
export const MIN_RELECTURA_ACTIVOS_MS = 15_000;
/** Sin pedidos en curso, un evento solo relee si la lista tiene más de un minuto. */
export const MIN_RELECTURA_REPOSO_MS = 60_000;

/**
 * ¿Un evento SSE (`refreshKey` nuevo) debe releer la lista de pedidos? El bus
 * no distingue eventos de pedido, así que se acota por tiempo: con pedidos en
 * curso se relee como máximo cada 15 s; sin ellos, cada 60 s. Las escrituras
 * propias no pasan por aquí (releen siempre, tras invalidar la caché).
 */
export function debeReleerPorEvento(e: {
  /** `PEDIDOS` encendido para esta instancia. */
  habilitado: boolean;
  /** Epoch ms de la última lectura aplicada, o null si aún no hay. */
  ultimaCarga: number | null;
  ahora: number;
  hayEnCurso: boolean;
}): boolean {
  if (!e.habilitado) return false;
  if (e.ultimaCarga === null) return true;
  const minimo = e.hayEnCurso ? MIN_RELECTURA_ACTIVOS_MS : MIN_RELECTURA_REPOSO_MS;
  return e.ahora - e.ultimaCarga >= minimo;
}
