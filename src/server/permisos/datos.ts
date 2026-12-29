import { asc, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { canConfigure } from "@/lib/auth/roles";
import { puedeAnularAbono } from "@/lib/cobro";
import { scoped } from "@/lib/db/tenant";
import { folioPedido } from "@/lib/eventos-hilo";
import type { ArticuloPatch } from "@/server/orders/articulo-patch";
import type { EnvioDto } from "@/server/orders/envios";
import { permite, type Autorizacion } from "./politica";

/** 117 — Autorizar ventas por debajo del costo: propietario siempre; nadie más sin concesión explícita, tampoco sin política. */
export function puedeAutorizarBajoCosto(actor: Autorizacion, role: string | null | undefined): boolean {
  if (role === "owner") return true;
  return permite(actor, "pedidos.autorizar_bajo_costo", false);
}

/** Anular abonos: el permiso efectivo; sin política aplicada, owner o admin (PROV-02). */
export function puedeAnularAbonos(actor: Autorizacion, role: string | null | undefined): boolean {
  return permite(actor, "abonos.anular", puedeAnularAbono(role));
}

export function permiteCambiarArticulo(actor: Autorizacion, cambios: ArticuloPatch): boolean {
  return Object.keys(cambios).every((campo) => permite(actor,
    campo === "priceMinor" || campo === "taxRateBps"
      ? "inventario.precios"
      : campo === "costMinor" ? "inventario.costos" : "inventario.catalogo",
  ));
}

export function vePrecios(actor: Autorizacion): boolean {
  return permite(actor, "pedidos.ver") || permite(actor, "inventario.precios");
}

/**
 * 115 — Ver y editar el costo y el margen exige `inventario.costos`. Sin
 * política aplicada (sin `efectivos`) solo `owner` y `admin` (`canConfigure`).
 */
export function veCostos(actor: Autorizacion, role: string | null | undefined): boolean {
  return permite(actor, "inventario.costos", canConfigure(role));
}

export function inventarioSinPrecios(
  item: Omit<typeof schema.inventoryItem.$inferSelect, "periodosFiscales" | "costMinor">
) {
  return {
    id: item.id, sku: item.sku, name: item.name, unit: item.unit, stock: item.stock,
    minimumStock: item.minimumStock, active: item.active, categoryId: item.categoryId,
    familyId: item.familyId, imageAssetId: item.imageAssetId, icon: item.icon,
    imageFit: item.imageFit, imageBg: item.imageBg, restockDate: item.restockDate,
    createdAt: item.createdAt, updatedAt: item.updatedAt,
  };
}

/** 115 — quita `costMinor` del artículo cuando quien pregunta no puede verlo. */
export function articuloSegunCosto<T extends object>(
  item: T,
  verCostos: boolean
): T | Omit<T, "costMinor"> {
  if (verCostos || !("costMinor" in item)) return item;
  const { costMinor: _, ...resto } = item as T & { costMinor?: number | null };
  return resto;
}

/** 115 — quita el costo congelado de una línea de pedido cuando no corresponde mostrarlo. */
export function lineaSinCosto<T extends { unitCostMinor?: number | null }>(linea: T): Omit<T, "unitCostMinor"> {
  const { unitCostMinor: _, ...resto } = linea;
  return resto;
}

type LineaEnvio = { sku: string; name: string; unit: string; quantity: number };

export function envioMinimo(e: EnvioDto, articulos: LineaEnvio[]) {
  return {
    id: e.id, folio: folioPedido(e.id), contactName: e.contactName, contactPhone: e.contactPhone,
    status: e.status, deliveryAddress: e.deliveryAddress, deliveryDate: e.deliveryDate,
    shipDate: e.shipDate, shipmentState: e.shipmentState, articulos,
  };
}

export async function enviosMinimos(organizationId: string, envios: EnvioDto[]) {
  if (!envios.length) return [];
  const linea = schema.customerOrderLine;
  const filas = await getDb().select({
    orderId: linea.orderId, sku: linea.sku, name: linea.name, unit: linea.unit, quantity: linea.quantity,
  }).from(linea).where(scoped(linea.organizationId, organizationId, inArray(linea.orderId, envios.map((e) => e.id))))
    .orderBy(asc(linea.id));
  const porPedido = new Map<string, LineaEnvio[]>();
  for (const { orderId, ...articulo } of filas) {
    const lista = porPedido.get(orderId);
    if (lista) lista.push(articulo);
    else porPedido.set(orderId, [articulo]);
  }
  return envios.map((e) => envioMinimo(e, porPedido.get(e.id) ?? []));
}
