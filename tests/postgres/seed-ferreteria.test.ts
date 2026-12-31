import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { newId } from "@/lib/db/ids";
import { schema } from "@/lib/db";
import { verificadorCedulaCorrecto } from "@/lib/datos-contacto";
import { DEMOS, seedDemo } from "@/server/seed/demo";
import { usarPostgresDePedidos } from "./fixture-pedidos";

const { db, organizacion, usuario } = usarPostgresDePedidos();
const demo = DEMOS.ferreteria;

async function negocio() {
  const id = await organizacion();
  await db().insert(schema.pipelineStage).values({
    id: newId("stage"), organizationId: id, name: "Nuevo", position: 0,
  });
  await db().insert(schema.member).values({
    id: newId("member"), organizationId: id, userId: await usuario(), role: "owner",
  });
  return id;
}

async function foto(organizationId: string) {
  const [
    pedidos, articulos, renglones, movimientos, eventos, contactos, conversaciones,
  ] = await Promise.all([
    db().select().from(schema.customerOrder).where(eq(schema.customerOrder.organizationId, organizationId)),
    db().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.organizationId, organizationId)),
    db().select().from(schema.customerOrderLine).where(eq(schema.customerOrderLine.organizationId, organizationId)),
    db().select().from(schema.inventoryMovement).where(eq(schema.inventoryMovement.organizationId, organizationId)),
    db().select().from(schema.orderStatusEvent).where(eq(schema.orderStatusEvent.organizationId, organizationId)),
    db().select().from(schema.contact).where(eq(schema.contact.organizationId, organizationId)),
    db().select().from(schema.conversation).where(eq(schema.conversation.organizationId, organizationId)),
  ]);

  expect(pedidos).toHaveLength(7);
  expect(articulos).toHaveLength(11);
  expect(movimientos).toHaveLength(30);
  expect(renglones.length).toBeGreaterThan(0);
  expect(eventos.length).toBeGreaterThan(0);
  const porId = new Map(pedidos.map((p) => [p.id, p]));
  const sku = new Map(articulos.map((a) => [a.id, a.sku]));
  const telefono = new Map(contactos.map((c) => [c.id, c.phone]));
  const hilo = new Map(conversaciones.map((c) => [c.id, c.contactId]));
  for (const p of pedidos) {
    expect(telefono.get(p.contactId)).toBeTruthy();
    expect(hilo.get(p.conversationId ?? "")).toBe(p.contactId);
  }
  for (const r of renglones) {
    expect(porId.has(r.orderId)).toBe(true);
    expect(sku.get(r.inventoryItemId)).toBe(r.sku);
  }
  for (const e of eventos) expect(porId.has(e.orderId)).toBe(true);
  for (const m of movimientos) {
    expect(sku.has(m.inventoryItemId)).toBe(true);
    if (m.orderId) expect(porId.has(m.orderId)).toBe(true);
  }

  return {
    pedidos: pedidos.map((p) => JSON.stringify([
      telefono.get(p.contactId), p.status, p.subtotalMinor, p.taxMinor, p.totalMinor,
      renglones.filter((r) => r.orderId === p.id).map((r) => `${r.sku}:${r.quantity}`).sort(),
    ])).sort(),
    existencias: articulos.map((a) => `${a.sku}:${a.stock}`).sort(),
    movimientos: movimientos.map((m) =>
      `${sku.get(m.inventoryItemId)}:${m.kind}:${m.quantityDelta}:${m.stockAfter}`).sort(),
    eventos: eventos.map((e) => `${e.fromStatus}:${e.toStatus}`).sort(),
  };
}

it("carga dos veces Ferretería sin reset: mismos pedidos, movimientos, stock y referencias válidas", async () => {
  const id = await negocio();
  const primera = await seedDemo(db(), id, demo);
  expect(primera).toMatchObject({ cliente: "ferreteria", pedidos: 7, articulos: 11 });
  const antes = await foto(id);
  expect(await seedDemo(db(), id, demo)).toEqual(primera);
  expect(await foto(id)).toEqual(antes);
});

it("el seed conserva un contacto de otra organización con el mismo teléfono de la demo", async () => {
  const id = await negocio();
  const otra = await organizacion();
  const phone = demo.contactos[0]?.phone;
  assert.ok(phone);
  const contacto = newId("contact");
  await db().insert(schema.contact).values({
    id: contacto, organizationId: otra, phone, waIdentity: phone, name: "Contacto de otro negocio",
  });
  await seedDemo(db(), id, demo);
  const filas = await db().select().from(schema.contact).where(eq(schema.contact.id, contacto));
  expect(filas).toMatchObject([{ id: contacto, organizationId: otra, phone }]);
});

it("133 — ferretería-ec trae correos de ejemplo, ciudad, cédulas ficticias válidas y notas de cobro", async () => {
  const id = await negocio();
  await seedDemo(db(), id, DEMOS["ferreteria-ec"]);
  const contactos = await db().select().from(schema.contact).where(eq(schema.contact.organizationId, id));
  expect(contactos.every((c) => c.email?.endsWith("@example.com"))).toBe(true);
  expect(contactos.filter((c) => c.city)).toHaveLength(7);
  const cedulas = contactos.flatMap((c) => (c.nationalId ? [c.nationalId] : []));
  expect(cedulas).toHaveLength(5);
  for (const c of cedulas) expect(verificadorCedulaCorrecto(c.slice(0, 10))).toBe(true);
  const pedidos = await db().select().from(schema.customerOrder).where(eq(schema.customerOrder.organizationId, id));
  const conNota = pedidos.filter((p) => p.paymentFollowUpNote);
  expect(conNota).toHaveLength(3);
  expect(conNota.every((p) => p.paymentFollowUpDate)).toBe(true);
});
