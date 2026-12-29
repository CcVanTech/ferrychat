import { beforeEach, describe, expect, it, vi } from "vitest";
import { folioPedido, textoEventoPedido } from "@/lib/eventos-hilo";

describe("080 — texto de eventos de pedido", () => {
  const folio = folioPedido("ord_ab12cd");
  it("folio legible", () => expect(folio).toBe("PED-AB12CD"));
  it("estados", () => {
    expect(textoEventoPedido({ folio, estado: "borrador", actorNombre: "Ana" })).toBe("Pedido PED-AB12CD creado · por Ana");
    expect(textoEventoPedido({ folio, estado: "cancelado", actorNombre: null })).toBe("Pedido PED-AB12CD cancelado");
  });
  it("distingue volver a borrador de reabrir", () => {
    const borrador = { folio, estado: "borrador", actorNombre: "Ana" };
    expect(textoEventoPedido({ ...borrador, estadoAnterior: "confirmado" })).toBe("Pedido PED-AB12CD vuelto a borrador · por Ana");
    expect(textoEventoPedido({ ...borrador, estadoAnterior: "cancelado" })).toBe("Pedido PED-AB12CD reabierto · por Ana");
  });
  it("cambios sin contenido", () => {
    expect(textoEventoPedido({ folio, cambio: "direccion", actorNombre: "Ana" })).toContain("Dirección del pedido");
    // 087 — la fecha de entrega se dice sin decir la fecha ni la dirección (PII).
    const fecha = textoEventoPedido({ folio, cambio: "fecha", actorNombre: "Ana" });
    expect(fecha).toBe(`Fecha de entrega del pedido ${folio} cambiada · por Ana`);
    expect(fecha).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(textoEventoPedido({ folio, cambio: "nota", actorNombre: "Ana" })).toContain("Nota del pedido");
  });
});

const filas: unknown[][] = [];
let consultas = 0;
function chain(rows: unknown[]): unknown {
  const c: Record<string, unknown> = {};
  for (const m of ["from", "where", "leftJoin", "innerJoin", "orderBy", "limit"]) c[m] = () => c;
  c.then = (res: (v: unknown) => unknown) => Promise.resolve(rows).then(res);
  return c;
}
vi.mock("@/lib/db", () => ({
  getDb: () => ({ select: () => { consultas++; return chain(filas.shift() ?? []); } }),
  schema: new Proxy({}, { get: () => new Proxy({}, { get: (_t, k) => String(k) }) }),
}));
vi.mock("@/server/inbox/reactivacion", () => ({ vueltasDeConversacion: async () => [] }));

const conv = (isTest: boolean) => ({ contactId: "ct", isTest, handoffAt: null, handoffReason: null });
const estado = { id: "orse_1", orderId: "ord_x1", estado: "confirmado", occurredAt: new Date(1000), actorNombre: "Ana" };

describe("080 — eventos de pedido en el hilo", () => {
  beforeEach(() => { filas.length = 0; consultas = 0; vi.unstubAllEnvs(); });

  it("is_test no devuelve eventos de pedido ni consulta", async () => {
    vi.stubEnv("PEDIDOS", "on");
    filas.push([conv(true)]);
    const { eventosDeConversacion } = await import("@/server/inbox/eventos");
    expect(await eventosDeConversacion("org", "cv")).toEqual([]);
    expect(consultas).toBe(1);
  });

  it("bandera apagada no los devuelve", async () => {
    vi.stubEnv("PEDIDOS", "");
    filas.push([conv(false)], [], [estado]);
    const { eventosDeConversacion } = await import("@/server/inbox/eventos");
    expect(await eventosDeConversacion("org", "cv")).toEqual([]);
  });

  it("encendida: estado y cambio, sin texto de dirección/nota", async () => {
    vi.stubEnv("PEDIDOS", "on");
    filas.push([conv(false)], [], [
      estado, { ...estado, id: "orse_2", estadoAnterior: "confirmado", estado: "borrador", occurredAt: new Date(2000) },
    ], [
      { id: "ochg_1", orderId: "ord_x1", kind: "direccion", occurredAt: new Date(3000), actorNombre: "Ana", deliveryAddress: "Calle Secreta 1" },
    ]);
    const { eventosDeConversacion } = await import("@/server/inbox/eventos");
    const ev = (await eventosDeConversacion("org", "cv"))!;
    expect(ev.map((e) => e.tipo)).toEqual(["pedido", "pedido", "pedido"]);
    expect(ev[0]!.texto).toBe("Pedido PED-X1 confirmado · por Ana");
    expect(ev[1]!.texto).toBe("Pedido PED-X1 vuelto a borrador · por Ana");
    expect(JSON.stringify(ev)).not.toContain("Secreta");
  });
});
