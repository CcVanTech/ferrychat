import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearBdEfimera, type BdEfimera } from "./aux-bd-efimera";

/**
 * 138 — Color de etapa guardado en base (PATCH /api/pipeline/stages/:id).
 * Base propia por corrida:
 *
 *   POSTGRES_PRUEBAS_URL=postgres://…@localhost:5432/postgres pnpm vitest run color-etapa-postgres
 */
const SERVIDOR = process.env.POSTGRES_PRUEBAS_URL;
if (SERVIDOR) {
  Object.assign(process.env, {
    APP_BASE_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: "color-test-secret-123456789",
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
    META_WEBHOOK_VERIFY_TOKEN: "color-test",
  });
}

describe.skipIf(!SERVIDOR)("color de etapa en el PATCH", () => {
  const org = `org_${randomUUID()}`;
  const otraOrg = `org_${randomUUID()}`;
  const user = `usr_${randomUUID()}`;
  let bd: BdEfimera | undefined;
  let db: ReturnType<typeof import("@/lib/db").getDb>;
  let schema: typeof import("@/lib/db").schema;

  beforeAll(async () => {
    bd = await crearBdEfimera(SERVIDOR!);
    const m = await import("@/lib/db");
    db = m.getDb();
    schema = m.schema;
    await db.insert(schema.organization).values([
      { id: org, name: "Negocio QA" },
      { id: otraOrg, name: "Otro Negocio QA" },
    ]);
    await db.insert(schema.user).values({ id: user, name: "Dueña", email: `${user}@qa.test` });
  }, 90_000);

  afterAll(async () => {
    await bd?.borrar();
  });

  async function etapa(organizationId = org) {
    const st = `st_${randomUUID().replaceAll("-", "")}`;
    await db.insert(schema.pipelineStage).values({
      id: st,
      organizationId,
      name: "Nueva",
      position: 0,
    });
    return st;
  }

  const fila = async (st: string) =>
    (await db.select().from(schema.pipelineStage).where(eq(schema.pipelineStage.id, st)))[0];

  async function patch(st: string, body: unknown, organizationId = org) {
    const { PATCH } = await import("@/server/http/pipeline-stage");
    const req = new Request(`http://localhost/api/pipeline/stages/${st}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const res = await PATCH(
      { organizationId, userId: user, role: "owner" },
      req,
      { params: Promise.resolve({ id: st }) }
    );
    return { status: res.status, json: await res.json() };
  }

  it("guarda un color válido y lo devuelve también en la fila", async () => {
    const st = await etapa();
    const r = await patch(st, { color: "brand" });
    expect(r.status).toBe(200);
    expect(r.json.stage.color).toBe("brand");
    expect((await fila(st))?.color).toBe("brand");
  });

  it("acepta neutral y permite quitarlo con null", async () => {
    const st = await etapa();
    expect((await patch(st, { color: "neutral" })).status).toBe(200);
    expect((await fila(st))?.color).toBe("neutral");
    expect((await patch(st, { color: null })).status).toBe(200);
    expect((await fila(st))?.color).toBeNull();
  });

  it("omitir color conserva el actual y renombrar no lo pisa", async () => {
    const st = await etapa();
    await patch(st, { color: "warning" });
    const r = await patch(st, { name: "Renombrada" });
    expect(r.status).toBe(200);
    expect(r.json.stage.name).toBe("Renombrada");
    expect((await fila(st))?.color).toBe("warning");
  });

  it("un color desconocido o de otro tipo responde 422 sin escribir", async () => {
    const st = await etapa();
    await patch(st, { color: "success" });
    for (const malo of ["morado", "#ff0000", 3, {}]) {
      const r = await patch(st, { color: malo });
      expect(r.status).toBe(422);
    }
    expect((await fila(st))?.color).toBe("success");
  });

  it("no toca etapas de otra organización", async () => {
    const ajena = await etapa(otraOrg);
    const r = await patch(ajena, { color: "danger" });
    expect(r.status).toBe(404);
    expect((await fila(ajena))?.color).toBeNull();
  });
});
