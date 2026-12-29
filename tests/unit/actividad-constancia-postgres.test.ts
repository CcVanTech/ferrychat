import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ACCIONES_AUDITORIA } from "@/lib/permisos/auditoria";

/**
 * 124 — Atomicidad de la constancia: con la auditoría rechazando, ningún cambio
 * queda. Cada caso se repite después sin el bloqueo para probar que de verdad
 * anota su acción. Datos ficticios.
 */
const URL_PG = process.env.PERMISOS_TEST_DATABASE_URL;
if (URL_PG) {
  Object.assign(process.env, {
    DATABASE_URL: URL_PG,
    APP_BASE_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: "permisos-test-secret-123456789",
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
    META_WEBHOOK_VERIFY_TOKEN: "permisos-test",
    PEDIDOS: "on",
    AGENDA: "on",
    AGENTE_IA: "on",
  });
}

vi.mock("@/lib/meta/client", async (original) => ({
  ...(await original<object>()),
  graphRequest: async () => ({ id: "tpl_meta_ficticia", status: "PENDING" }),
}));

describe.skipIf(!URL_PG)("la constancia va en la misma transacción que el cambio", () => {
  const org = `org_${randomUUID()}`;
  const dueno = `u_${randomUUID()}`;
  const actor = { tipo: "sesion" as const, id: dueno };
  const sesion = { userId: dueno, organizationId: org, role: "owner" };
  let db: ReturnType<typeof import("@/lib/db").getDb>;
  let schema: typeof import("@/lib/db").schema;
  let drizzle: typeof import("drizzle-orm");

  beforeAll(async () => {
    const m = await import("@/lib/db");
    db = m.getDb();
    schema = m.schema;
    drizzle = await import("drizzle-orm");
    await db.insert(schema.organization).values({ id: org, name: "Negocio QA", slug: org });
    await db.insert(schema.user).values({ id: dueno, name: "Dana Ficticia", email: `${dueno}@ejemplo.test` });
    await db.insert(schema.member).values({ id: `mem_${dueno}`, organizationId: org, userId: dueno, role: "owner" });
  });

  afterAll(async () => {
    const { eq } = drizzle;
    await db.delete(schema.inventoryMovement).where(eq(schema.inventoryMovement.organizationId, org));
    await db.delete(schema.organization).where(eq(schema.organization.id, org));
    await db.delete(schema.user).where(eq(schema.user.id, dueno));
  });

  /** Todo lo que hay en la base, salvo la propia auditoría. */
  async function huella() {
    const { sql } = drizzle;
    const tablas = await db.execute<{ t: string }>(
      sql`select tablename as t from pg_tables where schemaname = 'public' and tablename <> 'authorization_audit' order by 1`);
    const partes: string[] = [];
    for (const { t } of tablas) {
      const [f] = await db.execute<{ h: string }>(
        sql`select md5(coalesce(string_agg(x::text, ',' order by x::text), '')) as h from ${sql.identifier(t)} x`);
      partes.push(`${t}:${f!.h}`);
    }
    return partes;
  }

  const anotadas = async () =>
    db.select({ id: schema.authorizationAudit.id, a: schema.authorizationAudit.action }).from(schema.authorizationAudit)
      .where(drizzle.eq(schema.authorizationAudit.organizationId, org));

  async function caso(acciones: string[], hacer: () => Promise<unknown>) {
    const { sql } = drizzle;
    const antes = await huella();
    await db.execute(sql`create or replace function qa_rechaza() returns trigger as $$ begin raise exception 'qa'; end $$ language plpgsql`);
    await db.execute(sql`create trigger qa_rechaza before insert on authorization_audit for each row execute function qa_rechaza()`);
    try {
      await expect(hacer(), acciones.join()).rejects.toThrow();
      expect(await huella(), acciones.join()).toEqual(antes);
    } finally {
      await db.execute(sql`drop trigger qa_rechaza on authorization_audit`);
      await db.execute(sql`drop function qa_rechaza()`);
    }
    const previas = new Set((await anotadas()).map((x) => x.id));
    const resultado = await hacer();
    const nuevas = (await anotadas()).filter((x) => !previas.has(x.id)).map((x) => x.a);
    for (const a of acciones) expect(nuevas, a).toContain(a);
    return resultado;
  }

  const pedir = (metodo: string, cuerpo?: unknown) =>
    new Request("http://localhost/x", { method: metodo, headers: { "content-type": "application/json" }, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}) });
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const primero = async (tabla: unknown) => {
    const t = tabla as typeof schema.kbEntry;
    return (await db.select({ id: t.id }).from(t).where(drizzle.eq(t.organizationId, org)).limit(1))[0]!.id;
  };

  it("cubre cada acción que se empezó a registrar", async () => {
    const cubiertas = new Set<string>();
    const probar = async (acciones: string[], hacer: () => Promise<unknown>) => {
      const r = await caso(acciones, hacer);
      acciones.forEach((a) => cubiertas.add(a));
      return r;
    };
    const svc = await import("@/server/orders/service");
    const n = { organizationId: org };
    const articulo = { ...n, sku: "QA-A", name: "Artículo QA", unit: "u", priceMinor: 100, taxRateBps: null, stock: 0, minimumStock: 0 };

    // Artículos
    await probar(["articulo.creado"], () => svc.createInventoryItem(articulo, dueno));
    const itemId = await primero(schema.inventoryItem);
    const cambiar = (patch: Record<string, unknown>) => svc.updateInventoryItem({ ...n, itemId, patch, actorUserId: dueno });
    await probar(["articulo.editado"], () => cambiar({ name: "Artículo QA 2" }));
    await probar(["articulo.precio_cambiado"], () => cambiar({ priceMinor: 200 }));
    await probar(["articulo.costo_cambiado"], () => cambiar({ costMinor: 90 }));
    await probar(["articulo.archivado"], () => cambiar({ active: false }));
    const fiscal = await import("@/server/orders/fiscal");
    const revision = (await fiscal.leerConfiguracionFiscal(org, itemId))!.revision;
    await probar(["articulo.impuestos_programados"], () =>
      fiscal.guardarConfiguracionFiscal(org, itemId, { zona: "America/Guayaquil", periodos: [], revision }, actor));
    await probar(["articulo.eliminado"], () => svc.deleteInventoryItem({ ...n, itemId, actorUserId: dueno }));

    // Categorías y familias
    const cat = await import("@/server/orders/categorias");
    await probar(["categoria.creada"], () => cat.crearCategoria({ ...n, name: "Categoría QA" }, actor));
    const categoryId = await primero(schema.inventoryCategory);
    await probar(["categoria.editada"], () => cat.actualizarCategoria({ ...n, categoryId, name: "Categoría QA 2" }, actor));
    await probar(["categoria.editada"], () => cat.ordenarCategorias({ ...n, ids: [categoryId] }, actor));
    await probar(["categoria.eliminada"], () => cat.eliminarCategoria({ ...n, categoryId }, actor));
    const fam = await import("@/server/orders/familias");
    await probar(["familia.creada"], () => fam.guardarFamilia({ ...n, nombre: { name: "Familia QA", nameKey: "familia qa" } }, actor));
    const familiaId = await primero(schema.inventoryFamily);
    await probar(["familia.editada"], () => fam.guardarFamilia({ ...n, id: familiaId, nombre: { name: "Familia QA 2", nameKey: "familia qa 2" } }, actor));
    await probar(["familia.eliminada"], () => fam.eliminarFamilia({ ...n, id: familiaId, moveTo: null, itemCount: 0, familyCount: 1 }, actor));

    // Promociones
    const promos = await import("@/server/promos");
    const { crearPromoSchema } = await import("@/server/promos-http");
    await probar(["promocion.creada"], () => promos.crearPromo(org, dueno, crearPromoSchema.parse({
      code: "QA10", kind: "percent", percentBps: 1000, appliesToAll: true, validFrom: "2030-01-01", validTo: "2030-12-31", timeZone: "UTC",
    })));
    const promoId = await primero(schema.promoCode);
    await probar(["promocion.desactivada"], () => promos.editarPromo(org, dueno, promoId, { active: false }));
    await probar(["promocion.activada"], () => promos.editarPromo(org, dueno, promoId, { active: true }));
    await probar(["promocion.editada"], () => promos.editarPromo(org, dueno, promoId, { description: "texto ficticio" }));
    await probar(["promocion.eliminada"], () => promos.eliminarPromo(org, promoId, actor));

    // Etapas, respuestas y conocimiento (handlers compartidos con la API)
    const etapas = await import("@/server/http/pipeline-stages");
    const etapa = await import("@/server/http/pipeline-stage");
    await probar(["etapa.creada"], () => etapas.POST(sesion, pedir("POST", { name: "Etapa QA" })));
    const etapaId = await primero(schema.pipelineStage);
    await probar(["etapa.editada"], () => etapa.PATCH(sesion, pedir("PATCH", { name: "Etapa QA 2" }), ctx(etapaId)));
    await probar(["etapa.eliminada"], () => etapa.DELETE(sesion, pedir("DELETE"), ctx(etapaId)));
    const resp = await import("@/server/quick-replies");
    await probar(["respuesta.creada"], () => resp.crearRespuesta(org, { atajo: "qa", texto: "ficticio" }, actor));
    const respId = await primero(schema.quickReply);
    await probar(["respuesta.editada"], () => resp.editarRespuesta(org, respId, { atajo: "qa2", texto: "ficticio" }, actor));
    await probar(["respuesta.eliminada"], () => resp.borrarRespuesta(org, respId, actor));
    await db.insert(schema.agentModule).values({ ...n, commercialEnabled: true, activated: false });
    const modulo = await import("@/server/agent/modulo");
    await probar(["agente.activado"], () => modulo.activarModuloPorResponsable({ ...n, userId: dueno, role: "owner" }));
    const kb = await import("@/server/http/kb");
    const entrada = await import("@/server/http/kb-entry");
    await probar(["conocimiento.creado"], () => kb.POST(sesion, pedir("POST", { kind: "block", content: "ficticio" })));
    const kbId = await primero(schema.kbEntry);
    await probar(["conocimiento.editado"], () => entrada.PATCH(sesion, pedir("PATCH", { content: "ficticio 2" }), ctx(kbId)));
    await probar(["conocimiento.eliminado"], () => entrada.DELETE(sesion, pedir("DELETE"), ctx(kbId)));

    // Ajustes
    const { constancia } = await import("@/server/actividad/constancia");
    const aj = (seccion: "empresa") => constancia(sesion, "ajustes.cambiados", { despues: { seccion } });
    const ajuste = (hacer: (que: ReturnType<typeof aj>) => Promise<unknown>) => probar(["ajustes.cambiados"], () => hacer(aj("empresa")));
    const neg = await import("@/server/orders/negocio");
    const { empresaSchema, impresionSchema } = await import("@/lib/negocio-ajustes");
    await ajuste((q) => neg.guardarAjustesDeEmpresa(org, empresaSchema.parse({}), q));
    await ajuste((q) => neg.guardarAjustesDeImpresion(org, impresionSchema.parse({}), q));
    const pagos = await import("@/server/orders/pagos");
    await ajuste((q) => pagos.guardarAjustesDePagos(org, { formas: [] } as never, q));
    const cobro = await import("@/server/orders/modalidades-cobro");
    await ajuste((q) => cobro.guardarModalidadPredeterminada(org, "credito", q));
    const marca = await import("@/server/branding");
    await ajuste(async (q) => marca.saveBranding(org, { ...(await marca.getBranding(org)), name: "Marca QA" }, q));
    const apariencia = await import("@/server/apariencia");
    const { APARIENCIA_POR_DEFECTO } = await import("@/lib/temas");
    await ajuste((q) => apariencia.guardarAparienciaDelNegocio(org, { ...APARIENCIA_POR_DEFECTO, tema: "papel" }, q));
    const ia = await import("@/server/ai/credentials");
    await ajuste((q) => ia.saveAiCredential({ ...n, provider: "openrouter", baseUrl: "https://ia.ejemplo.test", model: "m", token: "ficticio-1234" }, q));
    await ajuste((q) => ia.deleteAiCredential(org, q));
    const capi = await import("@/server/attribution/settings");
    await ajuste((q) => capi.saveCapiSettings({ ...n, datasetId: "1", token: "ficticio-1234", qualifiedStageId: null }, q));
    await ajuste((q) => capi.deleteCapiSettings(org, q));
    const zoom = await import("@/server/agenda/connectors/zoom-credentials");
    await ajuste((q) => zoom.saveZoomCredentials({ ...n, accountId: "a", clientId: "c", clientSecret: "ficticio" }, q));
    await ajuste((q) => zoom.deleteZoomCredentials(org, q));
    const google = await import("@/server/agenda/connectors/google-credentials");
    await ajuste((q) => google.saveGoogleCredentials({ ...n, clientId: "c", clientSecret: "ficticio", refreshToken: "ficticio" }, q));
    await ajuste((q) => google.deleteGoogleCredentials(org, q));
    const agenda = await import("@/server/agenda/settings");
    await ajuste((q) => agenda.upsertSettings(org, { slotMinutes: 45 }, q));
    const perfil = await import("@/server/http/agent-profile");
    await db.insert(schema.agentProfile).values({ id: `agp_${org}`, organizationId: org } as never);
    await probar(["ajustes.cambiados"], () => perfil.PUT(sesion, pedir("PUT", { name: "Agente QA" })));

    // Canales y plantillas
    const canal = (c: "whatsapp") => constancia(sesion, "canal.cambiado", { despues: { canal: c } });
    const enCanal = (hacer: (que: ReturnType<typeof canal>) => Promise<unknown>) => probar(["canal.cambiado"], () => hacer(canal("whatsapp")));
    const wa = await import("@/server/whatsapp/credentials");
    await enCanal((q) => wa.saveCredentials({ ...n, wabaId: "1", phoneNumberId: "2", token: "ficticio-1234" }, q));
    const plantillas = await import("@/server/whatsapp/templates");
    await probar(["plantilla.creada"], () => plantillas.createTemplate(org, { name: "qa", language: "es", category: "UTILITY", body: "Hola" }, actor));
    await enCanal((q) => wa.desconectarCanal(org, q));
    const igc = await import("@/server/instagram/credentials");
    await enCanal((q) => igc.saveInstagramCredentials({ ...n, source: "meta", igUserId: "3", accountRef: null, username: null, token: "ficticio-1234", webhookSecret: null }, q));
    const msg = await import("@/server/messenger/credentials");
    await enCanal((q) => msg.saveMessengerCredentials({ ...n, source: "meta", pageId: "4", pageName: null, accountRef: null, token: "ficticio-1234", webhookSecret: null }, q));
    const tt = await import("@/server/tiktok/credentials");
    await enCanal((q) => tt.saveTiktokCredentials({ ...n, accountRef: "5", username: null, token: "ficticio-1234", webhookSecret: null }, q));

    // Llaves y apps
    const llaves = await import("@/server/api-v1/llaves");
    await probar(["llave.creada"], () => llaves.crearLlave({ ...n, userId: dueno, name: "QA", scopes: ["read"] }));
    await probar(["llave.revocada"], async () => llaves.revocarLlave(org, await primero(schema.apiKey), dueno));
    const oauth = await import("@/server/oauth/servidor");
    await db.insert(schema.oauthClient).values({ id: `ocl_${org}`, organizationId: org, name: "App QA", redirectUris: [] } as never);
    await db.insert(schema.oauthGrant).values({ id: `ogr_${org}`, organizationId: org, clientId: `ocl_${org}`, userId: dueno, scopes: ["read"] } as never);
    await probar(["app.revocada"], () => oauth.revocarGrant(org, `ogr_${org}`, actor));

    // Conversaciones, exportaciones e importaciones
    await db.insert(schema.contact).values({ id: `ct_${org}`, organizationId: org, name: "Cliente Ficticio", waIdentity: `qa_${org}` });
    await db.insert(schema.conversation).values({ id: `cv_${org}`, organizationId: org, contactId: `ct_${org}` });
    const eliminar = await import("@/server/inbox/eliminar");
    await probar(["conversacion.eliminada"], () => eliminar.eliminarConversacion(org, `cv_${org}`, "hilo", dueno));
    const exportar = await import("@/server/actividad/exportacion");
    await probar(["datos.exportados"], () => exportar.anotarExportacion(sesion, "inventario", "a\n1\n"));
    const csv = await import("@/server/orders/inventario-csv");
    const { catalogoACsv } = await import("@/lib/inventario-csv");
    const archivo = catalogoACsv([{ ...articulo, sku: "QA-IMP", costMinor: null, active: true, updatedAt: new Date() } as never]);
    await probar(["datos.importados"], () => csv.aplicarImportacion({ ...n, actorUserId: dueno, csv: archivo, actualizarExistentes: false }));
    const contactos = await import("@/server/contacts-import");
    await probar(["datos.importados"], () => contactos.importContacts(org, [{ name: "Ficticia", phone: "15550000001" }], { aiPaused: true },
      (r) => constancia(sesion, "datos.importados", { despues: { tipoDatos: "contactos", cantidad: r.created } })));

    const nuevas = ACCIONES_AUDITORIA.slice(ACCIONES_AUDITORIA.indexOf("articulo.creado"));
    expect(nuevas.filter((a) => !cubiertas.has(a))).toEqual([]);
  }, 120_000);

  it("con PEDIDOS apagado no salen pedidos, inventario ni promociones", async () => {
    const { listarActividad } = await import("@/server/actividad/servicio");
    process.env.PEDIDOS = "";
    try {
      const r = await listarActividad(org, { limite: 100, periodo: "todas" });
      expect(r.areas).not.toContain("inventario");
      expect(r.eventos.filter((e) => e.area === "pedidos" || e.area === "inventario")).toEqual([]);
      expect(JSON.stringify(r)).not.toMatch(/inventario|promoción|categoría|familia|los ajustes de (Empresa|Pagos|Impresión)/i);
      expect(r.eventos.length).toBeGreaterThan(0);
    } finally {
      process.env.PEDIDOS = "on";
    }
  });

  it("importa el máximo de contactos en una transacción sin frenar lo demás", async () => {
    const { importContacts } = await import("@/server/contacts-import");
    const { IMPORT_MAX_ROWS } = await import("@/lib/contact-import");
    const filas = Array.from({ length: IMPORT_MAX_ROWS }, (_, i) => ({ name: `Ficticio ${i}`, phone: `1555${String(1_000_000 + i)}` }));
    // Duplicados contra la base y dentro del propio archivo.
    await importContacts(org, filas.slice(0, 500), { aiPaused: false });
    const esperas: number[] = [];
    let vivo = true;
    const vecino = (async () => {
      for (let i = 0; vivo; i++) {
        const t = performance.now();
        await db.insert(schema.contact).values({ id: `ct_v${i}_${org}`, organizationId: org, name: "Entrante", waIdentity: `vecino${i}_${org}` });
        esperas.push(performance.now() - t);
      }
    })();
    const inicio = performance.now();
    const r = await importContacts(org, [...filas, filas[1999]!], { aiPaused: true },
      (x) => ({ organizationId: org, actor, accion: "datos.importados", despues: { tipoDatos: "contactos", cantidad: x.created } }));
    const total = performance.now() - inicio;
    vivo = false;
    await vecino;
    process.stdout.write(`[medición] importar ${IMPORT_MAX_ROWS}: ${total.toFixed(0)} ms; escritura vecina máx ${Math.max(...esperas).toFixed(0)} ms (n=${esperas.length})\n`);
    expect(r.created).toBe(1500);
    expect(total).toBeLessThan(15_000);
    expect(Math.max(...esperas)).toBeLessThan(1_000);
  }, 60_000);
});
