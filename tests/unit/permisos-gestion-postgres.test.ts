import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ErrorAuditoria } from "@/lib/permisos/auditoria";
import { LIMITE_DENEGACIONES_POR_MINUTO } from "@/lib/permisos/auditoria";
import type { Concesion } from "@/lib/permisos/perfiles";

/**
 * 098 — Gestión de perfiles, excepciones y auditoría atómica sobre
 * PostgreSQL 16 temporal. Solo Propietario, aislamiento por organización,
 * negativas sin efectos, D-10 sin personalizados y `member.role` intacto.
 */

const URL = process.env.PERMISOS_TEST_DATABASE_URL;
if (URL) {
  Object.assign(process.env, {
    DATABASE_URL: URL,
    APP_BASE_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: "permisos-test-secret-123456789",
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
    META_WEBHOOK_VERIFY_TOKEN: "permisos-test",
  });
}

type MiembroCreado = { memberId: string; userId: string };

describe.skipIf(!URL)("gestión de perfiles y auditoría en Postgres aislado", () => {
  let db: ReturnType<typeof import("@/lib/db").getDb>;
  let sql: ReturnType<typeof import("@/lib/db").getSql>;
  let schema: typeof import("@/lib/db").schema;
  let gestion: typeof import("@/server/permisos/gestion");
  let migracion: typeof import("@/server/permisos/migracion");
  let auditoria: typeof import("@/server/permisos/auditoria");
  const usuarios: string[] = [];

  const actor = (orgId: string, m: MiembroCreado) => ({ organizationId: orgId, userId: m.userId });

  async function limpiar() {
    const { schema: s } = await import("@/lib/db");
    const { inArray } = await import("drizzle-orm");
    await db.delete(s.organization);
    if (usuarios.length > 0) await db.delete(s.user).where(inArray(s.user.id, usuarios));
    usuarios.length = 0;
  }

  async function crearOrg(id = `org_${randomUUID()}`) {
    await db.insert(schema.organization).values({ id, name: "Negocio QA", slug: id });
    return id;
  }

  async function crearMiembro(organizationId: string, role: string, userId = `u_${randomUUID()}`): Promise<MiembroCreado> {
    if (!usuarios.includes(userId)) {
      await db.insert(schema.user).values({
        id: userId,
        name: "Persona QA",
        email: `${userId}@permisos.invalid`,
      });
      usuarios.push(userId);
    }
    const memberId = `mem_${randomUUID()}`;
    await db.insert(schema.member).values({ id: memberId, organizationId, userId, role });
    return { memberId, userId };
  }

  async function fixture() {
    const orgId = await crearOrg();
    const owner = await crearMiembro(orgId, "owner");
    const admin = await crearMiembro(orgId, "admin");
    const member = await crearMiembro(orgId, "member");
    return { orgId, owner, admin, member };
  }

  const concesiones = (...permisos: string[]): Concesion[] =>
    permisos.map((permiso) => ({ permiso, alcance: "todos" }));

  async function filasAuditoria(orgId: string) {
    const { eq } = await import("drizzle-orm");
    return db.select().from(schema.authorizationAudit).where(eq(schema.authorizationAudit.organizationId, orgId));
  }

  beforeAll(async () => {
    const dbmod = await import("@/lib/db");
    db = dbmod.getDb();
    sql = dbmod.getSql();
    schema = dbmod.schema;
    gestion = await import("@/server/permisos/gestion");
    migracion = await import("@/server/permisos/migracion");
    auditoria = await import("@/server/permisos/auditoria");
  });

  beforeEach(async () => {
    await limpiar();
  });

  afterAll(async () => {
    await limpiar().catch(() => {});
  });

  it("solo Propietario gestiona: Admin y Member reciben 403 sin efectos, con denegación auditada y limitada", async () => {
    const { orgId, admin, member } = await fixture();
    for (const quien of [admin, member]) {
      await expect(gestion.estadoDeEquipo(actor(orgId, quien))).rejects.toMatchObject({
        status: 403,
        code: "forbidden",
      });
      await expect(
        gestion.crearPerfil(actor(orgId, quien), { nombre: "Caja", concesiones: concesiones("pedidos.ver") })
      ).rejects.toMatchObject({ status: 403, code: "forbidden" });
    }
    expect(await db.select().from(schema.permissionProfile)).toHaveLength(0);
    expect(await db.select().from(schema.memberProfile)).toHaveLength(0);

    const negadas = (await filasAuditoria(orgId)).filter((a) => a.action === "autorizacion.denegada");
    expect(negadas.length).toBeGreaterThan(0);
    expect(negadas.every((a) => a.result === "denegado" && a.permissionKey === "equipo.perfiles")).toBe(true);
    expect(negadas.every((a) => a.actorType === "sesion" && a.actorId === admin.userId || a.actorId === member.userId)).toBe(true);

    // Límite por actor y minuto para no inundar.
    const antes = negadas.filter((a) => a.actorId === admin.userId).length;
    for (let i = 0; i < LIMITE_DENEGACIONES_POR_MINUTO + 3; i++) {
      await expect(gestion.estadoDeEquipo(actor(orgId, admin))).rejects.toMatchObject({ status: 403 });
    }
    const despues = (await filasAuditoria(orgId)).filter(
      (a) => a.action === "autorizacion.denegada" && a.actorId === admin.userId && a.permissionKey === "equipo.perfiles"
    );
    expect(despues.length).toBeLessThanOrEqual(LIMITE_DENEGACIONES_POR_MINUTO);
    expect(despues.length).toBeGreaterThanOrEqual(antes);
  });

  it("CRUD de perfiles: validación, unicidad, auditoría sin PII y borrado bloqueado en uso", async () => {
    const { orgId, owner, member } = await fixture();
    const dueno = actor(orgId, owner);
    const nombreSentinela = "SENTINELA-5512345678-ana@ejemplo.test";

    const perfil = await gestion.crearPerfil(dueno, {
      nombre: nombreSentinela,
      concesiones: concesiones("pedidos.ver", "promociones.aplicar"),
    });
    expect(perfil).toMatchObject({ nombre: nombreSentinela, origen: "personalizado" });
    expect(perfil.permisos).toEqual(["pedidos.ver", "promociones.aplicar"]);

    const auditoriaCreado = await filasAuditoria(orgId);
    expect(auditoriaCreado).toHaveLength(1);
    expect(auditoriaCreado[0]).toMatchObject({
      action: "acceso.perfil_creado",
      result: "permitido",
      actorType: "sesion",
      actorId: owner.userId,
      targetType: "perfil",
      targetId: perfil.id,
      after: { permisos: ["pedidos.ver", "promociones.aplicar"] },
    });
    // El nombre puede estar en la tabla de perfiles, nunca en la auditoría.
    expect(JSON.stringify(auditoriaCreado)).not.toContain("SENTINELA");
    expect(JSON.stringify(auditoriaCreado)).not.toContain("5512345678");
    expect(JSON.stringify(auditoriaCreado)).not.toContain("@");

    await expect(gestion.crearPerfil(dueno, { nombre: nombreSentinela, concesiones: [] })).rejects.toMatchObject({
      status: 409,
      code: "nombre_duplicado",
    });

    const invalidos: [string, Concesion[], string][] = [
      ["protegido", concesiones("equipo.perfiles"), "protegido"],
      ["alta solo en Admin", concesiones("equipo.alta"), "solo_predefinidos"],
      ["D-10 abonos.anular", concesiones("abonos.anular"), "solo_predefinidos"],
      ["alcance reservado", [{ permiso: "pedidos.ver", alcance: "asignados" }], "alcance_no_disponible"],
      ["desconocido", concesiones("inventado.ver"), "desconocido"],
      ["repetido", concesiones("pedidos.ver", "pedidos.ver"), "repetido"],
    ];
    for (const [nombre, lista, motivo] of invalidos) {
      await expect(gestion.crearPerfil(dueno, { nombre, concesiones: lista }), nombre).rejects.toMatchObject({
        status: 422,
        code: "perfil_invalido",
        detalles: { errores: [{ permiso: expect.any(String), motivo }] },
      });
    }
    expect(await db.select().from(schema.permissionProfile)).toHaveLength(1);
    expect(await filasAuditoria(orgId)).toHaveLength(1);

    const editado = await gestion.editarPerfil(dueno, perfil.id, {
      nombre: "Caja chica",
      concesiones: concesiones("conversaciones.ver"),
    });
    expect(editado).toEqual({ id: perfil.id, nombre: "Caja chica", permisos: ["conversaciones.ver"], sinCambios: false });
    const grants = await db.select().from(schema.permissionProfileGrant);
    expect(grants.map((g) => g.permissionKey)).toEqual(["conversaciones.ver"]);
    const auditoriaEditado = await filasAuditoria(orgId);
    expect(auditoriaEditado).toHaveLength(2);
    expect(auditoriaEditado.find((a) => a.action === "acceso.perfil_editado")).toMatchObject({
      before: { permisos: ["pedidos.ver", "promociones.aplicar"] },
      after: { permisos: ["conversaciones.ver"] },
    });

    const igual = await gestion.editarPerfil(dueno, perfil.id, {
      nombre: "Caja chica",
      concesiones: concesiones("conversaciones.ver"),
    });
    expect(igual.sinCambios).toBe(true);
    expect(await filasAuditoria(orgId)).toHaveLength(2);

    // 123 — Con `base`: un guardado sobre datos viejos no pisa cambios ajenos; sin ella, como siempre.
    const vista = { nombre: "Caja chica", permisos: ["conversaciones.ver"] };
    const nuevo = { nombre: "Caja chica", concesiones: concesiones("conversaciones.ver", "contactos.ver") };
    await expect(gestion.editarPerfil(dueno, perfil.id, { ...nuevo, base: vista })).resolves.toMatchObject({ sinCambios: false });
    await expect(gestion.editarPerfil(dueno, perfil.id, { ...nuevo, base: vista })).resolves.toMatchObject({ sinCambios: true });
    await expect(gestion.editarPerfil(dueno, perfil.id, {
      nombre: "Caja chica", concesiones: concesiones("ventas.operar"), base: vista,
    })).rejects.toMatchObject({ status: 409, code: "perfil_cambiado" });
    await gestion.editarPerfil(dueno, perfil.id, { nombre: "Caja chica", concesiones: concesiones("conversaciones.ver") });

    const otro = await gestion.crearPerfil(dueno, { nombre: "Otra", concesiones: [] });
    await expect(
      gestion.editarPerfil(dueno, perfil.id, { nombre: "Otra", concesiones: concesiones("conversaciones.ver") })
    ).rejects.toMatchObject({ status: 409, code: "nombre_duplicado" });

    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "personalizado", id: perfil.id });
    await expect(gestion.borrarPerfil(dueno, perfil.id)).rejects.toMatchObject({
      status: 409,
      code: "perfil_en_uso",
    });
    expect((await db.select().from(schema.permissionProfile)).map((p) => p.id).sort()).toEqual([perfil.id, otro.id].sort());

    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "sin_asignar" });
    await expect(gestion.borrarPerfil(dueno, perfil.id)).resolves.toEqual({ ok: true });
    expect((await db.select().from(schema.permissionProfile)).map((p) => p.id)).toEqual([otro.id]);
    expect(await db.select().from(schema.permissionProfileGrant)).toHaveLength(0);
    expect((await filasAuditoria(orgId)).find((a) => a.action === "acceso.perfil_borrado")).toMatchObject({
      targetId: perfil.id,
      before: { permisos: ["conversaciones.ver"] },
    });
  });

  it("protege al propietario, no toca member.role y aplica reglas de excepciones (D-10)", async () => {
    const { orgId, owner, admin, member } = await fixture();
    const dueno = actor(orgId, owner);
    const ilegible = await crearMiembro(orgId, "gerente");
    const rowPropia = await crearMiembro(orgId, "member", owner.userId);

    await expect(
      gestion.asignarPerfil(dueno, owner.memberId, { tipo: "sistema", clave: "vendedor" })
    ).rejects.toMatchObject({ status: 409, code: "owner_protegido" });
    await expect(
      gestion.asignarPerfil(dueno, ilegible.memberId, { tipo: "sistema", clave: "vendedor" })
    ).rejects.toMatchObject({ status: 409, code: "rol_ilegible" });
    await expect(
      gestion.asignarPerfil(dueno, rowPropia.memberId, { tipo: "sistema", clave: "vendedor" })
    ).rejects.toMatchObject({ status: 409, code: "auto_cambio" });
    expect(await db.select().from(schema.memberProfile)).toHaveLength(0);

    const asignado = await gestion.asignarPerfil(dueno, member.memberId, { tipo: "sistema", clave: "vendedor" });
    expect(asignado.sinCambios).toBe(false);
    const [fila] = await db.select().from(schema.memberProfile);
    expect(fila).toMatchObject({
      memberId: member.memberId,
      organizationId: orgId,
      systemProfile: "vendedor",
      profileId: null,
      version: 1,
    });
    const [rol] = await db.select({ role: schema.member.role }).from(schema.member).where(
      (await import("drizzle-orm")).eq(schema.member.id, member.memberId)
    );
    expect(rol?.role).toBe("member"); // sin cambiar accesos activos de producción

    const rep = await gestion.asignarPerfil(dueno, member.memberId, { tipo: "sistema", clave: "vendedor" });
    expect(rep.sinCambios).toBe(true);
    expect((await filasAuditoria(orgId)).filter((a) => a.action === "acceso.perfil_asignado")).toHaveLength(1);

    const aAdmin = await gestion.asignarPerfil(dueno, member.memberId, { tipo: "sistema", clave: "admin" });
    expect(aAdmin.sinCambios).toBe(false);
    const [fila2] = await db.select().from(schema.memberProfile);
    expect(fila2).toMatchObject({ systemProfile: "admin", version: 2 });
    const [rol2] = await db.select({ role: schema.member.role }).from(schema.member).where(
      (await import("drizzle-orm")).eq(schema.member.id, member.memberId)
    );
    expect(rol2?.role).toBe("member");

    // Excepciones sobre Vendedor.
    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "sistema", clave: "vendedor" });
    const exc = await gestion.fijarExcepcion(dueno, member.memberId, { permiso: "inventario.precios", efecto: "permitir" });
    expect(exc).toEqual({ miembroId: member.memberId, permiso: "inventario.precios", efecto: "permitir", sinCambios: false });
    const [excFila] = await db.select().from(schema.memberPermissionException);
    expect(excFila).toMatchObject({ organizationId: orgId, memberId: member.memberId, permissionKey: "inventario.precios", effect: "permitir" });

    const igualExc = await gestion.fijarExcepcion(dueno, member.memberId, { permiso: "inventario.precios", efecto: "permitir" });
    expect(igualExc.sinCambios).toBe(true);
    await gestion.fijarExcepcion(dueno, member.memberId, { permiso: "inventario.precios", efecto: "denegar" });
    const auditExc = (await filasAuditoria(orgId)).filter((a) => a.permissionKey === "inventario.precios");
    // Dos transacciones pueden quedar en el mismo milisegundo; aquí se
    // comprueba qué se registró y su antes/después, no el desempate del reloj.
    expect(auditExc.map((a) => a.action).sort()).toEqual(["acceso.excepcion_cambiada", "acceso.excepcion_creada"]);
    expect(auditExc.find((a) => a.action === "acceso.excepcion_cambiada")).toMatchObject({
      before: { permisos: ["inventario.precios"], efecto: "permitir" },
      after: { permisos: ["inventario.precios"], efecto: "denegar" },
    });
    await gestion.fijarExcepcion(dueno, member.memberId, { permiso: "inventario.precios", efecto: "heredar" });
    expect(await db.select().from(schema.memberPermissionException)).toHaveLength(0);
    expect((await filasAuditoria(orgId)).find((a) => a.action === "acceso.excepcion_retirada")).toMatchObject({
      before: { permisos: ["inventario.precios"], efecto: "denegar" },
    });

    // Protegidos y límites de perfil.
    for (const [permiso, efecto, code] of [
      ["equipo.perfiles", "permitir", "permiso_protegido"],
      ["equipo.alta", "permitir", "excepcion_no_permitida"],
      ["abonos.anular", "permitir", "excepcion_no_permitida"],
    ] as const) {
      await expect(
        gestion.fijarExcepcion(dueno, member.memberId, { permiso, efecto })
      ).rejects.toMatchObject({ status: 422, code });
    }
    expect(await db.select().from(schema.memberPermissionException)).toHaveLength(0);

    // equipo.alta permitida sobre Admin; abonos.anular sobre Supervisor; D-10 sobre personalizado.
    await gestion.asignarPerfil(dueno, admin.memberId, { tipo: "sistema", clave: "admin" });
    await expect(
      gestion.fijarExcepcion(dueno, admin.memberId, { permiso: "equipo.alta", efecto: "permitir" })
    ).resolves.toMatchObject({ sinCambios: false });

    const custom = await gestion.crearPerfil(dueno, { nombre: "Personalizado", concesiones: concesiones("pedidos.ver") });
    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "personalizado", id: custom.id });
    await expect(
      gestion.fijarExcepcion(dueno, member.memberId, { permiso: "abonos.anular", efecto: "permitir" })
    ).rejects.toMatchObject({ status: 422, code: "solo_predefinidos" });
    await expect(
      gestion.fijarExcepcion(dueno, member.memberId, { permiso: "equipo.alta", efecto: "permitir" })
    ).rejects.toMatchObject({ status: 422, code: "solo_predefinidos" });

    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "sistema", clave: "supervisor" });
    await expect(
      gestion.fijarExcepcion(dueno, member.memberId, { permiso: "abonos.anular", efecto: "permitir" })
    ).resolves.toMatchObject({ sinCambios: false });

    // Sin perfil no hay excepciones; el propietario nunca las recibe.
    const sinAsignar = await crearMiembro(orgId, "member");
    await expect(
      gestion.fijarExcepcion(dueno, sinAsignar.memberId, { permiso: "pedidos.ver", efecto: "permitir" })
    ).rejects.toMatchObject({ status: 409, code: "sin_asignar" });
    await expect(
      gestion.fijarExcepcion(dueno, owner.memberId, { permiso: "pedidos.ver", efecto: "permitir" })
    ).rejects.toMatchObject({ status: 409, code: "owner_protegido" });

    const estado = await gestion.estadoDeEquipo(dueno);
    expect(estado.miembros.find((m) => m.id === member.memberId)).toMatchObject({
      esPropietario: false,
      perfil: { tipo: "sistema", clave: "supervisor" },
      excepciones: [{ permiso: "abonos.anular", efecto: "permitir" }],
    });
    expect(estado.perfiles.map((p) => p.id)).toEqual([custom.id]);

    // 123 — Cambiar de perfil conserva las excepciones; una inaplicable no concede.
    const anular = async () =>
      (await (await import("@/server/permisos/efectivos")).cargarEfectivosDeMiembro({
        organizationId: orgId, memberId: member.memberId,
      })).detalle.find((d) => d.permiso === "abonos.anular");
    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "sistema", clave: "vendedor" });
    expect(await db.select().from(schema.memberPermissionException).where(
      (await import("drizzle-orm")).eq(schema.memberPermissionException.memberId, member.memberId)
    )).toMatchObject([{ permissionKey: "abonos.anular", effect: "permitir" }]);
    // El módulo manda antes que la excepción: se enciende para observar la regla.
    const previo = process.env.PEDIDOS;
    process.env.PEDIDOS = "on";
    try {
      expect(await anular()).toMatchObject({ permitido: false, motivo: "excepcion_invalida" });
      await gestion.asignarPerfil(dueno, member.memberId, { tipo: "sistema", clave: "supervisor" });
      expect(await anular()).toMatchObject({ permitido: true });
    } finally {
      if (previo === undefined) delete process.env.PEDIDOS;
      else process.env.PEDIDOS = previo;
    }
  });

  it("123 — lote de excepciones: atómico, auditado, idempotente, con 409 y solo del propietario", async () => {
    const { orgId, owner, admin, member } = await fixture();
    const dueno = actor(orgId, owner);
    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "sistema", clave: "vendedor" });
    const base = { version: 1, excepciones: [] };
    const filas = () => db.select().from(schema.memberPermissionException);
    const auditadas = async () => (await filasAuditoria(orgId)).filter((a) => a.action.startsWith("acceso.excepcion"));

    // Fallo a mitad: la primera ya se escribió en la transacción y se revierte.
    await expect(gestion.fijarExcepciones(dueno, member.memberId, {
      base,
      cambios: [{ permiso: "resultados.ver", efecto: "permitir" }, { permiso: "equipo.perfiles", efecto: "permitir" }],
    })).rejects.toMatchObject({ status: 422, code: "permiso_protegido" });
    // Una «permitir» nueva sin su requisito se rechaza con el estado final.
    await expect(gestion.fijarExcepciones(dueno, member.memberId, {
      base,
      cambios: [{ permiso: "respuestas.gestionar", efecto: "permitir" }, { permiso: "conversaciones.ver", efecto: "denegar" }],
    })).rejects.toMatchObject({ status: 422, code: "requisito_ausente" });
    expect(await filas()).toHaveLength(0);
    expect(await auditadas()).toHaveLength(0);

    const lote = {
      base,
      cambios: [
        { permiso: "resultados.ver", efecto: "permitir" as const },
        { permiso: "pedidos.ver", efecto: "denegar" as const },
      ],
    };
    await expect(gestion.fijarExcepciones(dueno, member.memberId, lote)).resolves.toMatchObject({ cambiados: 2 });
    await expect(gestion.fijarExcepciones(dueno, member.memberId, lote)).resolves.toMatchObject({ cambiados: 0 });
    expect(await filas()).toHaveLength(2);
    expect(await auditadas()).toHaveLength(2);

    // Lo abierto quedó viejo: ni por excepciones ni por perfil se pisa.
    const otro = [{ permiso: "datos.exportar", efecto: "permitir" as const }];
    await expect(gestion.fijarExcepciones(dueno, member.memberId, { base, cambios: otro }))
      .rejects.toMatchObject({ status: 409, code: "persona_cambiada" });
    const vigentes = (await filas()).map((f) => ({ permiso: f.permissionKey, efecto: f.effect }));
    await expect(gestion.fijarExcepciones(dueno, member.memberId, { base: { version: 0, excepciones: vigentes }, cambios: otro }))
      .rejects.toMatchObject({ status: 409 });

    await expect(gestion.fijarExcepciones(actor(orgId, admin), member.memberId, { base, cambios: otro }))
      .rejects.toMatchObject({ status: 403 });
    await expect(gestion.fijarExcepciones(dueno, owner.memberId, { base, cambios: otro }))
      .rejects.toMatchObject({ status: 409, code: "owner_protegido" });
    const propia = await crearMiembro(orgId, "member", owner.userId);
    await expect(gestion.fijarExcepciones(dueno, propia.memberId, { base, cambios: otro }))
      .rejects.toMatchObject({ status: 409, code: "auto_cambio" });
    const ajena = await fixture();
    await expect(gestion.fijarExcepciones(dueno, ajena.member.memberId, { base, cambios: otro }))
      .rejects.toMatchObject({ status: 404 });
    expect(await filas()).toHaveLength(2);

    // Un personalizado sin el requisito no se puede crear.
    await expect(gestion.crearPerfil(dueno, { nombre: "Sin ver", concesiones: concesiones("pedidos.operar") }))
      .rejects.toMatchObject({ status: 422, message: "«Operar pedidos» necesita «Ver pedidos»" });
  });

  it("aislamiento entre organizaciones: nada cruza ni se elige por orden", async () => {
    const { orgId: o1, owner: owner1, admin: admin1, member: member1 } = await fixture();
    const o2 = await crearOrg();
    const owner2 = await crearMiembro(o2, "owner");
    const member2 = await crearMiembro(o2, "member");
    const dueno1 = actor(o1, owner1);
    const dueno2 = actor(o2, owner2);

    const p1 = await gestion.crearPerfil(dueno1, { nombre: "Caja", concesiones: concesiones("pedidos.ver") });
    const p2 = await gestion.crearPerfil(dueno2, { nombre: "Caja", concesiones: concesiones("conversaciones.ver") });
    await gestion.asignarPerfil(dueno1, member1.memberId, { tipo: "personalizado", id: p1.id });
    await gestion.asignarPerfil(dueno2, member2.memberId, { tipo: "personalizado", id: p2.id });

    await expect(
      gestion.asignarPerfil(dueno1, member2.memberId, { tipo: "sistema", clave: "vendedor" })
    ).rejects.toMatchObject({ status: 404, code: "not_found" });
    await expect(
      gestion.fijarExcepcion(dueno1, member2.memberId, { permiso: "pedidos.ver", efecto: "denegar" })
    ).rejects.toMatchObject({ status: 404, code: "not_found" });
    await expect(gestion.editarPerfil(dueno1, p2.id, { nombre: "Robado", concesiones: [] })).rejects.toMatchObject({
      status: 404,
      code: "not_found",
    });
    await expect(gestion.borrarPerfil(dueno1, p2.id)).rejects.toMatchObject({ status: 404, code: "not_found" });
    await gestion.asignarPerfil(dueno1, member1.memberId, { tipo: "personalizado", id: p1.id });
    await expect(
      gestion.asignarPerfil(dueno1, member1.memberId, { tipo: "personalizado", id: p2.id })
    ).rejects.toMatchObject({ status: 404, code: "perfil_no_encontrado" });

    const estado1 = await gestion.estadoDeEquipo(dueno1);
    expect(estado1.miembros.map((m) => m.id).sort()).toEqual(
      [owner1.memberId, admin1.memberId, member1.memberId].sort()
    );
    expect(estado1.perfiles.map((p) => p.id)).toEqual([p1.id]);

    const aud1 = await filasAuditoria(o1);
    const aud2 = await filasAuditoria(o2);
    expect(aud1.every((a) => a.organizationId === o1)).toBe(true);
    expect(aud2.every((a) => a.organizationId === o2)).toBe(true);
    expect(aud1.length).toBeGreaterThan(0);
    expect(aud2.length).toBeGreaterThan(0);
  });

  it("atomicidad: si auditar falla, el perfil y la asignación se revierten; detalle con PII se rechaza", async () => {
    const { orgId, owner, member } = await fixture();
    const dueno = actor(orgId, owner);
    const sentinela = "SENTINELA-ana@ejemplo.test";

    await expect(
      db.transaction((tx) =>
        auditoria.registrarAuditoria(tx, {
          organizationId: orgId,
          actor: { tipo: "sesion", id: owner.userId },
          accion: "acceso.perfil_creado",
          resultado: "permitido",
          antes: { nombre: sentinela, correo: sentinela } as never,
        })
      )
    ).rejects.toBeInstanceOf(ErrorAuditoria);
    expect(await filasAuditoria(orgId)).toHaveLength(0);

    await sql.unsafe(`
      CREATE OR REPLACE FUNCTION permisos_falla_auditoria() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'fallo_auditoria_prueba';
      END;
      $$ LANGUAGE plpgsql;
      DROP TRIGGER IF EXISTS permisos_falla_auditoria_trg ON authorization_audit;
      CREATE TRIGGER permisos_falla_auditoria_trg
        BEFORE INSERT ON authorization_audit
        FOR EACH ROW EXECUTE FUNCTION permisos_falla_auditoria();
    `);
    try {
      await expect(
        gestion.crearPerfil(dueno, { nombre: "No debe quedar", concesiones: concesiones("pedidos.ver") })
      ).rejects.toThrow();
      expect(await db.select().from(schema.permissionProfile)).toHaveLength(0);
      expect(await db.select().from(schema.permissionProfileGrant)).toHaveLength(0);

      await expect(
        gestion.asignarPerfil(dueno, member.memberId, { tipo: "sistema", clave: "vendedor" })
      ).rejects.toThrow();
      expect(await db.select().from(schema.memberProfile)).toHaveLength(0);
      expect(await filasAuditoria(orgId)).toHaveLength(0);
    } finally {
      await sql.unsafe(`
        DROP TRIGGER IF EXISTS permisos_falla_auditoria_trg ON authorization_audit;
        DROP FUNCTION IF EXISTS permisos_falla_auditoria();
      `);
    }

    const perfil = await gestion.crearPerfil(dueno, { nombre: "Ahora sí", concesiones: concesiones("pedidos.ver") });
    expect(perfil.nombre).toBe("Ahora sí");
    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "personalizado", id: perfil.id });
    expect(await db.select().from(schema.memberProfile)).toHaveLength(1);
    expect(await filasAuditoria(orgId)).toHaveLength(2);
  });

  it("consulta de auditoría: solo Propietario, paginada, con forma cerrada y sin revisión no confirmable", async () => {
    const { orgId, owner, admin } = await fixture();
    const dueno = actor(orgId, owner);
    await expect(migracion.confirmarRevision(dueno)).rejects.toMatchObject({ status: 409, code: "sin_revision" });

    await gestion.crearPerfil(dueno, { nombre: "Uno", concesiones: [] });
    await gestion.crearPerfil(dueno, { nombre: "Dos", concesiones: [] });

    const p1 = await gestion.listarAuditoria(dueno, { limite: 1, pagina: 1 });
    expect(p1.eventos).toHaveLength(1);
    expect(p1).toMatchObject({ pagina: 1, limite: 1, hayMas: true });
    const p2 = await gestion.listarAuditoria(dueno, { limite: 1, pagina: 2 });
    expect(p2.eventos).toHaveLength(1);
    expect(p2.hayMas).toBe(false);
    expect(p1.eventos[0]!.id).not.toBe(p2.eventos[0]!.id);
    const clavesPermitidas = new Set([
      "id", "createdAt", "actorTipo", "actorId", "accion", "permiso", "resultado",
      "objetivoTipo", "objetivoId", "antes", "despues",
      // Resueltos al leer; lo guardado sigue siendo solo ids y claves.
      "actor", "persona", "perfil",
    ]);
    for (const evento of [...p1.eventos, ...p2.eventos]) {
      expect(Object.keys(evento).every((k) => clavesPermitidas.has(k))).toBe(true);
    }
    expect([p1.eventos[0]!.perfil, p2.eventos[0]!.perfil].sort()).toEqual(["Dos", "Uno"]);
    expect(JSON.stringify(await filasAuditoria(orgId))).not.toMatch(/Uno|Dos|Persona QA/);
    expect(JSON.stringify([p1, p2])).not.toContain("@");

    await expect(gestion.listarAuditoria(actor(orgId, admin))).rejects.toMatchObject({
      status: 403,
      code: "forbidden",
    });
    const negadas = (await filasAuditoria(orgId)).filter(
      (a) => a.action === "autorizacion.denegada" && a.permissionKey === "auditoria.ver"
    );
    expect(negadas).toHaveLength(1);
  });
});
