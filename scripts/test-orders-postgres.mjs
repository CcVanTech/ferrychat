import assert from "node:assert/strict";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "../src/lib/db/schema.ts";
import { newId } from "../src/lib/db/ids.ts";

const url = process.env.ORDERS_TEST_DATABASE_URL;
if (!url) throw new Error("Falta ORDERS_TEST_DATABASE_URL (base Postgres aislada)");
process.env.DATABASE_URL = url;
process.env.APP_BASE_URL ??= "http://localhost:3000";
process.env.BETTER_AUTH_SECRET ??= "orders-test-secret-123456789";
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.META_WEBHOOK_VERIFY_TOKEN ??= "orders-test";
process.env.META_GRAPH_API_VERSION ??= "v25.0";

const sql = postgres(url, { max: 4, connection: { TimeZone: "UTC" } });
const db = drizzle(sql, { schema });
const { createDraftOrder, confirmOrder, cancelOrder, reopenOrder, transitionOrder, adjustInventory } =
  await import("../.tmp-orders-service.mjs");

const org1 = newId("organization");
const org2 = newId("organization");
const userId = newId("member");
const contactId = newId("contact");
const otherContactId = newId("contact");
const actorId = `u_${userId}`;
const orgName = "Orders integration";

async function createFixture() {
  await db.insert(schema.organization).values([
    { id: org1, name: orgName, slug: `${org1}-qa` },
    { id: org2, name: `${orgName} other`, slug: `${org2}-qa` },
  ]);
  await db.insert(schema.user).values({
    id: actorId, name: "QA", email: `${org1}@orders.invalid`,
  });
  await db.insert(schema.contact).values([
    { id: contactId, organizationId: org1, waIdentity: `${org1}-contact`, name: "Cliente QA" },
    { id: otherContactId, organizationId: org2, waIdentity: `${org2}-contact`, name: "Otro QA" },
  ]);
}

async function item(sku, stock, priceMinor = 1000, id = newId("inventoryItem")) {
  await db.insert(schema.inventoryItem).values({
    id, organizationId: org1, sku, name: sku, unit: "pieza",
    priceMinor, taxRateBps: 1600, stock, minimumStock: 0,
  });
  return id;
}

async function order(lines, owner = org1) {
  return createDraftOrder({
    organizationId: owner,
    contactId: owner === org1 ? contactId : otherContactId,
    currency: "MXN", lines,
  });
}

try {
  await createFixture();
  const inStock = await item("STOCK3", 3, 1000, "sku_aaa_stock3");
  const first = await order([{ inventoryItemId: inStock, quantity: 2 }]);
  const second = await order([{ inventoryItemId: inStock, quantity: 2 }]);
  assert.ok(first && second);
  const race = await Promise.all([
    confirmOrder({ organizationId: org1, orderId: first.id, actorUserId: actorId }),
    confirmOrder({ organizationId: org1, orderId: second.id, actorUserId: actorId }),
  ]);
  assert.equal(race.filter((result) => result.ok && result.changed).length, 1);
  assert.equal(race.filter((result) => !result.ok && result.reason === "insufficient_stock").length, 1);
  const [stockAfterRace] = await db.select().from(schema.inventoryItem).where(
    (await import("drizzle-orm")).eq(schema.inventoryItem.id, inStock)
  );
  assert.equal(stockAfterRace.stock, 1);
  const accepted = race[0].ok ? first : second;
  const repeated = await confirmOrder({ organizationId: org1, orderId: accepted.id, actorUserId: actorId });
  assert.deepEqual(repeated, { ok: true, orderId: accepted.id, changed: false });
  const confirms = await db.select().from(schema.inventoryMovement).where(
    (await import("drizzle-orm")).eq(schema.inventoryMovement.orderId, accepted.id)
  );
  assert.equal(confirms.length, 1);
  const orderEvents = await db.select().from(schema.orderStatusEvent).where(
    (await import("drizzle-orm")).eq(schema.orderStatusEvent.orderId, accepted.id)
  );
  assert.equal(orderEvents.length, 1);

  const otherItem = await item("EMPTY", 0, 1000, "sku_zzz_empty");
  const atomic = await order([
    { inventoryItemId: inStock, quantity: 1 },
    { inventoryItemId: otherItem, quantity: 1 },
  ]);
  assert.ok(atomic);
  const failed = await confirmOrder({ organizationId: org1, orderId: atomic.id, actorUserId: actorId });
  assert.deepEqual(failed, { ok: false, reason: "insufficient_stock" });
  const [stillOne] = await db.select().from(schema.inventoryItem).where(
    (await import("drizzle-orm")).eq(schema.inventoryItem.id, inStock)
  );
  assert.equal(stillOne.stock, 1, "el rollback debe restaurar el artículo descontado primero");

  const cancellable = await order([{ inventoryItemId: inStock, quantity: 1 }]);
  assert.ok(cancellable);
  assert.equal((await confirmOrder({ organizationId: org1, orderId: cancellable.id, actorUserId: actorId })).ok, true);
  assert.equal((await cancelOrder({ organizationId: org1, orderId: cancellable.id, actorUserId: actorId })).changed, true);
  assert.equal((await cancelOrder({ organizationId: org1, orderId: cancellable.id, actorUserId: actorId })).changed, false);
  const [restored] = await db.select().from(schema.inventoryItem).where(
    (await import("drizzle-orm")).eq(schema.inventoryItem.id, inStock)
  );
  assert.equal(restored.stock, 1);
  const reversals = await db.select().from(schema.inventoryMovement).where(
    (await import("drizzle-orm")).eq(schema.inventoryMovement.orderId, cancellable.id)
  );
  assert.equal(reversals.length, 2, "un descuento y una reposición, sin duplicados");
  const adjustment = await adjustInventory({
    organizationId: org1, itemId: inStock, delta: 2, reason: "Conteo físico",
    actorUserId: actorId, idempotencyKey: "qa-ajuste-01",
  });
  assert.equal(adjustment.stock, 3);
  assert.deepEqual(await adjustInventory({
    organizationId: org1, itemId: inStock, delta: 2, reason: "Conteo físico",
    actorUserId: actorId, idempotencyKey: "qa-ajuste-01",
  }), { stock: 3 });
  assert.equal(await adjustInventory({
    organizationId: org1, itemId: inStock, delta: -9, reason: "No puede quedar negativo",
    actorUserId: actorId, idempotencyKey: "qa-ajuste-02",
  }), null);
  const delivered = await order([{ inventoryItemId: inStock, quantity: 1 }]);
  assert.ok(delivered);
  await confirmOrder({ organizationId: org1, orderId: delivered.id, actorUserId: actorId });
  await transitionOrder({ organizationId: org1, orderId: delivered.id, to: "preparando" });
  await transitionOrder({ organizationId: org1, orderId: delivered.id, to: "entregado" });
  const deliveryHistory = await db.select().from(schema.orderStatusEvent).where(
    (await import("drizzle-orm")).eq(schema.orderStatusEvent.orderId, delivered.id)
  );
  assert.deepEqual(deliveryHistory.map((event) => event.toStatus), ["confirmado", "preparando", "entregado"]);
  assert.deepEqual(await cancelOrder({ organizationId: org1, orderId: delivered.id, actorUserId: actorId }), {
    ok: false, reason: "invalid_state",
  });

  // Reabrir como borrador: solo desde cancelado, sin tocar stock, con historial.
  const { eq, asc } = await import("drizzle-orm");
  const stockOf = async () => (await db.select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, inStock)))[0].stock;
  assert.deepEqual(await reopenOrder({ organizationId: org1, orderId: delivered.id, actorUserId: actorId }), {
    ok: false, reason: "invalid_state",
  }, "un entregado no se reabre");
  assert.deepEqual(await reopenOrder({ organizationId: org1, orderId: "no-existe", actorUserId: actorId }), {
    ok: false, reason: "not_found",
  });
  assert.deepEqual(await reopenOrder({ organizationId: org2, orderId: cancellable.id, actorUserId: actorId }), {
    ok: false, reason: "not_found",
  }, "otro negocio no reabre");
  const reopenable = await order([{ inventoryItemId: inStock, quantity: 1 }]);
  assert.ok(reopenable);
  assert.equal((await reopenOrder({ organizationId: org1, orderId: reopenable.id, actorUserId: actorId })).ok, false, "un borrador no se reabre");
  await confirmOrder({ organizationId: org1, orderId: reopenable.id, actorUserId: actorId });
  assert.equal((await reopenOrder({ organizationId: org1, orderId: reopenable.id, actorUserId: actorId })).ok, false, "un confirmado no se reabre");
  const before = await stockOf();
  await cancelOrder({ organizationId: org1, orderId: reopenable.id, actorUserId: actorId });
  const afterCancel = await stockOf();
  assert.equal(afterCancel, before + 1, "cancelar repone");
  const movementCount = async () =>
    (await db.select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.orderId, reopenable.id))).length;
  const movementsBefore = await movementCount();
  assert.deepEqual(await reopenOrder({ organizationId: org1, orderId: reopenable.id, actorUserId: actorId }),
    { ok: true, orderId: reopenable.id, changed: true });
  assert.equal(await stockOf(), afterCancel, "reabrir no mueve stock");
  assert.equal(await movementCount(), movementsBefore, "reabrir no crea movimientos");
  assert.equal((await reopenOrder({ organizationId: org1, orderId: reopenable.id, actorUserId: actorId })).ok, false, "reabrir dos veces falla");
  // Segundo ciclo: confirmar descuenta de nuevo y volver a cancelar repone sin chocar con las llaves previas.
  assert.equal((await confirmOrder({ organizationId: org1, orderId: reopenable.id, actorUserId: actorId })).changed, true);
  assert.equal(await stockOf(), afterCancel - 1, "confirmar tras reabrir vuelve a descontar");
  assert.equal((await cancelOrder({ organizationId: org1, orderId: reopenable.id, actorUserId: actorId })).changed, true);
  assert.equal(await stockOf(), afterCancel, "segundo cancelar repone");
  const reopenHistory = await db.select().from(schema.orderStatusEvent)
    .where(eq(schema.orderStatusEvent.orderId, reopenable.id)).orderBy(asc(schema.orderStatusEvent.occurredAt));
  assert.deepEqual(reopenHistory.map((e) => `${e.fromStatus}>${e.toStatus}`),
    ["borrador>confirmado", "confirmado>cancelado", "cancelado>borrador", "borrador>confirmado", "confirmado>cancelado"]);
  const reopenEvent = reopenHistory.find((e) => e.toStatus === "borrador");
  assert.equal(reopenEvent.actorUserId, actorId);
  assert.ok(reopenEvent.occurredAt instanceof Date);

  const crossTenant = await createDraftOrder({
    organizationId: org2, contactId, currency: "MXN",
    lines: [{ inventoryItemId: inStock, quantity: 1 }],
  });
  assert.equal(crossTenant, null, "un contacto de otro negocio no se acepta");
  const foreignItemId = newId("inventoryItem");
  await db.insert(schema.inventoryItem).values({
    id: foreignItemId, organizationId: org2, sku: "FOREIGN", name: "No visible",
    unit: "pieza", priceMinor: 1, stock: 5, minimumStock: 0,
  });
  assert.equal(await createDraftOrder({
    organizationId: org1, contactId, currency: "MXN",
    lines: [{ inventoryItemId: foreignItemId, quantity: 1 }],
  }), null, "un artículo de otra organización no se agrega");
  assert.deepEqual(await confirmOrder({ organizationId: org2, orderId: accepted.id, actorUserId: actorId }), {
    ok: false, reason: "not_found",
  });
  console.log("Pedidos Postgres aislado: concurrencia, idempotencia, rollback, cancelación, entrega y scoping ✓");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await db.delete(schema.organization).where((await import("drizzle-orm")).inArray(schema.organization.id, [org1, org2]));
  await db.delete(schema.user).where((await import("drizzle-orm")).eq(schema.user.id, actorId));
  await sql.end();
  // El servicio usa su propio pool singleton en este proceso de test aislado.
  process.exit(process.exitCode ?? 0);
}
