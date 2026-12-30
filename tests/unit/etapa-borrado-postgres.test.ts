import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBdEfimera, type BdEfimera } from "./aux-bd-efimera";

/**
 * 137 — Borrar etapa (el handler de la pantalla, la API y el MCP) con dos
 * peticiones a la vez. Base propia por corrida:
 *
 *   POSTGRES_PRUEBAS_URL=postgres://…@localhost:5432/postgres pnpm vitest run etapa-borrado-postgres
 */
const SERVIDOR = process.env.POSTGRES_PRUEBAS_URL;
if (SERVIDOR) {
  Object.assign(process.env, {
    APP_BASE_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "etapa-test-secret-123456789",
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"), META_WEBHOOK_VERIFY_TOKEN: "etapa-test",
  });
}

describe.skipIf(!SERVIDOR)("borrado de etapa concurrente", () => {
  const org = `org_${randomUUID()}`;
  const user = `usr_${randomUUID()}`;
  const id = (p: string) => `${p}_${randomUUID().replaceAll("-", "")}`;
  let bd: BdEfimera | undefined;
  let db: ReturnType<typeof import("@/lib/db").getDb>;
  let schema: typeof import("@/lib/db").schema;
  const eventos: string[] = [];

  beforeAll(async () => {
    bd = await crearBdEfimera(SERVIDOR!);
    const m = await import("@/lib/db");
    db = m.getDb();
    schema = m.schema;
    await db.insert(schema.organization).values({ id: org, name: "Negocio QA" });
    await db.insert(schema.user).values({ id: user, name: "Dueña", email: `${user}@qa.test` });
    const { subscribe } = await import("@/server/events/bus");
    subscribe(org, (e) => {
      if (e.type === "pipeline.updated") eventos.push(e.data.leadId);
    });
  }, 90_000);
  afterAll(async () => {
    await bd?.borrar();
  });

  async function etapa(tarjetas: number) {
    const st = id("st");
    await db.insert(schema.pipelineStage).values({ id: st, organizationId: org, name: st.slice(-6), position: 0 });
    for (let i = 0; i < tarjetas; i++) {
      const c = id("ct");
      await db.insert(schema.contact).values({ id: c, organizationId: org, name: "Ana", waIdentity: c });
      await db.insert(schema.lead).values({ id: id("ld"), organizationId: org, contactId: c, stageId: st });
    }
    return st;
  }
  const en = async (st: string) => (await db.select().from(schema.lead).where(eq(schema.lead.stageId, st))).length;
  const existe = async (st: string) =>
    (await db.select().from(schema.pipelineStage).where(eq(schema.pipelineStage.id, st))).length;
  const auditadas = async (st: string) => (await db.select().from(schema.authorizationAudit)
    .where(eq(schema.authorizationAudit.targetId, st))).length;

  async function borrar(st: string, moveTo?: string, preparar?: (req: Request) => void) {
    const { DELETE } = await import("@/server/http/pipeline-stage");
    const req = new Request(`http://localhost/api/pipeline/stages/${st}${moveTo ? `?moveTo=${moveTo}` : ""}`, { method: "DELETE" });
    preparar?.(req);
    const res = await DELETE({ organizationId: org, userId: user, role: "owner" }, req, { params: Promise.resolve({ id: st }) });
    return { status: res.status, json: await res.json() };
  }

  /** Retiene las etapas hasta que las dos peticiones estén esperando: se cruzan siempre. */
  async function aLaVez<T>(etapas: string[], peticiones: () => Promise<T>[]) {
    let soltar!: () => void;
    let tomadas!: () => void;
    const puede = new Promise<void>((r) => (soltar = r));
    const listo = new Promise<void>((r) => (tomadas = r));
    const retiene = db.transaction(async (tx) => {
      for (const st of etapas) {
        await tx.select().from(schema.pipelineStage).where(eq(schema.pipelineStage.id, st)).for("update");
      }
      tomadas();
      await puede;
    });
    await listo;
    const todas = Promise.all(peticiones());
    let esperando = 0;
    for (let i = 0; i < 400 && esperando < 2; i++) {
      const [f] = await db.execute<{ n: number }>(sql`select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`);
      esperando = Number(f?.n);
      if (esperando < 2) await new Promise((r) => setTimeout(r, 10));
    }
    soltar();
    await retiene;
    expect(esperando, "las dos debían estar esperando").toBeGreaterThanOrEqual(2);
    return todas;
  }

  it("doble borrado: una borra y mueve; la otra recibe 404 y no repite nada", async () => {
    const [a, b] = [await etapa(3), await etapa(0)];
    eventos.length = 0;
    const r = await aLaVez([a], () => [borrar(a, b), borrar(a, b)]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 404]);
    expect(r.find((x) => x.status === 200)!.json).toEqual({ deleted: true, movedLeads: 3 });
    expect([await existe(a), await en(b), await auditadas(a), eventos.length]).toEqual([0, 3, 1, 3]);
  });

  it("cruzado A→B y B→A: sin abrazo mortal, queda una etapa con todas las tarjetas", async () => {
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      const [a, b] = [await etapa(2), await etapa(3)];
      const r = await aLaVez([a, b], () => [borrar(a, b), borrar(b, a)]);
      expect(r.map((x) => x.status).sort()).toEqual([200, 422]);
      const [queda, ida] = (await existe(a)) ? [a, b] : [b, a];
      expect([await existe(queda), await existe(ida), await en(queda), await en(ida)]).toEqual([1, 0, 5, 0]);
      expect([await auditadas(ida), await auditadas(queda)]).toEqual([1, 0]);
    }
  });

  it("un rechazo o una precondición fallida no escriben, no auditan y no publican", async () => {
    const [a, b] = [await etapa(2), await etapa(0)];
    eventos.length = 0;
    expect((await borrar(a)).status).toBe(409);
    expect((await borrar(a, a)).status).toBe(422);
    expect((await borrar(a, "st_no_existe")).status).toBe(422);
    const { conPrecondicion, PrecondicionIncumplida } = await import("@/server/peticion-interna");
    await expect(borrar(a, b, (req) => conPrecondicion(req, async () => {
      throw new PrecondicionIncumplida();
    }))).rejects.toBeInstanceOf(PrecondicionIncumplida);
    expect([await existe(a), await en(a), await auditadas(a), eventos.length]).toEqual([1, 2, 0, 0]);
  });
});
