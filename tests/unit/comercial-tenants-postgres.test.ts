import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { crearBdEfimera, type BdEfimera } from "./aux-bd-efimera";

/**
 * 137 — Dos negocios sintéticos en un Postgres aislado y migrado: ninguna
 * lectura comercial de uno ve nada del otro.
 *
 * Crea su propia base en ese servidor, la migra y la borra al terminar.
 *
 *   POSTGRES_PRUEBAS_URL=postgres://…@localhost:5432/postgres pnpm vitest run comercial-tenants
 */
const SERVIDOR = process.env.POSTGRES_PRUEBAS_URL;
if (SERVIDOR) {
  Object.assign(process.env, {
    APP_BASE_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: "comercial-test-secret-123456789",
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
    META_WEBHOOK_VERIFY_TOKEN: "comercial-test",
    PEDIDOS: "on",
  });
}

const sesion = vi.hoisted(() => ({ organizationId: "" }));
vi.mock("@/server/api-v1/handler", () => ({
  withApiKey: (_alcance: string, handler: (s: unknown, ...a: unknown[]) => Promise<Response>) =>
    (...args: unknown[]) => handler({ organizationId: sesion.organizationId, userId: "u", role: "member", alcances: ["contacts.read"] }, ...args),
}));

describe.skipIf(!SERVIDOR)("aislamiento de las lecturas comerciales", () => {
  type Negocio = { org: string; item: string; order: string; contact: string };
  let a: Negocio;
  let b: Negocio;

  async function sembrar(marca: string): Promise<Negocio> {
    const { getDb, schema } = await import("@/lib/db");
    const db = getDb();
    const id = (p: string) => `${p}_${randomUUID()}`;
    const [org, contact, item, order, category] = [id("org"), id("ct"), id("it"), id("ord"), id("cat")];
    await db.insert(schema.organization).values({ id: org, name: `Negocio ${marca}` });
    await db.insert(schema.contact).values({ id: contact, organizationId: org, name: `Cliente ${marca}`, waIdentity: contact });
    await db.insert(schema.contactAddress).values({ id: id("dir"), organizationId: org, contactId: contact, street: "Calle", city: `Ciudad-${marca}`, isPrimary: true });
    await db.insert(schema.inventoryCategory).values({ id: category, organizationId: org, name: `Categoria-${marca}`, nameKey: marca, position: 0 });
    await db.insert(schema.inventoryFamily).values({ id: id("fam"), organizationId: org, name: `Familia-${marca}`, nameKey: marca });
    await db.insert(schema.inventoryItem).values({ id: item, organizationId: org, sku: `SKU-${marca}`, name: `Articulo-${marca}`, unit: "u", priceMinor: 100, categoryId: category });
    await db.insert(schema.inventoryMovement).values({ id: id("mv"), organizationId: org, inventoryItemId: item, kind: "ajuste", quantityDelta: 1, stockAfter: 1, reason: "x", idempotencyKey: id("k") });
    await db.insert(schema.customerOrder).values({ id: order, organizationId: org, contactId: contact, status: "borrador", totalMinor: 0, subtotalMinor: 0, currency: "USD" });
    await db.insert(schema.promoCode).values({ id: id("promo"), organizationId: org, code: `PROMO-${marca}`, codeKey: `promo-${marca}`, kind: "percent", percentBps: 100, appliesToAll: true });
    return { org, item, order, contact };
  }

  let bd: BdEfimera | undefined;
  afterAll(async () => {
    await bd?.borrar();
  });

  beforeAll(async () => {
    bd = await crearBdEfimera(SERVIDOR!);
    a = await sembrar("AAA");
    b = await sembrar("BBB");
    // Fila cruzada a propósito: un movimiento de A que apunta a un artículo de B.
    const { getDb, schema } = await import("@/lib/db");
    await getDb().insert(schema.inventoryMovement).values({
      id: `mv_${randomUUID()}`, organizationId: a.org, inventoryItemId: b.item, kind: "ajuste", quantityDelta: 1, stockAfter: 1, reason: "cruzado", idempotencyKey: randomUUID(),
    });
  }, 90_000);

  async function leer(nombre: string, org: string, query = "", id = "") {
    sesion.organizationId = org;
    const v1 = (await import("@/server/api-v1/comercial")) as unknown as Record<string, (r: Request, c: unknown) => Promise<Response>>;
    const res = await v1[nombre]!(new Request(`http://localhost/api/v1/x${query}`), { params: Promise.resolve({ id }) });
    return { status: res.status, texto: await res.text() };
  }

  it("cada lectura de A trae lo de A y nada de B", async () => {
    for (const nombre of ["PRODUCTOS", "CATEGORIAS", "FAMILIAS", "EXISTENCIAS", "MOVIMIENTOS", "PEDIDOS", "PROMOCIONES"]) {
      const r = await leer(nombre, a.org);
      expect(r.status, nombre).toBe(200);
      expect(r.texto, nombre).not.toContain("BBB");
      expect(r.texto, nombre).not.toContain(b.item);
      expect(r.texto, nombre).not.toContain(b.order);
    }
    expect((await leer("PRODUCTOS", a.org)).texto).toContain("Articulo-AAA");
    expect(JSON.parse((await leer("MOVIMIENTOS", a.org)).texto).total).toBe(1);
  });

  it("los ids del otro negocio no abren nada", async () => {
    expect((await leer("PEDIDO", a.org, "", b.order)).status).toBe(404);
    expect(JSON.parse((await leer("PEDIDOS", a.org, `?contactId=${b.contact}`)).texto).total).toBe(0);
    expect(JSON.parse((await leer("MOVIMIENTOS", a.org, `?productId=${b.item}`)).texto).total).toBe(0);
  });

  it("el directorio no da la ciudad a una credencial, y sí a una persona", async () => {
    const { listarDirectorio } = await import("@/server/contactos-directorio");
    const persona = await listarDirectorio(a.org, { incluirCiudad: true });
    const credencial = await listarDirectorio(a.org, { incluirCiudad: false, pagina: 1 });
    expect(persona.contacts.map((c) => c.ciudad)).toEqual(["Ciudad-AAA"]);
    expect(credencial.contacts.map((c) => c.ciudad)).toEqual([null]);
    expect(JSON.stringify(credencial)).not.toContain("Ciudad-");
  });
});
