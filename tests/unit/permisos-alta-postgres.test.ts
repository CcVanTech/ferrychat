import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 098 — Alta de cuentas por HTTP en Postgres aislado: cookie real de Better
 * Auth y handlers reales. Atomicidad, compensación y aislamiento.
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
  });
}

const actual = vi.hoisted(() => ({ cabeceras: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => actual.cabeceras }));

describe.skipIf(!URL_AISLADA)("alta de cuentas en Postgres aislado", () => {
  let db: ReturnType<typeof import("@/lib/db").getDb>;
  let schema: typeof import("@/lib/db").schema;
  let drizzle: typeof import("drizzle-orm");
  let org = "";
  const clave = "clave-de-pruebas-1";

  beforeAll(async () => {
    ({ schema } = await import("@/lib/db"));
    db = (await import("@/lib/db")).getDb();
    drizzle = await import("drizzle-orm");
  });

  beforeEach(async () => {
    await db.delete(schema.organization);
    await db.delete(schema.user);
    org = `org_${randomUUID()}`;
  });

  const limpiarLimite = async () => (await import("@/lib/rate-limit")).resetRateLimit();
  const correoNuevo = () => `${randomUUID()}@permisos.invalid`;
  const sistema = (c: string) => ({ tipo: "sistema", clave: c });

  async function negocio(politica = true) {
    await db.insert(schema.organization).values({ id: org, name: "Negocio QA", slug: org });
    if (politica) {
      await db.insert(schema.authorizationAudit).values({
        id: `aud_${randomUUID()}`, organizationId: org, actorType: "sistema",
        action: "autorizacion.politica_aplicada", result: "permitido",
      });
    }
  }

  async function persona(rol: string, perfil?: string) {
    await limpiarLimite();
    const { proveedorBetterAuth } = await import("@/lib/auth/proveedor");
    const { getAuth } = await import("@/lib/auth");
    const correo = correoNuevo();
    const { usuarioId } = await proveedorBetterAuth.crearCuenta({ nombre: `Persona ${perfil ?? rol}`, correo, clave });
    const memberId = `mem_${randomUUID()}`;
    await db.insert(schema.member).values({ id: memberId, organizationId: org, userId: usuarioId, role: rol });
    if (perfil) await db.insert(schema.memberProfile).values({ memberId, organizationId: org, systemProfile: perfil });
    const res = await getAuth().api.signInEmail({ body: { email: correo, password: clave }, asResponse: true });
    return { userId: usuarioId, memberId, correo, cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
  }

  async function alta(quien: { cookie: string }, extra: Record<string, unknown> = {}) {
    await limpiarLimite();
    const { POST } = await import("@/app/api/settings/team/route");
    actual.cabeceras = new Headers({ cookie: quien.cookie, "content-type": "application/json" });
    const res = await (POST as unknown as (r: Request) => Promise<Response>)(new Request("http://localhost:3000/api/settings/team", {
      method: "POST", headers: actual.cabeceras,
      body: JSON.stringify({ name: "Persona nueva", email: correoNuevo(), password: clave, ...extra }),
    }));
    return { status: res.status, body: (await res.json()) as { error?: { code: string; message: string } } };
  }

  /** Para comprobar que un rechazo no deja cuentas, membresías, perfiles ni actividad. */
  async function foto() {
    const n = async (t: Parameters<ReturnType<typeof db.select>["from"]>[0]) => (await db.select().from(t)).length;
    return [await n(schema.user), await n(schema.account), await n(schema.member), await n(schema.memberProfile),
      (await db.select().from(schema.authorizationAudit)
        .where(drizzle.eq(schema.authorizationAudit.action, "acceso.cuenta_creada"))).length];
  }

  it("Admin crea Vendedor y Bodega con perfil y actividad; nada más amplio", async () => {
    await negocio();
    const admin = await persona("member", "admin");
    for (const perfil of ["vendedor", "bodega"]) {
      const email = correoNuevo();
      expect((await alta(admin, { email, perfil: sistema(perfil) })).status).toBe(201);
      const [fila] = await db
        .select({ rol: schema.member.role, perfil: schema.memberProfile.systemProfile, memberId: schema.member.id })
        .from(schema.user)
        .innerJoin(schema.member, drizzle.eq(schema.member.userId, schema.user.id))
        .innerJoin(schema.memberProfile, drizzle.eq(schema.memberProfile.memberId, schema.member.id))
        .where(drizzle.eq(schema.user.email, email));
      expect(fila).toMatchObject({ rol: "member", perfil });
      const [evento] = await db.select().from(schema.authorizationAudit)
        .where(drizzle.eq(schema.authorizationAudit.targetId, fila!.memberId));
      expect(evento).toMatchObject({ action: "acceso.cuenta_creada", actorId: admin.userId, after: { perfilSistema: perfil } });
      expect(JSON.stringify(evento)).not.toContain("@");
    }
    const antes = await foto();
    await db.insert(schema.permissionProfile).values({ id: "pp_qa", organizationId: org, name: "Caja", origin: "personalizado" });
    for (const perfil of [sistema("admin"), sistema("supervisor"), { tipo: "personalizado", id: "pp_qa" }]) {
      expect((await alta(admin, { perfil })).status).toBe(403);
    }
    expect((await alta(admin)).status).toBe(422);
    expect(await foto()).toEqual(antes);
  });

  it("retirada la excepción, y con cualquier otro perfil: 403 sin residuos", async () => {
    await negocio();
    const admin = await persona("member", "admin");
    await db.insert(schema.memberPermissionException)
      .values({ organizationId: org, memberId: admin.memberId, permissionKey: "equipo.alta", effect: "denegar" });
    const resto = [];
    for (const perfil of ["supervisor", "vendedor", "bodega"]) resto.push(await persona("member", perfil));
    const antes = await foto();
    for (const quien of [admin, ...resto]) expect((await alta(quien, { perfil: sistema("vendedor") })).status).toBe(403);
    expect(await foto()).toEqual(antes);
  });

  it("el propietario asigna cualquiera; el correo repetido o inválido no deja residuos ni prefijo", async () => {
    await negocio();
    const dueno = await persona("owner");
    await db.insert(schema.permissionProfile).values({ id: "pp_qa", organizationId: org, name: "Caja", origin: "personalizado" });
    for (const perfil of [sistema("admin"), sistema("supervisor"), { tipo: "personalizado", id: "pp_qa" }]) {
      expect((await alta(dueno, { perfil })).status).toBe(201);
    }
    const antes = await foto();
    const repetido = await alta(dueno, { email: dueno.correo, perfil: sistema("vendedor") });
    expect(repetido).toMatchObject({ status: 409, body: { error: { code: "duplicate" } } });
    expect(repetido.body.error!.message).not.toContain("@");
    const malo = await alta(dueno, { email: "no-es-correo", perfil: sistema("vendedor") });
    expect(malo.body.error!.message).toBe("Escribe un correo válido");
    expect(await foto()).toEqual(antes);
  });

  it("un fallo a mitad borra la cuenta recién creada", async () => {
    await negocio();
    const dueno = await persona("owner");
    const antes = await foto();
    await db.execute(drizzle.sql`create or replace function qa_falla() returns trigger language plpgsql as $$ begin raise exception 'qa'; end $$`);
    await db.execute(drizzle.sql`create trigger qa_falla before insert on authorization_audit for each row execute function qa_falla()`);
    try {
      expect((await alta(dueno, { perfil: sistema("vendedor") })).status).toBe(500);
    } finally {
      await db.execute(drizzle.sql`drop trigger qa_falla on authorization_audit`);
    }
    expect(await foto()).toEqual(antes);
  });

  it("perfil de otra organización: 404 sin residuos", async () => {
    await negocio();
    const dueno = await persona("owner");
    await db.insert(schema.organization).values({ id: "org_ajena", name: "Ajena", slug: "ajena" });
    await db.insert(schema.permissionProfile).values({ id: "pp_ajeno", organizationId: "org_ajena", name: "Ajeno", origin: "personalizado" });
    const antes = await foto();
    expect((await alta(dueno, { perfil: { tipo: "personalizado", id: "pp_ajeno" } })).status).toBe(404);
    expect(await foto()).toEqual(antes);
  });

  it("sin política aplicada solo crea el propietario", async () => {
    await negocio(false);
    const dueno = await persona("owner");
    const admin = await persona("admin", "admin");
    expect((await alta(admin, { perfil: sistema("vendedor") })).status).toBe(403);
    expect((await alta(dueno)).status).toBe(201);
    expect((await alta(dueno, { perfil: sistema("bodega") })).status).toBe(201);
  });

  it("el primer registro del propietario no cambia", async () => {
    await limpiarLimite();
    const { proveedorBetterAuth } = await import("@/lib/auth/proveedor");
    const { usuarioId } = await proveedorBetterAuth.crearCuenta({ nombre: "Primera", correo: correoNuevo(), clave });
    const filas = await db.select().from(schema.member);
    expect(filas).toMatchObject([{ userId: usuarioId, role: "owner" }]);
    expect(await db.select().from(schema.memberProfile)).toHaveLength(0);
  });

  it("la actividad resuelve nombres al leer y queda neutra si la persona ya no está", async () => {
    await negocio();
    const dueno = await persona("owner");
    expect((await alta(dueno, { perfil: sistema("bodega") })).status).toBe(201);
    const { listarActividad } = await import("@/server/actividad/servicio");
    const leer = async () => (await listarActividad(org, { limite: 50, periodo: "todas", area: "equipo" })).eventos
      .find((e) => e.frase.includes("creó la cuenta"))!.frase;
    expect(await leer()).toBe("Persona owner creó la cuenta de Persona nueva con el perfil «Bodega».");
    await db.delete(schema.user).where(drizzle.ne(schema.user.id, dueno.userId));
    expect(await leer()).toContain("una persona que ya no está");
  });
});
