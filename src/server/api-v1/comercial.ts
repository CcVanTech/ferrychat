import { z } from "zod";
import { apiError } from "@/lib/api";
import { getBranding } from "@/server/branding";
import { listarCategorias } from "@/server/orders/categorias";
import { detalleDePedido } from "@/server/orders/detalle";
import { listarFamilias } from "@/server/orders/familias";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";
import { listarInventarioPagina, type FilaInventario } from "@/server/orders/inventario-listado";
import { corteDeConsulta, listarPedidosPagina } from "@/server/orders/listado";
import { listarMovimientos } from "@/server/orders/movimientos";
import { vePrecios } from "@/server/permisos/datos";
import { cargarPolitica, permite } from "@/server/permisos/politica";
import { listarPromos } from "@/server/promos";
import type { PromoDto } from "@/lib/promos";
import { estadoDeVentana } from "@/lib/promos-fechas";
import { folioPedido } from "@/lib/eventos-hilo";
import { resumenDeCobro } from "@/lib/cobro";
import type { Operacion } from "@/lib/permisos/operaciones";
import { withApiKey, type ApiSession } from "./handler";

/**
 * 137 — Lecturas comerciales de la API v1. Reutilizan los servicios de dominio,
 * pero cada respuesta se ARMA campo por campo (lista blanca): un campo nuevo en
 * el dominio no sale por aquí solo. Nunca costos, márgenes, direcciones, notas,
 * motivos de texto libre ni datos de contacto. El `contactId` de un pedido solo
 * sale, y solo filtra, para quien además puede ver contactos.
 */

type Contexto = { params: Promise<Record<string, string>> };
type Manejador = (session: ApiSession, req: Request, ctx: Contexto) => Promise<Response>;

/** Con `PEDIDOS` apagado la ruta no existe, antes de mirar la llave. */
export function rutaComercial(operacion: Operacion, handler: Manejador) {
  const conLlave = withApiKey(operacion, handler);
  return async (req: Request, ctx: Contexto) =>
    pedidosEnabled() ? conLlave(req, ctx) : pedidosDisabledResponse();
}

function leerQuery<T extends z.ZodRawShape>(req: Request, forma: T) {
  const parsed = z.object(forma).strict().safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (parsed.success) return { ok: true as const, data: parsed.data };
  const detalle = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
  return { ok: false as const, response: apiError(422, "invalid_query", detalle) };
}

const paginacion = {
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
};
const texto = z.string().trim().min(1).max(120);
export const idSchema = z.string().min(1).max(100);
const fecha = z.string().datetime({ offset: true }).transform((v) => new Date(v));

/** Una página fuera de rango sale vacía: repetir la última engaña a quien recorre. */
function paginaDe<T>(pedida: number, r: { total: number; paginas: number }, items: T[]) {
  const paginas = r.total === 0 ? 1 : r.paginas;
  return {
    items: pedida > paginas ? [] : items,
    total: r.total,
    page: pedida,
    pages: paginas,
    ...(pedida < paginas ? { nextPage: pedida + 1 } : {}),
  };
}

/**
 * El precio lo decide lo que ve la PERSONA, no la credencial: la llave de
 * catálogo de quien no ve precios (Bodega) tampoco los recibe.
 */
export async function personaVePrecios(session: ApiSession) {
  return vePrecios({ efectivos: await cargarPolitica(session.organizationId, session.userId) });
}

/** `contacts.read` vigente en la credencial y, con la política aplicada, `contactos.ver` en la persona. */
const veContactos = (session: ApiSession) =>
  Boolean(session.alcances?.includes("contacts.read")) && permite(session, "contactos.ver");

const categoriaDe = (c: FilaInventario["categoria"]) => (c ? { id: c.id, name: c.name } : null);

export const PRODUCTOS = rutaComercial("catalog.read", async (session, req) => {
  const q = leerQuery(req, {
    q: texto.optional(), categoryId: idSchema.optional(), familyId: idSchema.optional(),
    includeInactive: z.enum(["true", "false"]).optional(), ...paginacion,
  });
  if (!q.ok) return q.response;
  const { page, limit, categoryId, familyId, includeInactive } = q.data;
  const [{ currency }, conPrecios, corte] = await Promise.all([
    getBranding(session.organizationId), personaVePrecios(session), corteDeConsulta(),
  ]);
  const r = await listarInventarioPagina({
    organizationId: session.organizationId, limite: limit, pagina: page, corte,
    filtros: {
      q: q.data.q,
      estado: includeInactive === "true" ? "todos" : "activos",
      categorias: categoryId ? [categoryId] : undefined,
      familia: familyId,
    },
  });
  return Response.json({
    currency,
    ...paginaDe(page, r, r.filas.map(({ item, categoria }) => ({
      id: item.id, sku: item.sku, name: item.name, unit: item.unit,
      description: item.description, active: item.active,
      category: categoriaDe(categoria), familyId: item.familyId,
      ...(conPrecios ? { priceMinor: item.priceMinor, taxRateBps: item.taxRateBps } : {}),
    }))),
  });
});

export const CATEGORIAS = rutaComercial("catalog.read", async (session) => {
  const r = await listarCategorias(session.organizationId);
  return Response.json({
    categories: r.categories.map((c) => ({
      id: c.id, name: c.name, position: c.position, active: c.active, itemCount: c.itemCount,
    })),
    uncategorized: r.uncategorized,
  });
});

export const FAMILIAS = rutaComercial("catalog.read", async (session) => {
  const familias = await listarFamilias(session.organizationId);
  return Response.json({
    families: familias.map((f) => ({ id: f.id, name: f.name, parentId: f.parentId, itemCount: f.itemCount })),
  });
});

export const EXISTENCIAS = rutaComercial("stock.read", async (session, req) => {
  const q = leerQuery(req, {
    q: texto.optional(), availability: z.enum(["normal", "bajo", "agotado"]).optional(), ...paginacion,
  });
  if (!q.ok) return q.response;
  const { page, limit, availability } = q.data;
  const r = await listarInventarioPagina({
    organizationId: session.organizationId, limite: limit, pagina: page, corte: await corteDeConsulta(),
    filtros: { q: q.data.q, estado: "activos", disponibilidad: availability ? [availability] : undefined },
  });
  return Response.json(paginaDe(page, r, r.filas.map(({ item }) => ({
    id: item.id, sku: item.sku, name: item.name, unit: item.unit,
    stock: item.stock, minimumStock: item.minimumStock,
    availability: item.stock <= 0 ? "agotado" : item.stock <= item.minimumStock ? "bajo" : "normal",
    restockDate: item.restockDate,
  }))));
});

export const MOVIMIENTOS = rutaComercial("stock_movements.read", async (session, req) => {
  const q = leerQuery(req, {
    productId: idSchema.optional(), type: z.enum(["ajuste", "confirmacion", "cancelacion"]).optional(),
    from: fecha.optional(), to: fecha.optional(), ...paginacion,
  });
  if (!q.ok) return q.response;
  const { page, limit, productId, type, from, to } = q.data;
  const r = await listarMovimientos({
    organizationId: session.organizationId, limite: limit, pagina: page,
    itemId: productId, kind: type, desde: from, hasta: to,
  });
  // Sin `reason` (texto libre) ni `orderId` (eso es de `orders_read`).
  return Response.json(paginaDe(page, r, r.items.map((m) => ({
    id: m.id, productId: m.inventoryItemId, name: m.itemName, sku: m.itemSku, type: m.kind,
    quantityDelta: m.quantityDelta, stockAfter: m.stockAfter, createdAt: m.createdAt,
  }))));
});

type Pedido = Parameters<typeof resumenDePedido>[1];

function resumenDePedido(conContacto: boolean, o: {
  id: string; contactId: string | null; status: string; deliveryType: string;
  deliveryDate: string | null; shipDate: string | null; shipmentState: string; currency: string;
  subtotalMinor: number; discountMinor: number; taxMinor: number; totalMinor: number;
  createdAt: Date; confirmedAt: Date | null;
}) {
  return {
    id: o.id, folio: folioPedido(o.id), ...(conContacto ? { contactId: o.contactId } : {}), status: o.status,
    deliveryType: o.deliveryType, deliveryDate: o.deliveryDate, shipDate: o.shipDate,
    shipmentState: o.shipmentState, currency: o.currency, subtotalMinor: o.subtotalMinor,
    discountMinor: o.discountMinor, taxMinor: o.taxMinor, totalMinor: o.totalMinor,
    createdAt: o.createdAt, confirmedAt: o.confirmedAt,
  };
}

function conCobro(conContacto: boolean, o: Pedido, pagadoMinor: number) {
  const cobro = resumenDeCobro(o.totalMinor, [{ amountMinor: pagadoMinor }]);
  return { ...resumenDePedido(conContacto, o), paidMinor: cobro.pagadoMinor, balanceMinor: cobro.saldoMinor };
}

export const PEDIDOS = rutaComercial("orders.read", async (session, req) => {
  const q = leerQuery(req, {
    contactId: idSchema.optional(),
    status: z.enum(["borrador", "confirmado", "preparando", "entregado", "cancelado"]).optional(),
    from: fecha.optional(), to: fecha.optional(), ...paginacion,
  });
  if (!q.ok) return q.response;
  const { page, limit, contactId, status, from, to } = q.data;
  const conContacto = veContactos(session);
  // Antes de consultar: la respuesta no dice si ese contacto existe o compró.
  if (contactId && !conContacto) {
    return apiError(403, "insufficient_scope", "Filtrar por cliente (contactId) exige el permiso «contacts.read» para ver contactos");
  }
  const r = await listarPedidosPagina({
    organizationId: session.organizationId, limite: limit, pagina: page, corte: await corteDeConsulta(),
    filtros: { contactId, estado: status, desde: from, hasta: to },
  });
  return Response.json(paginaDe(page, r, r.filas.map((f) => conCobro(conContacto, f.order, f.pagadoMinor))));
});

/** Un pedido como sale por la v1, o 404. Lo comparten la lectura y las escrituras de borradores. */
export async function respuestaDePedido(session: ApiSession, orderId: string, status = 200) {
  const d = await detalleDePedido(session.organizationId, orderId);
  if (!d) return apiError(404, "not_found", "Pedido no encontrado");
  return Response.json({
    order: conCobro(veContactos(session), d.order, d.order.cobro.pagadoMinor),
    lines: d.lines.map((l) => ({
      productId: l.inventoryItemId, sku: l.sku, name: l.name, unit: l.unit, quantity: l.quantity,
      unitPriceMinor: l.unitPriceMinor, subtotalMinor: l.lineSubtotalMinor,
      discountMinor: l.lineDiscountMinor, taxMinor: l.lineTaxMinor,
    })),
    history: d.history.map((e) => ({ from: e.fromStatus, to: e.toStatus, occurredAt: e.occurredAt })),
  }, { status });
}

export const PEDIDO = rutaComercial("orders.read", async (session, _req, ctx) =>
  respuestaDePedido(session, (await ctx.params).id ?? ""));

/** Una promoción como sale por la v1: sin red ni la clave interna de las automáticas. */
export function promocionVisible(p: PromoDto) {
  return {
    id: p.id,
    // La clave interna de una automática no se enseña a nadie (117).
    code: p.origin === "automatica" ? null : p.code,
    automatic: p.origin === "automatica",
    description: p.description,
    kind: p.kind, percentBps: p.percentBps, fixedValueMinor: p.fixedValueMinor,
    fixedScope: p.fixedScope ?? null,
    appliesToAll: p.appliesToAll,
    productIds: p.itemIds, familyIds: p.familyIds, categoryIds: p.categoryIds ?? [],
    excludedProductIds: p.exclusionItemIds ?? [], excludedFamilyIds: p.exclusionFamilyIds ?? [],
    excludedCategoryIds: p.exclusionCategoryIds ?? [],
    minimumEligibleMinor: p.minimumEligibleMinor ?? null,
    perCustomerLimit: p.perCustomerLimit ?? null,
    remainingUses: p.maxUses === null ? null : p.maxUses - p.uses,
    validFrom: p.validFrom, validTo: p.validTo, timeZone: p.timeZone,
  };
}

export const PROMOCIONES = rutaComercial("promotions.read", async (session) => {
  const [promos, { currency }] = await Promise.all([
    listarPromos(session.organizationId), getBranding(session.organizationId),
  ]);
  const ahora = new Date();
  const vigentes = promos.filter((p) =>
    p.active && estadoDeVentana(p, ahora) === null &&
    (p.maxUses === null || p.uses < p.maxUses) &&
    (p.kind !== "fixed" || p.currency === currency));
  return Response.json({
    currency,
    promotions: vigentes.map(promocionVisible),
  });
});
