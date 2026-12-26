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
    // Las altas de las pruebas no deben chocar con el límite de intentos por IP.
    (await import("@/lib/rate-limit")).resetRateLimit();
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

  it("Equipo coincide con efectivo y Envíos de Bodega/logística no filtra importes ni cobros (GET, paginado, búsqueda y PATCH)", async () => {
    const { eq } = await import("drizzle-orm");
    const gestion = await import("@/server/permisos/gestion");
    const { cargarEfectivosDeMiembro } = await import("@/server/permisos/efectivos");
    const equipo = await import("@/app/api/settings/team/route");
    const envios = await import("@/app/api/orders/shipments/route");
    const dueno = await persona("owner");
    const vendedor = await persona("member");
    const bodega = await persona("member");
    const logistica = await persona("member");
    const actor = { organizationId: org, userId: dueno.userId };

    const perfilLogistica = await gestion.crearPerfil(actor, {
      nombre: `Solo logística ${randomUUID().slice(0, 8)}`,
      concesiones: [{ permiso: "envios.operar", alcance: "todos" }],
    });
    await gestion.asignarPerfil(actor, vendedor.memberId, { tipo: "sistema", clave: "vendedor" });
    await gestion.asignarPerfil(actor, bodega.memberId, { tipo: "sistema", clave: "bodega" });
    await gestion.asignarPerfil(actor, logistica.memberId, { tipo: "personalizado", id: perfilLogistica.id });

    // 1 · GET /api/settings/team: perfil comercial igual al efectivo, sin detalles reservados ni acceso ampliado.
    const equipoRes = await pedir(equipo.GET, peticion(dueno, "settings/team"));
    expect(equipoRes.status).toBe(200);
    const equipoCuerpo = await equipoRes.json() as { politicaActiva: boolean; members: Array<Record<string, unknown>> };
    expect(equipoCuerpo.politicaActiva).toBe(true);
    const porMiembro = (id: string) => equipoCuerpo.members.find((m) => m.id === id)!;
    expect(porMiembro(bodega.memberId)).toMatchObject({ role: "member", perfil: { tipo: "sistema", clave: "bodega" } });
    expect(porMiembro(vendedor.memberId)).toMatchObject({ role: "member", perfil: { tipo: "sistema", clave: "vendedor" } });
    expect(porMiembro(logistica.memberId)).toMatchObject({
      role: "member", perfil: { tipo: "personalizado", id: perfilLogistica.id, nombre: perfilLogistica.nombre },
    });
    expect(porMiembro(dueno.memberId)).toMatchObject({ role: "owner", perfil: { tipo: "sin_asignar" } });
    expect(Object.keys(porMiembro(bodega.memberId)).sort()).toEqual(["createdAt", "email", "id", "name", "perfil", "role"]);
    expect(JSON.stringify(equipoCuerpo)).not.toMatch(/"excepciones"|"version"|"permisos":|"unassignedReason"|"systemProfile"|"profileId"/);
    expect((await cargarEfectivosDeMiembro({ organizationId: org, memberId: bodega.memberId })).perfil).toBe("bodega");
    expect((await cargarEfectivosDeMiembro({ organizationId: org, memberId: vendedor.memberId })).perfil).toBe("vendedor");
    expect((await cargarEfectivosDeMiembro({ organizationId: org, memberId: logistica.memberId })).perfil).toBe("personalizado");
    expect((await pedir(equipo.GET, peticion(bodega, "settings/team"))).status).toBe(403);
    expect((await pedir(equipo.GET, peticion(logistica, "settings/team"))).status).toBe(403);

    // 2 · Fixtures de envíos con importes, moneda, IVA, costo y nota centinela.
    const contactId = `ct_${randomUUID()}`;
    const itemId = `inv_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
    await db.insert(schema.contact).values({
      id: contactId, organizationId: org, name: "Destino Envíos QA", waIdentity: `wa_${randomUUID()}`.slice(0, 60),
      phone: "593991112222",
    });
    await db.insert(schema.inventoryItem).values({
      id: itemId, organizationId: org, sku: `SKU-${randomUUID().slice(0, 8)}`, name: "Canal QA",
      unit: "pieza", priceMinor: 1000, stock: 10,
    });
    const crear = async (opciones: { id: string; totalMinor: number; currency: string; collectionMode: "anticipado" | "credito"; address: string; note: string }) => {
      await db.insert(schema.customerOrder).values({
        id: opciones.id, organizationId: org, contactId, status: "confirmado", deliveryType: "domicilio",
        deliveryAddress: opciones.address, deliveryDate: "2026-12-24", currency: opciones.currency,
        subtotalMinor: opciones.totalMinor - 4321, taxMinor: 4321, totalMinor: opciones.totalMinor,
        collectionMode: opciones.collectionMode, note: opciones.note,
      });
      await db.insert(schema.customerOrderLine).values({
        id: `lin_${randomUUID().replaceAll("-", "").slice(0, 16)}`, organizationId: org, orderId: opciones.id,
        inventoryItemId: itemId, quantity: 2, sku: "SKU-QA", name: "Canal QA", unit: "pieza",
        unitPriceMinor: 1000, unitCostMinor: 777, taxRateBps: 1600, lineSubtotalMinor: 2000, lineTaxMinor: 320,
      });
    };
    const normalId = `ord_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
    const anticipadoId = `ord_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
    await crear({ id: normalId, totalMinor: 98765, currency: "MXN", collectionMode: "credito", address: "Calle Falsa 123", note: "INTERNA-QA: no debe viajar" });
    await crear({ id: anticipadoId, totalMinor: 54321, currency: "USD", collectionMode: "anticipado", address: "Avenida Anticipada 456", note: "NOTA-SECRETA-2" });

    const folio = (id: string) => `PED-${id.slice(id.indexOf("_") + 1).toUpperCase()}`;
    const clavesBodega = ["articulos", "contactName", "contactPhone", "deliveryAddress", "deliveryDate", "folio", "id", "shipDate", "shipmentState", "status"];
    const prohibidas = /totalMinor|subtotalMinor|taxMinor|taxRateBps|currency|cobro|saldoMinor|pagadoMinor|collectionMode|note|unitCostMinor|costMinor|MXN|USD|INTERNA-QA|NOTA-SECRETA|98765|54321/i;
    const revisarMinimos = (cuerpo: { orders: Array<Record<string, unknown>> }) => {
      for (const pedido of cuerpo.orders) {
        expect(Object.keys(pedido).sort()).toEqual(clavesBodega);
        expect(pedido.folio).toBe(folio(String(pedido.id)));
        expect(Array.isArray(pedido.articulos)).toBe(true);
        for (const articulo of pedido.articulos as Array<Record<string, unknown>>) {
          expect(Object.keys(articulo).sort()).toEqual(["name", "quantity", "sku", "unit"]);
        }
      }
      const texto = JSON.stringify(cuerpo);
      expect(texto).not.toMatch(prohibidas);
    };
    const sesionGet = (quien: { cookie: string }, query = "") => pedir(envios.GET, peticion(quien, `orders/shipments${query}`));
    const sesionPatch = (quien: { cookie: string }, body: unknown) => pedir(envios.PATCH, peticion(quien, "orders/shipments", "PATCH", body));

    for (const quien of [bodega, logistica]) {
      const normal = await sesionGet(quien);
      expect(normal.status).toBe(200);
      const normalCuerpo = await normal.json() as { orders: Array<{ id: string }> };
      expect(normalCuerpo.orders.map((o) => o.id).sort()).toEqual([normalId, anticipadoId].sort());
      revisarMinimos(normalCuerpo as { orders: Array<Record<string, unknown>> });

      const paginado = await sesionGet(quien, "?pagina=1&limit=1");
      expect(paginado.status).toBe(200);
      const paginadoCuerpo = await paginado.json() as { orders: Array<{ id: string }>; total: number; totalGeneral: number; pagina: number; paginas: number; desde: number; hasta: number };
      expect(paginadoCuerpo).toMatchObject({ total: 2, totalGeneral: 2, pagina: 1, paginas: 2, desde: 1, hasta: 1 });
      expect(paginadoCuerpo.orders).toHaveLength(1);
      revisarMinimos(paginadoCuerpo as { orders: Array<Record<string, unknown>> });

      const busqueda = await sesionGet(quien, "?pagina=1&limit=24&q=Anticipada");
      expect(busqueda.status).toBe(200);
      const busquedaCuerpo = await busqueda.json() as { orders: Array<{ id: string }> };
      expect(busquedaCuerpo.orders.map((o) => o.id)).toEqual([anticipadoId]);
      revisarMinimos(busquedaCuerpo as { orders: Array<Record<string, unknown>> });

      for (const filtro of ["?conSaldo=true", "?conSaldo=1"]) {
        const denegado = await sesionGet(quien, filtro);
        expect(denegado.status).toBe(403);
        expect((await denegado.json()).error.code).toBe("forbidden");
      }
    }

    // 3 · Control positivo: autorizado sí recibe moneda, total y estado de cobro.
    const autorizado = await sesionGet(vendedor);
    expect(autorizado.status).toBe(200);
    const autorizadoCuerpo = await autorizado.json() as { orders: Array<Record<string, unknown>> };
    const conCobro = autorizadoCuerpo.orders.find((o) => o.id === normalId)!;
    expect(conCobro).toMatchObject({ currency: "MXN", totalMinor: 98765, cobro: { estado: "pendiente", saldoMinor: 98765 } });
    expect((await sesionGet(vendedor, "?conSaldo=true")).status).toBe(200);

    // 4 · PATCH exitoso: la respuesta directa de `resultado.orders` solo trae los cuatro campos públicos.
    const cambio = await sesionPatch(bodega, { orderIds: [normalId], shipDate: "2026-12-22", shipmentState: "en_camino" });
    expect(cambio.status).toBe(200);
    const cambioCuerpo = await cambio.json();
    expect(cambioCuerpo).toEqual({ orders: [{ id: normalId, shipDate: "2026-12-22", shipmentState: "en_camino", status: "confirmado" }] });
    expect(JSON.stringify(cambioCuerpo)).not.toMatch(prohibidas);
    const [filaNormal] = await db.select().from(schema.customerOrder).where(eq(schema.customerOrder.id, normalId));
    expect(filaNormal).toMatchObject({ shipDate: "2026-12-22", shipmentState: "en_camino", status: "confirmado" });

    // 5 · PATCH de anticipado con saldo: 409 con folio, sin importes ni nota; no cambia el pedido.
    const bloqueo = await sesionPatch(logistica, { orderIds: [anticipadoId], shipDate: "2026-12-23", shipmentState: "en_camino" });
    expect(bloqueo.status).toBe(409);
    const bloqueoCuerpo = await bloqueo.json();
    expect(bloqueoCuerpo).toMatchObject({
      error: { code: "pago_anticipado_pendiente", details: { orderIds: [anticipadoId] } },
    });
    const textoBloqueo = JSON.stringify(bloqueoCuerpo);
    expect(textoBloqueo).toContain(folio(anticipadoId));
    expect(textoBloqueo).not.toMatch(/54321|USD|INTERNA-QA|NOTA-SECRETA|totalMinor|currency|cobro|tax|cost/i);
    const [filaAnticipado] = await db.select().from(schema.customerOrder).where(eq(schema.customerOrder.id, anticipadoId));
    expect(filaAnticipado).toMatchObject({ shipDate: null, shipmentState: "pendiente" });
  }, 60_000);

  it("123 — con «ver» denegado las rutas de operar responden 403", async () => {
    const gestion = await import("@/server/permisos/gestion");
    const { eq } = await import("drizzle-orm");
    const [fila] = await db.select().from(schema.member).where(eq(schema.member.role, "owner")).limit(1);
    const actor = { organizationId: org, userId: fila!.userId };
    const empleado = await persona("member");
    await gestion.asignarPerfil(actor, empleado.memberId, { tipo: "sistema", clave: "vendedor" });
    await gestion.fijarExcepcion(actor, empleado.memberId, { permiso: "inventario.existencias", efecto: "permitir" });

    const casos = [
      ["conversaciones.ver", "POST", "conversations/cv_x/messages", await import("@/app/api/conversations/[id]/messages/route")],
      ["contactos.ver", "PATCH", "contacts/ct_x", await import("@/app/api/contacts/[id]/route")],
      ["pedidos.ver", "POST", "orders/ord_x/payments", await import("@/app/api/orders/[id]/payments/route")],
      ["inventario.ver", "POST", "inventory/it_x/adjust", await import("@/app/api/inventory/[id]/adjust/route")],
    ] as const;
    const llamar = async (ruta: string, metodo: string, modulo: object) => {
      const handler = (modulo as Record<string, (r: Request, c: unknown) => Promise<Response>>)[metodo]!;
      const id = ruta.split("/")[1];
      return (await handler(peticion(empleado, ruta, metodo, {}), { params: Promise.resolve({ id }) })).status;
    };
    for (const [ver, metodo, ruta, modulo] of casos) {
      expect(await llamar(ruta, metodo, modulo), `${ruta} con ${ver}`).not.toBe(403);
      await gestion.fijarExcepcion(actor, empleado.memberId, { permiso: ver, efecto: "denegar" });
      expect(await llamar(ruta, metodo, modulo), `${ruta} sin ${ver}`).toBe(403);
      await gestion.fijarExcepcion(actor, empleado.memberId, { permiso: ver, efecto: "heredar" });
      expect(await llamar(ruta, metodo, modulo), `${ruta} restaurado`).not.toBe(403);
    }

    // El lote por HTTP: solo el propietario.
    const lote = await import("@/app/api/settings/team/permisos/miembros/[id]/excepciones/route");
    const res = await (lote.POST as unknown as (r: Request, c: unknown) => Promise<Response>)(
      peticion(empleado, "settings/team/permisos/miembros/x/excepciones", "POST", {
        base: { version: 1, excepciones: [] }, cambios: [{ permiso: "resultados.ver", efecto: "permitir" }],
      }),
      { params: Promise.resolve({ id: empleado.memberId }) }
    );
    expect(res.status).toBe(403);
  }, 60_000);
});
