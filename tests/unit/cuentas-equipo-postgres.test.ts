import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 129 — Quitar del equipo, restablecer y cambiar la contraseña en Postgres
 * aislado: cookie real de Better Auth y handlers reales.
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

type Quien = { userId: string; memberId: string; correo: string; cookie: string };
type Ruta = (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;

describe.skipIf(!URL_AISLADA)("cuentas del equipo en Postgres aislado", () => {
  let db: ReturnType<typeof import("@/lib/db").getDb>;
  let schema: typeof import("@/lib/db").schema;
  let d: typeof import("drizzle-orm");
  let org = "";
  const clave = "clave-de-pruebas-1";
  const BASE = "http://localhost:3000";

  beforeAll(async () => {
    ({ schema } = await import("@/lib/db"));
    db = (await import("@/lib/db")).getDb();
    d = await import("drizzle-orm");
  });

  beforeEach(async () => {
    await db.delete(schema.organization);
    await db.delete(schema.user);
    org = `org_${randomUUID()}`;
    await db.insert(schema.organization).values({ id: org, name: "Negocio QA", slug: org });
    await db.insert(schema.authorizationAudit).values({
      id: `aud_${randomUUID()}`, organizationId: org, actorType: "sistema",
      action: "autorizacion.politica_aplicada", result: "permitido",
    });
  });

  const limpiarLimite = async () => (await import("@/lib/rate-limit")).resetRateLimit();
  const galletas = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

  async function auth(ruta: string, cuerpo?: unknown, cookie = "") {
    const { GET, POST } = await import("@/app/api/auth/[...all]/route");
    await limpiarLimite();
    return (cuerpo ? POST : GET)(new Request(`${BASE}/api/auth/${ruta}`, {
      method: cuerpo ? "POST" : "GET",
      headers: { "content-type": "application/json", origin: BASE, ...(cookie ? { cookie } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    }));
  }
  const entrar = (correo: string, password: string) => auth("sign-in/email", { email: correo, password });

  async function persona(rol: string, perfil?: string, organizacion = org): Promise<Quien> {
    await limpiarLimite();
    const { proveedorBetterAuth } = await import("@/lib/auth/proveedor");
    const correo = `${randomUUID()}@cuentas.invalid`;
    const { usuarioId } = await proveedorBetterAuth.crearCuenta({ nombre: `Persona ${perfil ?? rol}`, correo, clave });
    const memberId = `mem_${randomUUID()}`;
    await db.insert(schema.member).values({ id: memberId, organizationId: organizacion, userId: usuarioId, role: rol });
    if (perfil) await db.insert(schema.memberProfile).values({ memberId, organizationId: organizacion, systemProfile: perfil });
    // La sesión del alta se creó sin membresía: se entra de nuevo.
    await db.delete(schema.session).where(d.eq(schema.session.userId, usuarioId));
    return { userId: usuarioId, memberId, correo, cookie: galletas(await entrar(correo, clave)) };
  }

  async function llamar(
    modulo: "miembro" | "contrasena", metodo: "GET" | "POST" | "DELETE", quien: Quien, id: string,
    cuerpo?: unknown, origen = BASE
  ) {
    const ruta = modulo === "miembro"
      ? await import("@/app/api/settings/team/[id]/route")
      : await import("@/app/api/settings/team/[id]/contrasena/route");
    const handler = (ruta as unknown as Record<string, Ruta>)[metodo]!;
    actual.cabeceras = new Headers({ cookie: quien.cookie, "content-type": "application/json", origin: origen });
    const res = await handler(
      new Request(`${BASE}/api/settings/team/${id}${modulo === "contrasena" ? "/contrasena" : ""}`, {
        method: metodo, headers: actual.cabeceras, body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      }),
      { params: Promise.resolve({ id }) },
    );
    return { status: res.status, cache: res.headers.get("cache-control"), body: await res.json() };
  }

  const quitar = (q: Quien, id: string, cobrosVistos = 0, nuevoResponsableId: string | null = null) =>
    llamar("miembro", "DELETE", q, id, { cobrosVistos, nuevoResponsableId });

  async function sesion(cookie: string) {
    const { sesionDeCabeceras } = await import("@/lib/auth/session");
    return sesionDeCabeceras(new Headers({ cookie }));
  }

  async function llaveDe(q: Quien) {
    const { crearLlave } = await import("@/server/api-v1/llaves");
    const r = await crearLlave({ organizationId: org, userId: q.userId, name: "QA", scopes: ["read"] });
    if (!("valor" in r)) throw new Error("sin llave");
    return r.valor;
  }

  async function appDe(q: Quien) {
    const { nuevoToken } = await import("@/server/oauth/nucleo");
    const token = nuevoToken("vat_");
    await db.insert(schema.oauthClient).values({ id: "cli_qa", organizationId: org, name: "App", redirectUris: [BASE] })
      .onConflictDoNothing();
    await db.insert(schema.oauthGrant).values({ id: "gr_qa", organizationId: org, clientId: "cli_qa", userId: q.userId, scopes: ["read"] });
    await db.insert(schema.oauthToken).values({
      id: "tk_qa", organizationId: org, grantId: "gr_qa", kind: "access", hash: token.hash, scopes: ["read"],
      expiresAt: new Date(Date.now() + 3_600_000),
    });
    return token.valor;
  }

  async function pedidoACargo(memberId: string, totalMinor = 1000) {
    const id = `ord_${randomUUID()}`;
    const contactId = `ct_${randomUUID()}`;
    await db.insert(schema.contact).values({ id: contactId, organizationId: org, waIdentity: contactId, name: "Cliente" });
    await db.insert(schema.customerOrder).values({
      id, organizationId: org, contactId, status: "confirmado", currency: "USD",
      subtotalMinor: totalMinor, taxMinor: 0, totalMinor, collectionMode: "credito",
      collectionResponsibleMemberId: memberId,
    });
    return id;
  }

  it("solo el Propietario; nunca a sí mismo, a otro Propietario ni desde otro origen", async () => {
    const dueno = await persona("owner");
    const otroDueno = await persona("owner");
    const vendedor = await persona("member", "vendedor");
    const admin = await persona("member", "admin");
    for (const quien of [admin, vendedor]) {
      expect((await quitar(quien, admin.memberId)).status).toBe(403);
      expect((await llamar("contrasena", "POST", quien, admin.memberId)).status).toBe(403);
      expect((await llamar("miembro", "GET", quien, admin.memberId)).status).toBe(403);
    }
    for (const id of [dueno.memberId, otroDueno.memberId]) {
      expect((await quitar(dueno, id)).status).toBe(409);
      expect((await llamar("contrasena", "POST", dueno, id)).status).toBe(409);
    }
    expect((await llamar("contrasena", "POST", dueno, vendedor.memberId, undefined, "https://ajeno.test")).status).toBe(403);
    expect((await llamar("miembro", "DELETE", dueno, vendedor.memberId,
      { cobrosVistos: 0, nuevoResponsableId: null }, "https://ajeno.test")).status).toBe(403);
    expect(await db.select().from(schema.member)).toHaveLength(4);
  });

  it("aislamiento: no alcanza a personas de otro negocio", async () => {
    const dueno = await persona("owner");
    await db.insert(schema.organization).values({ id: "org_ajena", name: "Ajeno", slug: "ajena" });
    const ajena = await persona("member", undefined, "org_ajena");
    expect((await quitar(dueno, ajena.memberId)).status).toBe(404);
    expect((await llamar("contrasena", "POST", dueno, ajena.memberId)).status).toBe(404);
    expect((await entrar(ajena.correo, clave)).status).toBe(200);
  });

  it("quitar corta sesión, llave y OAuth al instante y conserva la cuenta y su nombre", async () => {
    const dueno = await persona("owner");
    const otra = await persona("member", "admin");
    const llave = await llaveDe(otra);
    const token = await appDe(otra);
    const { credencialPorValor } = await import("@/server/api-v1/handler");
    expect(await credencialPorValor(llave)).not.toBeNull();
    expect(await credencialPorValor(token)).not.toBeNull();
    expect(await sesion(otra.cookie)).not.toBeNull();

    expect((await quitar(dueno, otra.memberId)).status).toBe(200);

    expect(await sesion(otra.cookie)).toBeNull();
    expect(await credencialPorValor(llave)).toBeNull();
    expect(await credencialPorValor(token)).toBeNull();
    expect((await entrar(otra.correo, clave)).status).toBe(401);
    // Ni crea un negocio nuevo ni reabre el registro.
    expect((await auth("sign-up/email", { name: "X", email: otra.correo, password: clave })).status).toBe(403);
    expect(await db.select().from(schema.organization)).toHaveLength(1);
    const [fila] = await db.select().from(schema.user).where(d.eq(schema.user.id, otra.userId));
    expect(fila!.name).toBe("Persona admin");

    const { listarActividad } = await import("@/server/actividad/servicio");
    const { eventos, personas } = await listarActividad(org, { limite: 50, periodo: "todas" });
    expect(eventos.map((e) => e.frase).join("\n")).toContain("quitó del equipo a Persona admin");
    // La llave la creó quien ya no está: la constancia sigue diciendo su nombre.
    expect(eventos.some((e) => e.quien === "Persona admin")).toBe(true);
    expect(personas!.map((p) => p.nombre)).toContain("Persona admin");
  });

  it("volver a añadir reactiva con contraseña nueva y sin nada de lo anterior", async () => {
    const dueno = await persona("owner");
    const otra = await persona("member", "admin");
    await db.insert(schema.memberPermissionException)
      .values({ organizationId: org, memberId: otra.memberId, permissionKey: "equipo.alta", effect: "denegar" });
    const llave = await llaveDe(otra);
    await quitar(dueno, otra.memberId);
    const { POST } = await import("@/app/api/settings/team/route");
    actual.cabeceras = new Headers({ cookie: dueno.cookie });
    const res = await (POST as unknown as (r: Request) => Promise<Response>)(new Request(`${BASE}/api/settings/team`, {
      method: "POST", headers: actual.cabeceras,
      body: JSON.stringify({
        name: "Persona de vuelta", email: otra.correo.toUpperCase(), password: "otra-clave-nueva-2",
        perfil: { tipo: "sistema", clave: "vendedor" },
      }),
    }));
    expect(res.status).toBe(201);
    expect((await entrar(otra.correo, clave)).status).toBe(401);
    const temporal = galletas(await entrar(otra.correo, "otra-clave-nueva-2"));
    expect(await sesion(temporal)).toBeNull();
    const nueva = galletas(await auth("change-password",
      { currentPassword: "otra-clave-nueva-2", newPassword: "la-propia-de-vuelta-5" }, temporal));
    expect((await sesion(nueva))?.userId).toBe(otra.userId);
    expect(await sesion(otra.cookie)).toBeNull();
    const { credencialPorValor } = await import("@/server/api-v1/handler");
    expect(await credencialPorValor(llave)).toBeNull();
    expect(await db.select().from(schema.memberPermissionException)).toHaveLength(0);
    const perfiles = await db.select().from(schema.memberProfile);
    expect(perfiles.map((p) => p.systemProfile)).toEqual(["vendedor"]);
  });

  it("traspasa los cobros pendientes en la misma operación y avisa si la cuenta cambió", async () => {
    const dueno = await persona("owner");
    const otra = await persona("member", "vendedor");
    const relevo = await persona("member", "vendedor");
    const pedido = await pedidoACargo(otra.memberId);
    expect((await llamar("miembro", "GET", dueno, otra.memberId)).body).toEqual({ cobrosPendientes: 1 });
    expect((await quitar(dueno, otra.memberId, 1)).status).toBe(409);
    expect((await quitar(dueno, otra.memberId, 1, otra.memberId)).status).toBe(422);
    // Aparece otro entre abrir el diálogo y confirmar.
    const segundo = await pedidoACargo(otra.memberId);
    const viejo = await quitar(dueno, otra.memberId, 1, relevo.memberId);
    expect(viejo).toMatchObject({ status: 409, body: { error: { code: "cobros_pendientes", details: { cobrosPendientes: 2 } } } });
    expect(await sesion(otra.cookie)).not.toBeNull();
    expect((await quitar(dueno, otra.memberId, 2, relevo.memberId)).status).toBe(200);
    const filas = await db.select().from(schema.customerOrder).where(d.inArray(schema.customerOrder.id, [pedido, segundo]));
    expect(filas.map((f) => f.collectionResponsibleMemberId)).toEqual([relevo.memberId, relevo.memberId]);
  });

  /** Sujeta filas en otra transacción hasta `soltar()`: fija el orden de una carrera. */
  async function candado(consulta: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<unknown>) {
    let soltar!: () => void;
    const suelto = new Promise<void>((r) => (soltar = r));
    let tomado!: () => void;
    const listo = new Promise<void>((r) => (tomado = r));
    const tx = db.transaction(async (t) => { await consulta(t); tomado(); await suelto; });
    await listo;
    return async () => { soltar(); await tx; };
  }

  async function esperandoCandado(n: number) {
    for (let i = 0; i < 200; i++) {
      const [f] = await db.execute<{ n: number }>(d.sql`select count(*)::int as n from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`);
      if (f!.n >= n) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error("nadie quedó esperando el candado");
  }

  async function pedidoSinResponsable(memberId: string) {
    const id = await pedidoACargo(memberId);
    await db.update(schema.customerOrder).set({ collectionResponsibleMemberId: null });
    return id;
  }

  it("asignar un cobro mientras se quita a la persona: llega tarde y se rechaza", async () => {
    const dueno = await persona("owner");
    const otra = await persona("member", "vendedor");
    const id = await pedidoSinResponsable(otra.memberId);
    const { fijarResponsableCobro } = await import("@/server/orders/modalidades-cobro");
    const soltar = await candado((tx) =>
      tx.select().from(schema.session).where(d.eq(schema.session.userId, otra.userId)).for("update"));
    const retirada = quitar(dueno, otra.memberId);
    await esperandoCandado(1);
    const asignacion = fijarResponsableCobro({ organizationId: org, orderId: id, actorUserId: dueno.userId, responsableMiembroId: otra.memberId });
    await esperandoCandado(2);
    await soltar();
    expect((await retirada).status).toBe(200);
    expect(await asignacion).toEqual({ ok: false, reason: "miembro_invalido" });
  });

  it("quitar mientras se le asigna un cobro: lo ve y pide relevo", async () => {
    const dueno = await persona("owner");
    const otra = await persona("member", "vendedor");
    const id = await pedidoSinResponsable(otra.memberId);
    const { fijarResponsableCobro } = await import("@/server/orders/modalidades-cobro");
    const soltar = await candado((tx) => tx.execute(d.sql`lock table order_change_event in exclusive mode`));
    const asignacion = fijarResponsableCobro({ organizationId: org, orderId: id, actorUserId: dueno.userId, responsableMiembroId: otra.memberId });
    await esperandoCandado(1);
    const retirada = quitar(dueno, otra.memberId);
    await esperandoCandado(2);
    await soltar();
    expect(await asignacion).toMatchObject({ ok: true });
    expect(await retirada).toMatchObject({ status: 409, body: { error: { code: "cobros_pendientes" } } });
  });

  it("con relevo, también pasan los pedidos ya saldados; los cancelados no", async () => {
    const dueno = await persona("owner");
    const otra = await persona("member", "vendedor");
    const relevo = await persona("member", "vendedor");
    await pedidoACargo(otra.memberId);
    const saldado = await pedidoACargo(otra.memberId, 0);
    const cancelado = await pedidoACargo(otra.memberId);
    await db.update(schema.customerOrder).set({ status: "cancelado" }).where(d.eq(schema.customerOrder.id, cancelado));
    expect((await quitar(dueno, otra.memberId, 1, relevo.memberId)).body).toEqual({ cobrosTraspasados: 1 });
    const de = async (id: string) => (await db.select().from(schema.customerOrder)
      .where(d.eq(schema.customerOrder.id, id)))[0]!.collectionResponsibleMemberId;
    expect(await de(saldado)).toBe(relevo.memberId);
    expect(await de(cancelado)).toBeNull();
  });

  async function altaPor(quien: Quien, datos: Record<string, unknown>) {
    const { POST } = await import("@/app/api/settings/team/route");
    actual.cabeceras = new Headers({ cookie: quien.cookie });
    const res = await (POST as unknown as (r: Request) => Promise<Response>)(new Request(`${BASE}/api/settings/team`, {
      method: "POST", headers: actual.cabeceras,
      body: JSON.stringify({ password: "otra-clave-nueva-2", perfil: { tipo: "sistema", clave: "vendedor" }, ...datos }),
    }));
    return { status: res.status, body: await res.json() };
  }

  it("un Admin no reactiva a quien quitó el Propietario; el Propietario sí, y el nombre no cambia", async () => {
    const dueno = await persona("owner");
    const admin = await persona("member", "admin");
    const otra = await persona("member", "vendedor");
    await quitar(dueno, otra.memberId);
    const intento = await altaPor(admin, { name: "Otro nombre", email: otra.correo });
    expect(intento).toMatchObject({ status: 403, body: { error: { code: "solo_propietario" } } });
    expect((await entrar(otra.correo, "otra-clave-nueva-2")).status).toBe(401);
    const vuelta = await altaPor(dueno, { name: "Otro nombre", email: otra.correo });
    expect(vuelta).toMatchObject({ status: 201, body: { reactivada: { nombre: "Persona vendedor" } } });
    const [fila] = await db.select().from(schema.user).where(d.eq(schema.user.id, otra.userId));
    expect(fila!.name).toBe("Persona vendedor");
  });

  /** Detiene la próxima comprobación de contraseña, ya leída la credencial. */
  async function pausarVerificacion() {
    const { getAuth } = await import("@/lib/auth");
    const { password } = await getAuth().$context;
    const original = password.verify;
    let seguir!: () => void;
    const permiso = new Promise<void>((r) => (seguir = r));
    let llegado!: () => void;
    const llego = new Promise<void>((r) => (llegado = r));
    password.verify = async (datos) => {
      password.verify = original;
      llegado();
      await permiso;
      return original(datos);
    };
    return { llego, seguir };
  }

  it("un inicio de sesión en vuelo al quitar no puede hacer nada más que mirar y salir", async () => {
    const dueno = await persona("owner");
    const otra = await persona("member", "vendedor");
    const pausa = await pausarVerificacion();
    const enVuelo = entrar(otra.correo, clave);
    await pausa.llego;
    expect((await quitar(dueno, otra.memberId)).status).toBe(200);
    pausa.seguir();
    const cookie = galletas(await enVuelo);
    expect(cookie).not.toBe("");
    expect(await sesion(cookie)).toBeNull();
    expect((await auth("update-user", { name: "Suplantado" }, cookie)).status).toBe(404);
    const cambio = await auth("change-password", { currentPassword: clave, newPassword: "nueva-clave-4" }, cookie);
    expect(cambio.status).toBe(403);
    expect((await auth("get-session", undefined, cookie)).status).toBe(200);
    expect((await auth("sign-out", {}, cookie)).status).toBe(200);
    const [fila] = await db.select().from(schema.user).where(d.eq(schema.user.id, otra.userId));
    expect(fila!.name).toBe("Persona vendedor");
  });

  it("solo existen las rutas de autenticación que la app usa", async () => {
    const otra = await persona("owner");
    for (const ruta of ["update-user", "change-email", "delete-user", "revoke-sessions", "revoke-session", "update-session", "verify-password", "request-password-reset"]) {
      expect((await auth(ruta, {}, otra.cookie)).status, ruta).toBe(404);
    }
    for (const ruta of ["list-sessions", "list-accounts", "ok"]) {
      expect((await auth(ruta, undefined, otra.cookie)).status, ruta).toBe(404);
    }
  });

  it("un cambio en vuelo no le gana a un restablecimiento", async () => {
    const dueno = await persona("owner");
    const otra = await persona("member", "vendedor");
    const pausa = await pausarVerificacion();
    const cambio = auth("change-password", { currentPassword: clave, newPassword: "del-intruso-1" }, otra.cookie);
    await pausa.llego;
    const restablecer = llamar("contrasena", "POST", dueno, otra.memberId);
    // Sin turno, aquí el restablecimiento ya habría terminado.
    await Promise.race([restablecer, new Promise((r) => setTimeout(r, 1000))]);
    pausa.seguir();
    await cambio;
    const temporal = ((await restablecer).body as { contrasena: string }).contrasena;
    expect((await entrar(otra.correo, "del-intruso-1")).status).toBe(401);
    expect((await entrar(otra.correo, temporal)).status).toBe(200);
    const [fila] = await db.select().from(schema.user).where(d.eq(schema.user.id, otra.userId));
    expect(fila!.mustChangePassword).toBe(true);
  });

  it("la misma contraseña en ancho completo no cuenta como nueva", async () => {
    const otra = await persona("owner");
    const ancha = [...clave].map((c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).join("");
    expect((await auth("change-password", { currentPassword: clave, newPassword: ancha }, otra.cookie)).status).toBe(400);
    const { validarCambio } = await import("@/lib/auth/cambio-de-contrasena");
    expect(validarCambio({ actual: clave, nueva: ancha, repetida: ancha })).toContain("distinta");
  });

  async function v1(token: string) {
    const me = await import("@/app/api/v1/me/route");
    const mcp = await import("@/app/api/v1/mcp/route");
    const h = { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" };
    const a = await (me.GET as unknown as (r: Request) => Promise<Response>)(new Request(`${BASE}/api/v1/me`, { headers: h }));
    const b = await (mcp.POST as unknown as (r: Request) => Promise<Response>)(new Request(`${BASE}/api/v1/mcp`, {
      method: "POST", headers: h, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }));
    return [a.status, b.status];
  }

  it("con cambio pendiente, OAuth (API v1 y MCP) y SSE quedan cortados", async () => {
    const dueno = await persona("owner");
    const otra = await persona("member", "admin");
    const token = await appDe(otra);
    // 137 — El token OAuth abre el MCP, no la API REST (403 wrong_channel).
    expect(await v1(token)).toEqual([403, 200]);
    const temporal = ((await llamar("contrasena", "POST", dueno, otra.memberId)).body as { contrasena: string }).contrasena;
    expect(await v1(token)).toEqual([401, 401]);
    const cookie = galletas(await entrar(otra.correo, temporal));
    const { GET, HEAD } = await import("@/app/api/events/route");
    for (const handler of [GET, HEAD]) {
      expect((await handler(new Request(`${BASE}/api/events`, { headers: { cookie } }))).status).toBe(401);
    }
  });

  it("con cambio pendiente ni el código ni el refresco se gastan", async () => {
    const dueno = await persona("owner");
    const otra = await persona("member", "admin");
    await appDe(otra);
    const { emitirCodigo, canjearCodigo, refrescar } = await import("@/server/oauth/servidor");
    const { createHash } = await import("node:crypto");
    const verifier = "v".repeat(50);
    const pedirCodigo = () => emitirCodigo({
      organizationId: org, clientId: "cli_qa", userId: otra.userId, scopes: ["read"], redirectUri: BASE,
      codeChallenge: createHash("sha256").update(verifier).digest("base64url"),
    });
    const canjear = (code: string) => canjearCodigo({ organizationId: org, clientId: "cli_qa", code, redirectUri: BASE, verifier });
    const par = await canjear(await pedirCodigo());
    if (!("refresh_token" in par)) throw new Error("sin tokens");
    const codigo = await pedirCodigo();
    const renovar = () => refrescar({ organizationId: org, clientId: "cli_qa", refresh: par.refresh_token });

    await llamar("contrasena", "POST", dueno, otra.memberId);
    for (let i = 0; i < 2; i++) {
      expect(await renovar()).toMatchObject({ error: "invalid_grant" });
      expect(await canjear(codigo)).toMatchObject({ error: "invalid_grant" });
    }
    await db.update(schema.user).set({ mustChangePassword: false }).where(d.eq(schema.user.id, otra.userId));
    expect(await renovar()).toHaveProperty("access_token");
    expect(await canjear(codigo)).toHaveProperty("access_token");
    const [app] = await db.select().from(schema.oauthGrant).where(d.eq(schema.oauthGrant.id, "gr_qa"));
    expect(app!.revokedAt).toBeNull();
  });

  it("restablecer obliga a cambiar la contraseña en el servidor, sin dejarla en la Actividad", async () => {
    const dueno = await persona("owner");
    const otra = await persona("member", "admin");
    const llave = await llaveDe(otra);
    const salida: string[] = [];
    const espias = (["log", "info", "warn", "error", "debug"] as const).map((n) =>
      vi.spyOn(console, n).mockImplementation((...a) => void salida.push(a.map(String).join(" "))));

    const res = await llamar("contrasena", "POST", dueno, otra.memberId);
    expect(res).toMatchObject({ status: 200, cache: "no-store" });
    const temporal = (res.body as { contrasena: string }).contrasena;
    expect(temporal).toHaveLength(16);
    expect(await sesion(otra.cookie)).toBeNull();
    expect((await entrar(otra.correo, clave)).status).toBe(401);
    const cookie = galletas(await entrar(otra.correo, temporal));

    const { requireSession } = await import("@/lib/auth/session");
    actual.cabeceras = new Headers({ cookie });
    await expect(requireSession()).rejects.toThrow("Cambia tu contraseña temporal");
    const { GET } = await import("@/app/api/settings/team/route");
    const api = await (GET as unknown as (r: Request) => Promise<Response>)(
      new Request(`${BASE}/api/settings/team`, { headers: actual.cabeceras }));
    expect(api.status).toBe(403);
    expect(await api.json()).toMatchObject({ error: { code: "password_change_required" } });
    expect((await auth("update-user", { name: "Otro", mustChangePassword: false }, cookie)).status).toBe(404);
    expect((await auth("get-session", undefined, cookie)).status).toBe(200);
    const { credencialPorValor } = await import("@/server/api-v1/handler");
    expect(await credencialPorValor(llave)).toBeNull();
    // La temporal otra vez no cuenta como crear la suya.
    expect((await auth("change-password", { currentPassword: temporal, newPassword: temporal }, cookie)).status).toBe(400);

    const cambio = await auth("change-password", { currentPassword: temporal, newPassword: "la-mia-de-verdad-3" }, cookie);
    expect(cambio.status).toBe(200);
    expect((await sesion(galletas(cambio)))?.userId).toBe(otra.userId);
    expect(await sesion(cookie)).toBeNull();
    expect(await credencialPorValor(llave)).not.toBeNull();

    espias.forEach((e) => e.mockRestore());
    const actividad = JSON.stringify(await db.select().from(schema.authorizationAudit));
    expect(actividad).toContain("acceso.contrasena_restablecida");
    expect(actividad).toContain("acceso.contrasena_cambiada");
    for (const secreto of [temporal, "la-mia-de-verdad-3"]) {
      expect(actividad).not.toContain(secreto);
      expect(salida.join("\n")).not.toContain(secreto);
    }
  });

  it("cambiar la propia cierra las otras sesiones aunque no se pida, y tiene límite", async () => {
    const otra = await persona("owner");
    const segunda = galletas(await entrar(otra.correo, clave));
    const mala = await auth("change-password", { currentPassword: "no-es-esta-1", newPassword: "nueva-clave-4" }, segunda);
    expect(mala.status).toBe(400);
    const bien = await auth("change-password", { currentPassword: clave, newPassword: "nueva-clave-4" }, segunda);
    expect(bien.status).toBe(200);
    expect(await sesion(otra.cookie)).toBeNull();
    expect((await sesion(galletas(bien)))?.userId).toBe(otra.userId);

    const { getAuth } = await import("@/lib/auth");
    await limpiarLimite();
    const estados: number[] = [];
    for (let i = 0; i < 11; i++) {
      estados.push((await getAuth().handler(new Request(`${BASE}/api/auth/change-password`, {
        method: "POST", headers: { "content-type": "application/json", origin: BASE, cookie: galletas(bien) },
        body: JSON.stringify({ currentPassword: "mala-mala-1", newPassword: "otra-otra-22" }),
      }))).status);
    }
    expect(estados.at(-1)).toBe(429);
  });

  /** Ocupa el turno de contraseñas hasta `soltar()`. */
  async function turnoOcupado() {
    const { conTurnoDeContrasena, LIMITES_DE_TURNO } = await import("@/lib/auth/turno-de-contrasena");
    const antes = { ...LIMITES_DE_TURNO };
    let soltar!: () => void;
    const tarea = conTurnoDeContrasena(() => new Promise<void>((r) => (soltar = r)));
    await new Promise((r) => setTimeout(r, 10));
    Object.assign(LIMITES_DE_TURNO, { esperaMs: 300, candadoMs: 300 });
    return async () => { soltar(); await tarea; Object.assign(LIMITES_DE_TURNO, antes); };
  }
  const enPlazo = <T,>(p: Promise<T>, ms = 3_000) =>
    Promise.race([p, new Promise<"colgado">((r) => setTimeout(() => r("colgado"), ms))]);

  it("el turno es solo de change-password y no se espera sin límite", async () => {
    const dueno = await persona("owner");
    const otra = await persona("member", "vendedor");
    const soltar = await turnoOcupado();
    try {
      const ajena = await enPlazo(auth("update-user", { name: "x" }, otra.cookie));
      expect(ajena === "colgado" ? ajena : ajena.status).toBe(404);
      const cambio = await enPlazo(auth("change-password", { currentPassword: clave, newPassword: "nueva-clave-4" }, otra.cookie));
      if (cambio === "colgado") throw new Error("colgado");
      expect(cambio.status).toBe(503);
      expect(await cambio.json()).toMatchObject({ code: "PASSWORD_BUSY" });
      const restablecer = await enPlazo(llamar("contrasena", "POST", dueno, otra.memberId));
      expect(restablecer).toMatchObject({ status: 503, body: { error: { code: "ocupado" } } });
    } finally {
      await soltar();
    }
    expect((await entrar(otra.correo, clave)).status).toBe(200);
  });

  it("restablecer no se queda esperando un candado de la base y suelta el turno", async () => {
    const dueno = await persona("owner");
    const otra = await persona("member", "vendedor");
    const { LIMITES_DE_TURNO } = await import("@/lib/auth/turno-de-contrasena");
    const antes = { ...LIMITES_DE_TURNO };
    Object.assign(LIMITES_DE_TURNO, { candadoMs: 300 });
    const soltar = await candado((tx) =>
      tx.select().from(schema.account).where(d.eq(schema.account.userId, otra.userId)).for("update"));
    try {
      expect(await enPlazo(llamar("contrasena", "POST", dueno, otra.memberId)))
        .toMatchObject({ status: 503, body: { error: { code: "ocupado" } } });
    } finally {
      await soltar();
      Object.assign(LIMITES_DE_TURNO, antes);
    }
    expect((await llamar("contrasena", "POST", dueno, otra.memberId)).status).toBe(200);
  });

  it("cambiar la contraseña sin cuerpo válido es 400 y no deja traza, con o sin sesión", async () => {
    const otra = await persona("owner");
    const { POST } = await import("@/app/api/auth/[...all]/route");
    const salida: string[] = [];
    const espias = (["log", "info", "warn", "error"] as const).map((n) =>
      vi.spyOn(console, n).mockImplementation((...a) => void salida.push(a.map(String).join(" "))));
    try {
      for (const cookie of ["", otra.cookie]) {
        for (const body of [undefined, "null", "[]", "{}", "{roto", '"texto"']) {
          await limpiarLimite();
          const res = await POST(new Request(`${BASE}/api/auth/change-password`, {
            method: "POST", body,
            headers: { "content-type": "application/json", origin: BASE, ...(cookie ? { cookie } : {}) },
          }));
          expect(res.status, `${body} ${cookie ? "con sesión" : "anónimo"}`).toBe(400);
        }
      }
    } finally {
      espias.forEach((e) => e.mockRestore());
    }
    expect(salida.join("\n")).not.toMatch(/TypeError|SyntaxError|nivel=error|\n\s+at /);
  });

  it("el traspaso anota los eventos en lotes que caben en Postgres", async () => {
    const dueno = await persona("owner");
    const otra = await persona("member", "vendedor");
    const relevo = await persona("member", "vendedor");
    await pedidoACargo(otra.memberId);
    // Más filas de las que caben en una sola inserción (65 535 parámetros).
    await db.execute(d.sql`insert into customer_order (id, organization_id, contact_id, status, currency, subtotal_minor, tax_minor, total_minor, collection_mode, collection_responsible_member_id)
      select 'ord_lote_' || n, organization_id, contact_id, status, currency, subtotal_minor, tax_minor, total_minor, collection_mode, collection_responsible_member_id
      from customer_order, generate_series(1, 13999) n`);
    await db.execute(d.sql`create table if not exists sentencias_qa (n int)`);
    await db.execute(d.sql`create or replace function contar_qa() returns trigger language plpgsql as 'begin insert into sentencias_qa values (1); return null; end'`);
    await db.execute(d.sql`create trigger contar_qa after insert on order_change_event for each statement execute function contar_qa()`);
    try {
      expect((await quitar(dueno, otra.memberId, 14000, relevo.memberId)).body).toEqual({ cobrosTraspasados: 14000 });
      const [f] = await db.execute<{ eventos: number; sentencias: number }>(d.sql`select
        (select count(*)::int from order_change_event) as eventos, (select count(*)::int from sentencias_qa) as sentencias`);
      expect(f).toEqual({ eventos: 14000, sentencias: 3 });
    } finally {
      await db.execute(d.sql`drop trigger contar_qa on order_change_event`);
      await db.execute(d.sql`drop table sentencias_qa`);
    }
  }, 120_000);

  it("toda alta desde Equipo obliga a crear la propia; el primer registro y las cuentas de antes no", async () => {
    await db.delete(schema.organization);
    const correoDueno = `${randomUUID()}@cuentas.invalid`;
    await limpiarLimite();
    const registro = await auth("sign-up/email", { name: "Dueña", email: correoDueno, password: clave });
    expect(registro.status).toBe(200);
    const debe = async (correo: string) => (await db.select({ debe: schema.user.mustChangePassword })
      .from(schema.user).where(d.eq(schema.user.email, correo)))[0]!.debe;
    expect(await debe(correoDueno)).toBe(false);
    const [propio] = await db.select().from(schema.member);
    org = propio!.organizationId;
    const dueno = { userId: propio!.userId, memberId: propio!.id, correo: correoDueno, cookie: galletas(await entrar(correoDueno, clave)) };
    const antigua = await persona("member", "vendedor");
    expect(await debe(antigua.correo)).toBe(false);

    const correo = `${randomUUID()}@cuentas.invalid`;
    expect((await altaPor(dueno, { name: "Nueva", email: correo })).status).toBe(201);
    expect(await debe(correo)).toBe(true);
    const cookie = galletas(await entrar(correo, "otra-clave-nueva-2"));
    expect(await sesion(cookie)).toBeNull();
    const cambio = await auth("change-password", { currentPassword: "otra-clave-nueva-2", newPassword: "la-mia-definitiva-6" }, cookie);
    expect((await sesion(galletas(cambio)))).not.toBeNull();
    expect(await debe(correo)).toBe(false);
  });
});
