import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { POST as seedPost } from "@/app/api/seed/demo/route";
import { PATCH as statusPatch } from "@/app/api/orders/[id]/status/route";
import { POST as confirmPost } from "@/app/api/orders/[id]/confirm/route";
import { POST as voidPost } from "@/app/api/orders/[id]/payments/[paymentId]/void/route";
import { GET as exportGet } from "@/app/api/inventory/export.csv/route";
import { GET as backupGet } from "@/app/api/inventory/imports/[id]/backup.csv/route";
import { requireSession } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { FERRETERIA } from "@/server/seed/demos/ferreteria";
import { seedDemo } from "@/server/seed/demo";
import { cancelOrder, confirmOrder, createDraftOrder, editOrder, pasarABorrador } from "@/server/orders/service";
import { cambiarEnvios } from "@/server/orders/envios";
import { registrarAbono } from "@/server/orders/pagos";
import { detalleDePedido } from "@/server/orders/detalle";
import { usarPostgresDePedidos } from "./fixture-pedidos";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();
let organizationId: string;
let userId: string;
let contactId: string;

beforeEach(async () => {
  organizationId = await organizacion();
  userId = await usuario();
  contactId = await contacto(organizationId);
});

const sesion = (role: string, permitidos?: string[]) =>
  vi.mocked(requireSession).mockResolvedValue({
    organizationId, userId, role,
    ...(permitidos ? { efectivos: { rolBase: role, perfil: "personalizado", permitidos } } : {}),
  } as never);

const json = (url: string, method: string, body?: unknown) => new Request(`http://localhost${url}`, {
  method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
});
const ctx = <T,>(params: T) => ({ params: Promise.resolve(params) });

async function crearArticulo(extra: Partial<typeof schema.inventoryItem.$inferInsert> = {}) {
  const id = newId("inventoryItem");
  await db().insert(schema.inventoryItem).values({
    id, organizationId, sku: `SKU-${id}`, name: "Artículo", unit: "pieza",
    priceMinor: 1000, taxRateBps: 0, stock: 10, minimumStock: 0, ...extra,
  });
  return id;
}
const stock = async (id: string) =>
  (await db().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, id)))[0]!.stock;

async function borrador(itemId: string) {
  const pedido = await createDraftOrder({
    organizationId, contactId, currency: "MXN", deliveryType: "domicilio", deliveryAddress: "Calle 1",
    lines: [{ inventoryItemId: itemId, quantity: 2 }],
  });
  return pedido!.id;
}

describe("datos de demostración", () => {
  it("en producción la ruta no existe", async () => {
    sesion("owner");
    vi.stubEnv("NODE_ENV", "production");
    try {
      const res = await seedPost(json("/api/seed/demo", "POST", {}));
      expect(res.status).toBe(404);
    } finally {
      vi.stubEnv("NODE_ENV", "test");
    }
  });

  it("no borra un artículo real que comparte SKU con la demo", async () => {
    const itemId = await crearArticulo({ sku: FERRETERIA.inventario![0]!.sku, name: "Mi artículo real" });
    await db().delete(schema.contact).where(eq(schema.contact.id, contactId));
    await db().insert(schema.pipelineStage).values({ id: newId("stage"), organizationId, name: "Nuevo", position: 0 } as never);
    await expect(seedDemo(db(), organizationId, FERRETERIA)).rejects.toThrow(/SKU/);
    expect(await stock(itemId)).toBe(10);
    // Se rechaza antes de escribir nada.
    expect(await db().select().from(schema.contact).where(eq(schema.contact.organizationId, organizationId))).toHaveLength(0);
  });
});

describe("envío en camino", () => {
  it("no deja cancelar ni volver a borrador hasta que deje de estar en camino", async () => {
    const itemId = await crearArticulo();
    const orderId = await borrador(itemId);
    await confirmOrder({ organizationId, orderId, actorUserId: userId });
    expect((await cambiarEnvios({ organizationId, orderIds: [orderId], shipmentState: "en_camino" })).ok).toBe(true);
    const base = { organizationId, orderId, actorUserId: userId };

    expect(await cancelOrder(base)).toEqual({ ok: false, reason: "envio_en_camino" });
    expect(await pasarABorrador({ ...base, desde: "confirmado" })).toEqual({ ok: false, reason: "envio_en_camino" });
    expect(await stock(itemId)).toBe(8);

    sesion("owner");
    const res = await statusPatch(json(`/api/orders/${orderId}/status`, "PATCH", { status: "cancelado" }), ctx({ id: orderId }));
    expect(res.status).toBe(409);
    expect((await res.json()).error.message).toContain("Por enviar");

    await cambiarEnvios({ organizationId, orderIds: [orderId], shipmentState: "pendiente" });
    expect((await cancelOrder(base)).ok).toBe(true);
    expect(await stock(itemId)).toBe(10);
  });
});

describe("importe confirmado", () => {
  const confirmar = (orderId: string, body?: unknown) =>
    confirmPost(json(`/api/orders/${orderId}/confirm`, "POST", body), ctx({ id: orderId }));

  it.each([
    ["precio", { priceMinor: 1500 }, 3000],
    ["IVA", { taxRateBps: 1600 }, 2320],
  ])("si cambió el %s desde lo que se vio, pide revisión sin vender", async (_n, cambio, nuevoTotal) => {
    const itemId = await crearArticulo();
    const orderId = await borrador(itemId);
    await db().update(schema.inventoryItem).set(cambio).where(eq(schema.inventoryItem.id, itemId));
    sesion("owner");
    for (const body of [{ totalVisto: 2000 }, undefined]) {
      const res = await confirmar(orderId, body);
      expect(res.status).toBe(409);
      expect((await res.json()).error.code).toBe("importe_requiere_revision");
    }
    expect(await stock(itemId)).toBe(10);

    // Reenviar las mismas líneas actualiza precio e IVA del borrador.
    await editOrder({ organizationId, orderId, actorUserId: userId, patch: { lines: [{ inventoryItemId: itemId, quantity: 2 }] } });
    const res = await confirmar(orderId, { totalVisto: nuevoTotal });
    expect(res.status).toBe(200);
    expect((await res.json()).detalle.order.totalMinor).toBe(nuevoTotal);
  });

  it("un cliente sin el dato confirma igual cuando nada cambió", async () => {
    const orderId = await borrador(await crearArticulo());
    sesion("owner");
    expect((await confirmar(orderId)).status).toBe(200);
  });
});

describe("anular abonos con el permiso efectivo", () => {
  const permisos = ["pedidos.ver", "pedidos.operar"];

  async function conAbono() {
    const orderId = await borrador(await crearArticulo());
    await confirmOrder({ organizationId, orderId, actorUserId: userId });
    const abono = await registrarAbono({
      organizationId, orderId, actorUserId: userId, amountMinor: 500, method: "efectivo",
    } as never);
    if (!abono.ok) throw new Error(abono.reason);
    return { orderId, paymentId: abono.payment.id };
  }
  const anular = (orderId: string, paymentId: string) => voidPost(
    json(`/api/orders/${orderId}/payments/${paymentId}/void`, "POST", { reason: "Error de captura" }),
    ctx({ id: orderId, paymentId }),
  );

  it("Supervisor con la excepción puede y ve la acción, sin ganar devoluciones", async () => {
    const { orderId, paymentId } = await conAbono();
    sesion("member", [...permisos, "abonos.anular"]);
    const res = await anular(orderId, paymentId);
    expect(res.status).toBe(200);
    const { detalle } = await res.json();
    expect(detalle.puedeAnular).toBe(true);
    expect(detalle.puedeRegistrarDevolucion ?? false).toBe(false);
  });

  it("Admin con el permiso retirado no puede ni ve la acción", async () => {
    const { orderId, paymentId } = await conAbono();
    sesion("admin", permisos);
    expect((await anular(orderId, paymentId)).status).toBe(403);
    const { GET } = await import("@/app/api/orders/[id]/route");
    const detalle = await (await GET(json(`/api/orders/${orderId}`, "GET"), ctx({ id: orderId }))).json();
    expect(detalle.puedeAnular).toBe(false);
    expect(detalle.puedeRegistrarDevolucion ?? false).toBe(false);
    expect(await detalleDePedido(organizationId, orderId, "admin")).toMatchObject({ puedeAnular: true }); // sin política, como antes
  });
});

describe("exportar precios", () => {
  it("catálogo y respaldo exigen ver precios, como la pantalla", async () => {
    await crearArticulo();
    const backupId = newId("inventoryImportBackup");
    await db().insert(schema.inventoryImportBackup).values({
      id: backupId, organizationId, actorUserId: userId, payload: [], summary: {} as never,
    });
    const pedir = async () => [
      (await (exportGet as (r: Request) => Promise<Response>)(json("/api/inventory/export.csv", "GET"))).status,
      (await backupGet(json(`/api/inventory/imports/${backupId}/backup.csv`, "GET"), ctx({ id: backupId }))).status,
    ];
    sesion("member", ["datos.exportar", "inventario.ver"]);
    expect(await pedir()).toEqual([403, 403]);
    sesion("member", ["datos.exportar", "inventario.ver", "pedidos.ver"]);
    expect(await pedir()).toEqual([200, 200]);
  });
});
