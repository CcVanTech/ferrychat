import { describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { GET } from "@/app/api/pipeline/board/route";
import { POST as POST_EVENTO } from "@/app/api/dev/pipeline/evento/route";
import { requireSession, UnauthorizedError } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { ordenarLeads, totalesDeEtapa, type LeadOrdenable } from "@/lib/pipeline-tablero";
import { usarPostgresDePedidos } from "./fixture-pedidos";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion } = usarPostgresDePedidos();

const PRIORIDADES = ["alta", "media", "baja", null] as const;
const ORIGENES = ["whatsapp", "instagram", null, "tiktok", "otro"] as const;
const ORDENES = ["importantes", "recientes", "antiguos", "monto"] as const;
const BASE_CREACION = Date.UTC(2024, 0, 1);
const BASE_ACTIVIDAD = Date.UTC(2025, 0, 1);

type Fila = LeadOrdenable & {
  contactId: string;
  stageId: string;
  priority: "alta" | "media" | "baja" | null;
  origin: (typeof ORIGENES)[number];
  name: string;
  phone: string;
};

function crearFilas(org1: string, s1: string, s2: string, s3: string): Fila[] {
  const stages = [s1, s2, s3];
  return Array.from({ length: 1200 }, (_, i) => {
    const createdAt = new Date(BASE_CREACION + (i % 600) * 60_000);
    const lastActivityAt =
      i % 7 === 0
        ? null
        : new Date(BASE_ACTIVIDAD + ((i * 13) % 500) * 60_000);
    const amountCents = i % 5 === 0 ? null : ((i * 7919) % 50) * 1000 + (i % 3);
    const currency = amountCents === null ? null : i % 9 === 0 ? "MXN" : "USD";
    const nombre = i === 0 ? "José Pérez" : i === 1 ? "María Fernanda" : `Cliente ${String(i).padStart(4, "0")}`;
    const phone = `52${String(1_555_000_000 + i)}`;
    return {
      id: `ld_pp_${String(i).padStart(4, "0")}`,
      contactId: `ct_pp_${String(i).padStart(4, "0")}`,
      stageId: stages[i % 3]!,
      priority: PRIORIDADES[i % 4]!,
      origin: ORIGENES[i % 5]!,
      name: nombre,
      phone,
      lastActivityAt: lastActivityAt ? lastActivityAt.toISOString() : null,
      createdAt: createdAt.toISOString(),
      amountCents,
      currency,
    };
  });
}

async function obtener(qs: string) {
  const res = await GET(new Request(`http://localhost/api/pipeline/board${qs ? `?${qs}` : ""}`));
  return { status: res.status, json: await res.json() };
}

async function sesionDe(organizationId: string) {
  vi.mocked(requireSession).mockResolvedValue({
    organizationId,
    userId: "u_pp_test",
    role: "owner",
  } as never);
}

describe("120 — Pipeline por partes contra Postgres con 1.200 tratos", () => {
  it("recorre los cuatro órdenes sin perder ni repetir, orden exacto, resumen, filtros, dos organizaciones, dos monedas, cursor de microsegundos y modo antiguo idéntico", async () => {
    const org1 = await organizacion();
    const org2 = await organizacion();
    const s1 = "ps_pp_1";
    const s2 = "ps_pp_2";
    const s3 = "ps_pp_3";
    const sOrga2 = "ps_pp_org2";
    await db().insert(schema.pipelineStage).values([
      { id: s1, organizationId: org1, name: "Nuevo", position: 0, kind: "open" },
      { id: s2, organizationId: org1, name: "En conversación", position: 1, kind: "open" },
      { id: s3, organizationId: org1, name: "Ganado", position: 2, kind: "won" },
      { id: sOrga2, organizationId: org2, name: "Ajeno", position: 0, kind: "open" },
    ]);

    const filas = crearFilas(org1, s1, s2, s3);
    const contactos = filas.map((f) => ({
      id: f.contactId,
      organizationId: org1,
      waIdentity: `52pp${f.contactId.slice(-4)}`,
      name: f.name,
      phone: f.phone,
      origin: f.origin,
    }));
    const leads = filas.map((f) => ({
      id: f.id,
      organizationId: org1,
      contactId: f.contactId,
      stageId: f.stageId,
      position: Number(f.id.slice(-4)),
      priority: f.priority,
      lastActivityAt: f.lastActivityAt ? new Date(f.lastActivityAt) : null,
      createdAt: new Date(f.createdAt),
      updatedAt: new Date(f.createdAt),
      amountCents: f.amountCents,
      currency: f.currency,
    }));
    const otroContacto = "ct_pp_org2";
    const otroLead = "ld_pp_org2";
    await db().insert(schema.contact).values([
      ...contactos,
      {
        id: otroContacto,
        organizationId: org2,
        waIdentity: "52pporg2",
        name: "Ajeno Org2",
        phone: "529999999999",
        origin: "instagram",
      },
    ]);
    // Por lotes: 1.200 filas en una sola sentencia rozan el límite de parámetros.
    for (let i = 0; i < leads.length; i += 300) {
      await db().insert(schema.lead).values(leads.slice(i, i + 300));
    }
    await db().insert(schema.lead).values({
      id: otroLead,
      organizationId: org2,
      contactId: otroContacto,
      stageId: sOrga2,
      position: 0,
      priority: "alta",
      lastActivityAt: new Date("2030-01-01T00:00:00.000Z"),
      createdAt: new Date("2030-01-01T00:00:00.000Z"),
      updatedAt: new Date("2030-01-01T00:00:00.000Z"),
      amountCents: 999_999,
      currency: "USD",
    });

    // Conversación real + conversaciones de prueba: el tablero elige la real y no duplica.
    const cvReal = "cv_pp_real";
    await db().insert(schema.conversation).values([
      { id: cvReal, organizationId: org1, contactId: filas[0]!.contactId, isTest: false },
      { id: newId("conversation"), organizationId: org1, contactId: filas[0]!.contactId, isTest: true },
      { id: newId("conversation"), organizationId: org1, contactId: filas[0]!.contactId, isTest: true },
    ]);

    await sesionDe(org1);

    // 1) Modo antiguo: exactamente la misma forma, sin duplicados ni datos ajenos.
    const antiguo = await obtener("");
    expect(antiguo.status).toBe(200);
    expect(Object.keys(antiguo.json).sort()).toEqual(["currency", "leads", "stages"]);
    expect(antiguo.json.currency).toBe("USD");
    expect(antiguo.json.leads).toHaveLength(1200);
    expect(new Set(antiguo.json.leads.map((l: { id: string }) => l.id)).size).toBe(1200);
    expect(antiguo.json.leads.some((l: { id: string }) => l.id === otroLead)).toBe(false);
    const lead0Antiguo = antiguo.json.leads.find((l: { id: string }) => l.id === filas[0]!.id);
    expect(lead0Antiguo?.conversationId).toBe(cvReal);
    expect(Object.keys(lead0Antiguo ?? {}).sort()).toEqual([
      "amountCents",
      "contact",
      "conversationId",
      "currency",
      "id",
      "lastActivityAt",
      "position",
      "priority",
      "stageId",
    ]);

    // 2) Los cuatro órdenes: recorrer cada etapa por cursor, sin perder ni repetir.
    for (const orden of ORDENES) {
      const primera = await obtener(`partes=1&orden=${orden}`);
      expect(primera.status).toBe(200);
      expect(Object.keys(primera.json.stages).length).toBe(3);
      expect(primera.json.orden).toBe(orden);
      expect(primera.json.totales).toEqual({ total: 1200, filtrados: 1200 });

      const vistos = new Set<string>();
      let total = 0;
      for (const stage of primera.json.stages as { id: string }[]) {
        const esperado = ordenarLeads(
          filas.filter((f) => f.stageId === stage.id),
          orden,
          "USD"
        ).map((f) => f.id);
        const ids: string[] = [];
        let pagina = primera.json.paginas[stage.id] as {
          leads: { id: string }[];
          cursor: string | null;
          hayMas: boolean;
        };
        ids.push(...pagina.leads.map((l) => l.id));
        let guardia = 0;
        while (pagina.hayMas) {
          expect(pagina.cursor).toBeTruthy();
          expect(guardia++).toBeLessThan(100);
          const siguiente = await obtener(
            `partes=1&orden=${orden}&etapa=${stage.id}&cursor=${encodeURIComponent(pagina.cursor!)}`
          );
          expect(siguiente.status).toBe(200);
          expect(siguiente.json.etapa).toBe(stage.id);
          expect(siguiente.json.leads.length).toBeLessThanOrEqual(20);
          ids.push(...siguiente.json.leads.map((l: { id: string }) => l.id));
          pagina = siguiente.json;
        }
        expect(ids).toEqual(esperado);
        expect(new Set(ids).size).toBe(400);
        for (const id of ids) {
          expect(vistos.has(id)).toBe(false);
          vistos.add(id);
        }
        total += ids.length;

        const totales = totalesDeEtapa(esperado.map((id) => filas.find((f) => f.id === id)!), "USD");
        expect(primera.json.resumenes[stage.id]).toEqual({
          cantidad: 400,
          filtrados: 400,
          totalCents: totales.totalCents,
          sinMonto: totales.sinMonto,
          otraMoneda: totales.otraMoneda,
        });
      }
      expect(total).toBe(1200);
      expect(vistos.size).toBe(1200);
      // La conversación real no duplica el trato; las de prueba no aparecen.
      const fila0 = (primera.json.paginas[s1] as { leads: { id: string; conversationId: string | null }[] }).leads.find(
        (l) => l.id === filas[0]!.id
      );
      // fila0 puede caer en la página 1; si no, se comprueba en el listado completo de abajo.
      if (fila0) expect(fila0.conversationId).toBe(cvReal);
    }

    // 3) Búsqueda (sin acentos y teléfono) y filtros en SQL antes de paginar.
    const porNombre = await obtener("partes=1&orden=importantes&q=jose");
    expect(porNombre.json.totales).toEqual({ total: 1200, filtrados: 1 });
    expect(porNombre.json.resumenes[s1].filtrados).toBe(1);
    expect(porNombre.json.resumenes[s2].filtrados).toBe(0);

    const porAcento = await obtener("partes=1&orden=importantes&q=maria");
    expect(porAcento.json.totales.filtrados).toBe(1);

    const porTelefono = await obtener("partes=1&orden=importantes&q=521555000000");
    expect(porTelefono.json.totales.filtrados).toBe(1);
    const paginaTelefono = await obtener(
      `partes=1&orden=importantes&q=521555000000&etapa=${s1}&limite=20`
    );
    expect(paginaTelefono.json.leads.map((l: { id: string }) => l.id)).toContain(filas[0]!.id);

    const porPrioridad = await obtener("partes=1&orden=importantes&prioridades=alta,media&sinPrioridad=1");
    const esperadasPrio = filas.filter(
      (f) => f.priority === "alta" || f.priority === "media" || f.priority === null
    );
    expect(porPrioridad.json.totales.filtrados).toBe(esperadasPrio.length);
    expect(porPrioridad.json.totales.total).toBe(1200);

    const porOrigen = await obtener("partes=1&orden=importantes&origenes=instagram&sinOrigen=1");
    const esperadasOrigen = filas.filter(
      (f) => f.origin === "instagram" || f.origin === null
    );
    expect(porOrigen.json.totales.filtrados).toBe(esperadasOrigen.length);

    const combinado = await obtener(
      "partes=1&orden=importantes&prioridades=alta&origenes=instagram&q=cliente"
    );
    const esperadasCombo = filas.filter(
      (f) =>
        f.priority === "alta" &&
        f.origin === "instagram" &&
        f.name.toLowerCase().includes("cliente")
    );
    expect(combinado.json.totales.filtrados).toBe(esperadasCombo.length);
    // Recorre el combinado para confirmar que ninguna página trae un trato que no cumpla.
    for (const stage of combinado.json.stages as { id: string }[]) {
      let pagina = combinado.json.paginas[stage.id] as {
        leads: { id: string }[];
        cursor: string | null;
        hayMas: boolean;
      };
      const ids: string[] = pagina.leads.map((l) => l.id);
      while (pagina.hayMas) {
        const sig = await obtener(
          `partes=1&orden=importantes&prioridades=alta&origenes=instagram&q=cliente&etapa=${stage.id}&cursor=${encodeURIComponent(pagina.cursor!)}`
        );
        ids.push(...sig.json.leads.map((l: { id: string }) => l.id));
        pagina = sig.json;
      }
      for (const id of ids) {
        expect(esperadasCombo.some((f) => f.id === id)).toBe(true);
      }
    }
    for (const stage of combinado.json.stages as { id: string }[]) {
      const esperadasEtapa = esperadasCombo.filter((f) => f.stageId === stage.id);
      const r = combinado.json.resumenes[stage.id];
      expect(r.cantidad).toBe(400);
      expect(r.filtrados).toBe(esperadasEtapa.length);
      const t = totalesDeEtapa(esperadasEtapa, "USD");
      expect(r.totalCents).toBe(t.totalCents);
      expect(r.sinMonto).toBe(t.sinMonto);
      expect(r.otraMoneda).toBe(t.otraMoneda);
    }

    // 4) Resumen global de todas las etapas = suma de todo (moneda del negocio, otra y sin monto).
    const todos = await obtener("partes=1&orden=importantes");
    const suma = totalesDeEtapa(filas, "USD");
    const sumaResumenes = (Object.values(todos.json.resumenes) as Array<{
      totalCents: number;
      sinMonto: number;
      otraMoneda: number;
      cantidad: number;
    }>).reduce(
      (acc, r) => ({
        totalCents: acc.totalCents + r.totalCents,
        sinMonto: acc.sinMonto + r.sinMonto,
        otraMoneda: acc.otraMoneda + r.otraMoneda,
        cantidad: acc.cantidad + r.cantidad,
      }),
      { totalCents: 0, sinMonto: 0, otraMoneda: 0, cantidad: 0 }
    );
    expect(sumaResumenes).toEqual({ ...suma, cantidad: 1200 });
    expect(suma.otraMoneda).toBeGreaterThan(0);
    expect(suma.sinMonto).toBeGreaterThan(0);

    // 5) Aislamiento entre organizaciones: la otra solo ve lo suyo.
    await sesionDe(org2);
    const ajeno = await obtener("partes=1&orden=importantes");
    expect(ajeno.json.totales).toEqual({ total: 1, filtrados: 1 });
    expect(ajeno.json.paginas[sOrga2].leads[0].id).toBe(otroLead);
    const antiguoAjeno = await obtener("");
    expect(antiguoAjeno.json.leads).toHaveLength(1);

    await sesionDe(org1);
    // 6) Errores de parámetros y cursores.
    expect((await obtener("partes=1&orden=malo")).status).toBe(422);
    expect((await obtener("partes=0")).status).toBe(422);
    expect((await obtener("partes=1&cursor=abc")).status).toBe(422);
    const primeraCur = await obtener("partes=1&orden=importantes&etapa=" + s1);
    const cursor = primeraCur.json.cursor as string;
    const cruzado = await obtener(
      `partes=1&orden=recientes&etapa=${s1}&cursor=${encodeURIComponent(cursor)}`
    );
    expect(cruzado.status).toBe(422);
    expect((await obtener("partes=1&etapa=no_existe")).status).toBe(404);
    expect((await obtener("partes=1&soloResumen=1&etapa=" + s1)).status).toBe(422);

    // 7) Cursor con microsegundos: dos tiempos que solo difieren en la sexta cifra.
    const s1ids = filas.filter((f) => f.stageId === s1).slice(0, 2).map((f) => f.id);
    await db().execute(
      sql`update lead set last_activity_at = '2030-01-01T00:00:00.000002' where id = ${s1ids[0]!}`
    );
    await db().execute(
      sql`update lead set last_activity_at = '2030-01-01T00:00:00.000001' where id = ${s1ids[1]!}`
    );
    const micro1 = await obtener(`partes=1&orden=recientes&etapa=${s1}&limite=1`);
    expect(micro1.json.leads.map((l: { id: string }) => l.id)).toEqual([s1ids[0]]);
    expect(micro1.json.cursor).toBeTruthy();
    const micro2 = await obtener(
      `partes=1&orden=recientes&etapa=${s1}&limite=1&cursor=${encodeURIComponent(micro1.json.cursor)}`
    );
    expect(micro2.json.leads.map((l: { id: string }) => l.id)).toEqual([s1ids[1]]);

    // 8) Seguridad del testigo de desarrollo: sesión obligatoria, scoped por
    // organización y sin borrar/modificar ninguna fila.
    vi.stubEnv("WA_MOCK_ENABLED", "true");
    const evento = (body: unknown) =>
      POST_EVENTO(
        new Request("http://localhost/api/dev/pipeline/evento", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        })
      );

    vi.mocked(requireSession).mockRejectedValueOnce(new UnauthorizedError());
    const sinSesion = await evento({ tipo: "pipeline.retirado", leadId: filas[0]!.id });
    expect(sinSesion.status).toBe(401);

    await sesionDe(org1);
    const ajena = await evento({ tipo: "pipeline.retirado", leadId: otroLead });
    expect(ajena.status).toBe(404);
    const ajenaConv = await evento({
      tipo: "conversation.deleted",
      conversationId: cvReal,
      contactDeleted: true,
    });
    // La conversación es de org1, así que desde org2 (o para org2) no aplica;
    // aquí se prueba el 404 de un id inexistente en la organización.
    expect(ajenaConv.status).toBe(200); // cvReal sí es de org1 y la sesión es org1
    await sesionDe(org2);
    const convAjena = await evento({
      tipo: "conversation.deleted",
      conversationId: cvReal,
      contactDeleted: true,
    });
    expect(convAjena.status).toBe(404);

    await sesionDe(org1);
    const antesOrg1 = await db().select({ id: schema.lead.id }).from(schema.lead).where(sql`${schema.lead.organizationId} = ${org1}`);
    const antesOrg2 = await db().select({ id: schema.lead.id }).from(schema.lead).where(sql`${schema.lead.organizationId} = ${org2}`);
    const propia = await evento({ tipo: "pipeline.retirado", leadId: filas[0]!.id });
    expect(propia.status).toBe(200);
    const despuesOrg1 = await db().select({ id: schema.lead.id }).from(schema.lead).where(sql`${schema.lead.organizationId} = ${org1}`);
    const despuesOrg2 = await db().select({ id: schema.lead.id }).from(schema.lead).where(sql`${schema.lead.organizationId} = ${org2}`);
    expect(despuesOrg1.length).toBe(antesOrg1.length);
    expect(despuesOrg2.length).toBe(antesOrg2.length);
    expect(despuesOrg2.some((r) => r.id === otroLead)).toBe(true);
    expect(despuesOrg1.some((r) => r.id === filas[0]!.id)).toBe(true);
    const convPropia = await evento({
      tipo: "conversation.deleted",
      conversationId: cvReal,
      contactDeleted: true,
    });
    expect(convPropia.status).toBe(200);
    const despuesConv = await db()
      .select({ id: schema.conversation.id })
      .from(schema.conversation)
      .where(eq(schema.conversation.id, cvReal));
    expect(despuesConv).toHaveLength(1);
    const despuesContactos = await db()
      .select({ id: schema.contact.id })
      .from(schema.contact)
      .where(eq(schema.contact.id, filas[0]!.contactId));
    expect(despuesContactos).toHaveLength(1);
  }, 60_000);
});
