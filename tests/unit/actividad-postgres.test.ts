import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * 124 — Actividad del negocio sobre PostgreSQL 16 temporal: orden y cursor
 * entre fuentes, filtros, organización ajena, guardia, atomicidad y fugas.
 * Todos los datos son ficticios.
 */
const URL_PG = process.env.PERMISOS_TEST_DATABASE_URL;
if (URL_PG) {
  Object.assign(process.env, {
    DATABASE_URL: URL_PG,
    APP_BASE_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: "permisos-test-secret-123456789",
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
    META_WEBHOOK_VERIFY_TOKEN: "permisos-test",
    PEDIDOS: "on",
  });
}

const sesionActual = vi.hoisted(() => ({ valor: null as null | { userId: string; organizationId: string; role: string } }));
vi.mock("@/lib/auth/session", async (original) => ({
  ...(await original<typeof import("@/lib/auth/session")>()),
  requireSession: async () => sesionActual.valor,
}));

/** Centinelas: nada de esto puede salir en la respuesta. */
const SENSIBLE = {
  telefono: "+593990001234",
  correo: "oculto@ejemplo.test",
  direccion: "DIRECCION_CENTINELA",
  nota: "NOTA_CENTINELA",
  motivo: "MOTIVO_CENTINELA",
  referencia: "REFERENCIA_CENTINELA",
};

describe.skipIf(!URL_PG)("actividad en Postgres aislado", () => {
  let db: ReturnType<typeof import("@/lib/db").getDb>;
  let schema: typeof import("@/lib/db").schema;
  let servicio: typeof import("@/server/actividad/servicio");
  let ruta: typeof import("@/app/api/settings/activity/route");
  let ordenes: typeof import("@/server/orders/service");
  const org = `org_${randomUUID()}`;
  const otra = `org_${randomUUID()}`;
  const dueno = `u_${randomUUID()}`;
  const admin = `u_${randomUUID()}`;
  const T = new Date("2030-03-10T15:00:00.000Z");
  const consulta = (extra: Record<string, unknown> = {}) => ({ limite: 100, periodo: "todas" as const, ...extra });

  beforeAll(async () => {
    const m = await import("@/lib/db");
    db = m.getDb();
    schema = m.schema;
    servicio = await import("@/server/actividad/servicio");
    ruta = await import("@/app/api/settings/activity/route");
    ordenes = await import("@/server/orders/service");

    for (const [id, nombre] of [[org, "Negocio QA"], [otra, "Negocio ajeno"]] as const) {
      await db.insert(schema.organization).values({ id, name: nombre, slug: id });
    }
    for (const [id, nombre, role] of [[dueno, "Dana Dueña", "owner"], [admin, "Alex Admin", "admin"]] as const) {
      await db.insert(schema.user).values({ id, name: nombre, email: `${id}@ejemplo.test` });
      await db.insert(schema.member).values({ id: `mem_${id}`, organizationId: org, userId: id, role });
    }
    await db.insert(schema.contact).values({
      id: `ct_${org}`, organizationId: org, name: SENSIBLE.telefono, phone: SENSIBLE.telefono, waIdentity: SENSIBLE.telefono,
    });
    await db.insert(schema.inventoryItem).values({
      id: `inv_${org}`, organizationId: org, sku: "QA-1", name: "Cemento QA", unit: "u", priceMinor: 100, stock: 5,
      description: SENSIBLE.nota,
    });
    await db.insert(schema.customerOrder).values({
      id: `ord_${org}`, organizationId: org, contactId: `ct_${org}`, currency: "USD",
      deliveryAddress: SENSIBLE.direccion, note: SENSIBLE.nota,
    });
    const base = { organizationId: org, orderId: `ord_${org}` };
    // Todo a la misma hora: el orden lo deciden fuente e id.
    await db.insert(schema.orderStatusEvent).values(
      ["a", "b"].map((x) => ({ ...base, id: `ose_${x}_${org}`, toStatus: "borrador" as const, actorUserId: dueno, occurredAt: T })));
    await db.insert(schema.orderChangeEvent).values({ ...base, id: `oce_${org}`, kind: "nota", actorUserId: admin, occurredAt: T });
    await db.insert(schema.orderPayment).values({
      ...base, id: `pay_${org}`, amountMinor: 500, method: "efectivo", reference: SENSIBLE.referencia,
      paidAt: T, createdAt: T, createdByUserId: dueno, voidedAt: T, voidedByUserId: dueno, voidReason: SENSIBLE.motivo,
    });
    await db.insert(schema.inventoryMovement).values({
      id: `mov_${org}`, organizationId: org, inventoryItemId: `inv_${org}`, kind: "ajuste", quantityDelta: 2,
      stockAfter: 5, reason: SENSIBLE.motivo, idempotencyKey: "qa", createdAt: T,
    });
    await db.insert(schema.contactConsentEvent).values({
      id: `cce_${org}`, organizationId: org, contactId: `ct_${org}`, estado: "otorgado", ocurridoEn: T,
      registradoEn: T, origen: "presencial", nota: SENSIBLE.nota, registradoPor: dueno, clave: "qa",
    });
    await db.insert(schema.authorizationAudit).values({
      id: `aud_${org}`.slice(0, 60), organizationId: org, createdAt: T, actorType: "llave", actorId: "key_qa",
      action: "datos.exportados", result: "permitido", after: { tipoDatos: "inventario", cantidad: 1 },
    });
  });

  afterAll(async () => {
    const { inArray } = await import("drizzle-orm");
    await db.delete(schema.inventoryMovement).where(inArray(schema.inventoryMovement.organizationId, [org, otra]));
    await db.delete(schema.customerOrder).where(inArray(schema.customerOrder.organizationId, [org, otra]));
    await db.delete(schema.organization).where(inArray(schema.organization.id, [org, otra]));
    await db.delete(schema.user).where(inArray(schema.user.id, [dueno, admin]));
  });

  it("pagina con horas iguales sin perder ni repetir", async () => {
    const todo = await servicio.listarActividad(org, consulta());
    expect(todo.eventos).toHaveLength(8);
    const vistos: string[] = [];
    let cursor: string | undefined;
    do {
      const p = await servicio.listarActividad(org, consulta({ limite: 1, cursor }));
      vistos.push(...p.eventos.map((e) => e.id));
      cursor = p.siguiente ?? undefined;
    } while (cursor);
    expect(vistos).toEqual(todo.eventos.map((e) => e.id));
    expect(new Set(vistos).size).toBe(8);
  });

  it("filtra por persona, área, periodo del negocio, importantes y texto", async () => {
    const con = async (x: Record<string, unknown>) => (await servicio.listarActividad(org, consulta(x))).eventos;
    expect((await con({ persona: admin })).map((e) => e.quien)).toEqual(["Alex Admin"]);
    expect((await con({ area: "inventario" })).map((e) => e.frase)).toEqual(["No consta quién ajustó existencias de Cemento QA."]);
    expect(await con({ importantes: "1" })).toHaveLength(2);
    expect(await con({ q: "Cemento" })).toHaveLength(1);
    expect(await con({ periodo: "personalizado", desde: "2030-03-11" })).toHaveLength(0);
    expect(await con({ periodo: "personalizado", desde: "2030-03-10", hasta: "2030-03-10" })).toHaveLength(8);
  });

  it("no enseña lo de otra organización ni datos sensibles", async () => {
    expect((await servicio.listarActividad(otra, consulta())).eventos).toEqual([]);
    const json = JSON.stringify(await servicio.listarActividad(org, consulta()));
    for (const valor of [...Object.values(SENSIBLE), "593990001", "@ejemplo.test", "key_qa", "efectivo"]) {
      expect(json).not.toContain(valor);
    }
  });

  it("«Ver más» no parte un grupo: la página se alarga hasta donde acaba", async () => {
    const { claveGrupo } = await import("@/lib/actividad");
    const { inArray } = await import("drizzle-orm");
    const tercera = `org_${randomUUID()}`;
    await db.insert(schema.organization).values({ id: tercera, name: "Negocio con rechazos", slug: tercera });
    // De lo más nuevo a lo más viejo: 5 rechazos de una persona, 3 de otra, y 2 de la primera el día anterior.
    const tanda = (quien: string, n: number, desde: string) =>
      Array.from({ length: n }, (_, i) => ({
        id: `aud_${randomUUID().slice(0, 20)}`, organizationId: tercera, actorType: "sesion" as const, actorId: quien,
        action: "autorizacion.denegada", permissionKey: i % 2 ? "auditoria.ver" : "equipo.perfiles",
        result: "denegado" as const, createdAt: new Date(Date.parse(desde) - i * 1000),
      }));
    await db.insert(schema.member).values([dueno, admin].map((u) => ({ id: `mem3_${u}`, organizationId: tercera, userId: u, role: "member" })));
    await db.insert(schema.authorizationAudit).values([
      ...tanda(admin, 5, "2030-03-10T20:00:00Z"),
      ...tanda(dueno, 3, "2030-03-10T19:00:00Z"),
      ...tanda(dueno, 2, "2030-03-09T19:00:00Z"),
    ]);
    try {
      const paginas: string[][] = [];
      let cursor: string | undefined;
      do {
        const p = await servicio.listarActividad(tercera, consulta({ limite: 2, cursor }));
        paginas.push(p.eventos.map((e) => claveGrupo(e, e.hora.slice(0, 10))));
        cursor = p.siguiente ?? undefined;
      } while (cursor);
      expect(paginas.map((p) => p.length)).toEqual([5, 3, 2]);
      for (const p of paginas) expect(new Set(p).size).toBe(1);
      expect(new Set(paginas.flat()).size).toBe(3);
    } finally {
      await db.delete(schema.organization).where(inArray(schema.organization.id, [tercera]));
    }
  });

  it("solo el Propietario: Admin recibe 403 y un cursor ajeno 422", async () => {
    const pedir = (userId: string, role: string, q = "") => {
      sesionActual.valor = { userId, organizationId: org, role };
      return ruta.GET(new Request(`http://localhost/api/settings/activity${q}`));
    };
    expect((await pedir(admin, "admin")).status).toBe(403);
    expect((await pedir(dueno, "owner", "?cursor=nada")).status).toBe(422);
    expect((await pedir(dueno, "owner")).status).toBe(200);
  });

  it("el precio y su constancia van juntos, y la constancia sobrevive al artículo", async () => {
    const { sql, eq } = await import("drizzle-orm");
    const precio = async () =>
      (await db.select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, `inv_${org}`)))[0]!.priceMinor;
    await db.execute(sql`create function qa_rechaza() returns trigger as $$ begin raise exception 'qa'; end $$ language plpgsql`);
    await db.execute(sql`create trigger qa_rechaza before insert on authorization_audit for each row execute function qa_rechaza()`);
    try {
      await expect(ordenes.updateInventoryItem({
        organizationId: org, itemId: `inv_${org}`, patch: { priceMinor: 999 }, actorUserId: dueno,
      })).rejects.toThrow();
      expect(await precio()).toBe(100);
    } finally {
      await db.execute(sql`drop trigger qa_rechaza on authorization_audit`);
      await db.execute(sql`drop function qa_rechaza()`);
    }
    const nuevo = await ordenes.createInventoryItem({
      organizationId: org, sku: "QA-2", name: "Borrable QA", unit: "u", priceMinor: 200, taxRateBps: null, stock: 0, minimumStock: 0,
    }, dueno);
    await ordenes.updateInventoryItem({ organizationId: org, itemId: nuevo!.id, patch: { priceMinor: 300 }, actorUserId: dueno });
    await ordenes.deleteInventoryItem({ organizationId: org, itemId: nuevo!.id, actorUserId: dueno });
    const eventos = (await servicio.listarActividad(org, consulta({ area: "inventario" }))).eventos;
    expect(eventos.filter((e) => e.frase.includes("un artículo que ya no está"))).toHaveLength(3);
    const cambio = eventos.find((e) => e.frase.includes("precio o IVA"))!;
    expect([cambio.antes, cambio.despues]).toEqual([expect.stringContaining("2.00"), expect.stringContaining("3.00")]);
  });
});
