import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

/**
 * 134 — Saldos por lote en Postgres aislado y migrado: alcance por
 * organización, qué pedidos cuentan, importes, monedas y permisos de la ruta.
 */
const URL_AISLADA = process.env.SALDOS_TEST_DATABASE_URL;
if (URL_AISLADA) {
  Object.assign(process.env, {
    DATABASE_URL: URL_AISLADA,
    APP_BASE_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: "saldos-test-secret-123456789",
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
    META_WEBHOOK_VERIFY_TOKEN: "saldos-test",
    PEDIDOS: "on",
  });
}

const sesion = vi.hoisted(() => ({ actual: {} as Record<string, unknown> }));
vi.mock("@/lib/auth/session", () => ({
  requireSession: async () => sesion.actual,
  UnauthorizedError: class extends Error {},
}));

describe.skipIf(!URL_AISLADA)("saldos por contacto en Postgres", () => {
  const org = `org_${randomUUID()}`;
  const otra = `org_${randomUUID()}`;
  const ana = `ct_${randomUUID()}`;
  const beto = `ct_${randomUUID()}`;
  const ajeno = `ct_${randomUUID()}`;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    const { getDb, schema } = await import("@/lib/db");
    const db = getDb();
    await db.insert(schema.organization).values([{ id: org, name: "Negocio QA" }, { id: otra, name: "Otro QA" }]);
    await db.insert(schema.contact).values([
      { id: ana, organizationId: org, name: "Ana", waIdentity: ana },
      { id: beto, organizationId: org, name: "Beto", waIdentity: beto },
      { id: ajeno, organizationId: otra, name: "Ajeno", waIdentity: ajeno },
    ]);
    async function pedido(clave: string, o: string, contactId: string, status: "borrador" | "confirmado" | "entregado" | "cancelado", totalMinor: number, currency = "USD") {
      const id = `ord_${randomUUID()}`;
      ids[clave] = id;
      await db.insert(schema.customerOrder).values({ id, organizationId: o, contactId, status, totalMinor, subtotalMinor: totalMinor, currency });
    }
    await pedido("parcial", org, ana, "confirmado", 10_000);
    await pedido("soles", org, ana, "entregado", 2_000, "PEN");
    await pedido("borrador", org, ana, "borrador", 9_999);
    await pedido("cancelado", org, ana, "cancelado", 9_999);
    await pedido("pagado", org, beto, "confirmado", 3_000);
    await pedido("ajeno", otra, ajeno, "confirmado", 7_777);
    const abono = (orderId: string, amountMinor: number, anulado = false) => db.insert(schema.orderPayment).values({
      id: `pay_${randomUUID()}`, organizationId: org, orderId, amountMinor, method: "efectivo", paidAt: new Date(),
      ...(anulado ? { voidedAt: new Date(), voidReason: "error" } : {}),
    });
    await abono(ids.parcial!, 2_500);
    await abono(ids.parcial!, 1_000, true);
    await abono(ids.pagado!, 3_000);
  });

  it("solo cuenta lo cobrable de la organización, sin abonos anulados ni monedas mezcladas", async () => {
    const { pedidosConSaldoPorContacto, saldoPorContacto } = await import("@/server/contactos-saldo");
    const r = await pedidosConSaldoPorContacto(org);
    expect(Object.keys(r)).toEqual([ana]);
    expect([...r[ana]!].sort((a, b) => a.currency.localeCompare(b.currency))).toEqual([
      { id: ids.soles, currency: "PEN", saldoMinor: 2_000 },
      { id: ids.parcial, currency: "USD", saldoMinor: 7_500 },
    ]);
    expect(await pedidosConSaldoPorContacto(org, [beto, ajeno])).toEqual({});
    expect(await pedidosConSaldoPorContacto(org, [])).toEqual({});
    expect((await saldoPorContacto(org, [ana, beto])).get(ana)).toBe(9_500);
  });

  it("la ruta exige pedidos.ver y PEDIDOS encendido", async () => {
    const { GET } = await import("@/app/api/orders/pending-balances/route");
    const pedir = () => GET(new Request("http://localhost:3000/api/orders/pending-balances?porContacto=1"));
    const base = { userId: "u", organizationId: org, role: "member" };

    sesion.actual = { ...base, efectivos: { permitidos: ["pedidos.ver"] } };
    const ok = await pedir();
    expect(ok.status).toBe(200);
    expect(Object.keys((await ok.json()).contactos)).toEqual([ana]);

    sesion.actual = { ...base, efectivos: { permitidos: ["ventas.operar", "conversaciones.ver"] } };
    const negado = await pedir();
    expect(negado.status).toBe(403);
    expect(JSON.stringify(await negado.json())).not.toContain("saldoMinor");

    sesion.actual = base;
    process.env.PEDIDOS = "off";
    try {
      expect((await pedir()).status).toBe(404);
    } finally {
      process.env.PEDIDOS = "on";
    }
  });
});
