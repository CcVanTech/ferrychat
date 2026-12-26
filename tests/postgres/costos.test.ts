import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { GET as inventoryGet, POST as inventoryPost } from "@/app/api/inventory/route";
import { PATCH as inventoryPatch } from "@/app/api/inventory/[id]/route";
import { GET as orderGet } from "@/app/api/orders/[id]/route";
import { requireSession } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { confirmOrder, createDraftOrder, pasarABorrador } from "@/server/orders/service";
import { aplicarImportacion, exportarCatalogoCsv } from "@/server/orders/inventario-csv";
import { usarPostgresDePedidos } from "./fixture-pedidos";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();
let organizationId: string;
let userId: string;
let contactId: string;

const sesion = (role: string, efectivos?: unknown) =>
  vi.mocked(requireSession).mockResolvedValue({
    organizationId, userId, role, ...(efectivos ? { efectivos } : {}),
  } as never);

async function crearArticulo(extra: Partial<typeof schema.inventoryItem.$inferInsert> = {}) {
  const id = newId("inventoryItem");
  await db().insert(schema.inventoryItem).values({
    id, organizationId, sku: `SKU-${id}`, name: "Artículo con costo", unit: "pieza",
    priceMinor: 10000, taxRateBps: 0, stock: 10, minimumStock: 0, costMinor: 8000, ...extra,
  });
  return id;
}

const json = (url: string, method: string, body?: unknown) => new Request(url, {
  method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
});

beforeEach(async () => {
  organizationId = await organizacion();
  userId = await usuario();
  contactId = await contacto(organizationId);
});

describe("115 — costo y margen en Postgres aislado", () => {
  it("el costo solo viaja a owner/admin o a quien tiene inventario.costos; nunca a Vendedor o Bodega", async () => {
    const itemId = await crearArticulo();
    const pedido = await createDraftOrder({
      organizationId, contactId, currency: "MXN", lines: [{ inventoryItemId: itemId, quantity: 1 }],
    });
    expect(pedido).not.toBeNull();
    await confirmOrder({ organizationId, orderId: pedido!.id, actorUserId: userId });

    const listar = () => inventoryGet(json("http://localhost/api/inventory", "GET"));
    const detallePedido = () => orderGet(json(`http://localhost/api/orders/${pedido!.id}`, "GET"), { params: Promise.resolve({ id: pedido!.id }) });

    sesion("owner");
    const listaOwner = await (await listar()).json() as { items: Array<Record<string, unknown>> };
    expect(listaOwner.items[0]?.costMinor).toBe(8000);
    const detalleOwner = await (await detallePedido()).json() as { lines: Array<Record<string, unknown>> };
    expect(detalleOwner.lines[0]?.unitCostMinor).toBe(8000);

    sesion("admin");
    const listaAdmin = await (await listar()).json() as { items: Array<Record<string, unknown>> };
    expect(listaAdmin.items[0]?.costMinor).toBe(8000);

    // Vendedor (member sin política): ve precios, pero no costo en listado ni en pedido.
    sesion("member");
    const listaVendedor = await (await listar()).json() as { items: Array<Record<string, unknown>> };
    expect(listaVendedor.items[0]).toHaveProperty("priceMinor", 10000);
    expect(listaVendedor.items[0]).not.toHaveProperty("costMinor");
    const detalleVendedor = await (await detallePedido()).json() as { lines: Array<Record<string, unknown>> };
    expect(detalleVendedor.lines[0]).not.toHaveProperty("unitCostMinor");

    // Con política aplicada: un perfil sin inventario.costos no lo recibe; con él sí.
    sesion("member", { rolBase: "member", perfil: "vendedor", permitidos: ["inventario.ver", "pedidos.ver"] });
    const listaSin = await (await listar()).json() as { items: Array<Record<string, unknown>> };
    expect(listaSin.items[0]).not.toHaveProperty("costMinor");
    sesion("member", { rolBase: "member", perfil: "personalizado", permitidos: ["inventario.ver", "pedidos.ver", "inventario.costos"] });
    const listaCon = await (await listar()).json() as { items: Array<Record<string, unknown>> };
    expect(listaCon.items[0]?.costMinor).toBe(8000);

    // PATCH: member sin permiso no edita costo; owner sí; null lo quita.
    sesion("member");
    const patchUrl = `http://localhost/api/inventory/${itemId}`;
    expect((await inventoryPatch(json(patchUrl, "PATCH", { costMinor: 9000 }), { params: Promise.resolve({ id: itemId }) })).status).toBe(403);
    const [intacto] = await db().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, itemId));
    expect(intacto?.costMinor).toBe(8000);

    sesion("owner");
    const ok = await inventoryPatch(json(patchUrl, "PATCH", { costMinor: 9000 }), { params: Promise.resolve({ id: itemId }) });
    expect(ok.status).toBe(200);
    expect((await ok.json()).item.costMinor).toBe(9000);
    const nulo = await inventoryPatch(json(patchUrl, "PATCH", { costMinor: null }), { params: Promise.resolve({ id: itemId }) });
    expect(nulo.status).toBe(200);
    expect((await nulo.json()).item.costMinor).toBeNull();
  });

  it("congela el costo al confirmar; cambiar el costo no altera lo confirmado y reconfirmar toma el vigente", async () => {
    const itemId = await crearArticulo({ costMinor: 8000, stock: 10 });
    const credo = await createDraftOrder({
      organizationId, contactId, currency: "MXN", lines: [{ inventoryItemId: itemId, quantity: 2 }],
    });
    expect(credo).not.toBeNull();

    const [lineaBorrador] = await db().select().from(schema.customerOrderLine).where(
      scoped(schema.customerOrderLine.organizationId, organizationId, eq(schema.customerOrderLine.orderId, credo!.id)),
    );
    expect(lineaBorrador?.unitCostMinor).toBeNull();

    expect(await confirmOrder({ organizationId, orderId: credo!.id, actorUserId: userId })).toMatchObject({ ok: true, changed: true });
    const leerLinea = async () => (await db().select().from(schema.customerOrderLine).where(
      scoped(schema.customerOrderLine.organizationId, organizationId, eq(schema.customerOrderLine.orderId, credo!.id)),
    ))[0];

    expect((await leerLinea())?.unitCostMinor).toBe(8000);
    await db().update(schema.inventoryItem).set({ costMinor: 9500 }).where(eq(schema.inventoryItem.id, itemId));
    expect((await leerLinea())?.unitCostMinor).toBe(8000);

    expect(await pasarABorrador({ organizationId, orderId: credo!.id, actorUserId: userId })).toMatchObject({ ok: true, changed: true });
    expect(await confirmOrder({ organizationId, orderId: credo!.id, actorUserId: userId })).toMatchObject({ ok: true, changed: true });
    expect((await leerLinea())?.unitCostMinor).toBe(9500);
  });

  it("importar CSV sin columna de costo conserva el costo y la exportación no incluye costo", async () => {
    const itemId = await crearArticulo({ sku: "CSV-COSTO", costMinor: 4321 });
    const csv = "sku,nombre,unidad,precio,iva_puntos_base,existencia,minimo,activo\nCSV-COSTO,Nombre nuevo,pieza,120.00,0,10,0,si\n";
    const resultado = await aplicarImportacion({
      organizationId, actorUserId: userId, csv, actualizarExistentes: true,
    });
    expect(resultado.ok).toBe(true);
    const [item] = await db().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, itemId));
    expect(item?.name).toBe("Nombre nuevo");
    expect(item?.priceMinor).toBe(12000);
    expect(item?.costMinor).toBe(4321);

    const exportado = await exportarCatalogoCsv(organizationId);
    const cabecera = exportado.split(/\r?\n/)[0] ?? "";
    expect(cabecera).not.toMatch(/costo|cost/i);
    expect(cabecera).toContain("precio");
    expect(exportado).toContain("CSV-COSTO");
  });

  it("aísla entre organizaciones: ni lectura ni edición de costo cruzan de negocio", async () => {
    const itemId = await crearArticulo({ sku: "ORG-A", costMinor: 5000 });
    const otraOrg = await organizacion();
    const otroUsuario = await usuario();
    const ajeno = await inventoryPatch(
      json(`http://localhost/api/inventory/${itemId}`, "PATCH", { costMinor: 1 }),
      { params: Promise.resolve({ id: itemId }) },
    );
    expect(ajeno.status).toBe(404);
    vi.mocked(requireSession).mockResolvedValue({ organizationId: otraOrg, userId: otroUsuario, role: "owner" } as never);
    const lista = await (await inventoryGet(json("http://localhost/api/inventory", "GET"))).json() as { items: unknown[] };
    expect(lista.items).toEqual([]);
    sesion("owner");
    const [item] = await db().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, itemId));
    expect(item?.costMinor).toBe(5000);
  });

  it("POST /api/inventory rechaza costo a quien no puede registrarlo", async () => {
    sesion("member");
    const res = await inventoryPost(json("http://localhost/api/inventory", "POST", {
      sku: "SIN-PERMISO", name: "No", unit: "pieza", priceMinor: 100, costMinor: 10,
    }));
    expect(res.status).toBe(403);
  });
});
