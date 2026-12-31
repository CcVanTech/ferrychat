/**
 * 143 — Herramientas MCP de ESCRITURA comercial. Cada una es una llamada a la
 * API v1 y exige su propia operación. Los borradores no confirman, cobran,
 * envían ni tocan existencias; precios y promociones piden aprobación humana.
 */
import * as orders from "@/app/api/v1/orders/route";
import * as order from "@/app/api/v1/orders/[id]/route";
import * as orderPromo from "@/app/api/v1/orders/[id]/promo/route";
import * as products from "@/app/api/v1/products/route";
import * as product from "@/app/api/v1/products/[id]/route";
import * as price from "@/app/api/v1/products/[id]/price/route";
import * as promotions from "@/app/api/v1/promotions/route";
import * as promotion from "@/app/api/v1/promotions/[id]/route";
import type { Herramienta, Llamada } from "./herramientas";

type Args = Record<string, unknown>;
const h = (fn: unknown) => fn as Llamada["handler"];
const sin = (a: Args, ...claves: string[]) => Object.fromEntries(Object.entries(a).filter(([k]) => !claves.includes(k)));
const clave = (a: Args) => ({ "idempotency-key": typeof a.idempotencyKey === "string" ? a.idempotencyKey : "" });
const texto = (description: string) => ({ type: "string", description });
const id = (description: string) => ({ type: "string", description });
const entero = (description: string) => ({ type: "integer", minimum: 0, description });
const lista = (description: string) => ({ type: "array", items: { type: "string" }, description });
const idempotencyKey = {
  type: "string", pattern: "^[A-Za-z0-9_-]{8,100}$",
  description: "Clave única de esta creación (8 a 100 caracteres). Reintentar con la misma no duplica.",
};
const esquema = (properties: Record<string, unknown>, required: string[]) => ({
  type: "object" as const, properties, required, additionalProperties: false,
});
const escribe = (extra: Partial<Herramienta["annotations"]> = {}) =>
  ({ readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false, ...extra });

const lineas = {
  type: "array", minItems: 1, maxItems: 100, description: "Renglones; sustituyen a los actuales al editar. El precio es el del catálogo.",
  items: {
    type: "object", additionalProperties: false, required: ["inventoryItemId", "quantity"],
    properties: { inventoryItemId: id("Id del producto"), quantity: { type: "integer", minimum: 1 } },
  },
};
const entrega = {
  deliveryType: { type: "string", enum: ["retiro", "domicilio"] },
  deliveryAddress: texto("Dirección escrita (domicilio)"),
  deliveryAddressId: id("Id de una dirección guardada del cliente"),
  deliveryDate: { type: "string", format: "date", description: "AAAA-MM-DD" },
  note: texto("Nota del pedido"),
};
const producto = {
  sku: texto("SKU único"), name: texto("Nombre"), description: texto("Descripción"),
  minimumStock: entero("Existencia mínima para avisar"), categoryId: id("Ver list_categories"), familyId: id("Ver list_families"),
};
const precio = {
  priceMinor: entero("Precio sin IVA en centavos"),
  taxRateBps: { type: ["integer", "null"], minimum: 0, maximum: 10000, description: "IVA en puntos base (1500 = 15 %)" },
};
const promo = {
  code: texto("Código; las automáticas no llevan"), description: texto("Descripción"),
  kind: { type: "string", enum: ["percent", "fixed"] },
  percentBps: entero("Descuento en puntos base (500 = 5 %)"), fixedValueMinor: entero("Monto fijo en centavos"),
  currency: texto("Moneda del monto fijo"), fixedScope: { type: "string", enum: ["global", "linea"] },
  origin: { type: "string", enum: ["codigo", "automatica"] },
  appliesToAll: { type: "boolean" }, itemIds: lista("Productos"), familyIds: lista("Familias"), categoryIds: lista("Categorías"),
  excludeItemIds: lista("Productos excluidos"), excludeFamilyIds: lista("Familias excluidas"),
  excludeCategoryIds: lista("Categorías excluidas"),
  minimumEligibleMinor: entero("Compra mínima en centavos"), perCustomerLimit: entero("Usos por cliente"),
  maxUses: entero("Cupo total"), active: { type: "boolean" },
  validFrom: { type: "string", format: "date" }, validTo: { type: "string", format: "date" }, timeZone: texto("Zona IANA"),
};

export const HERRAMIENTAS_ESCRITURA: Herramienta[] = [
  {
    name: "create_order_draft",
    title: "Crear pedido en borrador",
    description: "Crea un pedido SIN confirmar para un cliente: no descuenta existencias, no cobra y no le escribe. Confirmarlo lo hace una persona en el CRM.",
    inputSchema: esquema({ idempotencyKey, contactId: id("Id del cliente"), lines: lineas, ...entrega }, ["idempotencyKey", "contactId", "lines"]),
    annotations: escribe(),
    armar: (a) => ({
      handler: h(orders.POST), method: "POST", path: "/api/v1/orders", headers: clave(a), body: sin(a, "idempotencyKey"),
    }),
  },
  {
    name: "update_order_draft",
    title: "Editar pedido en borrador",
    description: "Cambia renglones o entrega de un pedido que sigue en borrador. Un pedido confirmado o cancelado no se toca.",
    inputSchema: esquema({ orderId: id("Id del pedido"), lines: lineas, ...entrega }, ["orderId"]),
    annotations: escribe(),
    armar: (a) => ({
      handler: h(order.PATCH), method: "PATCH", path: "/api/v1/orders/{id}", params: { id: String(a.orderId) },
      body: sin(a, "orderId"),
    }),
  },
  {
    name: "set_order_draft_promo",
    title: "Poner o quitar un código en un borrador",
    description: "Aplica un código de promoción a un pedido en borrador (code null lo quita). El cupo solo se usa al confirmar.",
    inputSchema: esquema({
      orderId: id("Id del pedido"),
      code: { type: ["string", "null"], description: "El código a aplicar; null lo quita. Obligatorio: omitirlo no quita nada." },
    }, ["orderId", "code"]),
    annotations: escribe(),
    armar: (a) => ({
      handler: h(orderPromo.PUT), method: "PUT", path: "/api/v1/orders/{id}/promo", params: { id: String(a.orderId) },
      // Tal cual llega: sin `code` la API responde 422, nunca se interpreta como quitar.
      body: { code: a.code },
    }),
  },
  {
    name: "create_product",
    title: "Crear producto",
    description: "Da de alta un producto en el catálogo, sin existencias (se cargan en el CRM) y sin costo.",
    inputSchema: esquema(
      { idempotencyKey, ...producto, unit: texto("Unidad de venta"), ...precio }, ["idempotencyKey", "sku", "name", "unit", "priceMinor"],
    ),
    annotations: escribe(),
    armar: (a) => ({
      handler: h(products.POST), method: "POST", path: "/api/v1/products", headers: clave(a), body: sin(a, "idempotencyKey"),
    }),
  },
  {
    name: "update_product",
    title: "Editar producto",
    description: "Cambia datos de un producto. No cambia precio, IVA, existencias ni lo archiva.",
    inputSchema: esquema({ productId: id("Id del producto"), ...producto }, ["productId"]),
    annotations: escribe(),
    armar: (a) => ({
      handler: h(product.PATCH), method: "PATCH", path: "/api/v1/products/{id}", params: { id: String(a.productId) },
      body: sin(a, "productId"),
    }),
  },
  {
    name: "update_product_price",
    title: "Cambiar precio o IVA",
    description: "Cambia el precio o el IVA de un producto. Los pedidos ya confirmados no cambian.",
    inputSchema: esquema({ productId: id("Id del producto"), ...precio }, ["productId"]),
    annotations: escribe({ destructiveHint: true }),
    armar: (a) => ({
      handler: h(price.PUT), method: "PUT", path: "/api/v1/products/{id}/price", params: { id: String(a.productId) },
      body: sin(a, "productId"),
    }),
  },
  {
    name: "create_promotion",
    title: "Crear promoción",
    description: "Crea un código o una promoción automática.",
    inputSchema: esquema({ idempotencyKey, ...promo }, ["idempotencyKey", "kind", "appliesToAll"]),
    annotations: escribe({ destructiveHint: true }),
    armar: (a) => ({
      handler: h(promotions.POST), method: "POST", path: "/api/v1/promotions", headers: clave(a), body: sin(a, "idempotencyKey"),
    }),
  },
  {
    name: "update_promotion",
    title: "Editar o pausar promoción",
    description: "Cambia una promoción; active false la pausa. Solo se tocan los campos que mandes.",
    inputSchema: esquema({ promotionId: id("Id de la promoción"), ...promo }, ["promotionId"]),
    annotations: escribe({ destructiveHint: true }),
    armar: (a) => ({
      handler: h(promotion.PATCH), method: "PATCH", path: "/api/v1/promotions/{id}", params: { id: String(a.promotionId) },
      body: sin(a, "promotionId"),
    }),
  },
];
