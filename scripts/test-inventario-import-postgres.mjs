import assert from "node:assert/strict";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, inArray } from "drizzle-orm";
import * as schema from "../src/lib/db/schema.ts";
import { newId } from "../src/lib/db/ids.ts";

// Integración de la importación CSV de inventario contra un Postgres aislado
// (con las migraciones aplicadas). Ver `test:inventario-import:postgres`.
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
const svc = await import("../.tmp-inventario-csv.mjs");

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
  const csv = [
    "sku,nombre,precio,existencia",
    "EXI-1,Existente renombrado,20.00,99",
    "NUE-1,Nuevo uno,5.50,12",
    "nue-1,Duplicado,1,1",
    "ERR-1,Roto,abc,1",
  ].join("\n");

  // Vista previa: no escribe nada.
  const vista = await svc.previsualizarImportacion(org1, csv);
  assert.ok(vista.ok);
  assert.deepEqual(vista.resumen, { nuevas: 1, actualizan: 1, omitidas: 0, invalidas: 2, filas: 4 });
  assert.equal((await catalogo(org1)).length, 1);
  assert.equal((await db.select().from(schema.inventoryImportBackup)).filter((b) => b.organizationId === org1).length, 0);

  // Sin actualizarExistentes: crea la nueva y omite la existente.
  const sin = await svc.aplicarImportacion({ organizationId: org1, actorUserId: actorId, csv, actualizarExistentes: false });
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
  const con = await svc.aplicarImportacion({ organizationId: org1, actorUserId: actorId, csv, actualizarExistentes: true });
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
  const csvRespaldo = await svc.respaldoComoCsv(org1, con.backupId);
  assert.match(csvRespaldo, /EXI-1,Existente,pieza,10\.00/);
  assert.equal(await svc.respaldoComoCsv(org2, con.backupId), null);

  // Aislamiento: la otra organización no cambió, y su SKU igual no se tocó.
  const otra = await catalogo(org2);
  assert.equal(otra.length, 1);
  assert.deepEqual([otra[0].name, otra[0].priceMinor, otra[0].stock], ["De otra org", 777, 9]);
  const exportOtra = await svc.exportarCatalogoCsv(org2);
  assert.ok(exportOtra.includes("De otra org") && !exportOtra.includes("NUE-1"));

  // Atomicidad: un error inesperado a mitad de escritura no deja nada (ni respaldo).
  const antes = (await db.select().from(schema.inventoryImportBackup)).length;
  await db.execute(await import("drizzle-orm").then(({ sql: s }) => s`ALTER TABLE inventory_item ADD CONSTRAINT qa_no_boom CHECK (sku <> 'BOOM-2')`));
  try {
    const falla = svc.aplicarImportacion({
      organizationId: org1, actorUserId: actorId, actualizarExistentes: true,
      csv: "sku,nombre,precio\nOK-1,Bien,1\nBOOM-2,Mal,1\n",
    });
    await assert.rejects(falla);
  } finally {
    await db.execute(await import("drizzle-orm").then(({ sql: s }) => s`ALTER TABLE inventory_item DROP CONSTRAINT qa_no_boom`));
  }
  assert.ok(!(await catalogo(org1)).some((i) => i.sku === "OK-1"), "nada a medias");
  assert.equal((await db.select().from(schema.inventoryImportBackup)).length, antes, "sin respaldo huérfano");

  // Sin nada válido: no escribe ni respalda.
  const nada = await svc.aplicarImportacion({ organizationId: org1, actorUserId: actorId, csv: "sku,nombre,precio\nX,Y,zzz\n", actualizarExistentes: true });
  assert.ok(nada.ok && nada.backupId === null);

  // Exportar movimientos respeta tipo e itemId y la organización.
  await db.insert(schema.inventoryMovement).values([
    { id: newId("inventoryMovement"), organizationId: org1, inventoryItemId: "sku_imp_a", kind: "ajuste", quantityDelta: -2, stockAfter: 3, reason: "Merma", idempotencyKey: `${org1}-1`, actorUserId: actorId },
    { id: newId("inventoryMovement"), organizationId: org1, inventoryItemId: "sku_imp_a", kind: "cancelacion", quantityDelta: 1, stockAfter: 4, reason: "Pedido", idempotencyKey: `${org1}-2` },
    { id: newId("inventoryMovement"), organizationId: org2, inventoryItemId: "sku_imp_o", kind: "ajuste", quantityDelta: 4, stockAfter: 13, reason: "Otra", idempotencyKey: `${org2}-1` },
  ]);
  const todos = await svc.exportarMovimientosCsv({ organizationId: org1 });
  assert.equal(todos.csv.trim().split("\r\n").length, 3);
  assert.ok(!todos.csv.includes("Otra"));
  const soloAjuste = await svc.exportarMovimientosCsv({ organizationId: org1, kind: "ajuste" });
  assert.equal(soloAjuste.csv.trim().split("\r\n").length, 2);
  assert.match(soloAjuste.csv, /EXI-1,ajuste,-2,3,Merma,QA/);
  const porItem = await svc.exportarMovimientosCsv({ organizationId: org1, itemId: "sku_imp_o" });
  assert.equal(porItem.csv.trim().split("\r\n").length, 1, "un artículo de otra organización no exporta nada");
  console.log("inventario-import-postgres: OK");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  const orgs = [org1, org2];
  await db.delete(schema.inventoryMovement).where(inArray(schema.inventoryMovement.organizationId, orgs)).catch(() => {});
  await db.delete(schema.inventoryImportBackup).where(inArray(schema.inventoryImportBackup.organizationId, orgs)).catch(() => {});
  await db.delete(schema.inventoryItem).where(inArray(schema.inventoryItem.organizationId, orgs)).catch(() => {});
  await db.delete(schema.organization).where(inArray(schema.organization.id, orgs)).catch(() => {});
  await db.delete(schema.user).where(eq(schema.user.id, actorId)).catch(() => {});
  await sql.end();
  process.exit(process.exitCode ?? 0);
}
