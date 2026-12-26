#!/usr/bin/env node
/**
 * Pruebas de integración de Pedidos e Inventario (080) contra un Postgres
 * aislado con las migraciones aplicadas.
 *
 * Un solo arnés, varias suites, elegidas con `--suite`:
 *   orders       concurrencia, idempotencia, rollback, cancelación, entrega,
 *                vuelta a borrador, reapertura y aislamiento por organización
 *   movimientos  paginación numerada (offset), empates y filtros
 *   import       vista previa, importación CSV, respaldos y exportación
 *   categorias   081: categorías, cascada de organización, FK y borrado con reasignación
 *   imagenes     081: fotos de artículo (asset, archivo, reemplazo, borrado y barrida)
 *   apariencia   081 (F3b): ícono, ajuste y fondo por artículo (defaults, validación, aislamiento)
 *   renombrar    081 (F3c): nombre y SKU editables (unicidad por organización, historial intacto)
 *   reposicion   088: fecha, llegada, movimiento, reintento y aislamiento
 *   entrega      087: una sola dirección principal, aislamiento, copia en el pedido y fecha
 *   panel       contratos de las rutas, concurrencia del panel y seed de ferretería
 *   seguimiento 095: fecha de seguimiento de cobro, elegibilidad, roles y bandera
 *   all          todas, en ese orden (default)
 *
 * Uso:
 *   ORDERS_TEST_DATABASE_URL=postgres://... pnpm test:pedidos:postgres
 *   pnpm test:pedidos:postgres --suite=orders
 *   pnpm test:pedidos:postgres --suite=import --db=postgres://...
 *   pnpm test:pedidos:postgres --list
 *
 * A propósito NO cae a `DATABASE_URL`: una suite que altera tablas y borra
 * datos no debe apuntar por accidente a la base de desarrollo.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { asc, eq, inArray, sql } from "drizzle-orm";
import * as schema from "../src/lib/db/schema.ts";
import { newId } from "../src/lib/db/ids.ts";

const SUITES = {
  orders: "Pedidos: concurrencia, idempotencia, rollback, cancelación, entrega, vuelta a borrador y reapertura",
  movimientos: "Movimientos: paginación numerada, empates y filtros",
  import: "Inventario: importación CSV, respaldos y exportación",
  categorias: "Categorías (081): cascada, FK sin reasignar, borrado atómico y unicidad",
  imagenes: "Fotos de artículo (081): subir, reemplazar, quitar, borrar artículo y barrida de eliminar.ts",
  apariencia: "Apariencia de artículo (081 F3b): ícono, ajuste y fondo — defaults, validación y aislamiento",
  renombrar: "Renombrar artículo (081 F3c): nombre y SKU únicos por organización, snapshots de pedidos y movimientos",
  esquema: "Esquema 086 (tanda 1 del #14): direcciones, abonos, ajustes, CHECK, unicidad, cascadas y aislamiento",
  reposicion: "Inventario 088: descripción, fecha, llegada atómica y aislamiento",
  entrega: "Entrega y direcciones (087): una sola principal, aislamiento, copia de texto en el pedido y fecha",
  "contactos-directorio": "Directorio de contactos (091): ciudad, origen, pedidos, aislamiento, sin teléfono y sin N+1",
  "contactos-paginas": "Contactos paginados (118): 450 contactos, orden con empates, archivados, saldo igual a Pedidos, dos organizaciones, permisos y modo antiguo",
  "pipeline-partes": "Pipeline por partes (120): 1.200 tratos, cuatro órdenes, cursor con microsegundos, resumen, filtros, dos organizaciones, dos monedas y modo antiguo",
  panel: "Panel: rutas de pedidos y del hilo sobre Postgres; idempotencia del seed",
  cobro: "Cobro: abonos, idempotencia, saldos, permisos y concurrencia",
  envios: "Envíos y etiquetas (092): estado de envío independiente, todo o nada, aislamiento y ajustes de Empresa/Impresión",
  promociones: "Promociones (094): alcance recursivo, importes/IVA, cupo concurrente, revisión, reversión, histórico, roles y columna Promo",
  seguimiento: "Seguimiento de cobro (095): fecha, elegibilidad, pagar/cancelar/anular, permisos, bandera y carrera con abono",
  bandeja: "Bandeja (113): paginación por cursor de mensajes y conversaciones, resumen y aislamiento",
  costos: "Costos y margen (115): permiso, congelado al confirmar, reconfirmar, CSV y aislamiento",
  webhooks: "Webhooks (047): reloj de la base adelantado, reclamo único, entrega repetida y espera del reintento",
  ingesta: "Ingesta (047): fallo a medias y reintento, reentrega, entregas simultáneas y ecos manuales",
};

const argv = process.argv.slice(2);

function valorDe(nombre) {
  const conIgual = argv.find((arg) => arg.startsWith(`--${nombre}=`));
  if (conIgual) return conIgual.slice(nombre.length + 3);
  const indice = argv.indexOf(`--${nombre}`);
  return indice >= 0 ? argv[indice + 1] : undefined;
}

function ayuda() {
  console.log(`
Pruebas de Pedidos e Inventario contra Postgres aislado

  --suite=<${Object.keys(SUITES).join("|")}|all>   suite a correr (default: all)
  --db=<url>                                base aislada (o ORDERS_TEST_DATABASE_URL)
  --list                                    lista las suites y sale
  -h, --help                                esta ayuda

Suites:`);
  for (const [nombre, descripcion] of Object.entries(SUITES)) {
    console.log(`  ${nombre.padEnd(13)} ${descripcion}`);
  }
  console.log();
}

if (argv.includes("-h") || argv.includes("--help") || argv.includes("--list")) {
  ayuda();
  process.exit(0);
}

const suite = valorDe("suite") ?? "all";
if (suite !== "all" && !(suite in SUITES)) {
  console.error(`Suite desconocida: ${suite}. Usa ${Object.keys(SUITES).join(", ")} o all.`);
  process.exit(1);
}

const dbUrl = valorDe("db") ?? process.env.ORDERS_TEST_DATABASE_URL;
if (!dbUrl) {
  console.error(
    "Falta la base aislada. Pasa --db=<url> o define ORDERS_TEST_DATABASE_URL.\n" +
      "No se usa DATABASE_URL a propósito: estas suites crean fixtures y borran datos."
  );
  process.exit(1);
}

process.env.DATABASE_URL = dbUrl;
process.env.APP_BASE_URL ??= "http://localhost:3000";
process.env.BETTER_AUTH_SECRET ??= "orders-test-secret-123456789";
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.META_WEBHOOK_VERIFY_TOKEN ??= "orders-test";
process.env.META_GRAPH_API_VERSION ??= "v25.0";
// Las fotos se escriben en un directorio temporal propio, nunca en el MEDIA_DIR de desarrollo.
const mediaTemporal = process.env.MEDIA_DIR ? null : mkdtempSync(path.join(os.tmpdir(), "ferrychat-pedidos-media-"));
if (mediaTemporal) process.env.MEDIA_DIR = mediaTemporal;

const pg = postgres(dbUrl, { max: 4, connection: { TimeZone: "UTC" } });
const db = drizzle(pg, { schema });

// Los módulos se cargan después de fijar DATABASE_URL; `getEnv()` es perezoso,
// pero el orden mantiene el arnés a prueba de cambios de inicialización.
const servicio = await import("@/server/orders/service");
const { listarMovimientos } = await import("@/server/orders/movimientos");
const csv = await import("@/server/orders/inventario-csv");
const categorias = await import("@/server/orders/categorias");
const imagenes = await import("@/server/orders/imagen");
const apariencia = await import("@/lib/inventario-apariencia");
const { eliminarConversacion } = await import("@/server/inbox/eliminar");
const direcciones = await import("@/server/contacts-addresses");

// ─────────────────────────────────────────────────────────────────────────
// orders
// ─────────────────────────────────────────────────────────────────────────
async function suiteOrders() {
  const org1 = newId("organization");
  const org2 = newId("organization");
  const userId = newId("member");
  const contactId = newId("contact");
  const otherContactId = newId("contact");
  const actorId = `u_${userId}`;
  const orgName = "Orders integration";

  const item = async (sku, stock, priceMinor = 1000, id = newId("inventoryItem")) => {
    await db.insert(schema.inventoryItem).values({
      id, organizationId: org1, sku, name: sku, unit: "pieza",
      priceMinor, taxRateBps: 1600, stock, minimumStock: 0,
    });
    return id;
  };
  const order = (lines, owner = org1) =>
    servicio.createDraftOrder({
      organizationId: owner,
      contactId: owner === org1 ? contactId : otherContactId,
      currency: "MXN", lines,
    });

  try {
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

    const inStock = await item("STOCK3", 3, 1000, "sku_aaa_stock3");
    const first = await order([{ inventoryItemId: inStock, quantity: 2 }]);
    const second = await order([{ inventoryItemId: inStock, quantity: 2 }]);
    assert.ok(first && second);
    const race = await Promise.all([
      servicio.confirmOrder({ organizationId: org1, orderId: first.id, actorUserId: actorId }),
      servicio.confirmOrder({ organizationId: org1, orderId: second.id, actorUserId: actorId }),
    ]);
    assert.equal(race.filter((result) => result.ok && result.changed).length, 1);
    assert.equal(race.filter((result) => !result.ok && result.reason === "insufficient_stock").length, 1);
    const [stockAfterRace] = await db.select().from(schema.inventoryItem).where(
      eq(schema.inventoryItem.id, inStock)
    );
    assert.equal(stockAfterRace.stock, 1);
    const accepted = race[0].ok ? first : second;
    const repeated = await servicio.confirmOrder({ organizationId: org1, orderId: accepted.id, actorUserId: actorId });
    assert.deepEqual(repeated, { ok: true, orderId: accepted.id, changed: false });
    const confirms = await db.select().from(schema.inventoryMovement).where(
      eq(schema.inventoryMovement.orderId, accepted.id)
    );
    assert.equal(confirms.length, 1);
    const orderEvents = await db.select().from(schema.orderStatusEvent).where(
      eq(schema.orderStatusEvent.orderId, accepted.id)
    );
    assert.equal(orderEvents.length, 1);

    const otherItem = await item("EMPTY", 0, 1000, "sku_zzz_empty");
    const atomic = await order([
      { inventoryItemId: inStock, quantity: 1 },
      { inventoryItemId: otherItem, quantity: 1 },
    ]);
    assert.ok(atomic);
    const failed = await servicio.confirmOrder({ organizationId: org1, orderId: atomic.id, actorUserId: actorId });
    assert.equal(failed.ok, false);
    assert.equal(failed.reason, "insufficient_stock");
    assert.deepEqual(Object.keys(failed.item).sort(), ["disponible", "name", "pedido", "sku"], "T1: el stock insuficiente nombra el artículo");
    const [stillOne] = await db.select().from(schema.inventoryItem).where(
      eq(schema.inventoryItem.id, inStock)
    );
    assert.equal(stillOne.stock, 1, "el rollback debe restaurar el artículo descontado primero");

    const cancellable = await order([{ inventoryItemId: inStock, quantity: 1 }]);
    assert.ok(cancellable);
    assert.equal((await servicio.confirmOrder({ organizationId: org1, orderId: cancellable.id, actorUserId: actorId })).ok, true);
    assert.equal((await servicio.cancelOrder({ organizationId: org1, orderId: cancellable.id, actorUserId: actorId })).changed, true);
    assert.equal((await servicio.cancelOrder({ organizationId: org1, orderId: cancellable.id, actorUserId: actorId })).changed, false);
    const [restored] = await db.select().from(schema.inventoryItem).where(
      eq(schema.inventoryItem.id, inStock)
    );
    assert.equal(restored.stock, 1);
    const reversals = await db.select().from(schema.inventoryMovement).where(
      eq(schema.inventoryMovement.orderId, cancellable.id)
    );
    assert.equal(reversals.length, 2, "un descuento y una reposición, sin duplicados");
    const adjustment = await servicio.adjustInventory({
      organizationId: org1, itemId: inStock, delta: 2, reason: "Conteo físico",
      actorUserId: actorId, idempotencyKey: "qa-ajuste-01",
    });
    assert.equal(adjustment.stock, 3);
    assert.deepEqual(await servicio.adjustInventory({
      organizationId: org1, itemId: inStock, delta: 2, reason: "Conteo físico",
      actorUserId: actorId, idempotencyKey: "qa-ajuste-01",
    }), { stock: 3 });
    assert.equal(await servicio.adjustInventory({
      organizationId: org1, itemId: inStock, delta: -9, reason: "No puede quedar negativo",
      actorUserId: actorId, idempotencyKey: "qa-ajuste-02",
    }), null);
    const delivered = await order([{ inventoryItemId: inStock, quantity: 1 }]);
    assert.ok(delivered);
    await servicio.confirmOrder({ organizationId: org1, orderId: delivered.id, actorUserId: actorId });
    await servicio.transitionOrder({ organizationId: org1, orderId: delivered.id, to: "preparando" });
    await servicio.transitionOrder({ organizationId: org1, orderId: delivered.id, to: "entregado" });
    const deliveryHistory = await db.select().from(schema.orderStatusEvent).where(
      eq(schema.orderStatusEvent.orderId, delivered.id)
    );
    assert.deepEqual(deliveryHistory.map((event) => event.toStatus), ["confirmado", "preparando", "entregado"]);
    assert.deepEqual(await servicio.cancelOrder({ organizationId: org1, orderId: delivered.id, actorUserId: actorId }), {
      ok: false, reason: "invalid_state",
    });

    // Reabrir como borrador: la acción desde cancelado no toca stock y guarda el historial.
    const stockOf = async () => (await db.select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, inStock)))[0].stock;
    const reabrir = (orderId, organizationId = org1) =>
      servicio.pasarABorrador({ organizationId, orderId, actorUserId: actorId, desde: "cancelado" });
    assert.deepEqual(await reabrir(delivered.id), {
      ok: false, reason: "invalid_state",
    }, "un entregado no se reabre");
    assert.deepEqual(await reabrir("no-existe"), {
      ok: false, reason: "not_found",
    });
    assert.deepEqual(await reabrir(cancellable.id, org2), {
      ok: false, reason: "not_found",
    }, "otro negocio no reabre");
    const reopenable = await order([{ inventoryItemId: inStock, quantity: 1 }]);
    assert.ok(reopenable);
    assert.equal((await reabrir(reopenable.id)).ok, false, "un borrador no se reabre");
    await servicio.confirmOrder({ organizationId: org1, orderId: reopenable.id, actorUserId: actorId });
    assert.equal((await reabrir(reopenable.id)).ok, false, "un confirmado no se reabre");
    const before = await stockOf();
    await servicio.cancelOrder({ organizationId: org1, orderId: reopenable.id, actorUserId: actorId });
    const afterCancel = await stockOf();
    assert.equal(afterCancel, before + 1, "cancelar repone");
    const movementCount = async () =>
      (await db.select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.orderId, reopenable.id))).length;
    const movementsBefore = await movementCount();
    assert.deepEqual(await servicio.pasarABorrador({ organizationId: org1, orderId: reopenable.id, actorUserId: actorId }),
      { ok: true, orderId: reopenable.id, changed: true });
    assert.equal(await stockOf(), afterCancel, "reabrir no mueve stock");
    assert.equal(await movementCount(), movementsBefore, "reabrir no crea movimientos");
    assert.equal((await reabrir(reopenable.id)).ok, false, "reabrir dos veces falla");
    // Segundo ciclo: confirmar descuenta de nuevo y volver a cancelar repone sin chocar con las llaves previas.
    assert.equal((await servicio.confirmOrder({ organizationId: org1, orderId: reopenable.id, actorUserId: actorId })).changed, true);
    assert.equal(await stockOf(), afterCancel - 1, "confirmar tras reabrir vuelve a descontar");
    assert.equal((await servicio.cancelOrder({ organizationId: org1, orderId: reopenable.id, actorUserId: actorId })).changed, true);
    assert.equal(await stockOf(), afterCancel, "segundo cancelar repone");
    const reopenHistory = await db.select().from(schema.orderStatusEvent)
      .where(eq(schema.orderStatusEvent.orderId, reopenable.id)).orderBy(asc(schema.orderStatusEvent.occurredAt));
    assert.deepEqual(reopenHistory.map((e) => `${e.fromStatus}>${e.toStatus}`),
      ["borrador>confirmado", "confirmado>cancelado", "cancelado>borrador", "borrador>confirmado", "confirmado>cancelado"]);
    const reopenEvent = reopenHistory.find((e) => e.toStatus === "borrador");
    assert.equal(reopenEvent.actorUserId, actorId);
    assert.ok(reopenEvent.occurredAt instanceof Date);

    const crossTenant = await servicio.createDraftOrder({
      organizationId: org2, contactId, currency: "MXN",
      lines: [{ inventoryItemId: inStock, quantity: 1 }],
    });
    assert.equal(crossTenant, null, "un contacto de otro negocio no se acepta");
    const foreignItemId = newId("inventoryItem");
    await db.insert(schema.inventoryItem).values({
      id: foreignItemId, organizationId: org2, sku: "FOREIGN", name: "No visible",
      unit: "pieza", priceMinor: 1, stock: 5, minimumStock: 0,
    });
    assert.equal(await servicio.createDraftOrder({
      organizationId: org1, contactId, currency: "MXN",
      lines: [{ inventoryItemId: foreignItemId, quantity: 1 }],
    }), null, "un artículo de otra organización no se agrega");
    assert.deepEqual(await servicio.confirmOrder({ organizationId: org2, orderId: accepted.id, actorUserId: actorId }), {
      ok: false, reason: "not_found",
    });

    // T1 — editOrder: tabla por estado, tipo/dirección, líneas y eventos sin PII.
    const sku2 = await item("EDIT-2", 10);
    const ed = await servicio.createDraftOrder({
      organizationId: org1, contactId, currency: "MXN",
      lines: [{ inventoryItemId: inStock, quantity: 1 }],
    });
    const editar = (patch, org = org1) => servicio.editOrder({ organizationId: org, orderId: ed.id, actorUserId: actorId, patch });
    const [creado] = await db.select().from(schema.customerOrder).where(eq(schema.customerOrder.id, ed.id));
    assert.equal(creado.deliveryType, "retiro");
    assert.deepEqual(await editar({ deliveryType: "domicilio" }), { ok: false, reason: "address_required" });
    assert.deepEqual(await editar({ note: "x" }, org2), { ok: false, reason: "not_found" });
    assert.equal((await editar({ deliveryType: "domicilio", deliveryAddress: " Calle 1 ", note: "Timbre" })).changed, true);
    let [fila] = await db.select().from(schema.customerOrder).where(eq(schema.customerOrder.id, ed.id));
    assert.deepEqual([fila.deliveryType, fila.deliveryAddress, fila.note], ["domicilio", "Calle 1", "Timbre"]);
    assert.equal((await editar({ note: "Timbre" })).changed, false, "sin cambio real no hay evento");
    assert.equal((await editar({ lines: [{ inventoryItemId: sku2, quantity: 2 }, { inventoryItemId: inStock, quantity: 1 }] })).changed, true);
    const lineasEd = await db.select().from(schema.customerOrderLine).where(eq(schema.customerOrderLine.orderId, ed.id));
    assert.equal(lineasEd.length, 2);
    assert.deepEqual(await editar({ lines: [{ inventoryItemId: sku2, quantity: 1 }, { inventoryItemId: sku2, quantity: 1 }] }), { ok: false, reason: "invalid_lines" });
    assert.deepEqual(await editar({ deliveryType: "retiro" }), { ok: true, orderId: ed.id, changed: true });
    [fila] = await db.select().from(schema.customerOrder).where(eq(schema.customerOrder.id, ed.id));
    assert.equal(fila.deliveryAddress, null, "retiro borra la dirección");
    await editar({ deliveryType: "domicilio", deliveryAddress: "Calle 2" });
    await servicio.confirmOrder({ organizationId: org1, orderId: ed.id, actorUserId: actorId });
    assert.deepEqual(await editar({ deliveryType: "retiro" }), { ok: false, reason: "field_locked" });
    assert.deepEqual(await editar({ lines: [{ inventoryItemId: sku2, quantity: 1 }] }), { ok: false, reason: "field_locked" });
    assert.equal((await editar({ deliveryAddress: "Calle 3", note: null })).changed, true);
    assert.deepEqual(await editar({ deliveryAddress: "" }), { ok: false, reason: "address_required" });
    await servicio.transitionOrder({ organizationId: org1, orderId: ed.id, to: "preparando", actorUserId: actorId });
    await servicio.transitionOrder({ organizationId: org1, orderId: ed.id, to: "entregado", actorUserId: actorId });
    assert.deepEqual(await editar({ note: "tarde" }), { ok: false, reason: "invalid_state" });
    const eventos = await db.select().from(schema.orderChangeEvent).where(eq(schema.orderChangeEvent.orderId, ed.id));
    const kinds = eventos.map((e) => e.kind).sort();
    assert.deepEqual(kinds, ["direccion", "direccion", "direccion", "lineas", "nota", "nota", "tipo", "tipo", "tipo"]);
    assert.ok(eventos.every((e) => e.organizationId === org1 && e.actorUserId === actorId));
    assert.ok(!JSON.stringify(eventos).includes("Calle"), "el evento no guarda el texto (PII)");

    // Volver a borrador conserva cantidades, anula el snapshot monetario y repone incluso lo inactivo.
    const a = await item("REV-A", 7);
    const b = await item("REV-B", 8);
    const reversible = await order([{ inventoryItemId: b, quantity: 3 }, { inventoryItemId: a, quantity: 2 }]);
    assert.ok(reversible);
    const base = { organizationId: org1, orderId: reversible.id, actorUserId: actorId };
    const volver = (orderId = reversible.id, organizationId = org1) =>
      servicio.pasarABorrador({ ...base, organizationId, orderId, desde: "confirmado" });
    const invalido = { ok: false, reason: "invalid_state" };
    const exito = { ok: true, orderId: reversible.id, changed: true };
    const filaReversible = async () => (await db.select().from(schema.customerOrder)
      .where(eq(schema.customerOrder.id, reversible.id)))[0];
    const stocks = async () => (await db.select({ stock: schema.inventoryItem.stock }).from(schema.inventoryItem)
      .where(inArray(schema.inventoryItem.id, [a, b])).orderBy(asc(schema.inventoryItem.sku))).map((r) => r.stock);
    const movimientos = () => db.select().from(schema.inventoryMovement)
      .where(eq(schema.inventoryMovement.orderId, reversible.id));
    const historia = () => db.select().from(schema.orderStatusEvent)
      .where(eq(schema.orderStatusEvent.orderId, reversible.id)).orderBy(asc(schema.orderStatusEvent.occurredAt));

    assert.deepEqual(await servicio.confirmOrder(base), exito);
    assert.deepEqual(await volver(reversible.id, org2), { ok: false, reason: "not_found" });
    assert.deepEqual(await volver(delivered.id), invalido);
    assert.deepEqual(await volver(reopenable.id), invalido, "cancelado solo permite la acción Reabrir");
    assert.deepEqual(await servicio.deleteInventoryItem({ organizationId: org1, itemId: b }), { status: "tiene_historial" });
    await servicio.updateInventoryItem({ organizationId: org1, itemId: b, patch: { active: false } });
    assert.deepEqual(await stocks(), [5, 5]);
    // Una FK de actor que falla después de actualizar stock obliga a revertir todo.
    await assert.rejects(() => servicio.pasarABorrador({ ...base, actorUserId: "actor-inexistente" }));
    assert.deepEqual(await stocks(), [5, 5]);
    assert.equal((await filaReversible()).status, "confirmado");
    assert.equal((await movimientos()).length, 2);

    const doble = await Promise.all([volver(), volver()]);
    assert.equal(doble.filter((r) => r.ok && r.changed).length, 1);
    assert.deepEqual(doble.find((r) => !r.ok), invalido);
    assert.deepEqual(await stocks(), [7, 8]);
    const borrador = await filaReversible();
    assert.deepEqual([borrador.status, borrador.subtotalMinor, borrador.taxMinor, borrador.totalMinor, borrador.confirmedAt],
      ["borrador", 0, 0, 0, null]);
    const lineas = await db.select().from(schema.customerOrderLine).where(eq(schema.customerOrderLine.orderId, reversible.id));
    assert.deepEqual(lineas.map((l) => [l.quantity, l.lineSubtotalMinor, l.lineTaxMinor]).sort(), [[2, 0, 0], [3, 0, 0]]);
    const reposiciones = (await movimientos()).filter((m) => m.kind === "cancelacion");
    assert.equal(reposiciones.length, 2);
    assert.ok(reposiciones.every((m) => m.reason === `Vuelta a borrador ${reversible.id}` && m.actorUserId === actorId));
    assert.deepEqual((await historia()).map((e) => [e.fromStatus, e.toStatus, e.actorUserId]),
      [["borrador", "confirmado", actorId], ["confirmado", "borrador", actorId]]);

    assert.deepEqual(await servicio.editOrder({ ...base, patch: {
      deliveryType: "domicilio", deliveryAddress: "Nueva dirección", lines: [{ inventoryItemId: a, quantity: 1 }],
    } }), exito);
    assert.deepEqual(await servicio.confirmOrder(base), exito);
    // Si confirma primero no hace nada; si confirma después, descuenta solo el nuevo ciclo.
    const [vuelta, confirma] = await Promise.all([volver(), servicio.confirmOrder(base)]);
    assert.deepEqual(vuelta, exito);
    assert.ok(confirma.ok);
    assert.deepEqual(await stocks(), confirma.changed ? [6, 8] : [7, 8]);
    assert.equal((await filaReversible()).status, confirma.changed ? "confirmado" : "borrador");
    assert.equal((await movimientos()).length, confirma.changed ? 7 : 6);
    assert.deepEqual((await historia()).map((e) => e.toStatus), [
      "confirmado", "borrador", "confirmado", "borrador", ...(confirma.changed ? ["confirmado"] : []),
    ]);
    if (!confirma.changed) assert.deepEqual(await servicio.confirmOrder(base), exito);

    const [vueltaEnEdicion, edicion] = await Promise.all([
      volver(), servicio.editOrder({ ...base, patch: { deliveryType: "retiro" } }),
    ]);
    assert.deepEqual(vueltaEnEdicion, exito);
    assert.deepEqual(edicion, edicion.ok ? exito : { ok: false, reason: "field_locked" });
    assert.equal((await filaReversible()).deliveryType, edicion.ok ? "retiro" : "domicilio");
    assert.deepEqual(await stocks(), [7, 8]);

    assert.deepEqual(await servicio.confirmOrder(base), exito);
    const preparar = () => servicio.transitionOrder({ ...base, to: "preparando" });
    const [preparado, vueltaEnPreparacion] = await Promise.all([preparar(), volver()]);
    assert.deepEqual(preparado, preparado.ok ? exito : invalido);
    assert.deepEqual(vueltaEnPreparacion, preparado.ok ? invalido : exito);
    if (!preparado.ok) {
      assert.deepEqual(await servicio.confirmOrder(base), exito);
      assert.deepEqual(await preparar(), exito);
    }
    assert.deepEqual(await volver(), invalido);
    assert.deepEqual(await stocks(), [6, 8], "preparando no repone stock");

    // La creación ya bloquea el Laboratorio; tampoco se revierte si hubiera un vínculo anómalo.
    const prueba = newId("conversation");
    await db.insert(schema.conversation).values({ id: prueba, organizationId: org1, contactId, isTest: true });
    await db.update(schema.customerOrder).set({ conversationId: prueba }).where(eq(schema.customerOrder.id, accepted.id));
    assert.deepEqual(await volver(accepted.id), invalido);
  } finally {
    await db.delete(schema.inventoryMovement).where(inArray(schema.inventoryMovement.organizationId, [org1, org2])).catch(() => {});
    await db.delete(schema.organization).where(inArray(schema.organization.id, [org1, org2])).catch(() => {});
    await db.delete(schema.user).where(eq(schema.user.id, actorId)).catch(() => {});
  }
}

// ─────────────────────────────────────────────────────────────────────────
// movimientos
// ─────────────────────────────────────────────────────────────────────────
async function suiteMovimientos() {
  const org1 = newId("organization");
  const org2 = newId("organization");
  const itemA = newId("inventoryItem");
  const itemB = newId("inventoryItem");
  const itemC = newId("inventoryItem");
  const contactId = newId("contact");
  const orderId = newId("customerOrder");

  try {
    await db.insert(schema.organization).values([
      { id: org1, name: "Mov", slug: `${org1}-qa` }, { id: org2, name: "Mov2", slug: `${org2}-qa` },
    ]);
    const base = { unit: "pieza", priceMinor: 100, taxRateBps: null, stock: 1000, minimumStock: 0 };
    await db.insert(schema.inventoryItem).values([
      { id: itemA, organizationId: org1, sku: "SKU-ALFA", name: "Artículo Alfa", ...base },
      { id: itemB, organizationId: org1, sku: "SKU-BETA", name: "Artículo Beta", ...base },
      { id: itemC, organizationId: org2, sku: "SKU-GAMMA", name: "Artículo Gamma", ...base },
    ]);
    await db.insert(schema.contact).values({
      id: contactId, organizationId: org1, waIdentity: `${org1}-contact`, name: "Cliente QA",
    });
    await db.insert(schema.customerOrder).values({
      id: orderId, organizationId: org1, contactId, currency: "MXN",
    });
    // 45 movimientos de org1 con marcas repetidas (empates) y microsegundos; 5 de org2.
    const t0 = Date.parse("2026-12-01T10:00:00Z");
    const filas = [];
    for (let i = 0; i < 45; i++) {
      filas.push({
        id: newId("inventoryMovement"), organizationId: org1,
        inventoryItemId: i % 3 === 0 ? itemB : itemA,
        // Una fila con motivo y pedido propios para probar `q`.
        orderId: i === 10 ? orderId : undefined,
        kind: i % 5 === 0 ? "confirmacion" : "ajuste", quantityDelta: i % 2 ? 1 : -1,
        stockAfter: 500, reason: i === 10 ? "Compra especial QA" : `m${i}`, idempotencyKey: `k${i}`,
        createdAt: new Date(t0 + Math.floor(i / 4) * 1000), // grupos de 4 con la misma marca
      });
    }
    for (let i = 0; i < 5; i++) {
      filas.push({
        id: newId("inventoryMovement"), organizationId: org2, inventoryItemId: itemC,
        kind: "ajuste", quantityDelta: 1, stockAfter: 5, reason: "ajena", idempotencyKey: `o${i}`,
        createdAt: new Date(t0),
      });
    }
    await db.insert(schema.inventoryMovement).values(filas);

    const pedir = (extra = {}) => listarMovimientos({ organizationId: org1, limite: 20, pagina: 1, ...extra });

    async function recorrer(extra, limite) {
      const ids = []; let paginas = 0;
      const primera = await pedir({ ...extra, limite });
      for (let p = 1; p <= primera.paginas; p++) {
        const r = await pedir({ ...extra, limite, pagina: p });
        assert.equal(r.pagina, p);
        assert.equal(r.total, primera.total);
        assert.ok(r.items.length <= limite);
        ids.push(...r.items.map((m) => m.id));
        paginas++;
      }
      return { ids, paginas, primera };
    }

    const todo = await recorrer({}, 20);
    assert.equal(todo.ids.length, 45);
    assert.equal(new Set(todo.ids).size, 45, "sin repetidos entre páginas");
    assert.equal(todo.paginas, 3);
    assert.equal(todo.primera.total, 45);
    assert.equal(todo.primera.paginas, 3);
    // Otro tamaño de página: mismo conjunto y orden pese a los empates de marca de tiempo.
    assert.deepEqual((await recorrer({}, 7)).ids, todo.ids);
    const completo = await pedir({ limite: 100 });
    assert.deepEqual(completo.items.map((m) => m.id), todo.ids);
    assert.equal(completo.paginas, 1);
    for (let i = 1; i < completo.items.length; i++) {
      assert.ok(completo.items[i - 1].createdAt >= completo.items[i].createdAt, "más reciente primero");
    }
    assert.ok(completo.items.every((m) => m.reason !== "ajena"), "aislamiento por organización");

    // Última página: parcial (45 = 20 + 20 + 5).
    const ultima = await pedir({ pagina: 3 });
    assert.equal(ultima.items.length, 5);
    // Fuera de rango cae a la última válida, sin error; ilegible o <1 cae a la primera.
    const fuera = await pedir({ pagina: 999 });
    assert.equal(fuera.pagina, 3);
    assert.deepEqual(fuera.items.map((m) => m.id), ultima.items.map((m) => m.id));
    assert.equal((await pedir({ pagina: 0 })).pagina, 1);
    assert.equal((await pedir({ pagina: Number.NaN })).pagina, 1);

    // Filtros: tipo, artículo, artículo de otra organización y lista vacía.
    const soloB = await recorrer({ itemId: itemB }, 20);
    assert.equal(soloB.ids.length, 15);
    const conf = await pedir({ kind: "confirmacion", limite: 100 });
    assert.equal(conf.total, 9);
    assert.ok(conf.items.every((m) => m.kind === "confirmacion"));
    const ajeno = await pedir({ itemId: itemC });
    assert.deepEqual({ n: ajeno.items.length, total: ajeno.total, pagina: ajeno.pagina, paginas: ajeno.paginas },
      { n: 0, total: 0, pagina: 1, paginas: 1 });
    const vacio = await pedir({ pagina: 5, kind: "cancelacion", itemId: itemC });
    assert.equal(vacio.items.length, 0);
    assert.equal(vacio.pagina, 1);

    // Búsqueda `q`: motivo, nombre y SKU del artículo, pedido y organización.
    const porMotivo = await pedir({ q: "especial", limite: 100 });
    assert.equal(porMotivo.total, 1);
    assert.equal(porMotivo.items[0].reason, "Compra especial QA");
    assert.equal(porMotivo.items[0].orderId, orderId);
    const porPedido = await pedir({ q: orderId, limite: 100 });
    assert.equal(porPedido.total, 1);
    assert.equal(porPedido.items[0].reason, "Compra especial QA");
    const porSku = await pedir({ q: "SKU-BETA", limite: 100 });
    assert.equal(porSku.total, 15);
    assert.ok(porSku.items.every((m) => m.inventoryItemId === itemB));
    const porNombre = await pedir({ q: "Artículo Alfa", limite: 100 });
    assert.equal(porNombre.total, 30);
    assert.ok(porNombre.items.every((m) => m.inventoryItemId === itemA));
    const ajenoQ = await pedir({ q: "SKU-GAMMA", limite: 100 });
    assert.equal(ajenoQ.total, 0, "la búsqueda no cruza organizaciones");
    const org2Q = await listarMovimientos({ organizationId: org2, limite: 100, pagina: 1, q: "SKU-GAMMA" });
    assert.equal(org2Q.total, 5);
    // Un comodín escrito por la persona se busca literal, no como `%`.
    assert.equal((await pedir({ q: "%", limite: 100 })).total, 0);

    // Rango: `desde` inclusivo, `hasta` exclusivo. Las marcas van de t0 a t0+11 s
    // en grupos de 4; [5 s, 7 s) son los grupos de 5 s y 6 s → 8 filas.
    const rango = await pedir({ desde: new Date(t0 + 5000), hasta: new Date(t0 + 7000), limite: 100 });
    assert.equal(rango.total, 8);
    assert.ok(rango.items.every((m) => {
      const ms = m.createdAt.getTime();
      return ms >= t0 + 5000 && ms < t0 + 7000;
    }));
    assert.equal((await pedir({ desde: new Date(t0 + 5000), limite: 100 })).total, 25, "desde incluye la frontera");
    assert.equal((await pedir({ hasta: new Date(t0 + 2000), limite: 100 })).total, 8, "hasta excluye la frontera");
    assert.equal((await pedir({ desde: new Date(t0 + 6000), hasta: new Date(t0 + 7000), limite: 100 })).total, 4);

    // La exportación respeta los mismos filtros.
    const exportQ = await csv.exportarMovimientosCsv({ organizationId: org1, q: "especial" });
    assert.equal(exportQ.csv.trim().split("\r\n").length, 2, "cabecera + una fila");
    assert.match(exportQ.csv, /Compra especial QA/);
    const exportRango = await csv.exportarMovimientosCsv({
      organizationId: org1, desde: new Date(t0 + 5000), hasta: new Date(t0 + 7000),
    });
    assert.equal(exportRango.csv.trim().split("\r\n").length, 9, "cabecera + ocho filas");
    assert.ok(!exportRango.csv.includes("Compra especial QA"));
  } finally {
    await db.delete(schema.inventoryMovement).where(inArray(schema.inventoryMovement.organizationId, [org1, org2])).catch(() => {});
    await db.delete(schema.customerOrder).where(inArray(schema.customerOrder.organizationId, [org1, org2])).catch(() => {});
    await db.delete(schema.inventoryItem).where(inArray(schema.inventoryItem.organizationId, [org1, org2])).catch(() => {});
    await db.delete(schema.contact).where(inArray(schema.contact.organizationId, [org1, org2])).catch(() => {});
    await db.delete(schema.organization).where(inArray(schema.organization.id, [org1, org2])).catch(() => {});
  }
}

// ─────────────────────────────────────────────────────────────────────────
// import
// ─────────────────────────────────────────────────────────────────────────
async function suiteImport() {
  const org1 = newId("organization");
  const org2 = newId("organization");
  const actorId = `u_${newId("member")}`;

  const catalogo = (org) => db.select().from(schema.inventoryItem).where(eq(schema.inventoryItem.organizationId, org));
  const movimientos = (org) => db.select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.organizationId, org));

  try {
    await db.insert(schema.organization).values([
      { id: org1, name: "Import QA", slug: `${org1}-qa` },
      { id: org2, name: "Import QA otra", slug: `${org2}-qa` },
    ]);
    await db.insert(schema.user).values({ id: actorId, name: "QA", email: `${org1}@import.invalid` });
    await db.insert(schema.inventoryItem).values([
      { id: "sku_imp_a", organizationId: org1, sku: "EXI-1", name: "Existente", unit: "pieza", priceMinor: 1000, taxRateBps: 1600, stock: 5, minimumStock: 1 },
      { id: "sku_imp_o", organizationId: org2, sku: "EXI-1", name: "De otra org", unit: "pieza", priceMinor: 777, stock: 9, minimumStock: 0 },
    ]);
    const textoCsv = [
      "sku,nombre,precio,existencia",
      "EXI-1,Existente renombrado,20.00,99",
      "NUE-1,Nuevo uno,5.50,12",
      "nue-1,Duplicado,1,1",
      "ERR-1,Roto,abc,1",
    ].join("\n");

    // Vista previa: no escribe nada.
    const vista = await csv.previsualizarImportacion(org1, textoCsv);
    assert.ok(vista.ok);
    assert.deepEqual(vista.resumen, { nuevas: 1, actualizan: 1, omitidas: 0, invalidas: 2, filas: 4 });
    assert.equal((await catalogo(org1)).length, 1);
    assert.equal((await db.select().from(schema.inventoryImportBackup)).filter((b) => b.organizationId === org1).length, 0);

    // Sin actualizarExistentes: crea la nueva y omite la existente.
    const sin = await csv.aplicarImportacion({ organizationId: org1, actorUserId: actorId, csv: textoCsv, actualizarExistentes: false });
    assert.ok(sin.ok && sin.backupId);
    assert.deepEqual(sin.resumen, { nuevas: 1, actualizan: 0, omitidas: 1, invalidas: 2, filas: 4 });
    let items = await catalogo(org1);
    assert.equal(items.length, 2);
    const exi = items.find((i) => i.sku === "EXI-1");
    assert.equal(exi.name, "Existente");
    assert.equal(exi.priceMinor, 1000);
    const nue = items.find((i) => i.sku === "NUE-1");
    assert.equal(nue.stock, 12, "la existencia del CSV es inicial en un SKU nuevo");
    assert.equal((await movimientos(org1)).length, 0, "importar no crea movimientos");

    // El respaldo contiene el estado previo (solo EXI-1).
    const [b1] = await db.select().from(schema.inventoryImportBackup).where(eq(schema.inventoryImportBackup.id, sin.backupId));
    assert.deepEqual(b1.payload.map((i) => i.sku), ["EXI-1"]);
    assert.equal(b1.payload[0].name, "Existente");

    // Con actualizarExistentes: actualiza datos, conserva la existencia, respalda lo previo.
    const con = await csv.aplicarImportacion({ organizationId: org1, actorUserId: actorId, csv: textoCsv, actualizarExistentes: true });
    assert.ok(con.ok && con.backupId && con.backupId !== sin.backupId);
    // NUE-1 ya existe y no cambia: cuenta como omitida («sin cambios»), no como nueva.
    assert.deepEqual(con.resumen, { nuevas: 0, actualizan: 1, omitidas: 1, invalidas: 2, filas: 4 });
    items = await catalogo(org1);
    const exi2 = items.find((i) => i.sku === "EXI-1");
    assert.equal(exi2.name, "Existente renombrado");
    assert.equal(exi2.priceMinor, 2000);
    assert.equal(exi2.stock, 5, "la existencia de un SKU existente no cambia por CSV");
    assert.equal(items.length, 2);
    assert.equal((await movimientos(org1)).length, 0);
    const [b2] = await db.select().from(schema.inventoryImportBackup).where(eq(schema.inventoryImportBackup.id, con.backupId));
    assert.equal(b2.payload.find((i) => i.sku === "EXI-1").name, "Existente", "el respaldo trae el estado previo");
    assert.equal(b2.payload.length, 2);

    // Respaldo como CSV: propio sí, de otra organización no.
    const csvRespaldo = await csv.respaldoComoCsv(org1, con.backupId);
    assert.match(csvRespaldo, /EXI-1,Existente,pieza,10\.00/);
    assert.equal(await csv.respaldoComoCsv(org2, con.backupId), null);

    // Aislamiento: la otra organización no cambió, y su SKU igual no se tocó.
    const otra = await catalogo(org2);
    assert.equal(otra.length, 1);
    assert.deepEqual([otra[0].name, otra[0].priceMinor, otra[0].stock], ["De otra org", 777, 9]);
    const exportOtra = await csv.exportarCatalogoCsv(org2);
    assert.ok(exportOtra.includes("De otra org") && !exportOtra.includes("NUE-1"));

    // Atomicidad: un error inesperado a mitad de escritura no deja nada (ni respaldo).
    const antes = (await db.select().from(schema.inventoryImportBackup)).length;
    await db.execute(sql`ALTER TABLE inventory_item ADD CONSTRAINT qa_no_boom CHECK (sku <> 'BOOM-2')`);
    try {
      const falla = csv.aplicarImportacion({
        organizationId: org1, actorUserId: actorId, actualizarExistentes: true,
        csv: "sku,nombre,precio\nOK-1,Bien,1\nBOOM-2,Mal,1\n",
      });
      await assert.rejects(falla);
    } finally {
      await db.execute(sql`ALTER TABLE inventory_item DROP CONSTRAINT qa_no_boom`);
    }
    assert.ok(!(await catalogo(org1)).some((i) => i.sku === "OK-1"), "nada a medias");
    assert.equal((await db.select().from(schema.inventoryImportBackup)).length, antes, "sin respaldo huérfano");

    // Sin nada válido: no escribe ni respalda.
    const nada = await csv.aplicarImportacion({ organizationId: org1, actorUserId: actorId, csv: "sku,nombre,precio\nX,Y,zzz\n", actualizarExistentes: true });
    assert.ok(nada.ok && nada.backupId === null);

    // Exportar movimientos respeta tipo e itemId y la organización.
    await db.insert(schema.inventoryMovement).values([
      { id: newId("inventoryMovement"), organizationId: org1, inventoryItemId: "sku_imp_a", kind: "ajuste", quantityDelta: -2, stockAfter: 3, reason: "Merma", idempotencyKey: `${org1}-1`, actorUserId: actorId },
      { id: newId("inventoryMovement"), organizationId: org1, inventoryItemId: "sku_imp_a", kind: "cancelacion", quantityDelta: 1, stockAfter: 4, reason: "Pedido", idempotencyKey: `${org1}-2` },
      { id: newId("inventoryMovement"), organizationId: org2, inventoryItemId: "sku_imp_o", kind: "ajuste", quantityDelta: 4, stockAfter: 13, reason: "Otra", idempotencyKey: `${org2}-1` },
    ]);
    const todos = await csv.exportarMovimientosCsv({ organizationId: org1 });
    assert.equal(todos.csv.trim().split("\r\n").length, 3);
    assert.ok(!todos.csv.includes("Otra"));
    const soloAjuste = await csv.exportarMovimientosCsv({ organizationId: org1, kind: "ajuste" });
    assert.equal(soloAjuste.csv.trim().split("\r\n").length, 2);
    assert.match(soloAjuste.csv, /EXI-1,ajuste,-2,3,Merma,QA/);
    const porItem = await csv.exportarMovimientosCsv({ organizationId: org1, itemId: "sku_imp_o" });
    assert.equal(porItem.csv.trim().split("\r\n").length, 1, "un artículo de otra organización no exporta nada");
  } finally {
    const orgs = [org1, org2];
    await db.delete(schema.inventoryMovement).where(inArray(schema.inventoryMovement.organizationId, orgs)).catch(() => {});
    await db.delete(schema.inventoryImportBackup).where(inArray(schema.inventoryImportBackup.organizationId, orgs)).catch(() => {});
    await db.delete(schema.inventoryItem).where(inArray(schema.inventoryItem.organizationId, orgs)).catch(() => {});
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgs)).catch(() => {});
    await db.delete(schema.user).where(eq(schema.user.id, actorId)).catch(() => {});
  }
}

// ─────────────────────────────────────────────────────────────────────────
// categorias (081)
// ─────────────────────────────────────────────────────────────────────────
const codigoPg = (error) => error?.code ?? error?.cause?.code;

async function suiteCategorias() {
  const org1 = newId("organization");
  const org2 = newId("organization");
  const orgs = [org1, org2];
  const item = async (org, sku, categoryId = null) => {
    const id = newId("inventoryItem");
    await db.insert(schema.inventoryItem).values({
      id, organizationId: org, sku, name: sku, unit: "pieza", priceMinor: 100, stock: 0, minimumStock: 0, categoryId,
    });
    return id;
  };
  const categoriaDe = async (id) =>
    (await db.select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, id)))[0]?.categoryId;

  try {
    await db.insert(schema.organization).values([
      { id: org1, name: "Categorías QA", slug: `${org1}-qa` },
      { id: org2, name: "Categorías QA otra", slug: `${org2}-qa` },
    ]);

    // (d) unicidad por name_key (normalizado) y por organización
    const a = await categorias.crearCategoria({ organizationId: org1, name: "Eléctrico", icon: "plug-zap" });
    assert.equal(a.status, "ok");
    assert.equal(a.category.position, 0);
    for (const repetido of ["electrico ", "ELÉCTRICO", "  Eléctrico  "]) {
      assert.deepEqual(await categorias.crearCategoria({ organizationId: org1, name: repetido }), { status: "existe" });
    }
    assert.equal((await categorias.crearCategoria({ organizationId: org2, name: "Eléctrico" })).status, "ok",
      "otra organización puede repetir el nombre");
    await assert.rejects(
      db.insert(schema.inventoryCategory).values({
        id: newId("inventoryCategory"), organizationId: org1, name: "Eléctrico", nameKey: "electrico",
      }),
      (error) => codigoPg(error) === "23505", "la base misma rechaza el duplicado"
    );
    assert.equal((await categorias.crearCategoria({ organizationId: org1, name: "x", icon: "no-existe" })).status, "icono_invalido");
    const b = await categorias.crearCategoria({ organizationId: org1, name: "Pintura", icon: null });
    const c = await categorias.crearCategoria({ organizationId: org1, name: "Tornillería" });
    assert.ok(b.status === "ok" && c.status === "ok");
    assert.deepEqual([a, b, c].map((r) => r.category.position), [0, 1, 2]);
    const renombre = await categorias.actualizarCategoria({ organizationId: org1, categoryId: c.category.id, name: "PINTURA" });
    assert.equal(renombre.status, "existe");
    const quitar = await categorias.actualizarCategoria({ organizationId: org1, categoryId: a.category.id, icon: null });
    assert.ok(quitar.status === "ok" && quitar.category.icon === null);
    const conserva = await categorias.actualizarCategoria({ organizationId: org1, categoryId: a.category.id, active: true });
    assert.ok(conserva.status === "ok" && conserva.category.name === "Eléctrico");
    assert.equal((await categorias.actualizarCategoria({ organizationId: org2, categoryId: a.category.id, active: false })).status,
      "not_found", "una categoría ajena es 404");

    // orden
    assert.equal((await categorias.ordenarCategorias({ organizationId: org1, ids: [c.category.id, a.category.id] })).status, "orden_incompleto");
    assert.equal((await categorias.ordenarCategorias({ organizationId: org1, ids: [c.category.id, c.category.id, a.category.id] })).status, "orden_incompleto");
    assert.equal((await categorias.ordenarCategorias({ organizationId: org1, ids: ["icat_ajena", a.category.id, b.category.id] })).status, "not_found");
    assert.equal((await categorias.ordenarCategorias({ organizationId: org1, ids: [c.category.id, a.category.id, b.category.id] })).status, "ok");
    const ordenadas = await categorias.listarCategorias(org1);
    assert.deepEqual(ordenadas.categories.map((x) => x.name), ["Tornillería", "Eléctrico", "Pintura"]);

    // conteos
    const i1 = await item(org1, "A1", a.category.id);
    const i2 = await item(org1, "A2", a.category.id);
    const i3 = await item(org1, "B1", b.category.id);
    const i4 = await item(org1, "SIN");
    const listado = await categorias.listarCategorias(org1);
    const conteo = Object.fromEntries(listado.categories.map((x) => [x.name, x.itemCount]));
    assert.deepEqual(conteo, { "Tornillería": 0, "Eléctrico": 2, "Pintura": 1 });
    assert.equal(listado.uncategorized, 1);

    // validación de categoría para artículos
    assert.equal(await categorias.validarCategoriaDeArticulo({ organizationId: org1, categoryId: a.category.id }), "ok");
    assert.equal(await categorias.validarCategoriaDeArticulo({ organizationId: org2, categoryId: a.category.id }), "categoria_invalida");
    await categorias.actualizarCategoria({ organizationId: org1, categoryId: a.category.id, active: false });
    assert.equal(await categorias.validarCategoriaDeArticulo({ organizationId: org1, categoryId: a.category.id }), "categoria_inactiva");
    assert.equal(await categorias.validarCategoriaDeArticulo({ organizationId: org1, categoryId: a.category.id, itemId: i1 }), "ok",
      "inactiva pero ya es la actual del artículo");
    assert.equal(await categorias.validarCategoriaDeArticulo({ organizationId: org1, categoryId: a.category.id, itemId: i3 }), "categoria_inactiva");
    await categorias.actualizarCategoria({ organizationId: org1, categoryId: a.category.id, active: true });

    // (b) borrar la categoría con artículos sin reasignar: la FK responde 23503
    await assert.rejects(
      db.delete(schema.inventoryCategory).where(eq(schema.inventoryCategory.id, a.category.id)),
      (error) => codigoPg(error) === "23503"
    );
    // y el servicio lo pide explícitamente
    assert.deepEqual(await categorias.eliminarCategoria({ organizationId: org1, categoryId: a.category.id }),
      { status: "con_articulos", count: 2 });
    assert.equal((await categorias.eliminarCategoria({ organizationId: org2, categoryId: a.category.id })).status, "not_found");
    assert.equal((await categorias.eliminarCategoria({ organizationId: org1, categoryId: a.category.id, moveTo: a.category.id })).status, "move_to_invalido");
    assert.equal((await categorias.eliminarCategoria({ organizationId: org1, categoryId: a.category.id, moveTo: "icat_ajena" })).status, "move_to_invalido");
    const otraOrg = await categorias.listarCategorias(org2);
    assert.equal((await categorias.eliminarCategoria({ organizationId: org1, categoryId: a.category.id, moveTo: otraOrg.categories[0].id })).status,
      "move_to_invalido", "destino de otra organización");
    await categorias.actualizarCategoria({ organizationId: org1, categoryId: c.category.id, active: false });
    assert.equal((await categorias.eliminarCategoria({ organizationId: org1, categoryId: a.category.id, moveTo: c.category.id })).status,
      "move_to_invalido", "destino inactivo");
    assert.equal(await categoriaDe(i1), a.category.id, "los rechazos no mueven nada");
    await categorias.actualizarCategoria({ organizationId: org1, categoryId: c.category.id, active: true });

    // (c) reasignar + borrar atómico
    assert.deepEqual(await categorias.eliminarCategoria({ organizationId: org1, categoryId: a.category.id, moveTo: b.category.id }),
      { status: "ok", moved: 2 });
    assert.equal(await categoriaDe(i1), b.category.id);
    assert.equal(await categoriaDe(i2), b.category.id);
    assert.equal(await categoriaDe(i3), b.category.id);
    assert.equal((await db.select().from(schema.inventoryCategory).where(eq(schema.inventoryCategory.id, a.category.id))).length, 0);
    // a "none"
    assert.deepEqual(await categorias.eliminarCategoria({ organizationId: org1, categoryId: b.category.id, moveTo: "none" }),
      { status: "ok", moved: 3 });
    assert.equal(await categoriaDe(i1), null);
    assert.equal(await categoriaDe(i4), null);
    // vacía: moveTo se ignora
    assert.deepEqual(await categorias.eliminarCategoria({ organizationId: org1, categoryId: c.category.id }), { status: "ok", moved: 0 });

    // carrera: una asignación concurrente a la categoría que se borra nunca se pierde en silencio
    const d = await categorias.crearCategoria({ organizationId: org1, name: "Carrera" });
    assert.ok(d.status === "ok");
    const ic = await item(org1, "RACE");
    const [borrado, asignado] = await Promise.allSettled([
      categorias.eliminarCategoria({ organizationId: org1, categoryId: d.category.id, moveTo: "none" }),
      db.update(schema.inventoryItem).set({ categoryId: d.category.id }).where(eq(schema.inventoryItem.id, ic)),
    ]);
    const existe = (await db.select().from(schema.inventoryCategory).where(eq(schema.inventoryCategory.id, d.category.id))).length === 1;
    const asignada = (await categoriaDe(ic)) === d.category.id;
    assert.ok(!(asignada && !existe), "ningún artículo apunta a una categoría borrada");
    if (asignado.status === "rejected") assert.equal(codigoPg(asignado.reason), "23503");
    assert.equal(borrado.status === "fulfilled" || codigoPg(borrado.reason) === "23503", true);

    // (a) borrar la organización en cascada, con categorías y artículos asignados, NO falla
    const e = await categorias.crearCategoria({ organizationId: org2, name: "Para cascada" });
    assert.ok(e.status === "ok");
    await item(org2, "CASC1", e.category.id);
    await item(org2, "CASC2", e.category.id);
    await db.delete(schema.organization).where(eq(schema.organization.id, org2));
    for (const tabla of [schema.inventoryCategory, schema.inventoryItem]) {
      const quedan = await db.select().from(tabla).where(eq(tabla.organizationId, org2));
      assert.equal(quedan.length, 0, "la cascada limpia categorías y artículos");
    }
    const aislada = await categorias.listarCategorias(org1);
    assert.ok(aislada.categories.every((x) => x.name !== "Para cascada"));
  } finally {
    await db.delete(schema.inventoryItem).where(inArray(schema.inventoryItem.organizationId, orgs)).catch(() => {});
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgs)).catch(() => {});
  }
}

// ─────────────────────────────────────────────────────────────────────────
// imagenes (081)
// ─────────────────────────────────────────────────────────────────────────
let aserciones = 0;
const ck = {
  equal: (a, b, m) => { aserciones++; assert.equal(a, b, m); },
  ok: (v, m) => { aserciones++; assert.ok(v, m); },
};

function pngConTexto(ancho = 4, alto = 3) {
  const u32 = (n) => Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
  const chunk = (tipo, datos) => Buffer.concat([u32(datos.length), Buffer.from(tipo), datos, Buffer.alloc(4)]);
  return new Uint8Array(Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", Buffer.concat([u32(ancho), u32(alto), Buffer.from([8, 2, 0, 0, 0])])),
    chunk("tEXt", Buffer.from("Comment\0GPS 19.43,-99.13")),
    chunk("IDAT", Buffer.from([1, 2, 3, 4])),
    chunk("IEND", Buffer.alloc(0)),
  ]));
}

async function suiteImagenes() {
  const org1 = newId("organization");
  const org2 = newId("organization");
  const orgs = [org1, org2];
  const item = async (org, sku) => {
    const id = newId("inventoryItem");
    await db.insert(schema.inventoryItem).values({
      id, organizationId: org, sku, name: sku, unit: "pieza", priceMinor: 100, stock: 0, minimumStock: 0,
    });
    return id;
  };
  const fila = async (id) => (await db.select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, id)))[0];
  const assetsDe = (org) => db.select().from(schema.mediaAsset).where(eq(schema.mediaAsset.organizationId, org));
  const archivo = (org, assetId) => path.join(process.env.MEDIA_DIR, org, assetId);

  try {
    await db.insert(schema.organization).values([
      { id: org1, name: "Fotos QA", slug: `${org1}-qa` },
      { id: org2, name: "Fotos QA otra", slug: `${org2}-qa` },
    ]);
    const a = await item(org1, "FOTO-A");
    const b = await item(org2, "FOTO-B");
    const c = await item(org1, "FOTO-C");

    // subir: asset disponible, archivo limpio y referencia
    const r1 = await imagenes.guardarImagen({ organizationId: org1, itemId: a, bytes: pngConTexto() });
    ck.equal(r1.status, "ok");
    const id1 = r1.imageAssetId;
    ck.equal((await fila(a)).imageAssetId, id1, "el artículo apunta al asset");
    const assets1 = await assetsDe(org1);
    ck.equal(assets1.length, 1);
    const asset1 = assets1[0];
    ck.equal(asset1.kind, "image");
    ck.equal(asset1.fetchStatus, "available", "no pending: la ruta de medios no intenta bajarlo de Meta");
    ck.equal(asset1.mimeType, "image/png");
    ck.equal(asset1.storagePath, `${org1}/${id1}`);
    ck.equal(asset1.waMediaId, null);
    ck.ok(existsSync(archivo(org1, id1)), "el archivo está en disco");
    ck.ok(!readFileSync(archivo(org1, id1)).includes("tEXt"), "sin metadatos en el archivo guardado");
    ck.equal(asset1.fileSize, readFileSync(archivo(org1, id1)).length);
    ck.equal(r1.imageUrl, `/api/media/${id1}`);

    // reemplazar: UN solo asset, el viejo se borró (fila y archivo)
    const r2 = await imagenes.guardarImagen({ organizationId: org1, itemId: a, bytes: pngConTexto(5, 5) });
    ck.equal(r2.status, "ok");
    ck.ok(r2.imageAssetId !== id1);
    const assets2 = await assetsDe(org1);
    ck.equal(assets2.length, 1, "queda un solo asset");
    ck.equal(assets2[0].id, r2.imageAssetId);
    ck.ok(!existsSync(archivo(org1, id1)), "el archivo viejo se borró");
    ck.ok(existsSync(archivo(org1, r2.imageAssetId)));
    ck.equal((await fila(a)).imageAssetId, r2.imageAssetId);

    // errores: no dejan asset ni archivo
    const antes = (await assetsDe(org1)).length;
    const feo = await imagenes.guardarImagen({ organizationId: org1, itemId: a, bytes: new TextEncoder().encode("<html>.jpg</html>") });
    ck.equal(feo.codigo, "imagen_no_soportada");
    const grande = await imagenes.guardarImagen({ organizationId: org1, itemId: a, bytes: pngConTexto(3000, 10) });
    ck.equal(grande.codigo, "imagen_dimensiones");
    const pesada = await imagenes.guardarImagen({ organizationId: org1, itemId: a, bytes: new Uint8Array(1_000_001) });
    ck.equal(pesada.codigo, "imagen_demasiado_grande");
    ck.equal((await assetsDe(org1)).length, antes, "los rechazos no crean assets");
    ck.equal((await fila(a)).imageAssetId, r2.imageAssetId, "la foto vigente no se tocó");

    // organización ajena: 404 y nada escrito
    const ajena = await imagenes.guardarImagen({ organizationId: org2, itemId: a, bytes: pngConTexto() });
    ck.equal(ajena.status, "not_found");
    ck.equal((await assetsDe(org2)).length, 0, "nada se creó en la otra organización");
    ck.ok(!existsSync(path.join(process.env.MEDIA_DIR, org2)), "ni archivos");
    ck.equal((await imagenes.quitarImagen({ organizationId: org2, itemId: a })).status, "not_found");
    ck.equal((await fila(a)).imageAssetId, r2.imageAssetId, "la foto de otra organización no se quita");
    ck.equal((await imagenes.guardarImagen({ organizationId: org1, itemId: "sku_no_existe", bytes: pngConTexto() })).status, "not_found");
    ck.equal((await fila(b)).imageAssetId, null);

    // la barrida de eliminar.ts no borra la foto de un artículo
    const contacto = newId("contact");
    const conversacion = newId("conversation");
    await db.insert(schema.contact).values({ id: contacto, organizationId: org1, waIdentity: `52${Date.now()}`, name: "Cliente QA" });
    await db.insert(schema.conversation).values({ id: conversacion, organizationId: org1, contactId: contacto });
    await db.insert(schema.message).values({
      id: newId("message"), organizationId: org1, conversationId: conversacion, direction: "in", type: "image",
      mediaAssetId: r2.imageAssetId,
    });
    const elim = await eliminarConversacion(org1, conversacion, "hilo");
    ck.equal(elim.ok, true, JSON.stringify(elim));
    ck.equal((await assetsDe(org1)).length, 1, "la foto sobrevive a eliminar una conversación");
    ck.equal((await fila(a)).imageAssetId, r2.imageAssetId);
    ck.ok(existsSync(archivo(org1, r2.imageAssetId)));

    // quitar: NULL, sin asset ni archivo; idempotente
    const q = await imagenes.quitarImagen({ organizationId: org1, itemId: a });
    ck.equal(q.status, "ok");
    ck.equal((await fila(a)).imageAssetId, null);
    ck.equal((await assetsDe(org1)).length, 0);
    ck.ok(!existsSync(archivo(org1, r2.imageAssetId)));
    ck.equal((await imagenes.quitarImagen({ organizationId: org1, itemId: a })).status, "ok", "idempotente");

    // eliminar un artículo sin historial borra su foto
    const rc = await imagenes.guardarImagen({ organizationId: org1, itemId: c, bytes: pngConTexto() });
    ck.equal(rc.status, "ok");
    const borrado = await servicio.deleteInventoryItem({ organizationId: org1, itemId: c });
    ck.equal(borrado.status, "deleted");
    ck.equal((await assetsDe(org1)).length, 0, "el asset se borró con el artículo");
    ck.ok(!existsSync(archivo(org1, rc.imageAssetId)));

    console.log(`  imagenes: ${aserciones} aserciones`);
  } finally {
    await db.delete(schema.inventoryItem).where(inArray(schema.inventoryItem.organizationId, orgs)).catch(() => {});
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgs)).catch(() => {});
  }
}

// ─────────────────────────────────────────────────────────────────────────
// apariencia (081 F3b)
// ─────────────────────────────────────────────────────────────────────────
async function suiteApariencia() {
  const org1 = newId("organization");
  const org2 = newId("organization");
  const orgs = [org1, org2];
  const fila = async (id) => (await db.select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, id)))[0];
  const base = { unit: "pieza", priceMinor: 100, taxRateBps: null, stock: 0, minimumStock: 0 };

  try {
    await db.insert(schema.organization).values([
      { id: org1, name: "Apariencia QA", slug: `${org1}-qa` },
      { id: org2, name: "Apariencia QA otra", slug: `${org2}-qa` },
    ]);

    // columnas aditivas: ícono NULL; ajuste y fondo NOT NULL con default (los artículos viejos no cambian)
    const columnas = await pg`
      select column_name, is_nullable, column_default from information_schema.columns
      where table_name = 'inventory_item' and column_name in ('icon', 'image_fit', 'image_bg')`;
    const col = Object.fromEntries(columnas.map((c) => [c.column_name, c]));
    ck.equal(col.icon?.is_nullable, "YES");
    ck.equal(col.icon?.column_default, null);
    ck.equal(col.image_fit?.is_nullable, "NO");
    ck.equal(col.image_fit?.column_default, "'cover'::text");
    ck.equal(col.image_bg?.is_nullable, "NO");
    ck.equal(col.image_bg?.column_default, "'auto'::text");

    // alta sin apariencia (como los artículos existentes): defaults
    const sin = await servicio.createInventoryItem({ organizationId: org1, sku: "AP-SIN", name: "Sin apariencia", ...base });
    ck.ok(sin);
    let f = await fila(sin.id);
    ck.equal(f.icon, null);
    ck.equal(f.imageFit, "cover");
    ck.equal(f.imageBg, "auto");

    // alta con apariencia válida
    const con = await servicio.createInventoryItem({
      organizationId: org1, sku: "AP-CON", name: "Con apariencia", ...base, icon: "plane", imageFit: "contain", imageBg: "success",
    });
    ck.ok(con);
    f = await fila(con.id);
    ck.equal(f.icon, "plane");
    ck.equal(f.imageFit, "contain");
    ck.equal(f.imageBg, "success");

    // alta con valores inválidos: lanza y no crea nada
    for (const mala of [{ icon: "no-existe" }, { imageFit: "stretch" }, { imageBg: "#FF0000" }]) {
      await assert.rejects(
        servicio.createInventoryItem({ organizationId: org1, sku: "AP-MALA", name: "Mala", ...base, ...mala }),
        /apariencia_invalida/
      );
      aserciones++;
    }
    ck.equal((await db.select().from(schema.inventoryItem).where(eq(schema.inventoryItem.sku, "AP-MALA"))).length, 0);

    // PATCH: cambia solo lo que viene; omitir conserva; icon:null lo quita
    const u1 = await servicio.updateInventoryItem({ organizationId: org1, itemId: sin.id, patch: { icon: "hammer" } });
    ck.equal(u1.icon, "hammer");
    ck.equal(u1.imageFit, "cover");
    ck.equal(u1.imageBg, "auto");
    const u2 = await servicio.updateInventoryItem({ organizationId: org1, itemId: sin.id, patch: { imageFit: "contain", imageBg: "warning" } });
    ck.equal(u2.icon, "hammer", "omitir el ícono lo conserva");
    ck.equal(u2.imageFit, "contain");
    ck.equal(u2.imageBg, "warning");
    const u3 = await servicio.updateInventoryItem({ organizationId: org1, itemId: sin.id, patch: { icon: null } });
    ck.equal(u3.icon, null, "null quita el ícono propio");
    ck.equal(u3.imageBg, "warning");
    const u4 = await servicio.updateInventoryItem({ organizationId: org1, itemId: sin.id, patch: { priceMinor: 250 } });
    ck.equal(u4.imageFit, "contain", "editar otros campos no toca la apariencia");

    // PATCH inválido: lanza y no cambia nada
    for (const mala of [{ icon: "HAMMER" }, { imageFit: "fill" }, { imageBg: "rojo" }]) {
      await assert.rejects(
        servicio.updateInventoryItem({ organizationId: org1, itemId: sin.id, patch: mala }),
        /apariencia_invalida/
      );
      aserciones++;
    }
    f = await fila(sin.id);
    ck.equal(f.icon, null);
    ck.equal(f.imageFit, "contain");
    ck.equal(f.imageBg, "warning");

    // aislamiento: otra organización no puede tocar el artículo (null) y nada cambia
    const ajeno = await servicio.updateInventoryItem({ organizationId: org2, itemId: sin.id, patch: { icon: "star", imageBg: "danger" } });
    ck.equal(ajeno, null);
    f = await fila(sin.id);
    ck.equal(f.icon, null);
    ck.equal(f.imageBg, "warning");

    // la apariencia sobrevive a subir, reemplazar y quitar la foto
    const png = pngConTexto();
    ck.equal((await imagenes.guardarImagen({ organizationId: org1, itemId: con.id, bytes: png })).status, "ok");
    ck.equal((await imagenes.guardarImagen({ organizationId: org1, itemId: con.id, bytes: pngConTexto(5, 5) })).status, "ok");
    f = await fila(con.id);
    ck.equal(f.imageFit, "contain");
    ck.equal(f.imageBg, "success");
    ck.equal(f.icon, "plane");
    ck.equal((await imagenes.quitarImagen({ organizationId: org1, itemId: con.id })).status, "ok");
    f = await fila(con.id);
    ck.equal(f.imageFit, "contain");
    ck.equal(f.icon, "plane");

    // color libre (F3c): #rrggbb en minúsculas, sin migración (la columna ya era texto)
    const libre = await servicio.updateInventoryItem({ organizationId: org1, itemId: sin.id, patch: { imageBg: "#a1b2c3" } });
    ck.equal(libre.imageBg, "#a1b2c3");
    for (const malo of ["#A1B2C3", "#abc", "#a1b2c", "#a1b2c3d", "#gggggg", "a1b2c3"]) {
      await assert.rejects(
        servicio.updateInventoryItem({ organizationId: org1, itemId: sin.id, patch: { imageBg: malo } }),
        /apariencia_invalida/
      );
      aserciones++;
    }
    ck.equal((await fila(sin.id)).imageBg, "#a1b2c3", "un color inválido no cambia el guardado");
    const volver = await servicio.updateInventoryItem({ organizationId: org1, itemId: sin.id, patch: { imageBg: "auto" } });
    ck.equal(volver.imageBg, "auto");

    // la validación pura es la misma que usan las rutas
    ck.equal(apariencia.aparienciaInvalida({ icon: "plane", imageFit: "cover", imageBg: "info" }), null);
    ck.equal(apariencia.aparienciaInvalida({ imageBg: "x" }), "fondo_invalido");

    console.log(`  apariencia: ${aserciones} aserciones`);
  } finally {
    await db.delete(schema.inventoryItem).where(inArray(schema.inventoryItem.organizationId, orgs)).catch(() => {});
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgs)).catch(() => {});
  }
}

// ─────────────────────────────────────────────────────────────────────────
// renombrar (081 F3c)
// ─────────────────────────────────────────────────────────────────────────
async function suiteRenombrar() {
  const org1 = newId("organization");
  const org2 = newId("organization");
  const orgs = [org1, org2];
  const fila = async (id) => (await db.select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, id)))[0];
  const base = { unit: "pieza", priceMinor: 100, taxRateBps: null, stock: 5, minimumStock: 0 };
  const actor = `u_${newId("member")}`;

  try {
    await db.insert(schema.organization).values([
      { id: org1, name: "Renombrar QA", slug: `${org1}-qa` },
      { id: org2, name: "Renombrar QA otra", slug: `${org2}-qa` },
    ]);
    await db.insert(schema.contact).values({ id: newId("contact"), organizationId: org1, waIdentity: `52${Date.now()}`, name: "Cliente QA" }).catch(() => {});
    const a = await servicio.createInventoryItem({ organizationId: org1, sku: "REN-A", name: "Artículo A", ...base });
    const b = await servicio.createInventoryItem({ organizationId: org1, sku: "REN-B", name: "Artículo B", ...base });
    const otra = await servicio.createInventoryItem({ organizationId: org2, sku: "REN-A", name: "Artículo de otra org", ...base });
    ck.ok(a && b && otra);

    // renombrar nombre y SKU juntos
    const r1 = await servicio.updateInventoryItem({ organizationId: org1, itemId: a.id, patch: { name: "Artículo A2", sku: "REN-A2" } });
    ck.equal(r1.name, "Artículo A2");
    ck.equal(r1.sku, "REN-A2");

    // el mismo SKU del propio artículo no es un choque (guardar sin cambiarlo)
    const mismo = await servicio.updateInventoryItem({ organizationId: org1, itemId: a.id, patch: { sku: "REN-A2", name: "Artículo A3" } });
    ck.equal(mismo.name, "Artículo A3");

    // choque exacto y «equivalente para el CSV» (mayúsculas y espacios repetidos) con otro artículo de la misma organización
    for (const choque of ["REN-B", "ren-b", "  Ren-B  "]) {
      await assert.rejects(
        servicio.updateInventoryItem({ organizationId: org1, itemId: a.id, patch: { sku: choque } }),
        (e) => e instanceof servicio.SkuDuplicadoError
      );
      aserciones++;
    }
    const c = await servicio.createInventoryItem({ organizationId: org1, sku: "REN X", name: "Artículo C", ...base });
    ck.ok(c);
    await assert.rejects(
      servicio.updateInventoryItem({ organizationId: org1, itemId: a.id, patch: { sku: "ren    x" } }),
      (e) => e instanceof servicio.SkuDuplicadoError,
      "espacios repetidos y mayúsculas no distinguen un SKU (como en la importación CSV)"
    );
    aserciones++;
    ck.equal((await fila(a.id)).sku, "REN-A2", "un rechazo no cambia nada");
    ck.equal((await fila(a.id)).name, "Artículo A3");

    // el rechazo es atómico: el nombre tampoco cambia si el SKU choca
    await assert.rejects(
      servicio.updateInventoryItem({ organizationId: org1, itemId: a.id, patch: { name: "No debe quedar", sku: "REN-B" } }),
      (e) => e instanceof servicio.SkuDuplicadoError
    );
    aserciones++;
    ck.equal((await fila(a.id)).name, "Artículo A3");

    // unicidad aislada por organización: la otra puede usar el mismo SKU y renombrar al de la primera
    const o1 = await servicio.updateInventoryItem({ organizationId: org2, itemId: otra.id, patch: { sku: "REN-B" } });
    ck.equal(o1.sku, "REN-B", "otra organización puede tomar un SKU que existe en la primera");
    // y no se puede tocar un artículo de otra organización
    ck.equal(await servicio.updateInventoryItem({ organizationId: org2, itemId: a.id, patch: { name: "Intruso", sku: "INTRUSO" } }), null);
    ck.equal((await fila(a.id)).name, "Artículo A3");

    // liberar un SKU permite reutilizarlo
    const libre = await servicio.updateInventoryItem({ organizationId: org1, itemId: b.id, patch: { sku: "REN-B-NUEVO" } });
    ck.equal(libre.sku, "REN-B-NUEVO");
    const reuso = await servicio.updateInventoryItem({ organizationId: org1, itemId: a.id, patch: { sku: "REN-B" } });
    ck.equal(reuso.sku, "REN-B");

    // el índice único sigue siendo la defensa final (insertar directo el mismo SKU exacto)
    await assert.rejects(
      db.update(schema.inventoryItem).set({ sku: "REN-B-NUEVO" }).where(eq(schema.inventoryItem.id, a.id)),
      (e) => (e?.code ?? e?.cause?.code) === "23505"
    );
    aserciones++;

    // historial: un pedido confirmado conserva su copia; un movimiento sigue ligado al artículo por id
    const contacto = (await db.select().from(schema.contact).where(eq(schema.contact.organizationId, org1)))[0];
    await db.insert(schema.user).values({ id: actor, name: "Actor QA", email: `${actor}@qa.test`, emailVerified: true });
    {
      const pedido = await servicio.createDraftOrder({
        organizationId: org1, contactId: contacto.id, currency: "MXN",
        lines: [{ inventoryItemId: b.id, quantity: 2 }],
      });
      ck.ok(pedido);
      const confirmado = await servicio.confirmOrder({ organizationId: org1, orderId: pedido.id, actorUserId: actor });
      ck.ok(confirmado.ok);
      await servicio.updateInventoryItem({ organizationId: org1, itemId: b.id, patch: { name: "Renombrado después", sku: "REN-DESPUES" } });
      const [linea] = await db.select().from(schema.customerOrderLine).where(eq(schema.customerOrderLine.orderId, pedido.id));
      ck.equal(linea.sku, "REN-B-NUEVO", "la línea del pedido confirmado conserva el SKU de entonces");
      ck.equal(linea.name, "Artículo B", "…y el nombre de entonces");
      ck.equal(linea.inventoryItemId, b.id);
      const movs = await db.select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.inventoryItemId, b.id));
      ck.ok(movs.length >= 1, "los movimientos siguen ligados al artículo por id (el libro los muestra con el nombre vigente)");

      // un borrador sí toma el nombre vigente al confirmarse
      const borrador = await servicio.createDraftOrder({
        organizationId: org1, contactId: contacto.id, currency: "MXN", lines: [{ inventoryItemId: b.id, quantity: 1 }],
      });
      await servicio.updateInventoryItem({ organizationId: org1, itemId: b.id, patch: { name: "Nombre final" } });
      await servicio.confirmOrder({ organizationId: org1, orderId: borrador.id, actorUserId: actor });
      const [lb] = await db.select().from(schema.customerOrderLine).where(eq(schema.customerOrderLine.orderId, borrador.id));
      ck.equal(lb.name, "Nombre final", "un borrador confirma con el nombre vigente");
    }

    console.log(`  renombrar: ${aserciones} aserciones`);
  } finally {
    await db.delete(schema.customerOrder).where(inArray(schema.customerOrder.organizationId, orgs)).catch(() => {});
    await db.delete(schema.inventoryMovement).where(inArray(schema.inventoryMovement.organizationId, orgs)).catch(() => {});
    await db.delete(schema.inventoryItem).where(inArray(schema.inventoryItem.organizationId, orgs)).catch(() => {});
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgs)).catch(() => {});
    await db.delete(schema.user).where(eq(schema.user.id, actor)).catch(() => {});
  }
}


// ─────────────────────────────────────────────────────────────────────────
// esquema (086)
// ─────────────────────────────────────────────────────────────────────────
async function suiteEsquema() {
  const org1 = newId("organization");
  const org2 = newId("organization");
  const orgs = [org1, org2];
  const actor = `u_${newId("member")}`;
  const hace = (fn, patron) => assert.rejects(fn, (e) => {
    const texto = `${e?.message ?? ""} ${e?.cause?.message ?? ""} ${e?.code ?? ""} ${e?.cause?.code ?? ""}`;
    return patron.test(texto);
  });
  const dir = (organizationId, contactId, extra = {}) => ({
    id: newId("contactAddress"), organizationId, contactId, street: "Av. Principal 123", ...extra,
  });

  try {
    await db.insert(schema.organization).values([
      { id: org1, name: "Esquema 086", slug: `${org1}-qa` },
      { id: org2, name: "Esquema 086 otra", slug: `${org2}-qa` },
    ]);
    await db.insert(schema.user).values({ id: actor, name: "QA", email: `${org1}@esquema.invalid` });
    const c1 = newId("contact");
    const c2 = newId("contact");
    const c3 = newId("contact");
    await db.insert(schema.contact).values([
      { id: c1, organizationId: org1, waIdentity: `52${Date.now()}1`, name: "Cliente 1" },
      { id: c2, organizationId: org2, waIdentity: `52${Date.now()}2`, name: "Cliente 2" },
      { id: c3, organizationId: org1, waIdentity: `52${Date.now()}3`, name: "Cliente 3" },
    ]);

    // origin: nulo por defecto, valores válidos, CHECK
    const [antes] = await db.select().from(schema.contact).where(eq(schema.contact.id, c1));
    assert.equal(antes.origin, null);
    await db.update(schema.contact).set({ origin: "instagram" }).where(eq(schema.contact.id, c1));
    await hace(() => pg`UPDATE contact SET origin = 'myspace' WHERE id = ${c1}`, /contact_origin_check|check/i);

    // direcciones: una sola principal por contacto; varias no principales
    const principal = dir(org1, c1, { isPrimary: true });
    await db.insert(schema.contactAddress).values(principal);
    await hace(() => db.insert(schema.contactAddress).values(dir(org1, c1, { isPrimary: true })), /contact_address_one_primary_uq|unique|duplicate/i);
    await db.insert(schema.contactAddress).values([dir(org1, c1), dir(org1, c1)]);
    await db.insert(schema.contactAddress).values(dir(org1, c3, { isPrimary: true })); // otro contacto sí
    await hace(() => pg`INSERT INTO contact_address (id, organization_id, contact_id) VALUES (${newId("contactAddress")}, ${org1}, ${c1})`, /street|not-null|null value/i);

    // aislamiento: cada organización ve solo lo suyo
    await db.insert(schema.contactAddress).values(dir(org2, c2, { isPrimary: true }));
    const deOrg1 = await db.select().from(schema.contactAddress).where(eq(schema.contactAddress.organizationId, org1));
    const deOrg2 = await db.select().from(schema.contactAddress).where(eq(schema.contactAddress.organizationId, org2));
    assert.equal(deOrg1.length, 4);
    assert.equal(deOrg2.length, 1);
    assert.ok(deOrg1.every((d) => [c1, c3].includes(d.contactId)));

    // pedido con campos nuevos
    const [pedido] = await db.insert(schema.customerOrder).values({
      id: newId("order"), organizationId: org1, contactId: c1, currency: "USD",
      totalMinor: 10000, deliveryDate: "2026-12-24", shipDate: "2026-12-23", deliveryAddressId: principal.id,
    }).returning();
    assert.equal(pedido.shipmentState, "pendiente");
    assert.equal(pedido.status, "borrador");
    assert.equal(pedido.shipDate, "2026-12-23");
    await hace(() => pg`UPDATE customer_order SET shipment_state = 'volando' WHERE id = ${pedido.id}`, /shipment_state_check|check/i);
    await db.update(schema.customerOrder).set({ shipmentState: "en_camino" }).where(eq(schema.customerOrder.id, pedido.id));

    // abonos: CHECK de importe, idempotencia parcial, anulación
    const abono = (extra = {}) => ({
      id: newId("orderPayment"), organizationId: org1, orderId: pedido.id, amountMinor: 2500,
      method: "efectivo", paidAt: new Date(), createdByUserId: actor, ...extra,
    });
    await db.insert(schema.orderPayment).values(abono());
    await hace(() => db.insert(schema.orderPayment).values(abono({ amountMinor: 0 })), /order_payment_amount_positive|check/i);
    await hace(() => db.insert(schema.orderPayment).values(abono({ amountMinor: -5 })), /order_payment_amount_positive|check/i);
    await db.insert(schema.orderPayment).values(abono({ idempotencyKey: "k1" }));
    await hace(() => db.insert(schema.orderPayment).values(abono({ idempotencyKey: "k1" })), /order_payment_order_idempotency_uq|unique|duplicate/i);
    await db.insert(schema.orderPayment).values([abono(), abono()]); // sin llave: no choca
    const [otroPedido] = await db.insert(schema.customerOrder).values({
      id: newId("order"), organizationId: org1, contactId: c1, currency: "USD",
    }).returning();
    await db.insert(schema.orderPayment).values(abono({ orderId: otroPedido.id, idempotencyKey: "k1" })); // la llave es por pedido
    const [anulado] = await db.insert(schema.orderPayment).values(abono({ voidedAt: new Date(), voidedByUserId: actor, voidReason: "error" })).returning();
    assert.equal(anulado.voidReason, "error");

    // ajustes del negocio: una fila por organización, defaults vacíos
    await db.insert(schema.businessSetting).values({ organizationId: org1 });
    const [aj] = await db.select().from(schema.businessSetting).where(eq(schema.businessSetting.organizationId, org1));
    assert.deepEqual(aj.payments, {});
    await hace(() => db.insert(schema.businessSetting).values({ organizationId: org1 }), /unique|duplicate|pkey/i);
    await db.insert(schema.businessSetting).values({ organizationId: org2, company: { tradeName: "Otra" } });
    const [aj2] = await db.select().from(schema.businessSetting).where(eq(schema.businessSetting.organizationId, org2));
    assert.deepEqual(aj2.company, { tradeName: "Otra" });
    assert.deepEqual(aj.company, {});

    // artículo: campos nuevos nulos por defecto
    const [art] = await db.insert(schema.inventoryItem).values({
      id: newId("inventoryItem"), organizationId: org1, sku: `E086-${Date.now()}`, name: "Art", unit: "pieza", priceMinor: 100,
    }).returning();
    assert.equal(art.description, null);
    assert.equal(art.restockDate, null);

    // borrar una dirección deja el pedido sin dirección guardada (set null)
    await db.delete(schema.contactAddress).where(eq(schema.contactAddress.id, principal.id));
    const [trasBorrar] = await db.select().from(schema.customerOrder).where(eq(schema.customerOrder.id, pedido.id));
    assert.equal(trasBorrar.deliveryAddressId, null);

    // cascada de esquema: el contacto se lleva sus direcciones (el servicio 026
    // de persona está cerrado por 118; aquí se prueba la FK directamente)
    await db.delete(schema.contact).where(eq(schema.contact.id, c3));
    const restantes = await db.select().from(schema.contactAddress).where(eq(schema.contactAddress.contactId, c3));
    assert.equal(restantes.length, 0, "borrar el contacto borra sus direcciones");
    const sigue = await db.select().from(schema.contact).where(eq(schema.contact.id, c3));
    assert.equal(sigue.length, 0);

    // cascada de organización
    await db.delete(schema.customerOrder).where(inArray(schema.customerOrder.organizationId, orgs));
    await db.delete(schema.organization).where(eq(schema.organization.id, org2));
    assert.equal((await db.select().from(schema.contactAddress).where(eq(schema.contactAddress.organizationId, org2))).length, 0);
    assert.equal((await db.select().from(schema.businessSetting).where(eq(schema.businessSetting.organizationId, org2))).length, 0);
    console.log("  esquema: ok");
  } finally {
    await db.delete(schema.customerOrder).where(inArray(schema.customerOrder.organizationId, orgs)).catch(() => {});
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgs)).catch(() => {});
    await db.delete(schema.user).where(eq(schema.user.id, actor)).catch(() => {});
  }
}

// ─────────────────────────────────────────────────────────────────────────
// reposicion
// ─────────────────────────────────────────────────────────────────────────
async function suiteReposicion() {
  const { guardarReposicion } = await import("@/server/orders/reposicion");
  const { reposicionSchema } = await import("@/lib/inventario-reposicion");
  const orgs = [newId("organization"), newId("organization")];
  const [organizationId, otraOrg] = orgs;
  const actorUserId = `u_${newId("member")}`;
  const alta = { sku: "T4-REP", name: "Artículo QA", unit: "pieza", priceMinor: 500, taxRateBps: null, stock: 2, minimumStock: 2 };
  const item = schema.inventoryItem;
  const mov = schema.inventoryMovement;
  try {
    await db.insert(schema.organization).values(orgs.map((id) => ({ id, name: "QA reposición", slug: id })));
    await db.insert(schema.user).values({ id: actorUserId, name: "QA", email: `${actorUserId}@t4.invalid` });
    const creado = await servicio.createInventoryItem({ ...alta, organizationId, description: "Descripción inicial" });
    const ajeno = await servicio.createInventoryItem({ ...alta, organizationId: otraOrg });
    assert.ok(creado && ajeno);
    assert.equal(creado.description, "Descripción inicial");
    const articulo = { organizationId, itemId: creado.id, actorUserId };
    const leer = async (id = creado.id) => (await db.select().from(item).where(eq(item.id, id)))[0];
    const movimientos = () => db.select().from(mov).where(eq(mov.inventoryItemId, creado.id));
    const plan = reposicionSchema.parse({ modo: "planificar", fecha: "2028-02-29" });
    const llegada = reposicionSchema.parse({ modo: "llegada", fecha: "2028-03-02", cantidad: 5, idempotencyKey: "qa-reposicion" });
    assert.equal((await servicio.updateInventoryItem({ ...articulo, patch: { description: "Editada" } })).description, "Editada");
    assert.equal(await servicio.updateInventoryItem({ ...articulo, organizationId: otraOrg, patch: { description: "Ajena" } }), null);
    assert.equal(await guardarReposicion({ ...articulo, itemId: ajeno.id }, plan), false);
    assert.equal(await guardarReposicion({ ...articulo, itemId: ajeno.id }, llegada), false);
    assert.equal((await leer(ajeno.id)).restockDate, null);
    assert.equal((await leer(ajeno.id)).stock, 2);
    assert.equal(await guardarReposicion(articulo, plan), true);
    assert.equal((await leer()).restockDate, plan.fecha);
    assert.equal((await leer()).stock, 2);
    assert.equal((await movimientos()).length, 1, "planificar no agrega un movimiento al de alta");

    assert.deepEqual(await Promise.all([guardarReposicion(articulo, llegada), guardarReposicion(articulo, llegada)]), [true, true]);
    assert.equal((await leer()).restockDate, llegada.fecha);
    assert.equal((await leer()).stock, 7);
    const historial = await movimientos();
    assert.equal(historial.length, 2);
    const entrada = historial.find((m) => m.actorUserId === actorUserId);
    assert.equal(entrada?.kind, "ajuste");
    assert.equal(entrada?.quantityDelta, 5);
    assert.equal(entrada?.stockAfter, 7);
    assert.equal(entrada?.reason, "Llegada por reposición (2028-03-02)");

    assert.equal(await servicio.adjustInventory({
      ...articulo, reason: "Prueba de stock negativo", delta: -8, idempotencyKey: "qa-negativo",
    }), null);
    assert.equal(await guardarReposicion(articulo, { ...llegada, cantidad: 2_000_000_000, idempotencyKey: "qa-cupo-1" }), true);
    assert.equal(await guardarReposicion(articulo, { ...llegada, cantidad: 2_000_000_000, fecha: plan.fecha, idempotencyKey: "qa-cupo-2" }), false);
    assert.equal((await leer()).stock, 2_000_000_007);
    assert.equal((await leer()).restockDate, llegada.fecha);
    assert.equal((await movimientos()).length, 3, "ningún movimiento por cantidad rechazada");
  } finally {
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgs));
    await db.delete(schema.user).where(eq(schema.user.id, actorUserId));
  }
}

// ─────────────────────────────────────────────────────────────────────────
// entrega (087)
// ─────────────────────────────────────────────────────────────────────────
async function suiteEntrega() {
  const org1 = newId("organization");
  const org2 = newId("organization");
  const actor = `u_${newId("member")}`;
  const c1 = newId("contact");
  const c1b = newId("contact");
  const c2 = newId("contact");
  const item = newId("inventoryItem");
  /** El alta devuelve `{ direccion, creada }`; aquí interesa la dirección. */
  const crear = async (...a) => (await direcciones.crearDireccion(...a))?.direccion ?? null;

  try {
    await db.insert(schema.organization).values([
      { id: org1, name: "Entrega 087", slug: `${org1}-qa` },
      { id: org2, name: "Entrega 087 otra", slug: `${org2}-qa` },
    ]);
    await db.insert(schema.user).values({ id: actor, name: "QA", email: `${org1}@entrega.invalid` });
    await db.insert(schema.contact).values([
      { id: c1, organizationId: org1, waIdentity: `${org1}-1`, name: "Cliente 1" },
      { id: c1b, organizationId: org1, waIdentity: `${org1}-1b`, name: "Cliente 1b" },
      { id: c2, organizationId: org2, waIdentity: `${org2}-2`, name: "Cliente 2" },
    ]);
    await db.insert(schema.inventoryItem).values({
      id: item, organizationId: org1, sku: "ENT1", name: "ENT1", unit: "pieza", priceMinor: 1000, taxRateBps: 1600, stock: 50, minimumStock: 0,
    });
    const lineas = [{ inventoryItemId: item, quantity: 1 }];

    // La primera dirección es principal; una segunda no lo es; marcar la segunda libera la primera.
    const a1 = await crear(org1, c1, { street: "Av. 9 de Octubre 123", label: "Casa", sector: "Centro", city: "Guayaquil", reference: "Portón azul" });
    assert.equal(a1.isPrimary, true);
    const a2 = await crear(org1, c1, { street: "Calle 10 y la 5ta", label: "Oficina" });
    assert.equal(a2.isPrimary, false);
    const a3 = await crear(org1, c1, { street: "Km 4 vía a la costa", isPrimary: true });
    assert.equal(a3.isPrimary, true);
    let lista = await direcciones.listarDirecciones(org1, c1);
    assert.equal(lista.filter((d) => d.isPrimary).length, 1);
    assert.equal(lista[0].id, a3.id, "la principal sale primero");
    const marcada = await direcciones.editarDireccion(org1, c1, a1.id, { isPrimary: true });
    assert.equal(marcada.isPrimary, true);
    lista = await direcciones.listarDirecciones(org1, c1);
    assert.deepEqual(lista.filter((d) => d.isPrimary).map((d) => d.id), [a1.id]);
    // Marcas simultáneas: sigue habiendo una sola principal (el contacto se bloquea).
    await Promise.allSettled([
      direcciones.editarDireccion(org1, c1, a2.id, { isPrimary: true }),
      direcciones.editarDireccion(org1, c1, a3.id, { isPrimary: true }),
      crear(org1, c1, { street: "Otra 1", isPrimary: true }),
    ]);
    lista = await direcciones.listarDirecciones(org1, c1);
    assert.equal(lista.filter((d) => d.isPrimary).length, 1, "una sola principal tras marcas simultáneas");
    await direcciones.editarDireccion(org1, c1, a1.id, { isPrimary: true }); // vuelve a ser la principal

    // Aislamiento: otra organización, u otro contacto, no ven ni tocan estas direcciones.
    assert.equal(await direcciones.listarDirecciones(org2, c1), null);
    assert.equal(await crear(org2, c1, { street: "Intrusa 1" }), null);
    assert.equal(await direcciones.editarDireccion(org2, c1, a1.id, { street: "Hackeada" }), null);
    assert.equal(await direcciones.eliminarDireccion(org2, c1, a1.id), false);
    assert.equal(await direcciones.editarDireccion(org1, c1b, a1.id, { street: "Hackeada" }), null, "otro contacto de la misma organización");
    assert.equal(await direcciones.eliminarDireccion(org1, c1b, a1.id), false);
    assert.deepEqual(await direcciones.listarDirecciones(org2, c2), []);
    assert.equal((await direcciones.listarDirecciones(org1, c1)).find((d) => d.id === a1.id).street, "Av. 9 de Octubre 123");

    // Pedido con dirección guardada: copia el texto en orden fijo y guarda el id solo como origen.
    const creado = await servicio.createDraftOrder({
      organizationId: org1, contactId: c1, currency: "USD", lines: lineas,
      deliveryType: "domicilio", deliveryAddressId: a1.id, deliveryDate: "2026-12-24",
    });
    const leer = async (id) => (await db.select().from(schema.customerOrder).where(eq(schema.customerOrder.id, id)))[0];
    let ped = await leer(creado.id);
    assert.equal(ped.deliveryAddress, "Av. 9 de Octubre 123\nCentro\nGuayaquil\nPortón azul");
    assert.equal(ped.deliveryAddressId, a1.id);
    assert.equal(ped.deliveryDate, "2026-12-24");

    // Editar o borrar la dirección guardada NO cambia el pedido.
    await direcciones.editarDireccion(org1, c1, a1.id, { street: "Calle Nueva 9", sector: null });
    assert.equal((await leer(creado.id)).deliveryAddress, "Av. 9 de Octubre 123\nCentro\nGuayaquil\nPortón azul");
    assert.equal(await direcciones.eliminarDireccion(org1, c1, a1.id), true);
    ped = await leer(creado.id);
    assert.equal(ped.deliveryAddress, "Av. 9 de Octubre 123\nCentro\nGuayaquil\nPortón azul");
    assert.equal(ped.deliveryAddressId, null, "el vínculo se suelta (set null)");
    lista = await direcciones.listarDirecciones(org1, c1);
    assert.equal(lista.filter((d) => d.isPrimary).length, 0, "no se promueve otra sola");

    // Una dirección de otro contacto u organización no sirve para el pedido.
    const ajena = await crear(org2, c2, { street: "Ajena 1" });
    const otraDeLaOrg = await crear(org1, c1b, { street: "De otro 1" });
    for (const addressId of [ajena.id, otraDeLaOrg.id, "cad_inexistente"]) {
      await assert.rejects(() => servicio.createDraftOrder({
        organizationId: org1, contactId: c1, currency: "USD", lines: lineas, deliveryType: "domicilio", deliveryAddressId: addressId,
      }), (e) => e?.code === "invalid_address");
    }
    const r = await servicio.editOrder({ organizationId: org1, orderId: creado.id, actorUserId: actor, patch: { deliveryAddressId: ajena.id } });
    assert.deepEqual(r, { ok: false, reason: "invalid_address" });

    // Editar: elegir otra guardada copia su texto; fecha con evento; texto a mano suelta el vínculo.
    const b1 = await crear(org1, c1, { street: "Calle B 2", city: "Quito" });
    let e = await servicio.editOrder({ organizationId: org1, orderId: creado.id, actorUserId: actor, patch: { deliveryAddressId: b1.id } });
    assert.equal(e.ok && e.changed, true);
    ped = await leer(creado.id);
    assert.equal(ped.deliveryAddress, "Calle B 2\nQuito");
    assert.equal(ped.deliveryAddressId, b1.id);
    e = await servicio.editOrder({ organizationId: org1, orderId: creado.id, actorUserId: actor, patch: { deliveryDate: "2026-12-25" } });
    assert.equal(e.ok && e.changed, true);
    ped = await leer(creado.id);
    assert.equal(ped.deliveryDate, "2026-12-25");
    assert.equal(ped.deliveryAddressId, b1.id, "cambiar la fecha no suelta la dirección");
    const eventos = await db.select().from(schema.orderChangeEvent).where(eq(schema.orderChangeEvent.orderId, creado.id));
    assert.ok(eventos.some((x) => x.kind === "fecha"), "la fecha deja su evento");
    e = await servicio.editOrder({ organizationId: org1, orderId: creado.id, actorUserId: actor, patch: { deliveryDate: "2026-12-25" } });
    assert.equal(e.ok && e.changed, false, "misma fecha: sin cambio");
    e = await servicio.editOrder({ organizationId: org1, orderId: creado.id, actorUserId: actor, patch: { deliveryAddress: "Escrita a mano 7" } });
    ped = await leer(creado.id);
    assert.equal(ped.deliveryAddress, "Escrita a mano 7");
    assert.equal(ped.deliveryAddressId, null);
    e = await servicio.editOrder({ organizationId: org1, orderId: creado.id, actorUserId: actor, patch: { deliveryDate: null } });
    assert.equal((await leer(creado.id)).deliveryDate, null);

    // Retiro: sin dirección ni vínculo, pero conserva la fecha (de retiro).
    const retiro = await servicio.createDraftOrder({
      organizationId: org1, contactId: c1, currency: "USD", lines: lineas,
      deliveryType: "retiro", deliveryAddressId: b1.id, deliveryDate: "2026-12-30",
    });
    ped = await leer(retiro.id);
    assert.equal(ped.deliveryAddress, null);
    assert.equal(ped.deliveryAddressId, null);
    assert.equal(ped.deliveryDate, "2026-12-30");

    // Domicilio sin dirección sigue rechazado.
    await assert.rejects(() => servicio.createDraftOrder({
      organizationId: org1, contactId: c1, currency: "USD", lines: lineas, deliveryType: "domicilio",
    }), (x) => x?.code === "address_required");

    // Fecha inválida: la frontera (Zod) la rechaza antes del servicio; la columna `date` también.
    await assert.rejects(() => pg`UPDATE customer_order SET delivery_date = '2026-02-30' WHERE id = ${creado.id}`);


    // Alta idempotente (reintento): mismos datos normalizados → la misma fila, no otra.
    const c4 = newId("contact");
    await db.insert(schema.contact).values({ id: c4, organizationId: org1, waIdentity: `${org1}-4`, name: "Cliente 4" });
    const primera = await direcciones.crearDireccion(org1, c4, { label: "Casa", street: "Av. Idempotente 1", city: "Quito", sector: "Norte", reference: "Esquina" });
    const repetida = await direcciones.crearDireccion(org1, c4, { label: "Otro alias", street: "  av.  IDEMPOTENTE 1 ", city: "quito", sector: "NORTE", reference: "esquina" });
    assert.equal(primera.creada, true);
    assert.equal(repetida.creada, false);
    assert.equal(repetida.direccion.id, primera.direccion.id);
    assert.equal(repetida.direccion.label, "Casa", "la existente no cambia");
    assert.equal((await direcciones.listarDirecciones(org1, c4)).length, 1);
    // …y en paralelo: cinco altas idénticas simultáneas terminan en UNA fila.
    const c5 = newId("contact");
    await db.insert(schema.contact).values({ id: c5, organizationId: org1, waIdentity: `${org1}-5`, name: "Cliente 5" });
    const rondas = await Promise.all(Array.from({ length: 5 }, () => direcciones.crearDireccion(org1, c5, { street: "Av. Paralela 9", city: "Cuenca" })));
    assert.equal(rondas.filter((r) => r.creada).length, 1, "solo una alta crea");
    assert.equal(new Set(rondas.map((r) => r.direccion.id)).size, 1);
    assert.equal((await direcciones.listarDirecciones(org1, c5)).length, 1);
    // Carrera de la principal: dos altas DISTINTAS y simultáneas sobre un contacto sin direcciones.
    const c6 = newId("contact");
    await db.insert(schema.contact).values({ id: c6, organizationId: org1, waIdentity: `${org1}-6`, name: "Cliente 6" });
    const dos = await Promise.all([
      direcciones.crearDireccion(org1, c6, { street: "Carrera A 1" }),
      direcciones.crearDireccion(org1, c6, { street: "Carrera B 2" }),
    ]); // Promise.all: si cualquiera lanza (p. ej. violación del índice único), la prueba falla
    assert.ok(dos.every((r) => r.creada));
    const tras = await direcciones.listarDirecciones(org1, c6);
    assert.equal(tras.length, 2);
    assert.equal(tras.filter((d) => d.isPrimary).length, 1, "exactamente una principal");

    // Dirección borrada entre la lectura y la escritura: error tipado `invalid_address`, nunca un 500.
    const frag = await crear(org1, c1, { street: "Efímera 1" });
    await direcciones.eliminarDireccion(org1, c1, frag.id);
    await assert.rejects(() => servicio.createDraftOrder({
      organizationId: org1, contactId: c1, currency: "USD", lines: lineas, deliveryType: "domicilio", deliveryAddressId: frag.id,
    }), (x) => x?.code === "invalid_address"); // borrada antes
    const frag2 = await crear(org1, c1, { street: "Efímera 2" });
    let creando;
    await pg.begin(async (tx) => {
      await tx`DELETE FROM contact_address WHERE id = ${frag2.id}`; // el borrado va a medias…
      creando = servicio.createDraftOrder({
        organizationId: org1, contactId: c1, currency: "USD", lines: lineas, deliveryType: "domicilio", deliveryAddressId: frag2.id,
      }).then(() => "ok", (x) => x?.code ?? `error:${x?.message}`);
      await new Promise((r) => setTimeout(r, 400)); // …mientras el pedido intenta leerla (espera el cierre del borrado)
    });
    const retenida = creando;
    assert.equal(await retenida, "invalid_address", "borrada durante la escritura");
    const e2 = await servicio.editOrder({ organizationId: org1, orderId: creado.id, actorUserId: actor, patch: { deliveryAddressId: frag2.id } });
    assert.deepEqual(e2, { ok: false, reason: "invalid_address" });
    // Mezcla: pedidos y borrados simultáneos; cada resultado es éxito o `invalid_address`, jamás otro error.
    const objetivos = await Promise.all(Array.from({ length: 8 }, (_, n) => crear(org1, c1, { street: `Carrera ${n} del borrado` })));
    const resultados = await Promise.all(objetivos.flatMap((d) => [
      servicio.createDraftOrder({ organizationId: org1, contactId: c1, currency: "USD", lines: lineas, deliveryType: "domicilio", deliveryAddressId: d.id })
        .then(() => "ok", (x) => x?.code ?? `error:${x?.message}`),
      direcciones.eliminarDireccion(org1, c1, d.id).then(() => "borrada"),
    ]));
    assert.ok(resultados.every((r) => ["ok", "borrada", "invalid_address"].includes(r)), `resultados inesperados: ${resultados}`);

    // Borrar el contacto se lleva sus direcciones por la cascada (con otro contacto sin pedidos).
    await crear(org1, c1b, { street: "Cascada 1" });
    await db.delete(schema.contact).where(eq(schema.contact.id, c1b));
    assert.equal((await db.select().from(schema.contactAddress).where(eq(schema.contactAddress.contactId, c1b))).length, 0);
    // Origen del contacto: el prellenado solo escribe donde falta y nunca pisa uno fijado a mano.
    const { prellenarOrigen } = await import("@/server/contacts-origin");
    const origenDe = async (id) => (await db.select().from(schema.contact).where(eq(schema.contact.id, id)))[0].origin;
    await prellenarOrigen(org1, c1, "tiktok");
    assert.equal(await origenDe(c1), "tiktok");
    await prellenarOrigen(org1, c1, "whatsapp");
    assert.equal(await origenDe(c1), "tiktok", "no pisa un origen ya fijado");
    await prellenarOrigen(org2, c1, "facebook"); // otra organización: no toca nada
    assert.equal(await origenDe(c1), "tiktok");
    console.log("  entrega: ok");
  } finally {
    await db.delete(schema.customerOrder).where(inArray(schema.customerOrder.organizationId, [org1, org2])).catch(() => {});
    await db.delete(schema.organization).where(inArray(schema.organization.id, [org1, org2])).catch(() => {});
    await db.delete(schema.user).where(eq(schema.user.id, actor)).catch(() => {});
  }
}


// ─────────────────────────────────────────────────────────────────────────
// runner
// ─────────────────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────
// contactos-directorio (091)
// ─────────────────────────────────────────────────────────────────────────
async function suiteContactosDirectorio() {
  const { listarDirectorio } = await import("@/server/contactos-directorio");
  const org1 = newId("organization");
  const org2 = newId("organization");
  const orgs = [org1, org2];
  const cCon = newId("contact");
  const cSinTel = newId("contact");
  const cSinDir = newId("contact");
  const cOtroOrg = newId("contact");

  try {
    await db.insert(schema.organization).values([
      { id: org1, name: "Directorio QA", slug: `${org1}-qa` },
      { id: org2, name: "Directorio QA otra", slug: `${org2}-qa` },
    ]);
    await db.insert(schema.contact).values([
      { id: cCon, organizationId: org1, waIdentity: `52${Date.now()}1`, name: "Con todo", phone: `52${Date.now()}1`, origin: "instagram" },
      { id: cSinTel, organizationId: org1, waIdentity: `ig:${org1}-a`, name: "Sin teléfono" },
      { id: cSinDir, organizationId: org1, waIdentity: `52${Date.now()}3`, name: "Sin dirección", phone: `52${Date.now()}3` },
      { id: cOtroOrg, organizationId: org2, waIdentity: `52${Date.now()}4`, name: "Otra org", phone: `52${Date.now()}4` },
    ]);

    // Direcciones de cCon: una principal (Guayaquil) y una no principal (Quito).
    await db.insert(schema.contactAddress).values([
      { id: newId("contactAddress"), organizationId: org1, contactId: cCon, street: "Av 1", city: "Guayaquil", isPrimary: true },
      { id: newId("contactAddress"), organizationId: org1, contactId: cCon, street: "Av 2", city: "Quito", isPrimary: false },
    ]);

    // Pedidos de cCon para probar pedidos Y saldo: solo Confirmado/Preparando/Entregado cuentan.
    const orden = (contactId, status, totalMinor, org = org1) =>
      db.insert(schema.customerOrder).values({
        id: newId("order"), organizationId: org, contactId, currency: "USD", status, totalMinor,
      }).returning({ id: schema.customerOrder.id });
    const abono = (orderId, amountMinor, org = org1, extra = {}) =>
      db.insert(schema.orderPayment).values({
        id: newId("orderPayment"), organizationId: org, orderId, amountMinor,
        method: "efectivo", paidAt: new Date(), ...extra,
      });

    const oConf = (await orden(cCon, "confirmado", 10000))[0];
    const oEnt = (await orden(cCon, "entregado", 5000))[0];
    const oConfAnulado = (await orden(cCon, "confirmado", 2000))[0];
    const oBor = (await orden(cCon, "borrador", 9000))[0];
    const oCan = (await orden(cCon, "cancelado", 8000))[0];
    const oOtro = (await orden(cOtroOrg, "confirmado", 5000, org2))[0];

    await abono(oConf.id, 3000);                      // parcial → saldo 7000
    await abono(oEnt.id, 5000);                       // total → saldo 0
    await abono(oConfAnulado.id, 2000, org1, { voidedAt: new Date() }); // anulado → saldo 2000
    await abono(oBor.id, 9000);                       // borrador: no cuenta
    await abono(oCan.id, 8000);                       // cancelado: no cuenta
    await abono(oOtro.id, 1000, org2);                // otra organización

    const res = await listarDirectorio(org1, {}, db);
    const porId = new Map(res.contacts.map((c) => [c.id, c]));

    assert.equal(res.contacts.length, 3, "solo los contactos de la organización");
    assert.equal(res.currency, "USD", "la moneda de la organización viaja en la respuesta");
    assert.equal(porId.get(cCon).ciudad, "Guayaquil", "ciudad = la de la dirección principal (no la segunda)");
    assert.equal(porId.get(cCon).pedidos, 3, "borrador y cancelado no cuentan; confirmado y entregado sí");
    assert.equal(porId.get(cCon).origin, "instagram", "el origen viaja en el DTO");
    assert.equal(porId.get(cCon).saldoMinor, 9000, "7000 (parcial) + 0 (pagado) + 2000 (abono anulado): borrador y cancelado no suman");
    assert.equal(porId.get(cSinTel).phone, null);
    assert.ok(porId.has(cSinTel), "un contacto sin teléfono sigue en el directorio");
    assert.equal(porId.get(cSinTel).ciudad, null, "sin dirección principal → ciudad vacía");
    assert.equal(porId.get(cSinTel).pedidos, 0);
    assert.equal(porId.get(cSinTel).saldoMinor, undefined, "sin pedidos no hay saldo (no se inventa un 0)");
    assert.equal(porId.get(cSinDir).ciudad, null);
    assert.equal(porId.get(cSinDir).pedidos, 0);
    assert.equal(porId.get(cSinDir).saldoMinor, undefined);
    assert.ok(!porId.has(cOtroOrg), "aislamiento por organización");

    // Sin N+1: el número de consultas no crece con el número de contactos.
    // La primera llamada calienta la conexión (SET timezone); se mide ya tibia.
    let consultas = 0;
    const pgContador = postgres(dbUrl, { max: 2, connection: { TimeZone: "UTC" }, debug: () => { consultas++; } });
    const dbContador = drizzle(pgContador, { schema });
    await listarDirectorio(org1, {}, dbContador);
    consultas = 0;
    await listarDirectorio(org1, {}, dbContador);
    const primera = consultas;
    assert.ok(primera > 0, "el contador captura las consultas");
    consultas = 0;
    const extra = Array.from({ length: 5 }, (_, i) => ({
      id: newId("contact"), organizationId: org1, waIdentity: `52${Date.now()}${i}`, name: `Extra ${i}`,
    }));
    await db.insert(schema.contact).values(extra);
    await listarDirectorio(org1, {}, dbContador);
    assert.equal(consultas, primera, `mismo número de consultas con más contactos (${primera}, sin N+1)`);
    await pgContador.end();
    console.log("  contactos-directorio: ok");
  } finally {
    await db.delete(schema.customerOrder).where(inArray(schema.customerOrder.organizationId, orgs)).catch(() => {});
    await db.delete(schema.contactAddress).where(inArray(schema.contactAddress.organizationId, orgs)).catch(() => {});
    await db.delete(schema.contact).where(inArray(schema.contact.organizationId, orgs)).catch(() => {});
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgs)).catch(() => {});
  }
}


function suiteVitest(filtro, etiqueta) {
  const resultado = spawnSync(process.execPath, [
    "node_modules/vitest/vitest.mjs", "run", "--config", "tests/postgres/vitest.config.ts", ...filtro,
  ], {
    env: { ...process.env, ORDERS_TEST_DATABASE_URL: dbUrl, PEDIDOS: "on" },
    stdio: "inherit",
  });
  if (resultado.error) throw resultado.error;
  assert.equal(resultado.status, 0, `Vitest de ${etiqueta}: salida ${resultado.status}, señal ${resultado.signal}`);
}

const ejecutar = {
  orders: suiteOrders, movimientos: suiteMovimientos, import: suiteImport, categorias: suiteCategorias,
  imagenes: suiteImagenes, apariencia: suiteApariencia, renombrar: suiteRenombrar, esquema: suiteEsquema,
  reposicion: suiteReposicion, entrega: suiteEntrega, "contactos-directorio": suiteContactosDirectorio,
  panel: () => suiteVitest([
    "--exclude", "tests/postgres/cobro.test.ts", "--exclude", "tests/postgres/envios.test.ts",
    "--exclude", "tests/postgres/promociones.test.ts", "--exclude", "tests/postgres/seguimiento-cobro.test.ts",
    "--exclude", "tests/postgres/bandeja-cursor.test.ts",
    "--exclude", "tests/postgres/webhooks.test.ts",
    "--exclude", "tests/postgres/ingesta-reintento.test.ts",
  ], "panel"),
  cobro: () => suiteVitest(["tests/postgres/cobro.test.ts"], "cobro"),
  envios: () => suiteVitest(["tests/postgres/envios.test.ts"], "envios"),
  promociones: () => suiteVitest(["tests/postgres/promociones.test.ts"], "promociones"),
  seguimiento: () => suiteVitest(["tests/postgres/seguimiento-cobro.test.ts"], "seguimiento"),
  bandeja: () => suiteVitest(["tests/postgres/bandeja-cursor.test.ts"], "bandeja"),
  costos: () => suiteVitest(["tests/postgres/costos.test.ts"], "costos"),
  webhooks: () => suiteVitest(["tests/postgres/webhooks.test.ts"], "webhooks"),
  ingesta: () => suiteVitest(["tests/postgres/ingesta-reintento.test.ts"], "ingesta"),
  "contactos-paginas": () => suiteVitest(["tests/postgres/contactos-paginas.test.ts"], "contactos-paginas"),
  "pipeline-partes": () => suiteVitest(["tests/postgres/pipeline-partes.test.ts"], "pipeline-partes"),
};
const elegidas = suite === "all" ? Object.keys(ejecutar) : [suite];

let fallas = 0;
for (const nombre of elegidas) {
  try {
    await ejecutar[nombre]();
    console.log(`✓ ${nombre}`);
  } catch (error) {
    fallas++;
    console.error(`✗ ${nombre}`);
    console.error(error);
  }
}

await pg.end();
if (mediaTemporal) rmSync(mediaTemporal, { recursive: true, force: true });
// `getDb()` (el pool del servicio) mantiene el proceso vivo: salida explícita.
process.exit(fallas > 0 ? 1 : 0);
