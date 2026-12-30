/**
 * 137 — Herramientas MCP de LECTURA comercial (catálogo, existencias, pedidos y
 * promociones). Cada una es una llamada a la API v1 y exige su propio alcance,
 * que `read` no incluye.
 */
import * as products from "@/app/api/v1/products/route";
import * as categories from "@/app/api/v1/categories/route";
import * as families from "@/app/api/v1/families/route";
import * as stock from "@/app/api/v1/stock/route";
import * as movements from "@/app/api/v1/stock/movements/route";
import * as orders from "@/app/api/v1/orders/route";
import * as order from "@/app/api/v1/orders/[id]/route";
import * as promotions from "@/app/api/v1/promotions/route";
import type { Herramienta, Llamada } from "./herramientas";

type Args = Record<string, unknown>;
const h = (fn: unknown) => fn as Llamada["handler"];
const texto = (v: unknown) =>
  typeof v === "number" ? String(v) : typeof v === "string" && v.trim() ? v.trim() : undefined;
const lectura = { readOnlyHint: true, openWorldHint: false } as const;
const sinArgs = { type: "object" as const, properties: {}, additionalProperties: false };
const pagina = {
  page: { type: "integer", minimum: 1, description: "Página (por defecto 1)" },
  limit: { type: "integer", minimum: 1, maximum: 100, description: "Resultados por página (por defecto 25)" },
};
const esquema = (properties: Record<string, unknown>, required?: string[]) => ({
  type: "object" as const, properties, ...(required ? { required } : {}), additionalProperties: false,
});
const consulta = (a: Args, claves: Record<string, string>) =>
  Object.fromEntries(Object.entries(claves).map(([argumento, parametro]) => [parametro, texto(a[argumento])]));

export const HERRAMIENTAS_COMERCIALES: Herramienta[] = [
  {
    name: "list_products",
    title: "Ver productos",
    description:
      "Productos del catálogo con SKU, nombre, unidad, precio (si la persona lo puede ver), categoría y familia. Importes en centavos (unidades menores). Sin costos ni márgenes.",
    scope: "catalog_read",
    inputSchema: esquema({
      query: { type: "string", description: "SKU o nombre" },
      categoryId: { type: "string", description: "Ver list_categories" },
      familyId: { type: "string", description: "Ver list_families; incluye sus subfamilias" },
      includeInactive: { type: "boolean" },
      ...pagina,
    }),
    annotations: lectura,
    armar: (a) => ({
      handler: h(products.GET), method: "GET", path: "/api/v1/products",
      query: {
        ...consulta(a, { query: "q", categoryId: "categoryId", familyId: "familyId", page: "page", limit: "limit" }),
        includeInactive: a.includeInactive === true ? "true" : undefined,
      },
    }),
  },
  {
    name: "list_categories",
    title: "Ver categorías",
    description: "Categorías del catálogo con cuántos artículos tiene cada una.",
    scope: "catalog_read",
    inputSchema: sinArgs,
    annotations: lectura,
    armar: () => ({ handler: h(categories.GET), method: "GET", path: "/api/v1/categories" }),
  },
  {
    name: "list_families",
    title: "Ver familias",
    description: "Árbol de familias del catálogo (parentId = familia superior).",
    scope: "catalog_read",
    inputSchema: sinArgs,
    annotations: lectura,
    armar: () => ({ handler: h(families.GET), method: "GET", path: "/api/v1/families" }),
  },
  {
    name: "list_stock",
    title: "Ver existencias",
    description: "Existencias actuales, mínimo, disponibilidad (normal, bajo, agotado) y fecha prevista de reposición de los artículos activos.",
    scope: "stock_read",
    inputSchema: esquema({
      query: { type: "string", description: "SKU o nombre" },
      availability: { type: "string", enum: ["normal", "bajo", "agotado"] },
      ...pagina,
    }),
    annotations: lectura,
    armar: (a) => ({
      handler: h(stock.GET), method: "GET", path: "/api/v1/stock",
      query: consulta(a, { query: "q", availability: "availability", page: "page", limit: "limit" }),
    }),
  },
  {
    name: "list_stock_movements",
    title: "Ver movimientos de inventario",
    description: "Movimientos de existencias, los más recientes primero. `from` es inclusivo y `to` exclusivo (fecha-hora ISO).",
    scope: "stock_read",
    inputSchema: esquema({
      productId: { type: "string" },
      type: { type: "string", enum: ["ajuste", "confirmacion", "cancelacion"] },
      from: { type: "string", format: "date-time" },
      to: { type: "string", format: "date-time" },
      ...pagina,
    }),
    annotations: lectura,
    armar: (a) => ({
      handler: h(movements.GET), method: "GET", path: "/api/v1/stock/movements",
      query: consulta(a, { productId: "productId", type: "type", from: "from", to: "to", page: "page", limit: "limit" }),
    }),
  },
  {
    name: "list_orders",
    title: "Ver pedidos",
    description:
      "Pedidos con estado, totales, abonado y saldo, los más recientes primero. Con contactId es el historial de ese cliente; el cliente de cada pedido y ese filtro exigen además el permiso «read». Importes en centavos. Sin direcciones ni notas.",
    scope: "orders_read",
    inputSchema: esquema({
      contactId: { type: "string", description: "Solo los de este cliente (exige el permiso «read»)" },
      status: { type: "string", enum: ["borrador", "confirmado", "preparando", "entregado", "cancelado"] },
      from: { type: "string", format: "date-time", description: "Creados desde (inclusivo)" },
      to: { type: "string", format: "date-time", description: "Creados antes de (exclusivo)" },
      ...pagina,
    }),
    annotations: lectura,
    armar: (a) => ({
      handler: h(orders.GET), method: "GET", path: "/api/v1/orders",
      query: consulta(a, { contactId: "contactId", status: "status", from: "from", to: "to", page: "page", limit: "limit" }),
    }),
  },
  {
    name: "get_order",
    title: "Ver pedido",
    description: "Un pedido con sus renglones y la historia de sus estados. El cliente (contactId) solo sale con el permiso «read».",
    scope: "orders_read",
    inputSchema: esquema({ orderId: { type: "string", description: "Id del pedido (list_orders)" } }, ["orderId"]),
    annotations: lectura,
    armar: (a) => ({
      handler: h(order.GET), method: "GET", path: "/api/v1/orders/{id}", params: { id: String(a.orderId) },
    }),
  },
  {
    name: "list_active_promotions",
    title: "Ver promociones vigentes",
    description:
      "Promociones que hoy se pueden aplicar, con sus condiciones: descuento, a qué artículos, familias o categorías aplica y excluye, mínimo, cupos y vigencia.",
    scope: "promos_read",
    inputSchema: sinArgs,
    annotations: lectura,
    armar: () => ({ handler: h(promotions.GET), method: "GET", path: "/api/v1/promotions" }),
  },
];
