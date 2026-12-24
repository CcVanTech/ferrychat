import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

/**
 * 098 — De punta a punta en Postgres aislado: cookie real de Better Auth, llave
 * de API real y handlers reales. Compatibilidad sin aplicar, aplicación por
 * organización, revocación en la siguiente petición y en un SSE abierto.
 */

const URL_AISLADA = process.env.PERMISOS_TEST_DATABASE_URL;
if (URL_AISLADA) {
  Object.assign(process.env, {
    DATABASE_URL: URL_AISLADA,
    APP_BASE_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: "permisos-test-secret-123456789",
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
    META_WEBHOOK_VERIFY_TOKEN: "permisos-test",
    PEDIDOS: "on",
    API_V1: "on",
  });
}

const actual = vi.hoisted(() => ({ cabeceras: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => actual.cabeceras }));

describe.skipIf(!URL_AISLADA)("permisos por HTTP en Postgres aislado", () => {
  const org = `org_${randomUUID()}`;
  let db: ReturnType<typeof import("@/lib/db").getDb>;
  let schema: typeof import("@/lib/db").schema;

  beforeAll(async () => {
    ({ schema } = await import("@/lib/db"));
    db = (await import("@/lib/db")).getDb();
    await db.delete(schema.organization);
    await db.insert(schema.organization).values({ id: org, name: "Negocio QA" });
  });

  async function persona(role: string) {
    const { proveedorBetterAuth } = await import("@/lib/auth/proveedor");
    const { getAuth } = await import("@/lib/auth");
    const { eq } = await import("drizzle-orm");
    const correo = `${randomUUID()}@permisos.invalid`;
    const clave = "clave-de-pruebas-1";
    const { usuarioId } = await proveedorBetterAuth.crearCuenta({ nombre: "Persona QA", correo, clave });
    await db.delete(schema.member).where(eq(schema.member.userId, usuarioId));
    const memberId = `mem_${randomUUID()}`;
    await db.insert(schema.member).values({ id: memberId, organizationId: org, userId: usuarioId, role });
    const res = await getAuth().api.signInEmail({ body: { email: correo, password: clave }, asResponse: true });
    const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    return { userId: usuarioId, memberId, cookie };
  }

  function peticion(quien: { cookie: string }, ruta: string, method = "GET", body?: unknown) {
    actual.cabeceras = new Headers({ cookie: quien.cookie, "content-type": "application/json" });
    return new Request(`http://localhost:3000/api/${ruta}`, {
      method, headers: actual.cabeceras, body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  // `withAuth` infiere los argumentos del handler; Next siempre pasa la petición.
  const pedir = (get: unknown, req: Request) => (get as (r: Request) => Promise<Response>)(req);

  it("sin aplicar conserva los accesos; aplicar cambia todo y revocar corta la siguiente petición y el SSE", async () => {
    const dueno = await persona("owner");
    const empleado = await persona("member");
    const compuesto = await persona("admin,member");

    const ventas = await import("@/app/api/analytics/sales/route");
    const empresa = await import("@/app/api/settings/company/route");
    const inventario = await import("@/app/api/inventory/route");
    const eventos = await import("@/app/api/events/route");
    const me = await import("@/app/api/v1/me/route");
    const { requireSession } = await import("@/lib/auth/session");
    const { crearLlave } = await import("@/server/api-v1/llaves");
    const { publish } = await import("@/server/events/bus");
    const gestion = await import("@/server/permisos/gestion");
    const { aplicarPoliticaRevisada, ejecutarMigracion } = await import("@/server/permisos/migracion");

    // Instalación sin migrar: mismos accesos que antes.
    peticion(empleado, "analytics/sales");
    expect(await requireSession()).toEqual({ userId: empleado.userId, organizationId: org, role: "member" });
    expect((await pedir(ventas.GET, peticion(empleado, "analytics/sales"))).status).toBe(200);
    expect((await pedir(empresa.GET, peticion(empleado, "settings/company"))).status).toBe(403);
    expect((await pedir(empresa.GET, peticion(dueno, "settings/company"))).status).toBe(200);
    peticion(compuesto, "x");
    expect((await requireSession()).role).toBe("admin,member");

    const llave = await crearLlave({ organizationId: org, userId: empleado.userId, name: "qa", scopes: ["operate"] });
    if ("error" in llave) throw new Error(llave.error);
    const conLlave = () => me.GET(new Request("http://localhost:3000/api/v1/me", {
      headers: { authorization: `Bearer ${llave.valor}` },
    }));
    expect((await conLlave()).status).toBe(200);

    // Migrar sin aplicar no cambia nada.
    const { eq } = await import("drizzle-orm");
    await db.delete(schema.member).where(eq(schema.member.id, compuesto.memberId));
    await ejecutarMigracion({ aplicar: true });
    expect((await pedir(ventas.GET, peticion(empleado, "analytics/sales"))).status).toBe(200);

    const actor = { organizationId: org, userId: dueno.userId };
    await aplicarPoliticaRevisada(actor);
    expect((await pedir(ventas.GET, peticion(empleado, "analytics/sales"))).status).toBe(403);
    expect((await pedir(empresa.GET, peticion(dueno, "settings/company"))).status).toBe(200);
    expect((await pedir(inventario.GET, peticion(empleado, "inventory"))).status).toBe(200);
    expect((await conLlave()).status).toBe(200);

    await gestion.asignarPerfil(actor, empleado.memberId, { tipo: "sistema", clave: "vendedor" });
    const abierto = await eventos.GET(peticion(empleado, "events"));
    expect(abierto.status).toBe(200);
    const lector = abierto.body!.getReader();
    const texto = new TextDecoder();
    expect(texto.decode((await lector.read()).value)).toContain("conectado");
    publish(org, { type: "conversation.updated", data: { conversationId: "cv_antes" } } as never);
    expect(texto.decode((await lector.read()).value)).toContain("cv_antes");

    await gestion.asignarPerfil(actor, empleado.memberId, { tipo: "sin_asignar" });
    publish(org, { type: "conversation.updated", data: { conversationId: "cv_despues" } } as never);
    expect(await lector.read()).toEqual({ done: true, value: undefined });
    expect((await pedir(inventario.GET, peticion(empleado, "inventory"))).status).toBe(403);
    expect((await eventos.HEAD(peticion(empleado, "events"))).status).toBe(403);
    expect((await conLlave()).status).toBe(403);
    // El propietario no queda fuera.
    expect((await pedir(empresa.GET, peticion(dueno, "settings/company"))).status).toBe(200);
  }, 60_000);

  it("responsable de cobro: Vendedor lo cambia y queda registrado; Bodega no recibe nada", async () => {
    const { eq } = await import("drizzle-orm");
    const gestion = await import("@/server/permisos/gestion");
    const responsable = await import("@/app/api/orders/[id]/collection-responsible/route");
    const avisos = await import("@/app/api/orders/collection-alerts/route");
    const [propietaria] = await db.select({ userId: schema.member.userId }).from(schema.member)
      .where(eq(schema.member.role, "owner")).limit(1);
    const actor = { organizationId: org, userId: propietaria!.userId };
    const vendedor = await persona("member");
    const bodega = await persona("member");
    await gestion.asignarPerfil(actor, vendedor.memberId, { tipo: "sistema", clave: "vendedor" });
    await gestion.asignarPerfil(actor, bodega.memberId, { tipo: "sistema", clave: "bodega" });
    const contactId = `ct_${randomUUID()}`;
    const orderId = `ord_${randomUUID().replaceAll("-", "")}`;
    await db.insert(schema.contact).values({ id: contactId, organizationId: org, name: "Destino QA", waIdentity: "10000000001" });
    await db.insert(schema.customerOrder).values({
      id: orderId, organizationId: org, contactId, status: "confirmado", currency: "USD", deliveryType: "retiro",
      subtotalMinor: 1000, totalMinor: 1000, collectionMode: "credito", paymentFollowUpDate: "2020-01-01",
    });
    const cambiar = (quien: { cookie: string }) => (responsable.PATCH as unknown as
      (r: Request, c: unknown) => Promise<Response>)(
      peticion(quien, `orders/${orderId}/collection-responsible`, "PATCH", { responsableMiembroId: vendedor.memberId }),
      { params: Promise.resolve({ id: orderId }) },
    );

    expect((await cambiar(bodega)).status).toBe(403);
    expect((await pedir(avisos.GET, peticion(bodega, "orders/collection-alerts"))).status).toBe(403);
    expect((await cambiar(vendedor)).status).toBe(200);
    expect((await cambiar(vendedor)).status).toBe(200);
    const eventos = await db.select().from(schema.orderChangeEvent).where(eq(schema.orderChangeEvent.orderId, orderId));
    expect(eventos.map((e) => [e.kind, e.actorUserId])).toEqual([["responsable_cobro", vendedor.userId]]);
    const vistos = async (quien: { cookie: string }) =>
      (await (await pedir(avisos.GET, peticion(quien, "orders/collection-alerts"))).json()) as { alerts: unknown[] };
    expect((await vistos(vendedor)).alerts).toHaveLength(1);
    expect((await vistos({ cookie: (await persona("owner")).cookie })).alerts).toEqual([]);
  }, 60_000);
});
