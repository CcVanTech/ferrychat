import assert from "node:assert/strict";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "../src/lib/db/schema.ts";
import { newId } from "../src/lib/db/ids.ts";

/** 080 — Paginación numerada (offset) de los movimientos contra Postgres aislado. */
const url = process.env.ORDERS_TEST_DATABASE_URL;
if (!url) throw new Error("Falta ORDERS_TEST_DATABASE_URL (base Postgres aislada)");
process.env.DATABASE_URL = url;
process.env.APP_BASE_URL ??= "http://localhost:3000";
process.env.BETTER_AUTH_SECRET ??= "orders-test-secret-123456789";
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.META_WEBHOOK_VERIFY_TOKEN ??= "orders-test";
process.env.META_GRAPH_API_VERSION ??= "v25.0";

const sql = postgres(url, { max: 2, connection: { TimeZone: "UTC" } });
const db = drizzle(sql, { schema });
const { listarMovimientos } = await import("../.tmp-movimientos.mjs");

const org1 = newId("organization");
const org2 = newId("organization");
const itemA = newId("inventoryItem");
const itemB = newId("inventoryItem");
const itemC = newId("inventoryItem");

try {
  await db.insert(schema.organization).values([
    { id: org1, name: "Mov", slug: `${org1}-qa` }, { id: org2, name: "Mov2", slug: `${org2}-qa` },
  ]);
  const base = { unit: "pieza", priceMinor: 100, taxRateBps: null, stock: 1000, minimumStock: 0 };
  await db.insert(schema.inventoryItem).values([
    { id: itemA, organizationId: org1, sku: "A", name: "A", ...base },
    { id: itemB, organizationId: org1, sku: "B", name: "B", ...base },
    { id: itemC, organizationId: org2, sku: "C", name: "C", ...base },
  ]);
  // 45 movimientos de org1 con marcas repetidas (empates) y microsegundos; 5 de org2.
  const t0 = Date.parse("2026-12-01T10:00:00Z");
  const filas = [];
  for (let i = 0; i < 45; i++) {
    filas.push({
      id: newId("inventoryMovement"), organizationId: org1,
      inventoryItemId: i % 3 === 0 ? itemB : itemA,
      kind: i % 5 === 0 ? "confirmacion" : "ajuste", quantityDelta: i % 2 ? 1 : -1,
      stockAfter: 500, reason: `m${i}`, idempotencyKey: `k${i}`,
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
  console.log("movimientos-postgres: OK");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await db.delete(schema.inventoryMovement).where(
    (await import("drizzle-orm")).inArray(schema.inventoryMovement.organizationId, [org1, org2])
  ).catch(() => {});
  await db.delete(schema.inventoryItem).where(
    (await import("drizzle-orm")).inArray(schema.inventoryItem.organizationId, [org1, org2])
  ).catch(() => {});
  await db.delete(schema.organization).where(
    (await import("drizzle-orm")).inArray(schema.organization.id, [org1, org2])
  ).catch(() => {});
  await sql.end();
  // `getDb()` (el pool del servicio) mantiene el proceso vivo: salida explícita.
  process.exit(process.exitCode ?? 0); // 1 si una aserción falló
}
