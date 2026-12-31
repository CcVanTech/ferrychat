import { definicionDeOperacion, expandirAlcances } from "@/lib/permisos/operaciones";
import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { CorreoDuplicado, type PuertoIdentidad } from "@/lib/permisos/identidad";
import { sesionDe } from "@/server/auth/sesion";

/**
 * 098 — Sustitución del proveedor de identidad. La misma batería corre contra
 * un doble en memoria y, si `PERMISOS_TEST_DATABASE_URL` apunta a un Postgres
 * AISLADO y ya migrado, contra el adaptador Better Auth (crea datos).
 */
// La matriz del consentimiento corre en una organización propia: se le dice a la app que es la suya.
const instancia = vi.hoisted(() => ({ org: null as string | null }));
vi.mock("@/server/bot/auth", async (original) => {
  const real = await original<typeof import("@/server/bot/auth")>();
  return { ...real, resolveInstanceOrg: async () => instancia.org ?? real.resolveInstanceOrg() };
});

// El POST del consentimiento lee la sesión de Next; aquí se le da la de la prueba.
const sesionDelConsentimiento = vi.hoisted(() => ({ actual: null as unknown }));
vi.mock("@/lib/auth/session", async (original) => {
  const real = await original<typeof import("@/lib/auth/session")>();
  return { ...real, requireSession: async () => sesionDelConsentimiento.actual ?? real.requireSession() };
});

type Arnes = {
  proveedor: PuertoIdentidad;
  iniciarSesion(correo: string, clave: string): Promise<Headers>;
  caducar(usuarioId: string): Promise<void>;
  /** El único negocio de la instalación; lo crea si aún no existe. */
  negocio(): Promise<string>;
  agregarMembresia(usuarioId: string, organizacionId: string, rol: string): Promise<void>;
};

function doble(): Arnes {
  const cuentas = new Map<string, { usuarioId: string; clave: string }>();
  const sesiones = new Map<string, { usuarioId: string; viva: boolean }>();
  const membresias: { usuarioId: string; membresiaId: string; organizacionId: string; rolBase: string }[] = [];
  return {
    proveedor: {
      async identidadDe(cabeceras) {
        const sesion = sesiones.get(cabeceras.get("cookie") ?? "");
        return sesion?.viva ? { usuarioId: sesion.usuarioId } : null;
      },
      async membresiasDe(usuarioId) {
        return membresias.filter((m) => m.usuarioId === usuarioId).map(({ usuarioId: _u, ...m }) => m);
      },
      async crearCuenta({ correo, clave }) {
        if (cuentas.has(correo)) throw new CorreoDuplicado();
        const usuarioId = randomUUID();
        cuentas.set(correo, { usuarioId, clave });
        return { usuarioId };
      },
      async cerrarSesiones(usuarioId) {
        for (const [k, s] of sesiones) if (s.usuarioId === usuarioId) sesiones.delete(k);
      },
      async eliminarCuenta(usuarioId) {
        for (const [correo, c] of cuentas) if (c.usuarioId === usuarioId) cuentas.delete(correo);
        for (const [k, s] of sesiones) if (s.usuarioId === usuarioId) sesiones.delete(k);
      },
    },
    async iniciarSesion(correo, clave) {
      const cuenta = cuentas.get(correo);
      if (cuenta?.clave !== clave) throw new Error("credenciales");
      const token = randomUUID();
      sesiones.set(token, { usuarioId: cuenta.usuarioId, viva: true });
      return new Headers({ cookie: token });
    },
    async caducar(usuarioId) {
      for (const s of sesiones.values()) if (s.usuarioId === usuarioId) s.viva = false;
    },
    async negocio() {
      return "org_unica";
    },
    async agregarMembresia(usuarioId, organizacionId, rolBase) {
      membresias.push({ usuarioId, organizacionId, rolBase, membresiaId: randomUUID() });
    },
  };
}

async function betterAuth(url: string): Promise<Arnes> {
  Object.assign(process.env, {
    APP_BASE_URL: "http://localhost:3000",
    DATABASE_URL: url,
    BETTER_AUTH_SECRET: "secreto-solo-de-pruebas",
    ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
    META_WEBHOOK_VERIFY_TOKEN: "verificacion-de-pruebas",
  });
  const { proveedorBetterAuth } = await import("@/lib/auth/proveedor");
  const { getAuth } = await import("@/lib/auth");
  const { getDb, schema } = await import("@/lib/db");
  const { eq } = await import("drizzle-orm");
  return {
    proveedor: proveedorBetterAuth,
    async iniciarSesion(correo, clave) {
      const res = await getAuth().api.signInEmail({ body: { email: correo, password: clave }, asResponse: true });
      const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
      return new Headers({ cookie });
    },
    async caducar(usuarioId) {
      await getDb().update(schema.session).set({ expiresAt: new Date(0) }).where(eq(schema.session.userId, usuarioId));
    },
    async negocio() {
      const [existente] = await getDb().select({ id: schema.organization.id }).from(schema.organization).limit(1);
      if (existente) return existente.id;
      const id = `org_${randomUUID()}`;
      await getDb().insert(schema.organization).values({ id, name: "Prueba" });
      return id;
    },
    async agregarMembresia(usuarioId, organizationId, role) {
      await getDb().insert(schema.member).values({ id: `mbr_${randomUUID()}`, organizationId, userId: usuarioId, role });
    },
  };
}

function conformidad(nombre: string, crear: () => Promise<Arnes>, omitir = false) {
  describe.skipIf(omitir)(`puerto de identidad: ${nombre}`, () => {
    let a: Arnes;
    beforeAll(async () => {
      a = await crear();
    });

    async function cuenta() {
      const correo = `${randomUUID()}@ejemplo.test`;
      const clave = "clave-de-pruebas-1";
      const { usuarioId } = await a.proveedor.crearCuenta({ nombre: "Prueba", correo, clave });
      return { correo, clave, usuarioId };
    }

    it("sin sesión no hay identidad", async () => {
      expect(await a.proveedor.identidadDe(new Headers())).toBeNull();
    });

    it("una sesión vale hasta que caduca o se cierra", async () => {
      const c = await cuenta();
      const primera = await a.iniciarSesion(c.correo, c.clave);
      expect(await a.proveedor.identidadDe(primera)).toEqual({ usuarioId: c.usuarioId });
      await a.caducar(c.usuarioId);
      expect(await a.proveedor.identidadDe(primera)).toBeNull();
      const segunda = await a.iniciarSesion(c.correo, c.clave);
      await a.proveedor.cerrarSesiones(c.usuarioId);
      expect(await a.proveedor.identidadDe(segunda)).toBeNull();
    });

    it("el correo duplicado se distingue", async () => {
      const c = await cuenta();
      await expect(a.proveedor.crearCuenta({ nombre: "Otra", correo: c.correo, clave: c.clave })).rejects.toBeInstanceOf(CorreoDuplicado);
    });

    it("entrega las filas sin elegir y la sesión protege al propietario", async () => {
      const negocio = await a.negocio();
      const c = await cuenta();
      const cabeceras = await a.iniciarSesion(c.correo, c.clave);
      // El primer registro de una base vacía nace propietario: no sirve aquí.
      const empleado = (await a.proveedor.membresiasDe(c.usuarioId)).length === 0 ? c : await cuenta();
      const suyas = empleado === c ? cabeceras : await a.iniciarSesion(empleado.correo, empleado.clave);
      const sesion = () => sesionDe(a.proveedor, suyas);
      const como = (role: string) => ({ userId: empleado.usuarioId, organizationId: negocio, role });

      expect(await sesion()).toEqual({ falta: "organizacion" });
      await a.agregarMembresia(empleado.usuarioId, negocio, "admin,member");
      expect(await sesion()).toEqual({ falta: "organizacion" });
      await a.agregarMembresia(empleado.usuarioId, negocio, "member");
      expect(await sesion()).toEqual(como("member"));
      await a.agregarMembresia(empleado.usuarioId, negocio, "owner");
      expect(await sesion()).toEqual(como("owner"));
      expect(await a.proveedor.membresiasDe(empleado.usuarioId)).toHaveLength(3);
      expect(await sesionDe(a.proveedor, new Headers())).toEqual({ falta: "sesion" });
    });
  });
}

const URL_AISLADA = process.env.PERMISOS_TEST_DATABASE_URL;
conformidad("doble en memoria", async () => doble());
conformidad("Better Auth sobre Postgres aislado", () => betterAuth(URL_AISLADA!), !URL_AISLADA);

describe.skipIf(!URL_AISLADA)("API v1, OAuth y diagnóstico sobre Postgres aislado", () => {
  it("la llave y el token conservan al propietario duplicado y caen con un rol ilegible", async () => {
    const a = await betterAuth(URL_AISLADA!);
    process.env.API_V1 = "on";
    const { getDb, schema } = await import("@/lib/db");
    const { eq } = await import("drizzle-orm");
    const { crearLlave } = await import("@/server/api-v1/llaves");
    const { autenticarLlave } = await import("@/server/api-v1/handler");
    const oauth = await import("@/server/oauth/servidor");
    const { diagnosticoDeMigracion } = await import("@/server/permisos/diagnostico");

    const negocio = await a.negocio();
    const { usuarioId } = await a.proveedor.crearCuenta({
      nombre: "Prueba",
      correo: `${randomUUID()}@ejemplo.test`,
      clave: "clave-de-pruebas-1",
    });
    await getDb().delete(schema.member).where(eq(schema.member.userId, usuarioId));
    await a.agregarMembresia(usuarioId, negocio, "member");
    await a.agregarMembresia(usuarioId, negocio, "owner");

    const creada = await crearLlave({ organizationId: negocio, userId: usuarioId, name: "p", scopes: ["configure"] });
    if ("error" in creada) throw new Error(creada.error);
    const conLlave = () =>
      autenticarLlave(new Request("http://localhost/api/v1/me", { headers: { authorization: `Bearer ${creada.valor}` } }), "stages.write");

    const cliente = await oauth.registrarCliente(negocio, "app", ["https://app.ejemplo.test/cb"]);
    const verifier = "v".repeat(64);
    const code = await oauth.emitirCodigo({
      organizationId: negocio,
      clientId: cliente.id,
      userId: usuarioId,
      // Operaciones sin módulo: nada depende de las banderas del entorno.
      scopes: ["contacts.read", "stages.write"],
      redirectUri: "https://app.ejemplo.test/cb",
      codeChallenge: createHash("sha256").update(verifier).digest("base64url"),
    });
    const tokens = await oauth.canjearCodigo({
      organizationId: negocio,
      clientId: cliente.id,
      code,
      redirectUri: "https://app.ejemplo.test/cb",
      verifier,
    });
    if ("error" in tokens) throw new Error(tokens.descripcion);
    expect(tokens.scope).toBe("contacts.read stages.write");
    expect(await conLlave()).toMatchObject({ ctx: { role: "owner" } });

    await getDb().update(schema.member).set({ role: "owner,admin" }).where(eq(schema.member.userId, usuarioId));
    expect((await conLlave()) as Response).toHaveProperty("status", 401);
    expect(await oauth.refrescar({ organizationId: negocio, clientId: cliente.id, refresh: tokens.refresh_token })).toHaveProperty(
      "error",
      "invalid_grant"
    );

    // Anomalía: una segunda organización bloquea toda asignación, sin elegir.
    expect((await diagnosticoDeMigracion()).precondiciones).not.toContain("varias_organizaciones");
    await getDb().insert(schema.organization).values({ id: "org_anomalia", name: "Anómala" });
    expect(await diagnosticoDeMigracion()).toEqual({ precondiciones: ["varias_organizaciones"], avisos: [], destinos: [] });
    await getDb().delete(schema.organization).where(eq(schema.organization.id, "org_anomalia"));
  });

  it("el consentimiento concede según módulos, con y sin política, sin tocar marcas ajenas", async () => {
    const a = await betterAuth(URL_AISLADA!);
    process.env.API_V1 = "on";
    const { getDb, schema } = await import("@/lib/db");
    const { eq, inArray } = await import("drizzle-orm");
    const { scoped } = await import("@/lib/db/tenant");
    const oauth = await import("@/server/oauth/servidor");
    const { POST } = await import("@/app/api/oauth/authorize/route");
    const { cargarPolitica, ACCION_APLICAR_POLITICA } = await import("@/server/permisos/politica");
    const db = getDb();
    const auditoria = schema.authorizationAudit;
    const [propia, ajena] = [`org_consent_${randomUUID()}`, `org_ajena_${randomUUID()}`];
    const marca = (organizationId: string) => ({
      id: `aud_${randomUUID()}`, organizationId, actorType: "sistema" as const,
      action: ACCION_APLICAR_POLITICA, result: "permitido" as const,
    });
    /** Siempre por organización: nunca por acción a secas. */
    const marcasDe = (org: string) => scoped(auditoria.organizationId, org, eq(auditoria.action, ACCION_APLICAR_POLITICA));
    const leer = (org: string) => db.select().from(auditoria).where(marcasDe(org)).orderBy(auditoria.id);

    const { usuarioId } = await a.proveedor.crearCuenta({
      nombre: "Consentimiento", correo: `${randomUUID()}@ejemplo.test`, clave: "clave-de-pruebas-1",
    });
    try {
      await db.delete(schema.member).where(eq(schema.member.userId, usuarioId));
      await db.insert(schema.organization).values([{ id: propia, name: "Propia" }, { id: ajena, name: "Ajena" }]);
      await a.agregarMembresia(usuarioId, propia, "owner");
      // Marcas que ya estaban antes de la matriz, en la organización propia y en otra.
      await db.insert(auditoria).values([marca(propia), marca(ajena)]);
      const previas = { propia: await leer(propia), ajena: await leer(ajena) };
      instancia.org = propia;

      const regreso = "https://app.ejemplo.test/cb";
      const cliente = await oauth.registrarCliente(propia, "app", [regreso]);
      const verifier = "v".repeat(64);
      /** Como la pantalla: POST real, que es quien filtra los módulos apagados. */
      const consentir = async () => {
        const form = new URLSearchParams({
          response_type: "code", client_id: cliente.id, redirect_uri: regreso, scope: "read configure", decision: "permitir",
          code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
        });
        form.append("permiso", "read");
        form.append("permiso", "configure");
        const res = await POST(new Request("http://localhost:3000/api/oauth/authorize", {
          method: "POST",
          headers: { origin: "http://localhost:3000", "content-type": "application/x-www-form-urlencoded" },
          body: form.toString(),
        }));
        const code = new URL(res.headers.get("location")!).searchParams.get("code")!;
        return oauth.canjearCodigo({ organizationId: propia, clientId: cliente.id, code, redirectUri: regreso, verifier });
      };

      // Nada sale del entorno de quien corre la prueba: módulos y política se fijan aquí.
      vi.stubEnv("AGENTE_IA", "off");
      try {
        for (const conPolitica of [false, true]) {
          await db.delete(auditoria).where(marcasDe(propia));
          if (conPolitica) await db.insert(auditoria).values(marca(propia));
          const efectivos = await cargarPolitica(propia, usuarioId);
          expect(efectivos !== null).toBe(conPolitica);
          sesionDelConsentimiento.actual = { userId: usuarioId, organizationId: propia, role: "owner", efectivos };
          for (const agenda of ["off", "on"]) {
            vi.stubEnv("AGENDA", agenda);
            const tokens = await consentir();
            if ("error" in tokens) throw new Error(tokens.descripcion);
            // 143 — Se conceden operaciones, sin las de módulos apagados.
            const esperadas = expandirAlcances(["read", "configure"]).filter((op) => {
              const { modulo, rutas } = definicionDeOperacion(op);
              const deIa = rutas.some(([, ruta]) => /^v1\/(agent|ai|brain|knowledge)(\/|$)/.test(ruta));
              return !deIa && (agenda === "on" || modulo !== "agenda");
            });
            expect([conPolitica, agenda, tokens.scope]).toEqual([conPolitica, agenda, esperadas.join(" ")]);
            expect(esperadas.includes("bookings.read")).toBe(agenda === "on");
          }
          expect(await leer(ajena)).toEqual(previas.ajena);
        }
      } finally {
        // Las mismas filas que había, también si algo falló a mitad.
        await db.delete(auditoria).where(marcasDe(propia));
        await db.insert(auditoria).values(previas.propia);
        vi.unstubAllEnvs();
        sesionDelConsentimiento.actual = null;
        instancia.org = null;
      }
      expect(await leer(propia)).toEqual(previas.propia);
      expect(await leer(ajena)).toEqual(previas.ajena);
    } finally {
      instancia.org = null;
      await db.delete(schema.organization).where(inArray(schema.organization.id, [propia, ajena]));
      await a.proveedor.eliminarCuenta(usuarioId);
    }
  });

  // Organizaciones sintéticas: no es un caso de uso, comprueba que nada cruza.
  it("aislamiento: roles, perfiles, excepciones y auditoría no se mezclan", async () => {
    const a = await betterAuth(URL_AISLADA!);
    const { getDb, schema } = await import("@/lib/db");
    const { eq, inArray } = await import("drizzle-orm");
    const { rolVigente } = await import("@/server/api-v1/acceso");
    const db = getDb();
    const marca = randomUUID();
    const [o1, o2] = [`iso1_${marca}`, `iso2_${marca}`];
    const { usuarioId } = await a.proveedor.crearCuenta({
      nombre: "Prueba",
      correo: `${marca}@ejemplo.test`,
      clave: "clave-de-pruebas-1",
    });
    await db.delete(schema.member).where(eq(schema.member.userId, usuarioId));
    await db.insert(schema.organization).values([{ id: o1, name: "Uno" }, { id: o2, name: "Dos" }]);
    await db.insert(schema.member).values([
      { id: `m1_${marca}`, organizationId: o1, userId: usuarioId, role: "member" },
      { id: `m2_${marca}`, organizationId: o2, userId: usuarioId, role: "owner" },
    ]);
    expect(await rolVigente(usuarioId, o1)).toBe("member");
    expect(await rolVigente(usuarioId, o2)).toBe("owner");

    const [p1, p2] = [`p1_${marca}`, `p2_${marca}`];
    // El mismo nombre en cada negocio es válido.
    await db.insert(schema.permissionProfile).values([
      { id: p1, organizationId: o1, name: "Caja" },
      { id: p2, organizationId: o2, name: "Caja" },
    ]);
    const m1 = `m1_${marca}`;
    const cruces = [
      () => db.insert(schema.permissionProfileGrant).values({ organizationId: o2, profileId: p1, permissionKey: "pedidos.ver" }),
      () => db.insert(schema.memberProfile).values({ memberId: m1, organizationId: o2, systemProfile: "vendedor" }),
      () => db.insert(schema.memberProfile).values({ memberId: m1, organizationId: o1, profileId: p2 }),
      () =>
        db
          .insert(schema.memberPermissionException)
          .values({ organizationId: o2, memberId: m1, permissionKey: "pedidos.ver", effect: "denegar" }),
    ];
    for (const cruce of cruces) await expect(cruce()).rejects.toThrow();

    await db.insert(schema.memberProfile).values({ memberId: m1, organizationId: o1, profileId: p1 });
    await db.insert(schema.authorizationAudit).values(
      [o1, o2].map((organizationId) => ({
        id: `au_${organizationId}`,
        organizationId,
        actorType: "sistema" as const,
        action: "prueba",
        result: "permitido" as const,
      }))
    );
    // Borrar un negocio no toca al otro.
    await db.delete(schema.organization).where(eq(schema.organization.id, o2));
    const auditoria = await db
      .select({ org: schema.authorizationAudit.organizationId })
      .from(schema.authorizationAudit)
      .where(inArray(schema.authorizationAudit.organizationId, [o1, o2]));
    expect(auditoria).toEqual([{ org: o1 }]);
    expect(await rolVigente(usuarioId, o1)).toBe("member");
    await db.delete(schema.organization).where(eq(schema.organization.id, o1));
  });
});

describe("frontera del proveedor de identidad", () => {
  const SRC = path.resolve(import.meta.dirname, "../../src");
  const archivos = (dir: string): string[] =>
    readdirSync(dir).flatMap((nombre) => {
      const ruta = path.join(dir, nombre);
      if (statSync(ruta).isDirectory()) return archivos(ruta);
      return /\.(ts|tsx)$/.test(nombre) ? [ruta] : [];
    });

  it("solo src/lib/auth importa better-auth", () => {
    const culpables = archivos(SRC)
      .filter((f) => !f.startsWith(path.join(SRC, "lib", "auth") + path.sep))
      .filter((f) => /(from|import\()\s*["']better-auth/.test(readFileSync(f, "utf8")))
      .map((f) => path.relative(SRC, f));
    expect(culpables).toEqual([]);
  });

  it("el motor de permisos no depende de la app", () => {
    for (const f of archivos(path.join(SRC, "lib", "permisos"))) {
      const imports = [...readFileSync(f, "utf8").matchAll(/from\s+["']([^"']+)["']/g)].map((x) => x[1]!);
      expect(imports.filter((i) => !i.startsWith("./")), f).toEqual([]);
    }
  });
});
