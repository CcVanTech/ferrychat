/**
 * C08 contra PostgreSQL desechable con las migraciones vigentes.
 * pnpm run-ts scripts/test-cobro-entrega-postgres.ts postgres://…/cobro_entrega_test
 */
import assert from "node:assert/strict";
import { getDb, getSql, schema } from "@/lib/db";
import { newId, newOrderId } from "@/lib/db/ids";
import { anularAbono, registrarAbono } from "@/server/orders/pagos";
import { fotoInternaDeSaldoParaEtiqueta, revalidarSaldoParaEtiqueta } from "@/server/orders/saldo-etiqueta";

const conexion = new URL(process.argv[2] ?? "");
assert.equal(conexion.protocol, "postgres:");
assert.equal(conexion.hostname, "127.0.0.1");
assert.equal(conexion.pathname, "/cobro_entrega_test");
assert.equal(conexion.search, "");
assert.ok(Number(conexion.port) >= 1024 && !["3100", "5432"].includes(conexion.port), "Usa un puerto efímero.");
process.env.DATABASE_URL = conexion.href;
process.env.APP_BASE_URL = "http://localhost:3195";
process.env.BETTER_AUTH_SECRET = "cobro-entrega-aislado-pruebas";
process.env.ENCRYPTION_KEY = Buffer.alloc(32).toString("base64");
process.env.META_WEBHOOK_VERIFY_TOKEN = "cobro-entrega-prueba";

const db = getDb();
const organizationId = newId("organization");
const organizationAjena = newId("organization");
const contactId = newId("contact");
const orderId = newOrderId();
const actorUserId = `u_${organizationId}`;
const destino = { organizationId, orderId };
const tx = { isolationLevel: "read committed" } as const;

try {
  await db.insert(schema.organization).values([
    { id: organizationId, name: "Cobro aislado", slug: organizationId, createdAt: new Date() },
    { id: organizationAjena, name: "Organización ajena", slug: organizationAjena, createdAt: new Date() },
  ]);
  await db.insert(schema.user).values({ id: actorUserId, name: "Operador de prueba", email: `${actorUserId}@example.invalid` });
  await db.insert(schema.contact).values({ id: contactId, organizationId, name: "Destino de prueba", waIdentity: "10000000000" });
  await db.insert(schema.customerOrder).values({
    id: orderId, organizationId, contactId, status: "confirmado", currency: "USD",
    deliveryType: "domicilio", subtotalMinor: 10000, totalMinor: 10000,
  });

  const primera = await db.transaction((t) => fotoInternaDeSaldoParaEtiqueta(t, destino), tx);
  assert.ok(primera);
  assert.equal(primera.saldoMinor, 10000);

  const abono = await registrarAbono({ ...destino, amountMinor: 4000, method: "efectivo", actorUserId });
  assert.ok(abono.ok, JSON.stringify(abono));
  assert.equal(await db.transaction((t) => revalidarSaldoParaEtiqueta(t, destino, primera), tx), "vista_previa_desactualizada");

  const nueva = await db.transaction((t) => fotoInternaDeSaldoParaEtiqueta(t, destino), tx);
  assert.ok(nueva);
  assert.equal(nueva.saldoMinor, 6000);
  assert.equal(await db.transaction((t) => revalidarSaldoParaEtiqueta(t, destino, nueva), tx), "vigente");
  assert.equal(await db.transaction((t) => fotoInternaDeSaldoParaEtiqueta(t, { ...destino, organizationId: organizationAjena }), tx), null);

  const anulacion = await anularAbono({ ...destino, paymentId: abono.payment.id, actorUserId, reason: "Prueba aislada", role: "owner" });
  assert.ok(anulacion.ok, JSON.stringify(anulacion));
  assert.equal(await db.transaction((t) => revalidarSaldoParaEtiqueta(t, destino, nueva), tx), "vista_previa_desactualizada");
  console.log("C08: 100 → abono de 40 → previa inválida → 60; aislamiento y anulación verificados.");
} finally {
  await getSql().end();
}
