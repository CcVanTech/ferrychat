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
    const { getAuth } = await import("@/lib/auth");
    await limpiarLimite();
    return getAuth().handler(new Request(`${BASE}/api/auth/${ruta}`, {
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
    const nueva = galletas(await entrar(otra.correo, "otra-clave-nueva-2"));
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

  it("asignar un cobro a la vez que se quita a la persona no deja pedidos huérfanos", async () => {
    const dueno = await persona("owner");
    const otra = await persona("member", "vendedor");
    const id = await pedidoACargo(otra.memberId, 500);
    await db.update(schema.customerOrder).set({ collectionResponsibleMemberId: null });
    const { fijarResponsableCobro } = await import("@/server/orders/modalidades-cobro");
    const [asignacion, retirada] = await Promise.all([
      fijarResponsableCobro({ organizationId: org, orderId: id, actorUserId: dueno.userId, responsableMiembroId: otra.memberId }),
      quitar(dueno, otra.memberId),
    ]);
    const [fila] = await db.select().from(schema.customerOrder);
    // O llegó primero y la retirada pide elegir relevo, o llegó tarde y se rechaza.
    if (retirada.status === 409) expect(fila!.collectionResponsibleMemberId).toBe(otra.memberId);
    else expect(asignacion).toEqual({ ok: false, reason: "miembro_invalido" });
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
    expect((await auth("update-user", { name: "Otro", mustChangePassword: false }, cookie)).status).toBe(403);
    expect((await auth("list-sessions", undefined, cookie)).status).toBe(403);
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
    expect((await auth("update-user", { mustChangePassword: true }, galletas(cambio))).status).not.toBe(200);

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
});
