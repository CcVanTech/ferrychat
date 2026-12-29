#!/usr/bin/env node
/**
 * Pruebas de integración del Pipeline (089) contra un Postgres aislado.
 *
 * Cubre el servicio `crearTrato` (detrás de POST /api/pipeline/leads): el
 * aislamiento por organización, que un contacto o una etapa de OTRO negocio no
 * cree un trato, que un trato nazca por la puerta de la bitácora (un evento de
 * nacimiento), y que el monto opcional se guarde sin tocar `stage_id`.
 *
 * Aplica las migraciones él mismo (la carpeta `drizzle/` está en la raíz del
 * repo) y limpia sus fixtures al terminar. NO usa `DATABASE_URL` a propósito.
 *
 * Uso:
 *   pnpm run-ts scripts/test-pipeline-postgres.mjs --db=postgres://...
 *   PIPELINE_TEST_DATABASE_URL=postgres://... pnpm run-ts scripts/test-pipeline-postgres.mjs
 */
import assert from "node:assert/strict";
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq, inArray, sql } from "drizzle-orm";
import * as schema from "../src/lib/db/schema.ts";
import { newId } from "../src/lib/db/ids.ts";

const argv = process.argv.slice(2);
function valorDe(nombre) {
  const conIgual = argv.find((arg) => arg.startsWith(`--${nombre}=`));
  if (conIgual) return conIgual.slice(nombre.length + 3);
  const indice = argv.indexOf(`--${nombre}`);
  return indice >= 0 ? argv[indice + 1] : undefined;
}

const dbUrl = valorDe("db") ?? process.env.PIPELINE_TEST_DATABASE_URL;
if (!dbUrl) {
  console.error(
    "Falta la base aislada. Pasa --db=<url> o define PIPELINE_TEST_DATABASE_URL.\n" +
      "No se usa DATABASE_URL a propósito: estas pruebas crean fixtures y borran datos."
  );
  process.exit(1);
}

// Antes de importar cualquier módulo que llame a getEnv() (perezoso y cacheado).
process.env.DATABASE_URL = dbUrl;
process.env.APP_BASE_URL ??= "http://localhost:3000";
process.env.BETTER_AUTH_SECRET ??= "pipeline-test-secret-123456789";
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.META_WEBHOOK_VERIFY_TOKEN ??= "pipeline-test";
process.env.META_GRAPH_API_VERSION ??= "v25.0";

// Migraciones primero (la carpeta vive en la raíz; run-ts corre desde ahí).
const migSql = postgres(dbUrl, { max: 1, onnotice: () => {}, connection: { TimeZone: "UTC" } });
await migrate(drizzle(migSql), { migrationsFolder: path.resolve("drizzle") });
await migSql.end();

const pg = postgres(dbUrl, { max: 4, connection: { TimeZone: "UTC" } });
const db = drizzle(pg, { schema });

const { crearTrato } = await import("@/server/leads/crear-trato");

let checks = 0;
let failures = 0;
const ok = (name, cond, extra = "") => {
  checks++;
  if (cond) console.log(`  ✓ ${name}`);
  else {
    failures++;
    console.log(`  ✗ ${name}${extra ? ` — ${extra}` : ""}`);
  }
};

async function suite() {
  const org1 = newId("organization");
  const org2 = newId("organization");
  const actorId = `u_${newId("member")}`;
  const contactId = newId("contact");
  const otherContactId = newId("contact");
  const stageId = newId("stage");
  const otherStageId = newId("stage");
  const wonStageId = newId("stage");
  const lostStageId = newId("stage");

  const orgs = [org1, org2];
  const contactIds = [contactId, otherContactId];
  const stageIds = [stageId, otherStageId, wonStageId, lostStageId];

  try {
    await db.insert(schema.organization).values([
      { id: org1, name: "Pipeline QA", slug: `${org1}-qa` },
      { id: org2, name: "Pipeline QA otra", slug: `${org2}-qa` },
    ]);
    await db.insert(schema.user).values({ id: actorId, name: "QA", email: `${org1}@pipeline.invalid` });
    await db.insert(schema.contact).values([
      { id: contactId, organizationId: org1, waIdentity: `${org1}-contact`, name: "Cliente QA" },
      { id: otherContactId, organizationId: org2, waIdentity: `${org2}-contact`, name: "Ajeno QA" },
    ]);
    await db.insert(schema.pipelineStage).values([
      { id: stageId, organizationId: org1, name: "Nuevo", position: 0, kind: "open" },
      { id: otherStageId, organizationId: org2, name: "Ajeno", position: 0, kind: "open" },
      { id: wonStageId, organizationId: org1, name: "Ganado", position: 1, kind: "won" },
      { id: lostStageId, organizationId: org1, name: "Perdido", position: 2, kind: "lost" },
    ]);

    console.log("\n== Crear un trato válido ==");
    const creado = await crearTrato({
      organizationId: org1,
      contactId,
      stageId,
      amountCents: 125000,
      actorUserId: actorId,
    });
    ok("crear trato con contacto y etapa propios → ok", creado.ok === true, JSON.stringify(creado));
    ok("el monto se guarda en centavos", creado.ok && creado.lead.amountCents === 125000);
    ok("la moneda es la del negocio (3 letras)", creado.ok && /^[A-Z]{3}$/.test(creado.lead.currency ?? ""));

    const [leadRow] = creado.ok
      ? await db.select().from(schema.lead).where(eq(schema.lead.id, creado.lead.id))
      : [];
    ok("el lead nace en la etapa elegida", leadRow?.stageId === stageId);
    ok("el lead es de la organización 1", leadRow?.organizationId === org1);

    // La puerta de la bitácora: `createLeadForContact` → `recordLeadCreated`.
    const nacimientos = await db
      .select()
      .from(schema.leadStageEvent)
      .where(eq(schema.leadStageEvent.leadId, creado.ok ? creado.lead.id : ""));
    ok("queda un evento de nacimiento en la bitácora", nacimientos.length === 1);
    ok(
      "el nacimiento apunta a la etapa correcta",
      nacimientos[0]?.toStageId === stageId && nacimientos[0]?.fromStageId === null
    );

    console.log("\n== Un contacto por trato ==");
    const repetido = await crearTrato({ organizationId: org1, contactId, stageId });
    ok("crear un segundo trato para el mismo contacto → lead_exists", repetido.ok === false && repetido.reason === "lead_exists");

    console.log("\n== Aislamiento por organización ==");
    const contactoAjeno = await crearTrato({
      organizationId: org1,
      contactId: otherContactId,
      stageId,
    });
    ok(
      "un contacto de OTRO negocio no crea trato",
      contactoAjeno.ok === false && contactoAjeno.reason === "contact_not_found",
      JSON.stringify(contactoAjeno)
    );
    const etapaAjena = await crearTrato({
      organizationId: org1,
      contactId,
      stageId: otherStageId,
    });
    ok(
      "una etapa de OTRO negocio no crea trato",
      etapaAjena.ok === false && etapaAjena.reason === "stage_not_found",
      JSON.stringify(etapaAjena)
    );

    const leadsOrg1 = await db.select().from(schema.lead).where(eq(schema.lead.organizationId, org1));
    ok("solo quedó el trato válido (ninguno ajeno)", leadsOrg1.length === 1);

    // Nada se coló en la otra organización ni con datos ajenos.
    const leadsOrg2 = await db.select().from(schema.lead).where(eq(schema.lead.organizationId, org2));
    ok("la organización 2 no recibió tratos", leadsOrg2.length === 0);

    console.log("\n== Etapa abierta obligatoria (P1) ==");
    // Un trato no puede nacer ganado ni perdido: perdido violaría el CHECK de la
    // bitácora y ganado nacería sin sentido. Se rechaza ANTES de escribir nada.
    const antesEtapa = (await db.select().from(schema.lead).where(eq(schema.lead.organizationId, org1))).length;
    const eventosAntes = (await db.select().from(schema.leadStageEvent).where(eq(schema.leadStageEvent.organizationId, org1))).length;

    const enGanada = await crearTrato({ organizationId: org1, contactId, stageId: wonStageId });
    ok("etapa ganada → stage_not_open", enGanada.ok === false && enGanada.reason === "stage_not_open", JSON.stringify(enGanada));

    const enPerdida = await crearTrato({ organizationId: org1, contactId, stageId: lostStageId });
    ok("etapa perdida → stage_not_open", enPerdida.ok === false && enPerdida.reason === "stage_not_open", JSON.stringify(enPerdida));

    ok(
      "rechazar ganada/perdida no deja trato creado",
      (await db.select().from(schema.lead).where(eq(schema.lead.organizationId, org1))).length === antesEtapa
    );
    ok(
      "ni evento de bitácora huérfano",
      (await db.select().from(schema.leadStageEvent).where(eq(schema.leadStageEvent.organizationId, org1))).length === eventosAntes
    );

    console.log("\n== Camino infeliz del servicio ==");
    const inexistente = await crearTrato({ organizationId: org1, contactId: "ct_no-existe", stageId });
    ok("contacto inexistente → contact_not_found", inexistente.ok === false && inexistente.reason === "contact_not_found");
    const etapaInexistente = await crearTrato({ organizationId: org1, contactId, stageId: "stage_no-existe" });
    ok("etapa inexistente → stage_not_found", etapaInexistente.ok === false && etapaInexistente.reason === "stage_not_found");

    console.log("\n== Sin monto ==");
    const contactSinMonto = newId("contact");
    await db.insert(schema.contact).values({
      id: contactSinMonto, organizationId: org1, waIdentity: `${org1}-sinmonto`, name: "Sin monto QA",
    });
    const creadoSinMonto = await crearTrato({ organizationId: org1, contactId: contactSinMonto, stageId });
    ok("un trato puede nacer sin monto", creadoSinMonto.ok === true);
    ok(
      "sin monto, amountCents queda null (no cero)",
      creadoSinMonto.ok && creadoSinMonto.lead.amountCents === null && creadoSinMonto.lead.currency === null
    );

    console.log("\n== Alta + monto atómicos (P2) ==");
    const contactAtomico = newId("contact");
    await db.insert(schema.contact).values({
      id: contactAtomico, organizationId: org1, waIdentity: `${org1}-atomico`, name: "Atómico QA",
    });
    // Una traba en `amount_cents` simula el fallo a mitad del alta: el monto va en
    // el MISMO INSERT, así que un fallo ahí revienta TODO sin dejar trato ni evento.
    await db.execute(sql`ALTER TABLE lead ADD CONSTRAINT qa_no_amount CHECK (amount_cents IS NULL OR amount_cents <> 424242)`);
    const leadsAntes = (await db.select().from(schema.lead).where(eq(schema.lead.organizationId, org1))).length;
    const eventosAntesAtomicos = (await db.select().from(schema.leadStageEvent).where(eq(schema.leadStageEvent.organizationId, org1))).length;
    let rechazo = false;
    try {
      await crearTrato({ organizationId: org1, contactId: contactAtomico, stageId, amountCents: 424242 });
    } catch {
      rechazo = true;
    } finally {
      await db.execute(sql`ALTER TABLE lead DROP CONSTRAINT qa_no_amount`);
    }
    ok("un fallo al insertar el monto revienta (no devuelve ok)", rechazo);
    ok(
      "el fallo no deja trato creado",
      (await db.select().from(schema.lead).where(eq(schema.lead.organizationId, org1))).length === leadsAntes
    );
    ok(
      "ni evento de bitácora huérfano",
      (await db.select().from(schema.leadStageEvent).where(eq(schema.leadStageEvent.organizationId, org1))).length === eventosAntesAtomicos
    );

    const reintento = await crearTrato({ organizationId: org1, contactId: contactAtomico, stageId, amountCents: 424242 });
    ok(
      "tras quitar la traba, el reintento funciona y guarda el monto",
      reintento.ok === true && reintento.lead.amountCents === 424242,
      JSON.stringify(reintento)
    );
  } finally {
    await db.delete(schema.leadStageEvent).where(inArray(schema.leadStageEvent.organizationId, orgs)).catch(() => {});
    await db.delete(schema.lead).where(inArray(schema.lead.organizationId, orgs)).catch(() => {});
    await db.delete(schema.pipelineStage).where(inArray(schema.pipelineStage.id, stageIds)).catch(() => {});
    await db.delete(schema.contact).where(inArray(schema.contact.id, contactIds)).catch(() => {});
    await db.delete(schema.contact).where(eq(schema.contact.waIdentity, `${org1}-sinmonto`)).catch(() => {});
    await db.delete(schema.user).where(eq(schema.user.id, actorId)).catch(() => {});
    await db.delete(schema.organization).where(inArray(schema.organization.id, orgs)).catch(() => {});
  }
}

try {
  await suite();
} catch (err) {
  console.error("\nError no controlado:", err);
  failures++;
}

await pg.end();
console.log(
  failures === 0
    ? `\nTODO VERDE — ${checks}/${checks} checks`
    : `\n${checks - failures}/${checks} checks — ${failures} FALLARON`
);
process.exit(failures === 0 ? 0 : 1);
