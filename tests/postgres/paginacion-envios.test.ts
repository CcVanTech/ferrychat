import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireSession } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { GET as listarEnvios } from "@/app/api/orders/shipments/route";
import { usarPostgresDePedidos } from "./fixture-pedidos";

/** 102 — Envíos paginados en servidor: >500 pedidos, grupos por día en cliente, filtros globales y compatibilidad. */

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();
let organizationId: string;
let contactId: string;
let userId: string;

const req = (endpoint: string) => new Request(`http://localhost/api/${endpoint}`);
const folio = (id: string) => `PED-${id.slice(id.indexOf("_") + 1).toUpperCase()}`;

type Pagina = {
  orders: Array<{ id: string; contactName: string; deliveryAddress: string | null; shipDate: string | null; deliveryDate: string | null }>;
  total: number; totalGeneral: number; pagina: number; paginas: number;
  desde: number; hasta: number; ref?: string | null;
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

describe("102 — Envíos paginados", () => {
  it("recorre 531 envíos de 24 en 24 contando pedidos, busca fuera del primer bloque, filtra y aísla altas", async () => {
    const total = 531;
    const base = new Date("2026-11-01T09:00:00Z").getTime();
    const filas: Array<{
      id: string; organizationId: string; contactId: string; currency: string;
      status: "preparando" | "confirmado"; deliveryType: "domicilio"; deliveryAddress: string;
      deliveryDate: string; shipDate: string | null; totalMinor: number; createdAt: Date;
    }> = Array.from({ length: total }, (_, i) => ({
      id: `ord_${String(i).padStart(8, "0")}`,
      organizationId,
      contactId,
      currency: "USD",
      status: i % 4 === 0 ? "preparando" : "confirmado",
      deliveryType: "domicilio",
      deliveryAddress: i === 7 ? "Calle Uno\nGuayaquil" : `Km ${i} vía ${i % 5}`,
      // Varios días y empates para comprobar el orden estable por día y antigüedad.
      deliveryDate: `2026-11-${String((i % 12) + 10).padStart(2, "0")}`,
      shipDate: i % 6 === 0 ? `2026-11-${String((i % 12) + 8).padStart(2, "0")}` : null,
      totalMinor: 1000 + i,
      createdAt: new Date(i < 4 ? base : base + i * 1000),
    }));
    // Pedidos que NO son envíos: no deben contar en total ni total general.
    await db().insert(schema.customerOrder).values([
      { id: "ord_RETIRO01", organizationId, contactId, currency: "USD", status: "confirmado", deliveryType: "retiro" },
      { id: "ord_BORRAD01", organizationId, contactId, currency: "USD", status: "borrador", deliveryType: "domicilio" },
      { id: "ord_CANCEL01", organizationId, contactId, currency: "USD", status: "cancelado", deliveryType: "domicilio" },
      { id: "ord_ENTREG01", organizationId, contactId, currency: "USD", status: "entregado", deliveryType: "domicilio" },
    ]);
    await db().insert(schema.customerOrder).values(filas);

    const dia = (f: { shipDate: string | null; deliveryDate: string | null }) => f.shipDate ?? f.deliveryDate ?? null;
    const esperado = [...filas].sort((a, b) => {
      const da = dia(a);
      const dbDia = dia(b);
      if (da !== dbDia) return da === null ? 1 : dbDia === null ? -1 : da < dbDia ? -1 : 1;
      const ta = a.createdAt.getTime();
      const tb = b.createdAt.getTime();
      if (ta !== tb) return ta - tb;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    }).map((f) => f.id);

    let ref: string | null = null;
    const vistos: string[] = [];
    for (let pagina = 1; ; pagina++) {
      const params = new URLSearchParams({ pagina: String(pagina), limit: "24" });
      if (ref) params.set("ref", ref);
      const cuerpo = await json<Pagina>(await listarEnvios(req(`orders/shipments?${params}`)));
      expect(cuerpo.total).toBe(total);
      expect(cuerpo.totalGeneral).toBe(total);
      expect(cuerpo.paginas).toBe(Math.ceil(total / 24));
      expect(cuerpo.desde).toBe((pagina - 1) * 24 + 1);
      expect(cuerpo.hasta).toBe(Math.min(pagina * 24, total));
      ref = cuerpo.ref ?? null;
      vistos.push(...cuerpo.orders.map((o) => o.id));
      if (cuerpo.pagina === cuerpo.paginas) {
        expect(cuerpo.orders).toHaveLength(total - (cuerpo.paginas - 1) * 24);
        break;
      }
    }
    expect(vistos).toEqual(esperado);
    expect(new Set(vistos).size).toBe(total);

    // La API histórica sin página sigue devolviendo todos los envíos.
    const legado = await json<Pagina>(await listarEnvios(req("orders/shipments")));
    expect(legado.orders.map((o) => o.id)).toEqual(esperado);
    expect(legado.total).toBe(total);
    expect(legado.totalGeneral).toBe(total);

    // Página fuera de rango sirve la última; cero filtrados conserva total general.
    const ultima = await json<Pagina>(await listarEnvios(req("orders/shipments?pagina=999&limit=24")));
    expect(ultima.pagina).toBe(23);
    expect(ultima.orders).toHaveLength(3);
    const vacia = await json<Pagina>(await listarEnvios(req("orders/shipments?pagina=1&limit=24&q=zzz-no-existe")));
    expect(vacia).toMatchObject({ orders: [], total: 0, totalGeneral: total, pagina: 1, paginas: 1, desde: 0, hasta: 0 });

    // Buscar fuera del primer bloque por folio y por dirección con salto de línea.
    const fuera = esperado[500]!;
    const porFolio = await json<Pagina>(await listarEnvios(req(`orders/shipments?pagina=1&limit=24&q=${encodeURIComponent(folio(fuera))}`)));
    expect(porFolio.orders.map((o) => o.id)).toEqual([fuera]);
    expect(porFolio.totalGeneral).toBe(total);
    const porDireccion = await json<Pagina>(await listarEnvios(req("orders/shipments?pagina=1&limit=24&q=Calle%20Uno%2C%20Guayaquil")));
    expect(porDireccion.orders.map((o) => o.id)).toEqual([filas[7]!.id]);
    expect(porDireccion.totalGeneral).toBe(total);

    // Filtro de saldo en servidor: un abono completo saca solo ese pedido del total filtrado.
    await db().insert(schema.orderPayment).values({
      id: newId("orderPayment"), organizationId, orderId: filas[100]!.id, amountMinor: filas[100]!.totalMinor,
      method: "efectivo", paidAt: new Date(),
    });
    const conSaldo = await json<Pagina>(await listarEnvios(req("orders/shipments?pagina=1&limit=24&conSaldo=true")));
    expect(conSaldo.total).toBe(total - 1);
    expect(conSaldo.totalGeneral).toBe(total);
    expect(conSaldo.orders.some((o) => o.id === filas[100]!.id)).toBe(false);

    // Insertar un envío más antiguo durante el recorrido no mueve las páginas de la referencia inicial.
    const primera = await json<Pagina>(await listarEnvios(req("orders/shipments?pagina=1&limit=24")));
    const nuevaId = "ord_ZZZZZZZZ";
    await db().insert(schema.customerOrder).values({
      id: nuevaId, organizationId, contactId, currency: "USD", status: "confirmado",
      deliveryType: "domicilio", deliveryAddress: "Calle nueva", deliveryDate: "2020-01-01", totalMinor: 500,
    });
    const params2 = new URLSearchParams({ pagina: "2", limit: "24", ref: primera.ref! });
    const segunda = await json<Pagina>(await listarEnvios(req(`orders/shipments?${params2}`)));
    expect(segunda.total).toBe(total);
    expect(segunda.orders.map((o) => o.id)).toEqual(esperado.slice(24, 48));
    const renovada = await json<Pagina>(await listarEnvios(req("orders/shipments?pagina=1&limit=24")));
    expect(renovada.totalGeneral).toBe(total + 1);
    expect(renovada.orders[0]?.id).toBe(nuevaId);

    // Referencia de otra consulta / vencida / inválida.
    const otraConsulta = await listarEnvios(req(`orders/shipments?pagina=2&limit=24&conSaldo=true&ref=${encodeURIComponent(primera.ref!)}`));
    expect(otraConsulta.status).toBe(422);
    expect((await otraConsulta.json()).error.code).toBe("invalid_ref");
    const partes = JSON.parse(Buffer.from(primera.ref!, "base64url").toString()) as Record<string, unknown>;
    const vencida = Buffer.from(JSON.stringify({ ...partes, e: Date.now() - 1000 })).toString("base64url");
    const expirada = await listarEnvios(req(`orders/shipments?pagina=2&limit=24&ref=${encodeURIComponent(vencida)}`));
    expect(expirada.status).toBe(410);
    expect((await expirada.json()).error.code).toBe("referencia_vencida");
  });
});
