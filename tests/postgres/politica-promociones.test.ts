import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { previewDeBorrador } from "@/server/orders/promo";
import { cancelOrder, confirmOrder, createDraftOrder } from "@/server/orders/service";
import { usarPostgresDePedidos } from "./fixture-pedidos";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();
let org: string;
let contact: string;
let actor: string;

beforeEach(async () => {
  org = await organizacion();
  contact = await contacto(org);
  actor = await usuario();
});

async function item(sku: string, priceMinor: number, costMinor: number | null = null) {
  const id = newId("inventoryItem");
  await db().insert(schema.inventoryItem).values({
    id, organizationId: org, sku, name: sku, unit: "pieza",
    priceMinor, taxRateBps: 1600, stock: 20, minimumStock: 0, costMinor,
  });
  return id;
}

async function automatica(input: {
  code: string; percentBps: number; itemId: string; scope?: "item" | "linea";
  fixedValueMinor?: number;
}) {
  const id = newId("promoCode");
  await db().insert(schema.promoCode).values({
    id, organizationId: org, code: input.code, codeKey: input.code,
    kind: input.fixedValueMinor ? "fixed" : "percent",
    percentBps: input.fixedValueMinor ? null : input.percentBps,
    fixedValueMinor: input.fixedValueMinor ?? null,
    currency: input.fixedValueMinor ? "MXN" : null,
    fixedScope: input.fixedValueMinor ? (input.scope === "linea" ? "linea" : "global") : null,
    appliesToAll: false, active: true, timeZone: "UTC", origin: "automatica",
  });
  await db().insert(schema.promoCodeItem).values({
    promoId: id, organizationId: org, inventoryItemId: input.itemId,
  });
  return id;
}

describe("117 — política persistida, ganadores múltiples y canje transaccional", () => {
  it("gana una promoción por línea, cuadra IVA/total y libera una vez sin duplicar", async () => {
    const a = await item("A", 10000);
    const b = await item("B", 5000);
    await automatica({ code: "AUTOA", percentBps: 2000, itemId: a });
    await automatica({ code: "AUTOB", percentBps: 1000, itemId: b });
    const creado = await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: a, quantity: 1 }, { inventoryItemId: b, quantity: 1 }],
    });
    expect(creado).not.toBeNull();
    const orderId = creado!.id;
    const preview = await previewDeBorrador(db(), org, { id: orderId, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    expect(preview).toMatchObject({
      status: "valida", subtotalMinor: 15000, discountMinor: 2500, taxMinor: 2000, totalMinor: 14500,
    });
    if (!preview || preview.status !== "valida") return;
    const confirmado = await confirmOrder({
      organizationId: org, orderId, actorUserId: actor, promoToken: preview.previewToken,
    });
    expect(confirmado).toMatchObject({ ok: true, changed: true });
    const [orden] = await db().select().from(schema.customerOrder).where(and(
      eq(schema.customerOrder.organizationId, org), eq(schema.customerOrder.id, orderId),
    ));
    expect(orden).toMatchObject({ subtotalMinor: 15000, discountMinor: 2500, taxMinor: 2000, totalMinor: 14500 });
    const awards = await db().select().from(schema.promoAward).where(and(
      eq(schema.promoAward.organizationId, org), eq(schema.promoAward.orderId, orderId),
    ));
    expect(awards).toHaveLength(2);
    expect(awards.every((x) => x.status === "activo")).toBe(true);
    expect(awards.map((x) => x.discountMinor).sort((x, y) => x - y)).toEqual([500, 2000]);
    const legados = await db().select().from(schema.promoRedemption).where(and(
      eq(schema.promoRedemption.organizationId, org), eq(schema.promoRedemption.orderId, orderId),
    ));
    expect(legados).toHaveLength(0);

    const reintento = await confirmOrder({
      organizationId: org, orderId, actorUserId: actor, promoToken: preview.previewToken,
    });
    expect(reintento).toMatchObject({ ok: true, changed: false });
    expect(await db().select().from(schema.promoAward).where(and(
      eq(schema.promoAward.organizationId, org), eq(schema.promoAward.orderId, orderId),
    ))).toHaveLength(2);

    const cancelado = await cancelOrder({ organizationId: org, orderId, actorUserId: actor });
    expect(cancelado).toMatchObject({ ok: true });
    const liberados = await db().select().from(schema.promoAward).where(and(
      eq(schema.promoAward.organizationId, org), eq(schema.promoAward.orderId, orderId),
    ));
    expect(liberados.every((x) => x.status === "liberado" && x.releasedAt !== null)).toBe(true);
  });

  it("vender bajo costo conocido bloquea confirmar sin exponer el costo ni dejar canjes", async () => {
    const c = await item("C", 10000, 9000);
    await automatica({ code: "AUTO20", percentBps: 2000, itemId: c });
    const creado = await createDraftOrder({
      organizationId: org, contactId: contact, currency: "MXN",
      lines: [{ inventoryItemId: c, quantity: 1 }],
    });
    const orderId = creado!.id;
    const preview = await previewDeBorrador(db(), org, { id: orderId, promoCode: null, currency: "MXN", contactId: contact }, new Date());
    expect(preview).toMatchObject({ status: "valida", discountMinor: 2000, totalMinor: 9280 });
    expect(JSON.stringify(preview)).not.toContain("9000");
    if (!preview || preview.status !== "valida") return;
    const resultado = await confirmOrder({
      organizationId: org, orderId, actorUserId: actor, promoToken: preview.previewToken,
    });
    expect(resultado).toMatchObject({ ok: false, reason: "promo_requiere_autorizacion" });
    const awards = await db().select().from(schema.promoAward).where(and(
      eq(schema.promoAward.organizationId, org), eq(schema.promoAward.orderId, orderId),
    ));
    expect(awards).toHaveLength(0);
    const [orden] = await db().select().from(schema.customerOrder).where(and(
      eq(schema.customerOrder.organizationId, org), eq(schema.customerOrder.id, orderId),
    ));
    expect(orden?.status).toBe("borrador");
  });
});
