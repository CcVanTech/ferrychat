import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { crearBdEfimera, type BdEfimera } from "./aux-bd-efimera";

/**
 * 143 — Escrituras comerciales por llave contra un Postgres efímero y migrado:
 * solo borradores, sin existencias ni cobros, idempotentes, con constancia a
 * nombre de la llave y sin salir del negocio.
 */
const SERVIDOR = process.env.POSTGRES_PRUEBAS_URL;
const BASE = "http://localhost:3000";
if (SERVIDOR) {
  Object.assign(process.env, {
    APP_BASE_URL: BASE, API_V1: "on", PEDIDOS: "on", BETTER_AUTH_SECRET: "escritura-test-secret-123456",
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"), META_WEBHOOK_VERIFY_TOKEN: "escritura-test",
  });
}

describe.skipIf(!SERVIDOR)("escrituras comerciales por llave", () => {
  let bd: BdEfimera | undefined;
  const org = `org_${randomUUID()}`;
  const otra = `org_${randomUUID()}`;
  const duena = `usr_${randomUUID()}`;
  const contacto = `ct_${randomUUID()}`;
  const item = `inv_${randomUUID()}`;
  const ajeno = `inv_${randomUUID()}`;
  const llaves: Record<string, string> = {};

  beforeAll(async () => {
    bd = await crearBdEfimera(SERVIDOR!);
    const { getDb, schema } = await import("@/lib/db");
    const db = getDb();
    await db.insert(schema.organization).values([{ id: org, name: "Negocio" }, { id: otra, name: "Ajeno" }]);
    await db.insert(schema.user).values({ id: duena, name: "Dueña", email: `${duena}@qa.test` });
    await db.insert(schema.member).values({ id: `mem_${randomUUID()}`, organizationId: org, userId: duena, role: "owner" });
    await db.insert(schema.contact).values({ id: contacto, organizationId: org, name: "Ana", waIdentity: contacto });
    await db.insert(schema.inventoryItem).values([
      { id: item, organizationId: org, sku: "A-1", name: "Taladro", unit: "u", priceMinor: 1000, costMinor: 777, stock: 3 },
      { id: ajeno, organizationId: otra, sku: "B-1", name: "Ajeno", unit: "u", priceMinor: 1, stock: 1 },
    ]);
    // La instancia es el negocio de la primera organización con dueño.
    const { crearLlave } = await import("@/server/api-v1/llaves");
    const crear = async (nombre: string, scopes: Parameters<typeof crearLlave>[0]["scopes"]) => {
      const r = await crearLlave({ organizationId: org, userId: duena, name: nombre, scopes, channel: "api" });
      if ("error" in r) throw new Error(r.error);
      llaves[nombre] = r.valor;
    };
    await crear("todo", [
      "orders.create", "orders.update", "promotions.apply", "products.create", "products.update",
      "products.price_update", "promotions.create", "promotions.update",
    ]);
    await crear("anterior", ["read", "operate", "configure", "catalog_read", "stock_read", "orders_read", "promos_read"]);
    await crear("solo-crear", ["orders.create"]);
    const mcp = await crearLlave({
      organizationId: org, userId: duena, name: "asistente", channel: "mcp",
      scopes: ["products.price_update", "promotions.create", "promotions.update"],
    });
    if ("error" in mcp) throw new Error(mcp.error);
    llaves.mcp = mcp.valor;
  }, 90_000);
  afterAll(async () => {
    await bd?.borrar();
  });

  type Metodo = "POST" | "PATCH" | "PUT";
  async function pedir(llave: string, metodo: Metodo, ruta: string, cuerpo: unknown, clave?: string, params: Record<string, string> = {}) {
    const { resetRateLimit } = await import("@/lib/rate-limit");
    resetRateLimit();
    const rutas: Record<string, () => Promise<unknown>> = {
      orders: () => import("@/app/api/v1/orders/route"),
      "orders/{id}": () => import("@/app/api/v1/orders/[id]/route"),
      "orders/{id}/promo": () => import("@/app/api/v1/orders/[id]/promo/route"),
      products: () => import("@/app/api/v1/products/route"),
      "products/{id}": () => import("@/app/api/v1/products/[id]/route"),
      "products/{id}/price": () => import("@/app/api/v1/products/[id]/price/route"),
      promotions: () => import("@/app/api/v1/promotions/route"),
    };
    const m = (await rutas[ruta]!()) as Record<
      Metodo, (r: Request, c: { params: Promise<Record<string, string>> }) => Promise<Response>>;
    const res = await m[metodo](new Request(`${BASE}/api/v1/${ruta.replace("{id}", params.id ?? "")}`, {
      method: metodo,
      headers: {
        authorization: `Bearer ${llaves[llave]}`, "content-type": "application/json",
        ...(clave ? { "idempotency-key": clave } : {}),
      },
      body: JSON.stringify(cuerpo),
    }), { params: Promise.resolve(params) });
    const texto = await res.text();
    return { status: res.status, json: texto ? JSON.parse(texto) : null, texto };
  }
  const filas = async () => (await import("@/lib/db"));
  const existencia = async () => {
    const { getDb, schema } = await filas();
    const [f] = await getDb().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.id, item));
    return f!;
  };
  const pedidoNuevo = { contactId: contacto, lines: [{ inventoryItemId: item, quantity: 2 }] };

  it("una credencial anterior o de otra operación no escribe", async () => {
    for (const [llave, metodo, ruta, cuerpo] of [
      ["anterior", "POST", "orders", pedidoNuevo],
      ["anterior", "POST", "products", { sku: "X", name: "X", unit: "u", priceMinor: 1 }],
      ["anterior", "POST", "promotions", { code: "NO", kind: "percent", percentBps: 1, appliesToAll: true }],
      ["solo-crear", "PATCH", "orders/{id}", { note: "x" }],
    ] as const) {
      const r = await pedir(llave, metodo, ruta, cuerpo, "clave-negada-1", { id: "ord_x" });
      expect([llave, ruta, r.status, r.json.error.code]).toEqual([llave, ruta, 403, "insufficient_scope"]);
    }
  });

  it("el borrador es idempotente, no toca existencias y queda a nombre de la llave", async () => {
    expect((await pedir("todo", "POST", "orders", pedidoNuevo)).json.error.code).toBe("idempotency_key_required");
    const [a, b] = await Promise.all([
      pedir("todo", "POST", "orders", pedidoNuevo, "pedido-0001"),
      pedir("todo", "POST", "orders", pedidoNuevo, "pedido-0001"),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.json.order.id).toBe(b.json.order.id);
    // Sin `orders.read`, solo el recibo: ni estado, renglones, saldo, historia ni cliente.
    for (const r of [a, b]) expect(r.json).toEqual({ order: { id: a.json.order.id, folio: expect.any(String) } });
    expect((await existencia()).stock).toBe(3);
    const { getDb, schema } = await filas();
    expect(await getDb().select().from(schema.customerOrder)).toHaveLength(1);
    const constancias = (await getDb().select().from(schema.authorizationAudit))
      .filter((c) => c.action === "pedido.borrador_creado");
    expect(constancias.map((c) => [c.actorType, c.targetId])).toEqual([["llave", a.json.order.id]]);
    const distinto = await pedir("todo", "POST", "orders", { ...pedidoNuevo, deliveryType: "retiro" }, "pedido-0001");
    expect([distinto.status, distinto.json.error.code]).toEqual([409, "idempotency_conflict"]);
    for (const extra of [{ modalidad: "contraentrega" }, { status: "confirmado" }, { unitPriceMinor: 1 }]) {
      expect((await pedir("todo", "POST", "orders", { ...pedidoNuevo, ...extra }, "pedido-0002")).status).toBe(422);
    }
    const conAjeno = { contactId: contacto, lines: [{ inventoryItemId: ajeno, quantity: 1 }] };
    expect((await pedir("todo", "POST", "orders", conAjeno, "pedido-0003")).json.error.code).toBe("invalid_order");
  });

  it("solo se edita y se le pone código mientras es borrador", async () => {
    const { getDb, schema } = await filas();
    const [pedido] = await getDb().select().from(schema.customerOrder);
    const editar = () => pedir("todo", "PATCH", "orders/{id}", { lines: [{ inventoryItemId: item, quantity: 1 }] }, undefined, { id: pedido!.id });
    expect((await editar()).json).toEqual({ order: { id: pedido!.id, folio: expect.any(String) } });
    const [linea] = await getDb().select().from(schema.customerOrderLine);
    expect(linea!.quantity).toBe(1);
    expect((await pedir("todo", "PATCH", "orders/{id}", { modalidad: "contraentrega" }, undefined, { id: pedido!.id })).status).toBe(422);
    const promo = await pedir("todo", "POST", "promotions",
      { code: "DIEZ", kind: "percent", percentBps: 1000, appliesToAll: true }, "promo-0001");
    expect([promo.status, promo.json]).toEqual([201, { promotion: { id: expect.any(String) } }]);
    const aplicar = () => pedir("todo", "PUT", "orders/{id}/promo", { code: "diez" }, undefined, { id: pedido!.id });
    expect((await aplicar()).json).toEqual({ orderId: pedido!.id, code: "DIEZ" });
    // Confirmado y con abonos, repetir el alta sigue sin contar nada de lo que pasó después.
    await getDb().update(schema.customerOrder).set({ status: "confirmado", totalMinor: 900 }).where(eq(schema.customerOrder.id, pedido!.id));
    const repetido = await pedir("todo", "POST", "orders", pedidoNuevo, "pedido-0001");
    expect(repetido.json).toEqual({ order: { id: pedido!.id, folio: expect.any(String) } });
    // Un pedido confirmado no se toca por esta puerta, aunque la pantalla sí pueda cambiar su entrega.
    await getDb().update(schema.customerOrder).set({ status: "confirmado" }).where(eq(schema.customerOrder.id, pedido!.id));
    for (const r of [await editar(), await aplicar()]) {
      expect([r.status, r.json.error.code]).toEqual([409, "pedido_no_borrador"]);
    }
    expect((await getDb().select().from(schema.promoRedemption))).toEqual([]);
  });

  it("producto: sin existencias ni costo; el precio solo por su operación", async () => {
    const nuevo = { sku: "N-1", name: "Nuevo", unit: "u", priceMinor: 500 };
    expect((await pedir("todo", "POST", "products", { ...nuevo, stock: 5 }, "prod-0001")).status).toBe(422);
    expect((await pedir("todo", "POST", "products", { ...nuevo, costMinor: 5 }, "prod-0001")).status).toBe(422);
    const a = await pedir("todo", "POST", "products", nuevo, "prod-0001");
    expect([a.status, a.json]).toEqual([201, { product: { id: expect.any(String) } }]);
    expect((await pedir("todo", "POST", "products", nuevo, "prod-0001")).json).toEqual(a.json);
    expect((await pedir("todo", "POST", "products", nuevo, "prod-0002")).json.error.code).toBe("sku_exists");
    for (const extra of [{ priceMinor: 1 }, { active: false }, { stock: 9 }, { costMinor: 1 }]) {
      expect((await pedir("todo", "PATCH", "products/{id}", extra, undefined, { id: item })).status).toBe(422);
    }
    const editado = await pedir("todo", "PATCH", "products/{id}", { name: "Taladro 2" }, undefined, { id: item });
    expect([editado.status, editado.json]).toEqual([200, { product: { id: item } }]);
    expect((await pedir("todo", "PATCH", "products/{id}", { name: "x" }, undefined, { id: ajeno })).status).toBe(404);
    const precio = await pedir("todo", "PUT", "products/{id}/price", { priceMinor: 1200 }, undefined, { id: item });
    expect(precio.json).toEqual({ product: { id: item } });
    expect(await existencia()).toMatchObject({ priceMinor: 1200, stock: 3, costMinor: 777 });
  });

  async function herramienta(name: string, args: Record<string, unknown>, llave = "mcp") {
    const { resetRateLimit } = await import("@/lib/rate-limit");
    const { responderMcp } = await import("@/server/mcp/servidor");
    resetRateLimit();
    const res = await responderMcp(new Request(`${BASE}/api/v1/mcp`, {
      method: "POST",
      headers: { authorization: `Bearer ${llaves[llave]}`, "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }));
    const cuerpo = await res.json();
    return cuerpo.result?.content?.[0]?.text ? JSON.parse(cuerpo.result.content[0].text) : cuerpo;
  }
  /** Lo que hace la persona en la pantalla: ve la solicitud y la aprueba. */
  async function aprobar(r: { error: { code: string; approvalUrl: string } }) {
    expect(r.error.code).toBe("confirmation_required");
    const id = r.error.approvalUrl.split("/").pop()!;
    const { consultar, decidir } = await import("@/server/mcp/confirmacion");
    const vista = await consultar(id, org, duena);
    if (!vista?.acceso) throw new Error("sin vista");
    expect((await decidir(id, org, duena, true, vista.vista!.version)).resultado).toBe("aprobada");
  }

  it("aprobado un precio que entretanto cambió, no se escribe y se vuelve a preguntar", async () => {
    const cambiar = () => herramienta("update_product_price", { productId: item, priceMinor: 2000 });
    await aprobar(await cambiar());
    const { getDb, schema } = await filas();
    await getDb().update(schema.inventoryItem).set({ priceMinor: 1300 }).where(eq(schema.inventoryItem.id, item));
    expect((await cambiar()).error.code).toBe("confirmation_required");
    expect((await existencia()).priceMinor).toBe(1300);
  });

  it("aprobada una promoción que entretanto cambió, tampoco", async () => {
    const creada = await pedir("todo", "POST", "promotions",
      { code: "VIEJA", kind: "percent", percentBps: 100, appliesToAll: true }, "promo-vieja-1");
    const promotionId = creada.json.promotion.id as string;
    const pausar = () => herramienta("update_promotion", { promotionId, active: false });
    await aprobar(await pausar());
    const { editarPromo, promoPorId } = await import("@/server/promos");
    expect((await editarPromo(org, duena, promotionId, { percentBps: 5000 })).ok).toBe(true);
    expect((await pausar()).error.code).toBe("confirmation_required");
    const { getDb } = await filas();
    expect(await promoPorId(getDb(), org, promotionId)).toMatchObject({ active: true, percentBps: 5000 });
  });

  const automatica = (idempotencyKey: string) => ({
    idempotencyKey, origin: "automatica", kind: "percent", percentBps: 300, appliesToAll: true,
    validFrom: "2020-01-01", validTo: "2099-12-31",
  });
  const promociones = async () => {
    const { getDb, schema } = await filas();
    return (await getDb().select().from(schema.promoCode)).filter((p) => p.percentBps === 300).length;
  };

  it("la aprobación de una clave no sirve para otra, ni con un reintento entre el consumo y el commit", async () => {
    const { getDb, schema } = await filas();
    const { bloquearFamilias } = await import("@/server/orders/familias");
    const a = () => herramienta("create_promotion", automatica("promo-clave-A"));
    const b = () => herramienta("create_promotion", automatica("promo-clave-B"));
    await aprobar(await a());

    // El alta de A queda detenida en su transacción: su aprobación ya se gastó, aún no hay marca.
    let soltar!: () => void;
    const puerta = new Promise<void>((r) => { soltar = r; });
    let tomado!: () => void;
    const conCandado = new Promise<void>((r) => { tomado = r; });
    const candado = getDb().transaction(async (tx) => {
      await bloquearFamilias(tx, org);
      tomado();
      await puerta;
    });
    await conCandado;
    const primera = a();
    await vi.waitFor(async () => {
      const aprobadas = (await getDb().select().from(schema.mcpConfirmation)).filter((c) => c.state === "aprobada");
      expect(aprobadas).toEqual([]);
    });
    // El reintento de A vuelve a preguntar y la persona aprueba otra vez.
    await aprobar(await a());
    // Con la MISMA carga y otra clave, esa segunda aprobación no vale.
    expect((await b()).error.code).toBe("confirmation_required");
    soltar();
    await candado;
    const hecha = await primera;
    expect(hecha).toEqual({ promotion: { id: expect.any(String) } });
    expect((await b()).error.code).toBe("confirmation_required");
    expect(await promociones()).toBe(1);
    // El reintento exacto sigue devolviendo solo el recibo, sin escribir.
    expect(await a()).toEqual(hecha);
    expect(await promociones()).toBe(1);
  });

  it("una aprobación anterior sin clave ligada no se puede ver, aprobar ni gastar", async () => {
    const { getDb, schema } = await filas();
    const { resolverConfirmacion, consultar, decidir } = await import("@/server/mcp/confirmacion");
    const { listarLlaves } = await import("@/server/api-v1/llaves");
    const llave = (await listarLlaves(org)).find((l) => l.name === "asistente")!;
    await getDb().delete(schema.mcpConfirmation);
    const { idempotencyKey: _, ...cuerpo } = automatica("promo-vieja-09");
    // Como quedaba antes: la solicitud no lleva la clave del alta.
    const vieja = await resolverConfirmacion({
      origen: {
        organizationId: org, userId: duena, credencial: { tipo: "llave", id: llave.id },
        alcance: "promotions.create", method: "POST", path: "/api/v1/promotions", moduloIa: false,
      },
      solicitante: "asistente", herramienta: "create_promotion", titulo: "Crear promoción",
      llamada: { handler: async () => new Response(), method: "POST", path: "/api/v1/promotions", body: cuerpo },
    });
    if (vieja.estado !== "pendiente") throw new Error(vieja.estado);
    expect(await consultar(vieja.id, org, duena)).toBeNull();
    expect((await decidir(vieja.id, org, duena, true, "x")).resultado).toBe("no_existe");
    await getDb().update(schema.mcpConfirmation).set({ state: "aprobada" }).where(eq(schema.mcpConfirmation.id, vieja.id));
    const antes = await promociones();
    expect((await herramienta("create_promotion", automatica("promo-vieja-09"))).error.code).toBe("confirmation_required");
    expect(await promociones()).toBe(antes);
    expect((await herramienta("create_promotion", automatica("corta"))).error.code).toBe("invalid_body");
  });

  it("crear una promoción pide aprobación una vez; repetir lo ya creado no escribe ni vuelve a pedirla", async () => {
    const alta = { idempotencyKey: "promo-mcp-0001", code: "NUEVAMCP", kind: "percent", percentBps: 200, appliesToAll: true };
    const crear = (args: Record<string, unknown> = alta) => herramienta("create_promotion", args);
    await aprobar(await crear());
    const hecha = await crear();
    expect(hecha).toEqual({ promotion: { id: expect.any(String) } });
    expect(await crear()).toEqual(hecha);
    expect(await crear()).toEqual(hecha);
    const { getDb, schema } = await filas();
    const conEseCodigo = (await getDb().select().from(schema.promoCode)).filter((p) => p.code === "NUEVAMCP");
    expect(conEseCodigo).toHaveLength(1);
    // Otros datos con la misma clave no son «lo mismo»: vuelve a pedirse.
    expect((await crear({ ...alta, percentBps: 9000 })).error.code).toBe("confirmation_required");
    // Otra credencial tampoco, y revocada la suya no recibe nada.
    const { revocarLlave, listarLlaves } = await import("@/server/api-v1/llaves");
    const suya = (await listarLlaves(org)).find((l) => l.name === "asistente")!;
    await revocarLlave(org, suya.id);
    expect((await crear()).error.code).toBe("invalid_key");
  });

  it("repetir un alta no vuelve a juzgar la categoría, y conserva permiso y conflicto", async () => {
    const { getDb, schema } = await filas();
    const categoria = `cat_${randomUUID()}`;
    await getDb().insert(schema.inventoryCategory).values({ id: categoria, organizationId: org, name: "Temporal", nameKey: "temporal", position: 0 });
    const nuevo = { sku: "C-1", name: "Con categoría", unit: "u", priceMinor: 5, categoryId: categoria };
    const a = await pedir("todo", "POST", "products", nuevo, "prod-cat-01");
    expect(a.status).toBe(201);
    await getDb().update(schema.inventoryCategory).set({ active: false }).where(eq(schema.inventoryCategory.id, categoria));
    const repetido = await pedir("todo", "POST", "products", nuevo, "prod-cat-01");
    expect([repetido.status, repetido.json]).toEqual([200, a.json]);
    expect((await pedir("todo", "POST", "products", { ...nuevo, name: "Otro" }, "prod-cat-01")).json.error.code).toBe("idempotency_conflict");
    expect((await pedir("todo", "POST", "products", { ...nuevo, sku: "C-2" }, "prod-cat-02")).json.error.code).toBe("categoria_inactiva");
    expect((await pedir("anterior", "POST", "products", nuevo, "prod-cat-01")).status).toBe(403);
  });

  it("si lo aprobado cambió, el precio y la promoción no se escriben", async () => {
    const { conPrecondicion, PrecondicionIncumplida } = await import("@/server/peticion-interna");
    const { PUT } = await import("@/app/api/v1/products/[id]/price/route");
    const req = new Request(`${BASE}/api/v1/products/${item}/price`, {
      method: "PUT",
      headers: { authorization: `Bearer ${llaves.todo}`, "content-type": "application/json" },
      body: JSON.stringify({ priceMinor: 1 }),
    });
    conPrecondicion(req, async () => { throw new PrecondicionIncumplida(); });
    const antes = (await existencia()).priceMinor;
    expect((await PUT(req, { params: Promise.resolve({ id: item }) })).status).toBe(409);
    expect((await existencia()).priceMinor).toBe(antes);
  });
}, 30_000);
