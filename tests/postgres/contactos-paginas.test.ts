import { describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/contacts/route";
import { requireSession } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { listarDirectorio } from "@/server/contactos-directorio";
import { corteDeConsulta, listarPedidosPagina } from "@/server/orders/listado";
import { usarPostgresDePedidos } from "./fixture-pedidos";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion } = usarPostgresDePedidos();
let org1 = "";
let org2 = "";
let stageId = "";
const sufijoId = () => org1.slice(-6);
const base = (i: number) => `ct_cp_${String(i).padStart(3, "0")}`;
const alta = "ct_cp_alta_vieja";
const media = "ct_cp_media";
const baja = "ct_cp_baja";
const archivado = "ct_cp_archivado";
const ties = ["ct_cp_tie_a", "ct_cp_tie_b", "ct_cp_tie_c"];

async function sembrar() {
  org1 = await organizacion();
  org2 = await organizacion();
  stageId = `ps_cp_${Date.now().toString(36)}`;
  const sufijo = sufijoId();
  await db().insert(schema.pipelineStage).values({ id: stageId, organizationId: org1, name: "Nuevo", position: 0 });
  const filasBase = Array.from({ length: 443 }, (_, i) => ({
    id: base(i), organizationId: org1, waIdentity: `52cp${sufijo}${String(i).padStart(4, "0")}`,
    name: `Base ${String(i).padStart(3, "0")}`, phone: `52${String(i).padStart(10, "0")}`,
    updatedAt: new Date(Date.UTC(2020, 0, 1, 0, 0, i)),
  }));
  await db().insert(schema.contact).values([
    ...filasBase,
    { id: alta, organizationId: org1, waIdentity: `52cp${sufijo}alta`, name: "Alta vieja", updatedAt: new Date("2019-01-01T00:00:00Z") },
    { id: media, organizationId: org1, waIdentity: `52cp${sufijo}media`, name: "Media", updatedAt: new Date("2025-01-01T00:00:00Z") },
    { id: baja, organizationId: org1, waIdentity: `52cp${sufijo}baja`, name: "Baja", updatedAt: new Date("2025-02-01T00:00:00Z") },
    ...ties.map((id) => ({ id, organizationId: org1, waIdentity: `52cp${sufijo}${id}`, name: id, updatedAt: new Date("2024-06-01T00:00:00Z") })),
    { id: archivado, organizationId: org1, waIdentity: `52cp${sufijo}arch`, name: "Archivado", updatedAt: new Date("2030-01-01T00:00:00Z"), archivedAt: new Date("2030-01-02T00:00:00Z") },
    { id: "ct_cp_otra_org", organizationId: org2, waIdentity: `52cp${org2.slice(-6)}otra`, name: "Otra org", updatedAt: new Date("2030-01-01T00:00:00Z") },
  ]);
  await db().insert(schema.lead).values([
    { id: newId("lead"), organizationId: org1, contactId: alta, stageId, priority: "alta", updatedAt: new Date("2019-01-01T00:00:00Z") },
    { id: newId("lead"), organizationId: org1, contactId: media, stageId, priority: "media", updatedAt: new Date("2025-01-01T00:00:00Z") },
    { id: newId("lead"), organizationId: org1, contactId: baja, stageId, priority: "baja", updatedAt: new Date("2025-02-01T00:00:00Z") },
    { id: newId("lead"), organizationId: org1, contactId: archivado, stageId, priority: "alta", updatedAt: new Date("2030-01-01T00:00:00Z") },
  ]);
  const pedido = (id: string, contactId: string, status: "confirmado" | "entregado" | "cancelado" | "borrador", totalMinor: number) =>
    db().insert(schema.customerOrder).values({ id, organizationId: org1, contactId, currency: "USD", status, totalMinor });
  await pedido("ord_cp_saldo", base(0), "confirmado", 10000);
  await pedido("ord_cp_pagado", base(1), "confirmado", 5000);
  await pedido("ord_cp_cancel", base(2), "cancelado", 5000);
  await pedido("ord_cp_anulado", base(3), "entregado", 5000);
  await pedido("ord_cp_borrador", base(4), "borrador", 5000);
  await pedido("ord_cp_reciente", base(442), "confirmado", 4000);
  await db().insert(schema.orderPayment).values([
    { id: newId("orderPayment"), organizationId: org1, orderId: "ord_cp_saldo", amountMinor: 3000, method: "efectivo", paidAt: new Date() },
    { id: newId("orderPayment"), organizationId: org1, orderId: "ord_cp_pagado", amountMinor: 5000, method: "efectivo", paidAt: new Date() },
    { id: newId("orderPayment"), organizationId: org1, orderId: "ord_cp_anulado", amountMinor: 1000, method: "efectivo", paidAt: new Date(), voidedAt: new Date() },
  ]);
}

describe("119 — Contactos paginados contra Postgres con 450 contactos", () => {
  it("recorre todas las páginas sin repetir ni perder, con orden, empates, prioridad antigua, archivados, saldo, aislamiento, permisos y modo antiguo", async () => {
    await sembrar();
    const primera = await listarDirectorio(org1, { pagina: 1 });
    expect(primera.total).toBe(449);
    expect(primera.totalGeneral).toBe(449);
    expect(primera.paginas).toBe(18);
    expect(primera.desde).toBe(1);
    expect(primera.hasta).toBe(25);
    expect(primera.contacts[0]).toMatchObject({ id: alta, stageName: "Nuevo", priority: "alta" });
    expect(primera.contacts.slice(0, 6).map((c) => c.id)).toEqual([alta, media, baja, ...ties]);

    const vistos: string[] = [];
    for (let p = 1; p <= primera.paginas; p++) {
      const r = await listarDirectorio(org1, { pagina: p });
      expect(r.pagina).toBe(p);
      vistos.push(...r.contacts.map((c) => c.id));
    }
    expect(vistos).toHaveLength(449);
    expect(new Set(vistos).size).toBe(449);
    expect(vistos).not.toContain(archivado);
    expect(vistos).not.toContain("ct_cp_otra_org");
    for (let i = 0; i < 443; i++) expect(vistos).toContain(base(i));

    const conArch = await listarDirectorio(org1, { pagina: 1, includeArchived: true });
    expect(conArch.total).toBe(450);
    expect(conArch.totalGeneral).toBe(450);
    const todos: string[] = [];
    for (let p = 1; p <= conArch.paginas; p++) {
      todos.push(...(await listarDirectorio(org1, { pagina: p, includeArchived: true })).contacts.map((c) => c.id));
    }
    expect(todos).toHaveLength(450);
    expect(todos.slice(0, 7)).toEqual([archivado, alta, media, baja, ...ties]);

    const ultima = await listarDirectorio(org1, { pagina: 999 });
    expect(ultima).toMatchObject({ pagina: 18, paginas: 18, desde: 426, hasta: 449 });
    expect(ultima.contacts).toHaveLength(24);

    expect((await listarDirectorio(org1, { pagina: 1, priority: ["alta"] })).contacts.map((c) => c.id)).toEqual([alta]);
    expect((await listarDirectorio(org1, { pagina: 1, priority: ["ninguna"] })).total).toBe(446);

    const conSaldo = await listarDirectorio(org1, { pagina: 1, conSaldo: true });
    expect(conSaldo.contacts.map((c) => c.id).sort()).toEqual([base(0), base(3), base(442)].sort());
    const pedidos = await listarPedidosPagina({
      organizationId: org1, limite: 100, pagina: 1, filtros: { conSaldo: true }, corte: await corteDeConsulta(),
    });
    expect([...new Set(pedidos.filas.map((f) => f.order.contactId))].sort()).toEqual(conSaldo.contacts.map((c) => c.id).sort());
    expect(conSaldo.contacts.find((c) => c.id === base(0))?.saldoMinor).toBe(7000);
    expect(conSaldo.contacts.find((c) => c.id === base(3))?.saldoMinor).toBe(5000);

    const owner = { organizationId: org1, userId: "u_cp_owner", role: "owner" };
    vi.mocked(requireSession).mockResolvedValue(owner as never);
    const req = (query: string) => new Request(`http://localhost/api/contacts${query}`);
    const antiguo = await GET(req("?q=Base"));
    const cuerpoAntiguo = await antiguo.json();
    expect(Object.keys(cuerpoAntiguo).sort()).toEqual(["contacts", "currency"]);
    expect(cuerpoAntiguo.contacts).toHaveLength(200);
    const sinArchivo = await (await GET(req(""))).json();
    expect(sinArchivo.contacts).toHaveLength(200);
    expect(sinArchivo.contacts.some((c: { id: string }) => c.id === archivado)).toBe(false);
    const conArchivoOld = await (await GET(req("?archived=true"))).json();
    expect(conArchivoOld.contacts[0].id).toBe(archivado);

    const member = {
      organizationId: org1, userId: "u_cp_member", role: "member",
      efectivos: { permitidos: ["contactos.ver"] },
    };
    vi.mocked(requireSession).mockResolvedValue(member as never);
    const prohibido = await GET(req("?conSaldo=true"));
    expect(prohibido.status).toBe(403);
    expect((await prohibido.json()).error.code).toBe("forbidden");
    const sinPermiso = await GET(req("?page=1&q=Base"));
    const cuerpoSinPermiso = await sinPermiso.json();
    expect(sinPermiso.status).toBe(200);
    expect(cuerpoSinPermiso.contacts.every((c: Record<string, unknown>) => !("saldoMinor" in c))).toBe(true);
    expect(cuerpoSinPermiso.totalGeneral).toBe(449);
    expect((await GET(req("?page=abc"))).status).toBe(422);
    expect((await GET(req("?priority=urgente"))).status).toBe(422);

    // Con política aplicada, una credencial v1/MCP (la misma sesión que arma
    // autenticarLlave) sigue la regla de pedidos.ver: sin permiso no recibe
    // saldoMinor y conSaldo responde 403 con y sin page. El MCP usa el mismo
    // handler (contacts.GET) vía /api/v1/contacts, así que hereda la regla.
    const apiKey = {
      organizationId: org1, userId: "u_cp_key", role: "member",
      efectivos: { permitidos: ["contactos.ver"] },
      capabilities: ["read"], alcances: ["read"],
    };
    vi.mocked(requireSession).mockResolvedValue(apiKey as never);
    const antiguoApi = await GET(req("?q=Base%20442"));
    expect(antiguoApi.status).toBe(200);
    const cuerpoApi = await antiguoApi.json();
    expect(Object.keys(cuerpoApi).sort()).toEqual(["contacts", "currency"]);
    expect(JSON.stringify(cuerpoApi)).not.toContain("saldoMinor");
    const apiPagina = await (await GET(req("?page=1&q=Base%20442"))).json();
    expect(apiPagina.contacts).toHaveLength(1);
    expect(JSON.stringify(apiPagina)).not.toContain("saldoMinor");
    for (const consulta of ["?conSaldo=true", "?conSaldo=true&page=1", "?conSaldo=1&page=1"]) {
      const negado = await GET(req(consulta));
      expect(negado.status, consulta).toBe(403);
      expect((await negado.json()).error.code).toBe("forbidden");
    }
    const antiguoApiLleno = await (await GET(req(""))).json();
    expect(antiguoApiLleno.contacts).toHaveLength(200);
    expect(JSON.stringify(antiguoApiLleno)).not.toContain("saldoMinor");

    // Sin política aplicada (efectivos ausente) se conserva exactamente la
    // respuesta histórica de la API v1/MCP, incluido saldoMinor y conSaldo.
    const apiKeySinPolitica = {
      organizationId: org1, userId: "u_cp_key_legacy", role: "member",
      capabilities: ["read"], alcances: ["read"],
    };
    vi.mocked(requireSession).mockResolvedValue(apiKeySinPolitica as never);
    const antiguoSinPolitica = await GET(req("?q=Base%20442"));
    expect(antiguoSinPolitica.status).toBe(200);
    const cuerpoSinPolitica = await antiguoSinPolitica.json();
    expect(Object.keys(cuerpoSinPolitica).sort()).toEqual(["contacts", "currency"]);
    expect(cuerpoSinPolitica.contacts.find((c: { id: string }) => c.id === base(442))?.saldoMinor).toBe(4000);
    const conSaldoSinPolitica = await GET(req("?conSaldo=true&page=1"));
    expect(conSaldoSinPolitica.status).toBe(200);
    const cuerpoConSaldoSinPolitica = await conSaldoSinPolitica.json();
    expect(cuerpoConSaldoSinPolitica.total).toBe(3);
    expect(cuerpoConSaldoSinPolitica.contacts.find((c: { id: string }) => c.id === base(0)).saldoMinor).toBe(7000);

    vi.mocked(requireSession).mockResolvedValue(owner as never);
    const paginaConSaldo = await (await GET(req("?page=1&conSaldo=true"))).json();
    expect(paginaConSaldo.total).toBe(3);
    expect(paginaConSaldo.contacts.find((c: { id: string }) => c.id === base(0)).saldoMinor).toBe(7000);
  });
});
