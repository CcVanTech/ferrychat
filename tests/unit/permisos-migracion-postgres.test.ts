import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NOMBRE_PERFIL_MIGRACION, PERMISOS_MIGRACION } from "@/lib/permisos/migracion";

/**
 * 098 — 2.1.4 sobre PostgreSQL 16 temporal (migraciones aplicadas).
 * C10-11: diagnóstico por defecto sin escribir, aplicación idempotente y
 * concurrente, sin ascensos, con D-4/D-5 visibles y auditoría sin PII.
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

describe.skipIf(!URL)("migración de perfiles 2.1.4 en Postgres aislado", () => {
  let db: typeof import("@/lib/db").getDb extends () => infer D ? D : never;
  let schema: typeof import("@/lib/db").schema;
  let ejecutarMigracion: typeof import("@/server/permisos/migracion").ejecutarMigracion;
  let confirmarRevision: typeof import("@/server/permisos/migracion").confirmarRevision;
  const usuarios: string[] = [];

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

  async function crearMiembro(organizationId: string, role: string, userId = `u_${randomUUID()}`) {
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

  async function contar(tabla: "memberProfile" | "permissionProfile" | "permissionReview" | "authorizationAudit" | "permissionProfileGrant") {
    const filas = await db.select().from(schema[tabla]);
    return filas.length;
  }

  beforeAll(async () => {
    const dbmod = await import("@/lib/db");
    db = dbmod.getDb();
    schema = dbmod.schema;
    const mig = await import("@/server/permisos/migracion");
    ejecutarMigracion = mig.ejecutarMigracion;
    confirmarRevision = mig.confirmarRevision;
  });

  beforeEach(async () => {
    await limpiar();
  });

  afterAll(async () => {
    await limpiar().catch(() => {});
  });

  it("instalación vacía: diagnóstico pide revisión y no escribe nada", async () => {
    const r = await ejecutarMigracion();
    expect(r).toMatchObject({
      modo: "diagnostico",
      aplicado: false,
      precondiciones: ["sin_organizacion"],
      entradas: [],
    });
    expect(await contar("memberProfile")).toBe(0);
    expect(await contar("permissionProfile")).toBe(0);
    expect(await contar("permissionReview")).toBe(0);
    expect(await contar("authorizationAudit")).toBe(0);
  });

  it("actualización completa: diagnóstico sin escritura, aplicación atómica, idempotente y con revisión auditada", async () => {
    const org = await crearOrg();
    const owner = await crearMiembro(org, "owner");
    const admin = await crearMiembro(org, "admin");
    const member = await crearMiembro(org, "member");
    const compuesto = await crearMiembro(org, "admin,member");
    const desconocido = await crearMiembro(org, "gerente");
    const mismoUsuario = `u_${randomUUID()}`;
    const ambiguoA = await crearMiembro(org, "member", mismoUsuario);
    const ambiguoB = await crearMiembro(org, "admin", mismoUsuario);
    const repetido = await crearMiembro(org, "member", owner.userId);

    const rolesAntes = await db.select({ id: schema.member.id, role: schema.member.role }).from(schema.member);
    const diag = await ejecutarMigracion();
    expect(diag.modo).toBe("diagnostico");
    expect(diag.aplicado).toBe(false);
    expect(diag.precondiciones).toEqual([]);
    expect(diag.conflictos).toEqual([]);
    expect(diag.resumen).toMatchObject({
      perfilesCreados: 1,
      asignacionesCreadas: 2,
      bloqueosRegistrados: 5,
      revisionCreada: true,
    });
    // Modo diagnóstico: cero escrituras.
    expect(await contar("memberProfile")).toBe(0);
    expect(await contar("permissionProfile")).toBe(0);
    expect(await contar("permissionReview")).toBe(0);
    expect(await contar("authorizationAudit")).toBe(0);

    const res = await ejecutarMigracion({ aplicar: true });
    expect(res).toMatchObject({
      modo: "aplicado",
      aplicado: true,
      organizacionId: org,
      precondiciones: [],
      conflictos: [],
      avisos: [],
    });
    expect(res.resumen).toEqual({
      perfilesCreados: 1,
      asignacionesCreadas: 2,
      bloqueosRegistrados: 5,
      revisionCreada: true,
      sinCambios: 0,
    });

    const [perfil] = await db.select().from(schema.permissionProfile);
    expect(perfil).toMatchObject({ organizationId: org, name: NOMBRE_PERFIL_MIGRACION, origin: "migracion" });
    const grants = await db.select().from(schema.permissionProfileGrant);
    expect(grants.map((g) => g.permissionKey).sort()).toEqual(PERMISOS_MIGRACION.map((c) => c.permiso).sort());
    expect(grants.map((g) => g.permissionKey)).not.toContain("abonos.anular");

    const asignaciones = await db.select().from(schema.memberProfile);
    const porMiembro = Object.fromEntries(asignaciones.map((a) => [a.memberId, a]));
    expect(porMiembro[owner.memberId]).toBeUndefined();
    expect(porMiembro[admin.memberId]).toMatchObject({ systemProfile: "admin", profileId: null, unassignedReason: null });
    expect(porMiembro[member.memberId]).toMatchObject({ systemProfile: null, profileId: perfil!.id, unassignedReason: null });
    expect(porMiembro[compuesto.memberId]).toMatchObject({ systemProfile: null, profileId: null, unassignedReason: "rol_compuesto" });
    expect(porMiembro[desconocido.memberId]).toMatchObject({ unassignedReason: "rol_desconocido" });
    expect(porMiembro[ambiguoA.memberId]).toMatchObject({ unassignedReason: "membresia_ambigua" });
    expect(porMiembro[ambiguoB.memberId]).toMatchObject({ unassignedReason: "membresia_ambigua" });
    expect(porMiembro[repetido.memberId]).toMatchObject({ unassignedReason: "membresia_repetida" });
    expect(asignaciones.every((a) => a.organizationId === org)).toBe(true);
    expect(asignaciones).toHaveLength(7);

    // Nadie gana rol ni se reescribe member.role.
    const rolesDespues = await db.select({ id: schema.member.id, role: schema.member.role }).from(schema.member);
    expect(rolesDespues.sort((a, b) => a.id.localeCompare(b.id))).toEqual(rolesAntes.sort((a, b) => a.id.localeCompare(b.id)));

    const [revision] = await db.select().from(schema.permissionReview);
    expect(revision).toMatchObject({ organizationId: org, confirmedAt: null });

    const auditoria = await db.select().from(schema.authorizationAudit);
    expect(auditoria).toHaveLength(7);
    expect(auditoria.every((a) => a.organizationId === org && a.actorType === "sistema" && a.actorId === null)).toBe(true);
    expect(auditoria.filter((a) => a.action === "migracion.asignada" && a.result === "permitido")).toHaveLength(2);
    expect(auditoria.filter((a) => a.action === "migracion.sin_asignar" && a.result === "denegado")).toHaveLength(5);
    const auditAdmin = auditoria.find((a) => a.targetId === admin.memberId);
    expect(auditAdmin?.after).toEqual({ perfilSistema: "admin" });
    const auditMember = auditoria.find((a) => a.targetId === member.memberId);
    expect(auditMember?.after).toEqual({ perfilId: perfil!.id });
    const auditBloqueado = auditoria.find((a) => a.targetId === compuesto.memberId);
    expect(auditBloqueado?.after).toEqual({ motivo: "rol_compuesto" });
    // Sin PII en la auditoría (ni correos, ni nombres, ni @).
    expect(JSON.stringify(auditoria)).not.toContain("@");
    expect(JSON.stringify(auditoria)).not.toContain("Persona QA");

    // Ejecución repetida: mismo estado y sin auditoría duplicada.
    const otra = await ejecutarMigracion({ aplicar: true });
    expect(otra.aplicado).toBe(true);
    expect(otra.resumen).toEqual({
      perfilesCreados: 0,
      asignacionesCreadas: 0,
      bloqueosRegistrados: 0,
      revisionCreada: false,
      sinCambios: 7,
    });
    expect(await contar("permissionProfile")).toBe(1);
    expect(await contar("memberProfile")).toBe(7);
    expect(await contar("authorizationAudit")).toBe(7);

    // Confirmar la revisión: solo Propietario, auditado e idempotente.
    const conf = await confirmarRevision({ organizationId: org, userId: owner.userId });
    expect(conf).toEqual({ confirmada: true, sinCambios: false });
    const [revisada] = await db.select().from(schema.permissionReview);
    expect(revisada?.confirmedAt).toBeInstanceOf(Date);
    expect(revisada?.confirmedByUserId).toBe(owner.userId);
    const auditRevision = await db.select().from(schema.authorizationAudit);
    expect(auditRevision.filter((a) => a.action === "migracion.revision_confirmada")).toHaveLength(1);
    expect(await confirmarRevision({ organizationId: org, userId: owner.userId })).toEqual({
      confirmada: true,
      sinCambios: true,
    });
    expect((await db.select().from(schema.authorizationAudit)).filter((a) => a.action === "migracion.revision_confirmada")).toHaveLength(1);

    await expect(confirmarRevision({ organizationId: org, userId: admin.userId })).rejects.toMatchObject({
      status: 403,
      code: "forbidden",
    });
  });

  it("dos ejecuciones simultáneas se serializan: un solo perfil y un solo juego de filas", async () => {
    const org = await crearOrg();
    await crearMiembro(org, "owner");
    await crearMiembro(org, "admin");
    await crearMiembro(org, "member");
    const [a, b] = await Promise.all([ejecutarMigracion({ aplicar: true }), ejecutarMigracion({ aplicar: true })]);
    expect(a.aplicado && b.aplicado).toBe(true);
    const creados = [a, b].map((r) => r.resumen.asignacionesCreadas).sort((x, y) => x - y);
    expect(creados).toEqual([0, 2]);
    expect(await contar("permissionProfile")).toBe(1);
    expect(await contar("permissionProfileGrant")).toBe(PERMISOS_MIGRACION.length);
    expect(await contar("memberProfile")).toBe(2);
    expect(await contar("authorizationAudit")).toBe(2);
  });

  it("varias organizaciones (anomalía D-5): no elige ninguna y no asigna nada", async () => {
    const o1 = await crearOrg();
    const o2 = await crearOrg();
    await crearMiembro(o1, "owner");
    await crearMiembro(o2, "owner");
    await crearMiembro(o1, "member");
    const r = await ejecutarMigracion({ aplicar: true });
    expect(r).toMatchObject({
      aplicado: false,
      organizacionId: null,
      precondiciones: ["varias_organizaciones"],
      conflictos: [],
      entradas: [],
    });
    expect(await contar("memberProfile")).toBe(0);
    expect(await contar("permissionProfile")).toBe(0);
    expect(await contar("permissionReview")).toBe(0);
    expect(await contar("authorizationAudit")).toBe(0);
  });

  it("sin propietario exacto (D-4/D-5): no asigna ni asciende a nadie", async () => {
    const org = await crearOrg();
    await crearMiembro(org, "owner,admin");
    await crearMiembro(org, "admin");
    await crearMiembro(org, "member");
    const r = await ejecutarMigracion({ aplicar: true });
    expect(r).toMatchObject({ aplicado: false, precondiciones: ["sin_propietario"], entradas: [] });
    expect(await contar("memberProfile")).toBe(0);
    expect(await contar("permissionProfile")).toBe(0);
    expect(await contar("authorizationAudit")).toBe(0);
  });

  it("nombre de perfil de migración ocupado por uno personalizado: reporta conflicto sin escribir", async () => {
    const org = await crearOrg();
    await crearMiembro(org, "owner");
    await crearMiembro(org, "member");
    await db.insert(schema.permissionProfile).values({
      id: `pp_${randomUUID().replace(/-/g, "").slice(0, 20)}`,
      organizationId: org,
      name: NOMBRE_PERFIL_MIGRACION,
      origin: "personalizado",
    });
    const r = await ejecutarMigracion({ aplicar: true });
    expect(r).toMatchObject({
      aplicado: false,
      conflictos: ["perfil_migracion_ocupado"],
      entradas: [],
      precondiciones: [],
    });
    expect(await contar("permissionProfile")).toBe(1);
    expect(await contar("memberProfile")).toBe(0);
    expect(await contar("permissionReview")).toBe(0);
    expect(await contar("authorizationAudit")).toBe(0);
  });

  it("varios propietarios se conservan con aviso (D-2)", async () => {
    const org = await crearOrg();
    const owner1 = await crearMiembro(org, "owner");
    const owner2 = await crearMiembro(org, "owner");
    const r = await ejecutarMigracion({ aplicar: true });
    expect(r.avisos).toEqual(["varios_propietarios"]);
    expect(r.resumen.asignacionesCreadas).toBe(0);
    const filas = await db.select().from(schema.memberProfile);
    expect(filas).toHaveLength(0);
    expect(owner1.memberId).not.toBe(owner2.memberId);
  });
});
