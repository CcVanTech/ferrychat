import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { crearBdEfimera, type BdEfimera } from "./aux-bd-efimera";

/**
 * 137 — Bodega conecta un asistente solo a lo comercial que su perfil permite:
 * sin `read`, sin contactos y sin conversaciones. Con la política aplicada.
 */
const SERVIDOR = process.env.POSTGRES_PRUEBAS_URL;
const BASE = "http://localhost:3000";
if (SERVIDOR) {
  Object.assign(process.env, {
    APP_BASE_URL: BASE, API_V1: "on", PEDIDOS: "on", BETTER_AUTH_SECRET: "bodega-test-secret-123456",
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"), META_WEBHOOK_VERIFY_TOKEN: "bodega-test",
  });
}
const sesion = vi.hoisted(() => ({ userId: "", organizationId: "", role: "member", efectivos: null as unknown }));
vi.mock("@/lib/auth/session", async (original) => ({
  ...(await original<typeof import("@/lib/auth/session")>()),
  requireSession: async () => sesion,
}));

describe.skipIf(!SERVIDOR)("credenciales solo comerciales", () => {
  let bd: BdEfimera | undefined;
  const org = `org_${randomUUID()}`;
  const bodega = `usr_${randomUUID()}`;
  const duena = `usr_${randomUUID()}`;
  const NOMBRE = "ClienteSecreto";
  const TELEFONO = "593990001122";

  beforeAll(async () => {
    bd = await crearBdEfimera(SERVIDOR!);
    const { getDb, schema } = await import("@/lib/db");
    const db = getDb();
    await db.insert(schema.organization).values({ id: org, name: "Ferretería QA" });
    for (const [userId, role, perfil] of [[duena, "owner", null], [bodega, "member", "bodega"]] as const) {
      const memberId = `mem_${randomUUID()}`;
      await db.insert(schema.user).values({ id: userId, name: userId, email: `${userId}@qa.test` });
      await db.insert(schema.member).values({ id: memberId, organizationId: org, userId, role });
      if (perfil) await db.insert(schema.memberProfile).values({ memberId, organizationId: org, systemProfile: perfil });
    }
    await db.insert(schema.authorizationAudit).values({
      id: `au_${randomUUID()}`, organizationId: org, actorType: "sistema", action: "autorizacion.politica_aplicada", result: "permitido",
    });
    const contacto = `ct_${randomUUID()}`;
    await db.insert(schema.contact).values({ id: contacto, organizationId: org, name: NOMBRE, phone: TELEFONO, waIdentity: TELEFONO });
    const item = `inv_${randomUUID()}`;
    await db.insert(schema.inventoryItem).values({ id: item, organizationId: org, sku: "SKU-1", name: "Taladro", unit: "u", priceMinor: 100, stock: 3 });
    await db.insert(schema.customerOrder).values({ id: "ord_QA000001", organizationId: org, contactId: contacto, status: "borrador", totalMinor: 0, subtotalMinor: 0, currency: "USD" });
  }, 90_000);
  afterAll(async () => {
    await bd?.borrar();
  });

  const verificador = randomBytes(32).toString("base64url");
  async function conectar(usuario: string, pide: string, marca: string[]) {
    // Como `requireSession`: con la política aplicada la sesión lleva los permisos efectivos.
    const { cargarPolitica } = await import("@/server/permisos/politica");
    Object.assign(sesion, {
      userId: usuario, organizationId: org, role: usuario === duena ? "owner" : "member",
      efectivos: await cargarPolitica(org, usuario),
    });
    const { registrarCliente, canjearCodigo } = await import("@/server/oauth/servidor");
    const { POST } = await import("@/app/api/oauth/authorize/route");
    const regreso = "http://127.0.0.1:53999/callback";
    const cliente = await registrarCliente(org, "Asistente", [regreso]);
    const form = new URLSearchParams({
      response_type: "code", client_id: cliente.id, redirect_uri: regreso, scope: pide, decision: "permitir",
      code_challenge: createHash("sha256").update(verificador).digest("base64url"), code_challenge_method: "S256",
    });
    for (const p of marca) form.append("permiso", p);
    const res = await POST(new Request(`${BASE}/api/oauth/authorize`, {
      method: "POST", headers: { origin: BASE, "content-type": "application/x-www-form-urlencoded" }, body: form.toString(),
    }));
    const vuelta = new URL(res.headers.get("location")!);
    const code = vuelta.searchParams.get("code");
    if (!code) return { error: vuelta.searchParams.get("error") };
    const tokens = await canjearCodigo({ organizationId: org, clientId: cliente.id, code, redirectUri: regreso, verifier: verificador });
    if ("error" in tokens) return { error: tokens.error };
    return { tokens, clientId: cliente.id };
  }

  async function mcp(token: string, method: string, params?: unknown) {
    const { resetRateLimit } = await import("@/lib/rate-limit");
    const { responderMcp } = await import("@/server/mcp/servidor");
    resetRateLimit();
    const res = await responderMcp(new Request(`${BASE}/api/v1/mcp`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }));
    return { status: res.status, cuerpo: await res.json() };
  }
  const usar = async (token: string, name: string, args: Record<string, unknown> = {}) =>
    (await mcp(token, "tools/call", { name, arguments: args })).cuerpo.result.content[0].text as string;
  const lista = async (token: string) =>
    ((await mcp(token, "tools/list")).cuerpo.result.tools as { name: string }[]).map((t) => t.name).sort();

  it("Bodega concede catálogo y existencias, sin read, y no alcanza nada más", async () => {
    const c = await conectar(bodega, "read operate configure catalog_read stock_read orders_read promos_read",
      ["read", "operate", "configure", "catalog_read", "stock_read", "orders_read", "promos_read"]);
    // 143 — Se conceden operaciones, aunque la app pida los paquetes anteriores.
    expect(c.tokens?.scope).toBe("catalog.read stock.read stock_movements.read");
    const token = c.tokens!.access_token;
    expect(await lista(token)).toEqual(["list_categories", "list_families", "list_products", "list_stock", "list_stock_movements", "whoami"]);
    const yo = JSON.parse(await usar(token, "whoami"));
    expect(yo.scopes).toEqual(["catalog.read", "stock.read", "stock_movements.read"]);
    expect(yo.operations).toEqual(yo.scopes);
    expect(yo.organization.name).toBe("Ferretería QA");
    expect(yo).not.toHaveProperty("permissions");
    expect((await mcp(token, "initialize", {})).cuerpo.result.instructions).toContain("No ves contactos ni conversaciones");
    const stock = await usar(token, "list_stock");
    expect(stock).toContain("Taladro");
    // Bodega no ve precios: tampoco su asistente.
    expect(await usar(token, "list_products")).not.toContain("priceMinor");
    for (const herramienta of ["search_contacts", "list_conversations", "list_pipeline_stages", "list_orders"]) {
      expect(await usar(token, herramienta), herramienta).toContain("insufficient_scope");
    }
    // Refrescar no le añade nada.
    const { refrescar } = await import("@/server/oauth/servidor");
    const nuevo = await refrescar({ organizationId: org, clientId: c.clientId!, refresh: c.tokens!.refresh_token });
    expect("scope" in nuevo && nuevo.scope).toBe("catalog.read stock.read stock_movements.read");
  });

  it("un grant anterior con paquetes, reducido a una operación, sigue sirviendo sin reampliarse en dos rotaciones", async () => {
    const c = await conectar(duena, "read", ["read"]);
    const { getDb, schema } = await import("@/lib/db");
    const { eq } = await import("drizzle-orm");
    // Como quedó guardado antes de 143: el paquete, no sus operaciones.
    const [grant] = await getDb().update(schema.oauthGrant).set({ scopes: ["read"] })
      .where(eq(schema.oauthGrant.userId, duena)).returning();
    await getDb().update(schema.oauthToken).set({ scopes: ["read"] }).where(eq(schema.oauthToken.grantId, grant!.id));
    const { refrescar } = await import("@/server/oauth/servidor");
    const rotar = (refresh: string, scope?: string) => refrescar({ organizationId: org, clientId: c.clientId!, refresh, scope });
    const usa = async (token: string) => {
      expect(await lista(token)).toEqual(["search_contacts", "get_contact", "whoami"].sort());
      expect(await usar(token, "search_contacts")).toContain(NOMBRE);
      expect(await usar(token, "list_conversations")).toContain("insufficient_scope");
    };
    const uno = await rotar(c.tokens!.refresh_token, "contacts.read");
    if ("error" in uno) throw new Error(uno.descripcion);
    expect(uno.scope).toBe("contacts.read");
    await usa(uno.access_token);
    for (const pide of ["conversations.read", "messages.send", "operate", "inventado"]) {
      expect(await rotar(uno.refresh_token, pide), pide).toHaveProperty("error", "invalid_request");
    }
    const dos = await rotar(uno.refresh_token);
    if ("error" in dos) throw new Error(dos.descripcion);
    expect(dos.scope).toBe("contacts.read");
    await usa(dos.access_token);
    // Pedir de nuevo el paquete no devuelve lo que se dejó.
    const tres = await rotar(dos.refresh_token, "read");
    if ("error" in tres) throw new Error(tres.descripcion);
    expect(tres.scope).toBe("contacts.read");
  });

  it("un scope explícito que no existe o está prohibido se rechaza, marque lo que marque", async () => {
    for (const pide of ["messages.send", "openid", ""]) {
      expect((await conectar(duena, pide, ["contacts.read", "messages.send"])).error, pide).toBe("invalid_scope");
    }
  });

  it("cada persona ve y desconecta solo sus apps; nadie más, ni sus llaves", async () => {
    const mia = await conectar(bodega, "catalog.read", ["catalog.read"]);
    await conectar(duena, "orders.read", ["orders.read"]);
    const { listarApps } = await import("@/server/oauth/servidor");
    const todas = await listarApps(org);
    const deLaDuena = todas.find((a) => a.user.email.startsWith(duena))!;
    const ruta = await import("@/app/api/settings/my-apps/route");
    const GET = ruta.GET as unknown as (r: Request) => Promise<Response>;
    const { DELETE } = await import("@/app/api/settings/my-apps/[id]/route");
    const { cargarPolitica } = await import("@/server/permisos/politica");
    Object.assign(sesion, { userId: bodega, organizationId: org, role: "member", efectivos: await cargarPolitica(org, bodega) });
    const pedir = (metodo: string, ruta: string) => new Request(`${BASE}/api/settings/my-apps${ruta}`, { method: metodo, headers: { origin: BASE } });
    const listar = async () => ((await (await GET(pedir("GET", ""))).json()) as { apps: { id: string; user: { email: string } }[] }).apps;
    const suyas = await listar();
    expect(suyas.length).toBeGreaterThan(0);
    expect(suyas.every((a) => a.user.email.startsWith(bodega))).toBe(true);
    const borrar = async (id: string) =>
      (await DELETE(pedir("DELETE", `/${id}`), { params: Promise.resolve({ id }) })).status;
    expect(await borrar(deLaDuena.id)).toBe(404);
    expect((await listarApps(org)).map((a) => a.id)).toContain(deLaDuena.id);
    const { GET: llaves } = await import("@/app/api/settings/api-keys/route");
    // La administración de siempre sigue cerrada para Bodega.
    const pedirLlaves = llaves as unknown as (r: Request) => Promise<Response>;
    expect((await pedirLlaves(new Request(`${BASE}/api/settings/api-keys`))).status).toBe(403);
    for (const app of suyas) expect(await borrar(app.id)).toBe(200);
    expect(await listar()).toEqual([]);
    expect((await mcp(mia.tokens!.access_token, "tools/list")).status).toBe(401);
    // La administración de siempre no cambia: la de la dueña sigue viva.
    expect((await listarApps(org)).map((a) => a.id)).toContain(deLaDuena.id);
  });

  it("un parámetro repetido se rechaza en la pantalla y en el formulario, sin ofrecer nada", async () => {
    const { registrarCliente } = await import("@/server/oauth/servidor");
    const { validarAutorizacion } = await import("@/server/oauth/autorizar");
    const { POST } = await import("@/app/api/oauth/authorize/route");
    const regreso = "http://127.0.0.1:53999/callback";
    const cliente = await registrarCliente(org, "Repetida", [regreso]);
    const base = {
      response_type: "code", client_id: cliente.id, redirect_uri: regreso,
      code_challenge: createHash("sha256").update(verificador).digest("base64url"), code_challenge_method: "S256",
    };
    const negocio = { id: org, name: "QA", origen: BASE };
    for (const [extra, error] of [
      [[["scope", "contacts.read"], ["scope", "orders.read"]], "invalid_request"],
      [[["scope", "contacts.read"], ["resource", `${BASE}/api/v1/mcp`], ["resource", "https://otro.test"]], "invalid_target"],
    ] as const) {
      const query = new URLSearchParams(base);
      for (const [k, v] of extra) query.append(k, v);
      const r = await validarAutorizacion(negocio, query);
      expect(r).toHaveProperty("redirigir", expect.stringContaining(`error=${error}`));
      const form = new URLSearchParams(query);
      form.append("decision", "permitir");
      form.append("permiso", "contacts.read");
      const res = await POST(new Request(`${BASE}/api/oauth/authorize`, {
        method: "POST", headers: { origin: BASE, "content-type": "application/x-www-form-urlencoded" }, body: form.toString(),
      }));
      const vuelta = new URL(res.headers.get("location")!);
      expect([vuelta.searchParams.get("error"), vuelta.searchParams.get("code")]).toEqual([error, null]);
    }
    const doble = new URLSearchParams(base);
    doble.append("redirect_uri", "https://otro.test/cb");
    expect(await validarAutorizacion(negocio, doble)).toHaveProperty("mostrar", expect.stringContaining("redirect_uri"));
  });

  it("una llave creada con un módulo apagado no gana sus operaciones al encenderlo, y al revés tampoco pierde", async () => {
    const { crearLlave } = await import("@/server/api-v1/llaves");
    const { expandirAlcances } = await import("@/lib/permisos/operaciones");
    const { autenticarLlave } = await import("@/server/api-v1/handler");
    const vigentes = async (valor: string) => {
      const r = await autenticarLlave(new Request(`${BASE}/api/v1/me`, { headers: { authorization: `Bearer ${valor}` } }), null);
      if (r instanceof Response) throw new Error(String(r.status));
      return r.ctx.alcances!;
    };
    const citas = ["bookings.read", "bookings.create"];
    const antes = process.env.AGENDA;
    try {
      process.env.AGENDA = "";
      const r = await crearLlave({ organizationId: org, userId: duena, name: "sin agenda", scopes: ["send"], channel: "api" });
      if ("error" in r) throw new Error(r.error);
      expect(r.llave.scopes).toContain("send");
      expect(r.llave.scopes).not.toContain("operate");
      expect(r.llave.scopes).not.toContain("read");
      expect(expandirAlcances(r.llave.scopes).filter((op) => citas.includes(op))).toEqual([]);
      process.env.AGENDA = "on";
      expect((await vigentes(r.valor)).filter((op) => citas.includes(op))).toEqual([]);
      expect(await vigentes(r.valor)).toEqual(expect.arrayContaining(["messages.send", "contacts.create", "leads.update"]));
      // Vuelta: creada con Agenda encendida, apagarla y encenderla la deja como estaba.
      const con = await crearLlave({ organizationId: org, userId: duena, name: "con agenda", scopes: ["operate"], channel: "api" });
      if ("error" in con) throw new Error(con.error);
      expect(con.llave.scopes).toEqual(["read", "operate"]);
      process.env.AGENDA = "";
      process.env.AGENDA = "on";
      expect(await vigentes(con.valor)).toEqual(expect.arrayContaining(citas));
    } finally {
      process.env.AGENDA = antes;
    }
  });

  it("un parámetro que no es texto no concede nada; omitir el scope sigue valiendo", async () => {
    const { registrarCliente } = await import("@/server/oauth/servidor");
    const { POST } = await import("@/app/api/oauth/authorize/route");
    const { cargarPolitica } = await import("@/server/permisos/politica");
    const { getDb, schema } = await import("@/lib/db");
    Object.assign(sesion, { userId: duena, organizationId: org, role: "owner", efectivos: await cargarPolitica(org, duena) });
    const regreso = "http://127.0.0.1:53999/callback";
    const cliente = await registrarCliente(org, "Multipart", [regreso]);
    const base: [string, string | Blob][] = [
      ["response_type", "code"], ["client_id", cliente.id], ["redirect_uri", regreso],
      ["code_challenge", createHash("sha256").update(verificador).digest("base64url")], ["code_challenge_method", "S256"],
      ["decision", "permitir"], ["permiso", "contacts.read"],
    ];
    const enviar = async (cambios: [string, string | Blob][], quitar: string[] = []) => {
      const form = new FormData();
      for (const [k, v] of [...base.filter(([k]) => !quitar.includes(k)), ...cambios]) form.append(k, v);
      return POST(new Request(`${BASE}/api/oauth/authorize`, { method: "POST", headers: { origin: BASE }, body: form }));
    };
    const archivo = () => new Blob(["contacts.read"]);
    const concedidos = async () => (await getDb().select().from(schema.oauthToken)).length;
    const antes = await concedidos();
    for (const [cambios, quitar] of [
      [[["scope", archivo()]], []],
      [[["scope", "contacts.read"], ["scope", archivo()]], []],
      [[["state", archivo()]], []],
      [[["resource", archivo()]], []],
      [[["decision", archivo()]], ["decision"]],
      [[["decision", "permitir"]], []],
      [[["permiso", archivo()]], []],
    ] as [[string, string | Blob][], string[]][]) {
      const res = await enviar(cambios, quitar);
      const vuelta = new URL(res.headers.get("location")!);
      expect([cambios[0]![0], vuelta.searchParams.get("error"), vuelta.searchParams.get("code")])
        .toEqual([cambios[0]![0], "invalid_request", null]);
    }
    expect((await enviar([["client_id", archivo()]], ["client_id"])).status).toBe(400);
    expect(await concedidos()).toBe(antes);
    const omitido = await enviar([]);
    expect(new URL(omitido.headers.get("location")!).searchParams.get("code")).toBeTruthy();
    expect(await concedidos()).toBe(antes + 1);
  });

  it("con la app o el regreso ambiguos no se redirige, vaya primero el campo que vaya", async () => {
    const { registrarCliente } = await import("@/server/oauth/servidor");
    const { validarAutorizacion } = await import("@/server/oauth/autorizar");
    const { POST } = await import("@/app/api/oauth/authorize/route");
    const { cargarPolitica } = await import("@/server/permisos/politica");
    const { getDb, schema } = await import("@/lib/db");
    Object.assign(sesion, { userId: duena, organizationId: org, role: "owner", efectivos: await cargarPolitica(org, duena) });
    const regreso = "http://127.0.0.1:53999/callback";
    const cliente = await registrarCliente(org, "Ambigua", [regreso]);
    const base: [string, string | Blob][] = [
      ["response_type", "code"], ["client_id", cliente.id], ["redirect_uri", regreso], ["scope", "contacts.read"],
      ["code_challenge", createHash("sha256").update(verificador).digest("base64url")], ["code_challenge_method", "S256"],
      ["decision", "permitir"], ["permiso", "contacts.read"],
    ];
    const archivo = () => new Blob(["x"]);
    const malos: [string, string | Blob][][] = [
      [["response_type", "code"], ["redirect_uri", "https://otro.test/cb"]],
      [["response_type", archivo()], ["client_id", "vc_otro"]],
      [["scope", "orders.read"], ["client_id", archivo()]],
      [["state", "a"], ["state", "b"], ["redirect_uri", archivo()]],
      [["code_challenge_method", "S256"], ["scope", archivo()], ["redirect_uri", archivo()]],
      [["resource", archivo()], ["redirect_uri", "https://otro.test/cb"]],
      [["decision", archivo()], ["client_id", "vc_otro"]],
    ];
    const emitidos = async () => (await getDb().select().from(schema.oauthToken)).length;
    const antes = await emitidos();
    for (const extra of malos) {
      // En el orden dado y en el inverso, con lo malo delante y detrás de lo bueno.
      for (const campos of [[...base, ...extra], [...[...extra].reverse(), ...base]]) {
        const form = new FormData();
        for (const [k, v] of campos) form.append(k, v);
        const r = await validarAutorizacion({ id: org, name: "QA", origen: BASE }, form);
        const caso = extra.map(([k]) => k).join("+");
        expect(r, caso).toMatchObject({ ok: false, mostrar: expect.any(String) });
        expect(r, caso).not.toHaveProperty("redirigir");
        const res = await POST(new Request(`${BASE}/api/oauth/authorize`, { method: "POST", headers: { origin: BASE }, body: form }));
        expect([caso, res.status, res.headers.get("location")]).toEqual([caso, 400, null]);
      }
    }
    expect(await emitidos()).toBe(antes);
  });

  it("sin marcar nada comercial, Bodega no conecta nada", async () => {
    expect((await conectar(bodega, "read catalog_read", ["read"])).error).toBe("access_denied");
  });

  it("quien puede leer y pide solo lo comercial no gana read", async () => {
    const c = await conectar(duena, "orders_read", ["orders_read"]);
    expect(c.tokens?.scope).toBe("orders.read");
    const token = c.tokens!.access_token;
    const [cliente] = await (await import("@/lib/db")).getDb()
      .select({ id: (await import("@/lib/db")).schema.contact.id }).from((await import("@/lib/db")).schema.contact);
    for (const salida of [await usar(token, "list_orders"), await usar(token, "get_order", { orderId: "ord_QA000001" })]) {
      expect(salida).toContain("ord_QA000001");
      expect(salida).not.toContain("contactId");
      expect(salida).not.toContain(cliente!.id);
      expect(salida).not.toContain(NOMBRE);
      expect(salida).not.toContain(TELEFONO);
    }
    expect(await usar(token, "search_contacts")).toContain("insufficient_scope");
    for (const contactId of [cliente!.id, "ct_no_existe"]) {
      const filtrada = await usar(token, "list_orders", { contactId });
      expect(filtrada).toContain("insufficient_scope");
      expect(filtrada).not.toContain("ord_QA000001");
    }
  });

  it("con read, el cliente sale y filtra por MCP y por REST", async () => {
    const { getDb, schema } = await import("@/lib/db");
    const [cliente] = await getDb().select({ id: schema.contact.id }).from(schema.contact);
    const { crearLlave } = await import("@/server/api-v1/llaves");
    const llave = async (channel: "api" | "mcp", scopes: ("read" | "orders_read")[]) => {
      const r = await crearLlave({ organizationId: org, userId: duena, name: `${channel}-${scopes.length}`, scopes, channel });
      if ("error" in r) throw new Error(r.error);
      return r.valor;
    };
    const mcpConRead = await llave("mcp", ["read", "orders_read"]);
    for (const [nombre, args] of [["list_orders", {}], ["list_orders", { contactId: cliente!.id }], ["get_order", { orderId: "ord_QA000001" }]] as const) {
      expect(await usar(mcpConRead, nombre, args), nombre).toContain(cliente!.id);
    }
    const listado = await import("@/app/api/v1/orders/route");
    const detalle = await import("@/app/api/v1/orders/[id]/route");
    for (const [scopes, ve] of [[["orders_read"], false], [["read", "orders_read"], true]] as const) {
      const authorization = `Bearer ${await llave("api", [...scopes])}`;
      const pedir = async (h: (q: Request, c: { params: Promise<{ id: string }> }) => Promise<Response>, query = "") => {
        const r = await h(new Request(`${BASE}/api/v1/orders${query}`, { headers: { authorization } }), { params: Promise.resolve({ id: "ord_QA000001" }) });
        return { status: r.status, texto: await r.text() };
      };
      for (const r of [await pedir(listado.GET as never), await pedir(detalle.GET as never)]) {
        expect(r.status).toBe(200);
        expect(r.texto.includes(cliente!.id)).toBe(ve);
      }
      expect((await pedir(listado.GET as never, `?contactId=${cliente!.id}`)).status).toBe(ve ? 200 : 403);
    }
  });

  it("una llave solo comercial: whoami mínimo por REST y el resto cerrado", async () => {
    const { crearLlave } = await import("@/server/api-v1/llaves");
    const r = await crearLlave({ organizationId: org, userId: duena, name: "tablero", scopes: ["stock_read"], channel: "api" });
    if ("error" in r) throw new Error(r.error);
    expect(r.llave.scopes).toEqual(["stock_read"]);
    const pedir = async (ruta: "me" | "contacts") => {
      const m = (await import(`@/app/api/v1/${ruta}/route`)) as { GET: (q: Request) => Promise<Response> };
      return m.GET(new Request(`${BASE}/api/v1/${ruta}`, { headers: { authorization: `Bearer ${r.valor}` } }));
    };
    const yo = await pedir("me");
    expect(yo.status).toBe(200);
    expect(await yo.json()).not.toHaveProperty("permissions");
    expect((await pedir("contacts")).status).toBe(403);
  });
  // Cada caso recorre el MCP contra una base real: con la máquina cargada pasa de 5 s.
}, 30_000);
