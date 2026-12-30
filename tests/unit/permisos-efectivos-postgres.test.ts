import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PERMISOS } from "@/lib/permisos/catalogo";
import { AVISO_PERMISOS_PREPARATORIO } from "@/lib/permisos/etiquetas";

/**
 * 098 — 2.1.5 preparatorio: cargador de permisos efectivos sobre PostgreSQL
 * 16 temporal. Lee asignaciones vigentes en cada consulta (sin caché), usa el
 * evaluador único, respeta módulos y recorte de credencial, y no expone datos
 * de otro negocio.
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

const VENDEDOR = [
  "abonos.registrar",
  "contactos.editar",
  "contactos.ver",
  "conversaciones.responder",
  "conversaciones.ver",
  "envios.operar",
  "etiquetas.ver_saldo",
  "inventario.ver",
  "pedidos.operar",
  "pedidos.ver",
  "promociones.aplicar",
  "ventas.operar",
];
const BODEGA = ["envios.operar", "etiquetas.ver_saldo", "inventario.existencias", "inventario.ver"];

describe.skipIf(!URL)("permisos efectivos en Postgres aislado", () => {
  let db: ReturnType<typeof import("@/lib/db").getDb>;
  let schema: typeof import("@/lib/db").schema;
  let gestion: typeof import("@/server/permisos/gestion");
  let efectivos: typeof import("@/server/permisos/efectivos");
  const usuarios: string[] = [];
  const flagsPrevios = {
    PEDIDOS: process.env.PEDIDOS,
    AGENDA: process.env.AGENDA,
    API_V1: process.env.API_V1,
  };

  const actor = (orgId: string, m: { userId: string }) => ({ organizationId: orgId, userId: m.userId });
  // Los permisos del CRM; la delegación (143) se comprueba aparte.
  const ordenados = (lista: string[]) => lista.filter((p) => !p.startsWith("delegar.")).sort();
  const motivoDe = (ef: { detalle: { permiso: string; motivo: string }[] }, permiso: string) =>
    ef.detalle.find((d) => d.permiso === permiso)?.motivo;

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
    return { memberId, userId, role };
  }

  async function fixture() {
    const orgId = await crearOrg();
    const owner = await crearMiembro(orgId, "owner");
    const admin = await crearMiembro(orgId, "admin");
    const member = await crearMiembro(orgId, "member");
    return { orgId, owner, admin, member };
  }

  const concesiones = (...permisos: string[]) =>
    permisos.map((permiso) => ({ permiso, alcance: "todos" }));

  beforeAll(async () => {
    const dbmod = await import("@/lib/db");
    db = dbmod.getDb();
    schema = dbmod.schema;
    gestion = await import("@/server/permisos/gestion");
    efectivos = await import("@/server/permisos/efectivos");
    process.env.PEDIDOS = "on";
    process.env.AGENDA = "on";
    process.env.API_V1 = "on";
  });

  beforeEach(async () => {
    await limpiar();
    process.env.PEDIDOS = "on";
    process.env.AGENDA = "on";
    process.env.API_V1 = "on";
  });

  afterAll(async () => {
    await limpiar().catch(() => {});
    for (const [clave, valor] of Object.entries(flagsPrevios)) {
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    }
  });

  it("sin perfil, owner, roles, límites y módulos: evalúa con el evaluador único", async () => {
    const { orgId, owner, admin, member } = await fixture();
    const dueno = actor(orgId, owner);
    const supervisor = await crearMiembro(orgId, "member");
    const vendedor = await crearMiembro(orgId, "member");
    const bodega = await crearMiembro(orgId, "member");
    const compuesto = await crearMiembro(orgId, "admin,member");
    const desconocido = await crearMiembro(orgId, "gerente");

    // Sin perfil: sin permisos, motivo sin_asignar.
    const sinPerfil = await efectivos.cargarEfectivosDeMiembro({ organizationId: orgId, memberId: member.memberId });
    expect(sinPerfil.perfil).toBe("sin_asignar");
    expect(sinPerfil.permitidos).toEqual([]);
    expect(sinPerfil.detalle.every((d) => !d.permitido)).toBe(true);
    expect(motivoDe(sinPerfil, "conversaciones.ver")).toBe("sin_asignar");
    expect(motivoDe(sinPerfil, "equipo.perfiles")).toBe("protegido");

    // Propietario: todo el catálogo con los módulos encendidos, sin fila de perfil.
    const delDueno = await efectivos.cargarEfectivosDeMiembro({ organizationId: orgId, memberId: owner.memberId });
    expect(delDueno.perfil).toBe("propietario");
    expect(ordenados(delDueno.permitidos)).toEqual(ordenados([...PERMISOS]));
    expect(delDueno.modulos).toEqual({ pedidos: true, agenda: true, api: true });

    await gestion.asignarPerfil(dueno, admin.memberId, { tipo: "sistema", clave: "admin" });
    await gestion.asignarPerfil(dueno, supervisor.memberId, { tipo: "sistema", clave: "supervisor" });
    await gestion.asignarPerfil(dueno, vendedor.memberId, { tipo: "sistema", clave: "vendedor" });
    await gestion.asignarPerfil(dueno, bodega.memberId, { tipo: "sistema", clave: "bodega" });

    const delAdmin = await efectivos.cargarEfectivosDeMiembro({ organizationId: orgId, memberId: admin.memberId });
    expect(delAdmin.perfil).toBe("admin");
    expect(delAdmin.permitidos).toContain("abonos.anular");
    expect(delAdmin.permitidos).not.toContain("equipo.perfiles");
    expect(delAdmin.permitidos).toContain("equipo.alta");
    expect(delAdmin.permitidos).not.toContain("marca.configurar");
    expect(delAdmin.permitidos).not.toContain("canales.configurar");

    await gestion.fijarExcepcion(dueno, admin.memberId, { permiso: "equipo.alta", efecto: "denegar" });
    const adminSinAlta = await efectivos.cargarEfectivosDeMiembro({ organizationId: orgId, memberId: admin.memberId });
    expect(adminSinAlta.permitidos).not.toContain("equipo.alta");
    await expect(
      gestion.fijarExcepcion(dueno, admin.memberId, { permiso: "equipo.perfiles", efecto: "permitir" })
    ).rejects.toMatchObject({ status: 422, code: "permiso_protegido" });

    const delVendedor = await efectivos.cargarEfectivosDeMiembro({ organizationId: orgId, memberId: vendedor.memberId });
    expect(ordenados(delVendedor.permitidos)).toEqual(ordenados(VENDEDOR));
    for (const prohibido of ["inventario.precios", "inventario.existencias", "datos.exportar", "resultados.ver", "abonos.anular", "negocio.configurar"]) {
      expect(delVendedor.permitidos, prohibido).not.toContain(prohibido);
    }

    // Excepción sobre Vendedor: permite precios y deniega pedidos.ver; D-10 sigue bloqueado.
    await gestion.fijarExcepcion(dueno, vendedor.memberId, { permiso: "inventario.precios", efecto: "permitir" });
    await gestion.fijarExcepcion(dueno, vendedor.memberId, { permiso: "pedidos.ver", efecto: "denegar" });
    const vendedorAjustado = await efectivos.cargarEfectivosDeMiembro({ organizationId: orgId, memberId: vendedor.memberId });
    expect(vendedorAjustado.permitidos).toContain("inventario.precios");
    expect(vendedorAjustado.permitidos).not.toContain("pedidos.ver");
    expect(motivoDe(vendedorAjustado, "pedidos.ver")).toBe("excepcion_denegada");

    await expect(
      gestion.fijarExcepcion(dueno, vendedor.memberId, { permiso: "abonos.anular", efecto: "permitir" })
    ).rejects.toMatchObject({ status: 422, code: "excepcion_no_permitida" });
    await expect(
      gestion.fijarExcepcion(dueno, vendedor.memberId, { permiso: "equipo.alta", efecto: "permitir" })
    ).rejects.toMatchObject({ status: 422, code: "excepcion_no_permitida" });

    // Aunque se escriba a mano una excepción fuera de límite, el evaluador la rechaza.
    await db.insert(schema.memberPermissionException).values({
      organizationId: orgId,
      memberId: vendedor.memberId,
      permissionKey: "abonos.anular",
      effect: "permitir",
    });
    const conExcepcionManual = await efectivos.cargarEfectivosDeMiembro({ organizationId: orgId, memberId: vendedor.memberId });
    expect(conExcepcionManual.permitidos).not.toContain("abonos.anular");
    expect(motivoDe(conExcepcionManual, "abonos.anular")).toBe("excepcion_invalida");

    // Supervisor anula abonos solo con excepción explícita.
    const delSupervisor = await efectivos.cargarEfectivosDeMiembro({ organizationId: orgId, memberId: supervisor.memberId });
    expect(delSupervisor.permitidos).not.toContain("abonos.anular");
    expect(delSupervisor.permitidos).toContain("resultados.ver");
    await gestion.fijarExcepcion(dueno, supervisor.memberId, { permiso: "abonos.anular", efecto: "permitir" });
    const supervisorConExcepcion = await efectivos.cargarEfectivosDeMiembro({ organizationId: orgId, memberId: supervisor.memberId });
    expect(supervisorConExcepcion.permitidos).toContain("abonos.anular");

    // Bodega: solo envíos y existencias; no conversaciones ni importes.
    const delBodega = await efectivos.cargarEfectivosDeMiembro({ organizationId: orgId, memberId: bodega.memberId });
    expect(ordenados(delBodega.permitidos)).toEqual(ordenados(BODEGA));
    expect(delBodega.permitidos).not.toContain("conversaciones.ver");

    // D-10 con personalizado: un grant escrito a mano no concede abonos.anular.
    const custom = await gestion.crearPerfil(dueno, { nombre: "Caja", concesiones: concesiones("pedidos.ver", "conversaciones.ver") });
    await gestion.asignarPerfil(dueno, bodega.memberId, { tipo: "personalizado", id: custom.id });
    await db.insert(schema.permissionProfileGrant).values({
      organizationId: orgId,
      profileId: custom.id,
      permissionKey: "abonos.anular",
      scope: "todos",
    });
    const delCustom = await efectivos.cargarEfectivosDeMiembro({ organizationId: orgId, memberId: bodega.memberId });
    expect(delCustom.perfil).toBe("personalizado");
    expect(ordenados(delCustom.permitidos)).toEqual(["conversaciones.ver", "pedidos.ver"]);
    expect(motivoDe(delCustom, "abonos.anular")).toBe("sin_permiso");

    // Roles ilegibles: nada, ni con perfil.
    for (const raro of [compuesto, desconocido]) {
      const ef = await efectivos.cargarEfectivosDeMiembro({ organizationId: orgId, memberId: raro.memberId });
      expect(ef.permitidos, raro.role).toEqual([]);
      expect(ef.detalle.every((d) => d.motivo === "rol_ilegible")).toBe(true);
    }

    // Módulos: apagar pedidos quita todos los permisos de ese módulo, también a owner.
    process.env.PEDIDOS = "off";
    const sinPedidos = await efectivos.cargarEfectivosDeMiembro({ organizationId: orgId, memberId: owner.memberId });
    expect(sinPedidos.modulos.pedidos).toBe(false);
    expect(motivoDe(sinPedidos, "pedidos.ver")).toBe("modulo_apagado");
    expect(motivoDe(sinPedidos, "inventario.precios")).toBe("modulo_apagado");
    expect(sinPedidos.permitidos).not.toContain("pedidos.ver");
    expect(sinPedidos.permitidos).toContain("conversaciones.ver");
    process.env.PEDIDOS = "on";
  });

  it("cambio y revocación entre dos consultas: sin caché de asignación, perfil, excepciones ni módulos", async () => {
    const { orgId, owner, member } = await fixture();
    const dueno = actor(orgId, owner);
    const pedir = () =>
      efectivos.cargarEfectivosDeMiembro({ organizationId: orgId, memberId: member.memberId });

    expect((await pedir()).permitidos).toEqual([]);

    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "sistema", clave: "vendedor" });
    expect(ordenados((await pedir()).permitidos)).toEqual(ordenados(VENDEDOR));

    await gestion.fijarExcepcion(dueno, member.memberId, { permiso: "pedidos.ver", efecto: "denegar" });
    expect((await pedir()).permitidos).not.toContain("pedidos.ver");
    await gestion.fijarExcepcion(dueno, member.memberId, { permiso: "pedidos.ver", efecto: "heredar" });
    expect(await pedir()).toMatchObject({ permitidos: expect.arrayContaining(["pedidos.ver"]) });

    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "sistema", clave: "bodega" });
    expect(ordenados((await pedir()).permitidos)).toEqual(ordenados(BODEGA));

    const custom = await gestion.crearPerfil(dueno, { nombre: "Solo ver", concesiones: concesiones("conversaciones.ver", "pedidos.ver") });
    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "personalizado", id: custom.id });
    expect(ordenados((await pedir()).permitidos)).toEqual(["conversaciones.ver", "pedidos.ver"]);

    await gestion.editarPerfil(dueno, custom.id, { nombre: "Solo ver", concesiones: concesiones("conversaciones.ver") });
    expect((await pedir()).permitidos).toEqual(["conversaciones.ver"]);

    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "sin_asignar" });
    const revocado = await pedir();
    expect(revocado.permitidos).toEqual([]);
    expect(motivoDe(revocado, "conversaciones.ver")).toBe("sin_asignar");

    // Módulos también se leen en cada consulta.
    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "sistema", clave: "vendedor" });
    process.env.PEDIDOS = "off";
    const sinModulo = await pedir();
    expect(motivoDe(sinModulo, "pedidos.ver")).toBe("modulo_apagado");
    expect(sinModulo.modulos.pedidos).toBe(false);
    process.env.PEDIDOS = "on";
    expect((await pedir()).permitidos).toContain("pedidos.ver");
  });

  it("143 — la migración deja a los perfiles existentes delegando lo que ya podían, y es re-ejecutable", async () => {
    const { orgId, owner, member } = await fixture();
    const dueno = actor(orgId, owner);
    const { operacionesVigentes } = await import("@/server/permisos/politica");
    const profileId = `perm_${randomUUID()}`;
    await db.insert(schema.permissionProfile).values({ id: profileId, organizationId: orgId, name: "Ventas" });
    await db.insert(schema.permissionProfileGrant).values(
      ["pedidos.ver", "promociones.aplicar"].map((permissionKey) => ({ organizationId: orgId, profileId, permissionKey }))
    );
    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "personalizado", id: profileId });
    const vigentes = async () => {
      const efectivos = await (await import("@/server/permisos/efectivos"))
        .cargarEfectivosDeUsuario({ organizationId: orgId, userId: member.userId });
      return operacionesVigentes({ role: "member", efectivos }, ["orders_read", "promos_read", "catalog_read"]);
    };
    expect(await vigentes()).toEqual([]);
    const { readFileSync } = await import("node:fs");
    const { sql } = await import("drizzle-orm");
    const migracion = readFileSync("drizzle/0063_delegacion_por_operacion.sql", "utf8");
    await db.execute(sql.raw(migracion));
    await db.execute(sql.raw(migracion));
    // Sin `inventario.ver` en el perfil, delegar catálogo no lo concede.
    expect(await vigentes()).toEqual(["orders.read", "promotions.read"]);
  });

  it("recorte de credencial: solo recorta, exige módulo api y alcance admitido", async () => {
    const { orgId, owner, member } = await fixture();
    const dueno = actor(orgId, owner);
    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "sistema", clave: "vendedor" });
    const base = { organizationId: orgId, memberId: member.memberId };

    const soloLectura = await efectivos.cargarEfectivosDeMiembro({
      ...base,
      credencial: { alcances: ["read"] },
    });
    expect(ordenados(soloLectura.permitidos)).toEqual(
      ordenados(["conversaciones.ver", "contactos.ver", "ventas.operar"])
    );
    expect(motivoDe(soloLectura, "pedidos.ver")).toBe("credencial_insuficiente");
    expect(motivoDe(soloLectura, "conversaciones.responder")).toBe("credencial_insuficiente");

    const operar = await efectivos.cargarEfectivosDeMiembro({
      ...base,
      credencial: { alcances: ["operate", "send"] },
    });
    expect(ordenados(operar.permitidos)).toEqual(
      ordenados(["conversaciones.responder", "contactos.editar", "ventas.operar"])
    );

    const todos = await efectivos.cargarEfectivosDeMiembro({
      ...base,
      credencial: { alcances: ["read", "operate", "send", "configure"] },
    });
    expect(ordenados(todos.permitidos)).toEqual(
      ordenados(["conversaciones.ver", "conversaciones.responder", "contactos.ver", "contactos.editar", "ventas.operar"])
    );

    // Sin perfil, la credencial no concede nada (el perfil se evalúa antes).
    const sinPerfil = await crearMiembro(orgId, "member");
    const credencialSinPerfil = await efectivos.cargarEfectivosDeMiembro({
      organizationId: orgId,
      memberId: sinPerfil.memberId,
      credencial: { alcances: ["read", "operate", "send", "configure"] },
    });
    expect(credencialSinPerfil.permitidos).toEqual([]);
    expect(motivoDe(credencialSinPerfil, "conversaciones.ver")).toBe("sin_asignar");

    // Propietario con credencial: los protegidos y lo que no admite alcance quedan fuera.
    const ownerCred = await efectivos.cargarEfectivosDeMiembro({
      organizationId: orgId,
      memberId: owner.memberId,
      credencial: { alcances: ["read", "operate", "send", "configure"] },
    });
    expect(ownerCred.permitidos).not.toContain("equipo.perfiles");
    expect(ownerCred.permitidos).not.toContain("equipo.alta");
    expect(ownerCred.permitidos).not.toContain("pedidos.ver");
    expect(ownerCred.permitidos).toContain("conversaciones.ver");
    expect(ownerCred.permitidos).toContain("agente.configurar");
    expect(motivoDe(ownerCred, "equipo.perfiles")).toBe("credencial_insuficiente");

    // Módulo api apagado: con credencial todo deniega por modulo_apagado.
    process.env.API_V1 = "off";
    const sinApi = await efectivos.cargarEfectivosDeMiembro({
      ...base,
      credencial: { alcances: ["read", "operate", "send", "configure"] },
    });
    expect(sinApi.modulos.api).toBe(false);
    expect(sinApi.permitidos).toEqual([]);
    expect(sinApi.detalle.every((d) => d.motivo === "modulo_apagado")).toBe(true);
    process.env.API_V1 = "on";

    // Sin credencial, la consulta siguiente vuelve a los permisos de la persona.
    expect(ordenados((await efectivos.cargarEfectivosDeMiembro(base)).permitidos)).toEqual(ordenados(VENDEDOR));
  });

  it("contexto validado, resolución de filas como la sesión, aislamiento y vista previa owner-only", async () => {
    const { orgId: o1, owner: owner1, admin: admin1, member: member1 } = await fixture();
    const o2 = await crearOrg();
    const member2 = await crearMiembro(o2, "member");
    const owner2 = await crearMiembro(o2, "owner");

    // Contexto inválido (sin tocar la base).
    for (const malo of [
      { organizationId: "org con espacio", memberId: member1.memberId },
      { organizationId: o1, memberId: "ana@ejemplo.test" },
      { organizationId: o1, memberId: member1.memberId, extra: true },
      { organizationId: o1, memberId: member1.memberId, credencial: { alcances: ["root"] } },
    ]) {
      await expect(efectivos.cargarEfectivosDeMiembro(malo as never), JSON.stringify(malo)).rejects.toMatchObject({
        status: 422,
        code: "contexto_invalido",
      });
    }

    // Cada negocio solo ve lo suyo; un miembro de otro negocio es 404.
    const p2valido = await gestion.crearPerfil(actor(o2, owner2), { nombre: "Ajeno válido", concesiones: concesiones("conversaciones.ver") });
    await gestion.asignarPerfil(actor(o2, owner2), member2.memberId, { tipo: "personalizado", id: p2valido.id });
    await expect(
      efectivos.cargarEfectivosDeMiembro({ organizationId: o1, memberId: member2.memberId })
    ).rejects.toMatchObject({ status: 404, code: "not_found" });
    await expect(
      efectivos.cargarEfectivosDeMiembro({ organizationId: o2, memberId: member1.memberId })
    ).rejects.toMatchObject({ status: 404, code: "not_found" });

    const ajenoEnO1 = await efectivos.cargarEfectivosDeUsuario({ organizationId: o1, userId: owner2.userId });
    expect(ajenoEnO1.permitidos).toEqual([]);
    expect(ajenoEnO1.perfil).toBe("sin_membresia");
    expect(ajenoEnO1.detalle.every((d) => d.motivo === "sin_membresia")).toBe(true);

    // Filas repetidas: conserva owner exacto; sin owner no elige un perfil.
    await crearMiembro(o1, "member", owner1.userId);
    const duplicadoOwner = await efectivos.cargarEfectivosDeUsuario({ organizationId: o1, userId: owner1.userId });
    expect(duplicadoOwner.perfil).toBe("propietario");
    expect(duplicadoOwner.permitidos).toContain("equipo.perfiles");

    const dueno1 = actor(o1, owner1);
    const memberDiscrepante = await crearMiembro(o1, "member");
    await crearMiembro(o1, "admin", memberDiscrepante.userId);
    const discrepante = await efectivos.cargarEfectivosDeUsuario({ organizationId: o1, userId: memberDiscrepante.userId });
    expect(discrepante.membresiaVigenteId).toBeNull();
    expect(discrepante.perfil).toBe("desconocido");
    expect(discrepante.permitidos).toEqual([]);

    const ilegible = await crearMiembro(o1, "admin,member");
    const delIlegible = await efectivos.cargarEfectivosDeUsuario({ organizationId: o1, userId: ilegible.userId });
    expect(delIlegible.permitidos).toEqual([]);
    expect(delIlegible.detalle.every((d) => d.motivo === "rol_ilegible")).toBe(true);

    // Vista previa owner-only, claramente prevista y sin datos personales.
    await gestion.asignarPerfil(dueno1, member1.memberId, { tipo: "sistema", clave: "vendedor" });
    const previa = await gestion.vistaPreviaEfectivosDeMiembro(dueno1, member1.memberId);
    expect(previa).toMatchObject({
      prevista: true,
      controlaOperaciones: false,
      aviso: AVISO_PERMISOS_PREPARATORIO,
      efectivos: { miembroId: member1.memberId, perfil: "vendedor" },
    });
    expect(ordenados(previa.efectivos.permitidos)).toEqual(ordenados(VENDEDOR));
    expect(JSON.stringify(previa)).not.toContain("@permisos.invalid");
    expect(JSON.stringify(previa)).not.toContain("Persona QA");

    // La vista previa también refleja el cambio en la siguiente petición.
    await gestion.asignarPerfil(dueno1, member1.memberId, { tipo: "sistema", clave: "bodega" });
    const previa2 = await gestion.vistaPreviaEfectivosDeMiembro(dueno1, member1.memberId);
    expect(ordenados(previa2.efectivos.permitidos)).toEqual(ordenados(BODEGA));

    // Solo Propietario; el miembro de otro negocio es 404.
    for (const quien of [admin1, member1]) {
      await expect(
        gestion.vistaPreviaEfectivosDeMiembro(actor(o1, quien), member1.memberId)
      ).rejects.toMatchObject({ status: 403, code: "forbidden" });
    }
    await expect(
      gestion.vistaPreviaEfectivosDeMiembro(dueno1, member2.memberId)
    ).rejects.toMatchObject({ status: 404, code: "not_found" });
  });

  it("no aplica una revisión vieja; activa en bloque y relee la revocación con la misma identidad", async () => {
    const { orgId, owner, member } = await fixture();
    const { aplicarPoliticaRevisada, confirmarRevision, ejecutarMigracion } = await import("@/server/permisos/migracion");
    const { cargarPolitica, politicaAplicada } = await import("@/server/permisos/politica");
    const dueno = actor(orgId, owner);
    await expect(aplicarPoliticaRevisada(dueno)).rejects.toMatchObject({ status: 409 });
    await ejecutarMigracion({ aplicar: true });
    await confirmarRevision(dueno);
    expect(await cargarPolitica(orgId, member.userId)).toBeNull();
    const ambiguo = await crearMiembro(orgId, "owner,admin");
    await expect(aplicarPoliticaRevisada(dueno)).rejects.toMatchObject({ status: 409, code: "requiere_revision" });
    expect(await politicaAplicada(orgId)).toBe(false);
    const { eq } = await import("drizzle-orm");
    await db.delete(schema.member).where(eq(schema.member.id, ambiguo.memberId));
    expect(await aplicarPoliticaRevisada(dueno)).toEqual({ activa: true, sinCambios: false });
    expect(await aplicarPoliticaRevisada(dueno)).toEqual({ activa: true, sinCambios: true });
    expect((await cargarPolitica(orgId, owner.userId))?.permitidos).toContain("equipo.perfiles");
    expect((await cargarPolitica(orgId, member.userId))?.permitidos).toContain("conversaciones.ver");
    await gestion.asignarPerfil(dueno, member.memberId, { tipo: "sin_asignar" });
    expect((await cargarPolitica(orgId, member.userId))?.permitidos).toEqual([]);
  });
});
