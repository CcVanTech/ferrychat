import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireSession } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { GET as listarPedidos } from "@/app/api/orders/route";
import { usarPostgresDePedidos } from "./fixture-pedidos";

/** 102 — Paginación real de Pedidos en servidor: >500, filtros, orden estable, corte y referencias. */

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedException: class UnauthorizedException extends Error {},
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();
let organizationId: string;
let contactId: string;
let userId: string;

const req = (endpoint: string) => new Request(`http://localhost/api/${endpoint}`);
const folio = (id: string) => `PED-${id.slice(id.indexOf("_") + 1).toUpperCase()}`;

type Pagina = {
  orders: Array<{ id: string; status: string; totalMinor: number; createdAt: string; contactName: string }>;
  total: number; totalGeneral: number; pagina: number; paginas: number;
  desde: number; hasta: number; ref: string | null; nextCursor: string | null;
};

async function json<T>(respuesta: Response, status = 200): Promise<T> {
  const cuerpo = await respuesta.json();
  expect(respuesta.status, JSON.stringify(cuerpo)).toBe(status);
  return cuerpo as T;
}

beforeEach(async () => {
  organizationId = await organizacion();
  contactId = await contacto(organizationId);
  userId = await usuario();
  vi.mocked(requireSession).mockResolvedValue({ organizationId, userId, role: "owner" });
});

describe("102 — Pedidos paginados", () => {
  it("recorre 551 pedidos en páginas de 25 con ref estable, empates, búsqueda, orden, inserción y referencias", async () => {
    const total = 551;
    const base = new Date("2026-10-01T12:00:00Z").getTime();
    const filas: Array<{
      id: string; organizationId: string; contactId: string; currency: string;
      status: "confirmado" | "cancelado" | "borrador"; deliveryType: "retiro" | "domicilio";
      deliveryAddress: string | null; totalMinor: number; createdAt: Date;
    }> = Array.from({ length: total }, (_, i) => ({
      id: `ord_${String(i).padStart(8, "0")}`,
      organizationId,
      contactId,
      currency: "USD",
      status: i % 5 === 0 ? "confirmado" : i % 7 === 0 ? "cancelado" : "borrador",
      deliveryType: i % 3 === 0 ? "retiro" : "domicilio",
      deliveryAddress: i % 3 === 0 ? null : `Calle ${i}`,
      totalMinor: 1000 + i,
      // Los primeros tres empatan en el instante: el id desempata sin perder filas.
      createdAt: new Date(i < 3 ? base : base - i * 60_000),
    }));
    await db().insert(schema.customerOrder).values(filas);
    const porId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    const esperado = [...filas].sort((a, b) =>
      b.createdAt.getTime() - a.createdAt.getTime() || porId(b, a)
    ).map((f) => f.id);

    let ref: string | null = null;
    const vistos: string[] = [];
    let pagina = 1;
    for (;;) {
      const params = new URLSearchParams({ pagina: String(pagina), limit: "25" });
      if (ref) params.set("ref", ref);
      const cuerpo = await json<Pagina>(await listarPedidos(req(`orders?${params}`)));
      expect(cuerpo.total).toBe(total);
      expect(cuerpo.totalGeneral).toBe(total);
      expect(cuerpo.paginas).toBe(Math.ceil(total / 25));
      expect(cuerpo.desde).toBe((pagina - 1) * 25 + 1);
      expect(cuerpo.hasta).toBe(Math.min(pagina * 25, total));
      if (pagina === 1) expect(cuerpo.ref).toBeTruthy();
      ref = cuerpo.ref;
      vistos.push(...cuerpo.orders.map((o) => o.id));
      if (cuerpo.pagina === cuerpo.paginas) {
        expect(cuerpo.orders).toHaveLength(total - (cuerpo.paginas - 1) * 25);
        break;
      }
      pagina++;
    }
    expect(vistos).toEqual(esperado);
    expect(new Set(vistos).size).toBe(total);

    // Una página pasada del final sirve la última.
    const ultima = await json<Pagina>(await listarPedidos(req("orders?pagina=999&limit=25")));
    expect(ultima.pagina).toBe(23);
    expect(ultima.orders.map((o) => o.id)).toEqual(esperado.slice(-1));

    // Buscar antes de paginar encuentra un pedido fuera del primer bloque (por folio).
    const fuera = esperado[520]!;
    const busqueda = await json<Pagina>(await listarPedidos(req(`orders?pagina=1&limit=25&q=${encodeURIComponent(folio(fuera))}`)));
    expect(busqueda.total).toBe(1);
    expect(busqueda.totalGeneral).toBe(total);
    expect(busqueda.orders.map((o) => o.id)).toEqual([fuera]);

    // Totales globales antes de filtros de la persona y filtro combinado en servidor.
    const filtrados = await json<Pagina>(await listarPedidos(req("orders?pagina=1&limit=25&estado=confirmado&entrega=retiro")));
    const esperadosFiltro = filas.filter((f) => f.status === "confirmado" && f.deliveryType === "retiro").length;
    expect(filtrados.total).toBe(esperadosFiltro);
    expect(filtrados.totalGeneral).toBe(total);
    expect(filtrados.orders.every((o) => o.status === "confirmado")).toBe(true);

    // Cero filas: página 1 de 1 y total general intacto.
    const vacia = await json<Pagina>(await listarPedidos(req("orders?pagina=1&limit=25&q=zzz-no-existe")));
    expect(vacia).toMatchObject({ orders: [], total: 0, totalGeneral: total, pagina: 1, paginas: 1, desde: 0, hasta: 0 });

    // Orden elegido en servidor entre páginas: total ascendente y desempate por id.
    const porTotal = [...filas].sort((a, b) => a.totalMinor - b.totalMinor || porId(a, b)).map((f) => f.id);
    const vistosOrden: string[] = [];
    let refOrden: string | null = null;
    for (let p = 1; p <= 23; p++) {
      const params = new URLSearchParams({ pagina: String(p), limit: "25", orden: "total", dir: "asc" });
      if (refOrden) params.set("ref", refOrden);
      const cuerpo = await json<Pagina>(await listarPedidos(req(`orders?${params}`)));
      refOrden = cuerpo.ref;
      vistosOrden.push(...cuerpo.orders.map((o) => o.id));
    }
    expect(vistosOrden).toEqual(porTotal);
    for (const columna of ["id", "cliente", "fecha", "estado", "entrega", "pago", "total"]) {
      const cuerpo = await json<Pagina>(await listarPedidos(req(`orders?pagina=1&limit=5&orden=${columna}&dir=desc`)));
      expect(cuerpo.orders).toHaveLength(5);
      expect(cuerpo.total).toBe(total);
    }

    // Insertar durante el recorrido no altera las páginas de la referencia inicial.
    const primera = await json<Pagina>(await listarPedidos(req("orders?pagina=1&limit=25")));
    const nuevaId = "ord_ZZZZZZZZ";
    await db().insert(schema.customerOrder).values({
      id: nuevaId, organizationId, contactId, currency: "USD", status: "confirmado", totalMinor: 9999,
    });
    const params2 = new URLSearchParams({ pagina: "2", limit: "25", ref: primera.ref! });
    const segunda = await json<Pagina>(await listarPedidos(req(`orders?${params2}`)));
    expect(segunda.total).toBe(total);
    expect(segunda.orders.map((o) => o.id)).toEqual(esperado.slice(25, 50));
    const renovada = await json<Pagina>(await listarPedidos(req("orders?pagina=1&limit=25")));
    expect(renovada.totalGeneral).toBe(total + 1);
    expect(renovada.orders[0]?.id).toBe(nuevaId);

    // Referencias inválidas, de otra consulta y vencidas.
    const invalida = await listarPedidos(req("orders?pagina=2&limit=25&ref=no-es-una-referencia"));
    expect(invalida.status).toBe(422);
    expect((await invalida.json()).error.code).toBe("invalid_ref");
    const otraConsulta = await listarPedidos(req(`orders?pagina=2&limit=25&estado=borrador&ref=${encodeURIComponent(primera.ref!)}`));
    expect(otraConsulta.status).toBe(422);
    expect((await otraConsulta.json()).error.code).toBe("invalid_ref");
    const partes = JSON.parse(Buffer.from(primera.ref!, "base64url").toString()) as Record<string, unknown>;
    const vencida = Buffer.from(JSON.stringify({ ...partes, e: Date.now() - 1000 })).toString("base64url");
    const expirada = await listarPedidos(req(`orders?pagina=2&limit=25&ref=${encodeURIComponent(vencida)}`));
    expect(expirada.status).toBe(410);
    expect((await expirada.json()).error.code).toBe("referencia_vencida");

    // Compatibilidad del consumidor histórico (sin `pagina`): cursor y nextCursor.
    const legado = await json<Pagina>(await listarPedidos(req("orders?limit=500")));
    expect(legado.orders).toHaveLength(500);
    expect(legado.orders[0]?.id).toBe(nuevaId);
    expect(legado.nextCursor).toBeTruthy();
    expect(legado.totalGeneral).toBe(total + 1);
    const legado2 = await json<Pagina>(await listarPedidos(req(`orders?limit=500&cursor=${encodeURIComponent(legado.nextCursor!)}`)));
    expect(legado2.orders).toHaveLength(52);
    expect(legado2.nextCursor).toBeNull();
  });

  it("busca sin acentos por cliente y folio, filtra fechas y suma saldo solo en el conteo filtrado", async () => {
    const otra = await contacto(organizationId);
    await db().update(schema.contact).set({ name: "María Ñandú" }).where(eq(schema.contact.id, otra));
    const base = new Date("2026-09-10T10:00:00Z").getTime();
    const filas: Array<{
      id: string; org: string; contacto: string; status: "confirmado" | "preparando" | "borrador";
      tipo: "domicilio" | "retiro"; total: number; creado: Date;
    }> = [
      { id: "ord_AAAAAAA1", org: organizationId, contacto: otra, status: "confirmado", tipo: "domicilio", total: 5000, creado: new Date(base) },
      { id: "ord_AAAAAAA2", org: organizationId, contacto: otra, status: "preparando", tipo: "retiro", total: 3000, creado: new Date(base + 86_400_000) },
      { id: "ord_AAAAAAA3", org: organizationId, contacto: contactId, status: "confirmado", tipo: "domicilio", total: 2000, creado: new Date(base + 2 * 86_400_000) },
      { id: "ord_AAAAAAA4", org: organizationId, contacto: contactId, status: "borrador", tipo: "domicilio", total: 0, creado: new Date(base + 3 * 86_400_000) },
    ];
    await db().insert(schema.customerOrder).values(filas.map((f) => ({
      id: f.id, organizationId: f.org, contactId: f.contacto, currency: "USD",
      status: f.status, deliveryType: f.tipo, totalMinor: f.total, createdAt: f.creado,
    })));
    await db().insert(schema.orderPayment).values({
      id: newId("orderPayment"), organizationId, orderId: "ord_AAAAAAA1", amountMinor: 5000, method: "efectivo", paidAt: new Date(),
    });

    const porNombre = await json<Pagina>(await listarPedidos(req(`orders?pagina=1&limit=25&q=${encodeURIComponent("maria nandu")}`)));
    expect(porNombre.total).toBe(2);
    expect(porNombre.totalGeneral).toBe(4);
    expect(porNombre.orders.map((o) => o.id).sort()).toEqual(["ord_AAAAAAA1", "ord_AAAAAAA2"]);

    const porFolio = await json<Pagina>(await listarPedidos(req("orders?pagina=1&limit=25&q=PED-AAAAAAA3")));
    expect(porFolio.orders.map((o) => o.id)).toEqual(["ord_AAAAAAA3"]);

    const conSaldo = await json<Pagina>(await listarPedidos(req("orders?pagina=1&limit=25&conSaldo=true")));
    expect(conSaldo.total).toBe(2); // confirmado con saldo (2000) y preparando (3000); el pagado y el borrador no
    expect(conSaldo.totalGeneral).toBe(4);
    expect(conSaldo.orders.map((o) => o.id).sort()).toEqual(["ord_AAAAAAA2", "ord_AAAAAAA3"]);

    const desde = new Date(base + 86_400_000).toISOString();
    const hasta = new Date(base + 3 * 86_400_000).toISOString();
    const rango = await json<Pagina>(await listarPedidos(req(`orders?pagina=1&limit=25&desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}`)));
    expect(rango.orders.map((o) => o.id).sort()).toEqual(["ord_AAAAAAA2", "ord_AAAAAAA3"]);
    expect(rango.totalGeneral).toBe(4);
  });
});
