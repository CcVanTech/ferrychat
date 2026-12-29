import assert from "node:assert/strict";
import { asc, eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireSession } from "@/lib/auth/session";
import { newId, newOrderId } from "@/lib/db/ids";
import { schema } from "@/lib/db";
import { GET as eventos } from "@/app/api/conversations/[id]/eventos/route";
import { GET as listar, POST as crear } from "@/app/api/orders/route";
import { GET as detalle, PATCH as editar } from "@/app/api/orders/[id]/route";
import { POST as confirmar } from "@/app/api/orders/[id]/confirm/route";
import { PATCH as cambiar } from "@/app/api/orders/[id]/status/route";
import * as detalleServicio from "@/server/orders/detalle";
import { deleteInventoryItem, updateInventoryItem } from "@/server/orders/service";
import { usarPostgresDePedidos } from "./fixture-pedidos";

// Únicamente se sustituye la sesión de Next: las rutas, parseo, DTO y transacciones son reales.
vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();
const origen = "http://localhost";
const ruta = "/api/orders";
type Linea = { inventoryItemId: string; quantity: number };
type DatosPedido = { order: typeof schema.customerOrder.$inferSelect; lines: (typeof schema.customerOrderLine.$inferSelect)[] };
type Pagina = { orders: { id: string; lineCount: number; lines: Linea[] }[]; nextCursor: string | null };
let organizationId: string;
let contactId: string;
let userId: string;

beforeEach(async () => {
  organizationId = await organizacion();
  contactId = await contacto(organizationId);
  userId = await usuario();
  vi.mocked(requireSession).mockResolvedValue({ organizationId, userId, role: "owner" });
});

function peticion(path: string, method = "GET", body?: object) {
  return new Request(`${origen}${path}`, {
    method,
    ...(body === undefined ? {} : {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (lineas: Linea[], extra: object = {}) =>
  crear(peticion(ruta, "POST", { contactId, lines: lineas, ...extra }));
const patch = (id: string, body: object) =>
  editar(peticion(`${ruta}/${id}`, "PATCH", body), params(id));
const confirmarId = (id: string) =>
  confirmar(peticion(`${ruta}/${id}/confirm`, "POST"), params(id));
const status = (id: string, body: object) =>
  cambiar(peticion(`${ruta}/${id}/status`, "PATCH", body), params(id));
const aBorrador = (id: string, desde: "cancelado" | "confirmado" = "confirmado") =>
  status(id, { status: "borrador", desde });
const get = (id: string) => detalle(peticion(`${ruta}/${id}`), params(id));
const getEventos = (id: string) => eventos(peticion(`/api/conversations/${id}/eventos`), params(id));

async function json<T>(respuesta: Response, esperado: number): Promise<T> {
  const cuerpo = await respuesta.json();
  expect(respuesta.status, JSON.stringify(cuerpo)).toBe(esperado);
  return cuerpo as T;
}

async function error(respuesta: Response, esperado: number, code: string) {
  const cuerpo = await json<{ error: { code: string; details?: unknown } }>(respuesta, esperado);
  expect(cuerpo.error.code).toBe(code);
  return cuerpo.error;
}

async function borrador(lineas: Linea[], extra?: object) {
  return (await json<{ order: { id: string } }>(await post(lineas, extra), 201)).order.id;
}

async function articulo(sku: string, stock: number, priceMinor = 100, taxRateBps: number | null = 1600) {
  const id = newId("inventoryItem");
  await db().insert(schema.inventoryItem).values({
    id, organizationId, sku, name: `Artículo ${sku}`, unit: "pieza", priceMinor, taxRateBps, stock,
  });
  return id;
}

async function stock(id: string) {
  const [fila] = await db().select({ stock: schema.inventoryItem.stock }).from(schema.inventoryItem)
    .where(eq(schema.inventoryItem.id, id));
  assert.ok(fila);
  return fila.stock;
}

const linea = (inventoryItemId: string, quantity = 1): Linea => ({ inventoryItemId, quantity });
const historia = (id: string) => db().select({
  desde: schema.orderStatusEvent.fromStatus,
  hasta: schema.orderStatusEvent.toStatus,
  actor: schema.orderStatusEvent.actorUserId,
}).from(schema.orderStatusEvent).where(eq(schema.orderStatusEvent.orderId, id))
  .orderBy(asc(schema.orderStatusEvent.occurredAt));
const movimientos = (id: string) => db().select({
  delta: schema.inventoryMovement.quantityDelta,
  existencia: schema.inventoryMovement.stockAfter,
}).from(schema.inventoryMovement).where(eq(schema.inventoryMovement.orderId, id))
  .orderBy(asc(schema.inventoryMovement.createdAt));

type Cambio = { changed: boolean };
async function cambio(respuesta: Response, cambiado = true) {
  expect((await json<Cambio>(respuesta, 200)).changed).toBe(cambiado);
}

describe("panel de pedidos · rutas y Postgres", () => {
  it.each(["borrador", "confirmado"] as const)(
    "serializa edición de dirección, confirmación, preparación y vuelta desde %s",
    async (estadoInicial) => {
      const item = await articulo("CARRERA", 1);
      const id = await borrador([linea(item)], { deliveryType: "domicilio", deliveryAddress: "Calle anterior" });
      if (estadoInicial === "confirmado") await cambio(await confirmarId(id));

      const [editado, confirmado, preparado, vuelto] = await Promise.all([
        patch(id, { deliveryAddress: "Calle nueva" }),
        confirmarId(id),
        status(id, { status: "preparando" }),
        aBorrador(id),
      ]);
      expect((await json<DatosPedido>(editado, 200)).order.deliveryAddress).toBe("Calle nueva");
      const confirma = await json<Cambio>(confirmado, 200);
      const prepara = preparado.ok;
      const devuelve = vuelto.ok;
      if (prepara) await cambio(preparado);
      else await error(preparado, 409, "invalid_state");
      if (devuelve) await cambio(vuelto);
      else await error(vuelto, 409, "invalid_state");
      if (estadoInicial === "borrador") expect(confirma.changed).toBe(true);

      const marcas = await historia(id);
      expect(marcas.filter((m) => m.hasta === "confirmado"))
        .toHaveLength(Number(estadoInicial === "confirmado") + Number(confirma.changed));
      expect(marcas.filter((m) => m.hasta === "preparando")).toHaveLength(Number(prepara));
      expect(marcas.filter((m) => m.hasta === "borrador")).toHaveLength(Number(devuelve));
      const saltosValidos = ["borrador>confirmado", "confirmado>borrador", "confirmado>preparando"];
      for (const [i, marca] of marcas.entries()) {
        expect(marca.desde).toBe(i === 0 ? "borrador" : marcas[i - 1]?.hasta);
        expect(saltosValidos).toContain(`${marca.desde}>${marca.hasta}`);
        expect(marca.actor).toBe(userId);
      }
      const estadoFinal = marcas.at(-1)?.hasta;
      const enBorrador = estadoFinal === "borrador";
      const dto = await json<DatosPedido>(await get(id), 200);
      expect(dto.order).toMatchObject({
        status: estadoFinal, deliveryAddress: "Calle nueva",
        subtotalMinor: enBorrador ? 0 : 100, taxMinor: enBorrador ? 0 : 16, totalMinor: enBorrador ? 0 : 116,
      });
      expect(dto.order.confirmedAt === null).toBe(enBorrador);
      expect(dto.lines).toMatchObject([{
        quantity: 1, lineSubtotalMinor: enBorrador ? 0 : 100, lineTaxMinor: enBorrador ? 0 : 16,
      }]);
      expect(await stock(item)).toBe(enBorrador ? 1 : 0);
      expect(await movimientos(id)).toEqual(marcas.flatMap((m) =>
        m.hasta === "confirmado" ? [{ delta: -1, existencia: 0 }] :
          m.hasta === "borrador" ? [{ delta: 1, existencia: 1 }] : []));
    },
  );

  it("rechaza crear 0 líneas y protege al confirmar un borrador vacío heredado", async () => {
    await error(await post([]), 422, "invalid_body");
    const id = newOrderId();
    await db().insert(schema.customerOrder).values({ id, organizationId, contactId, currency: "MXN" });
    await error(await confirmarId(id), 422, "empty_order");
    const dto = await json<DatosPedido>(await get(id), 200);
    expect(dto.order).toMatchObject({ status: "borrador", totalMinor: 0, confirmedAt: null });
    expect(dto.lines).toEqual([]);
    expect(await historia(id)).toEqual([]);
    expect(await movimientos(id)).toEqual([]);
  });

  it("confirma 100 líneas, con totales en centavos e IVA redondeado por línea", async () => {
    // Cada línea: 3 × 1 centavo; 60 al 16 % redondean 0,48 a 0;
    // 25 al 50 % redondean 1,50 a 2; 15 no tienen IVA. El IVA es 50,
    // no 66 (66,30 si se acumula el impuesto sin redondear antes de sumar).
    const items = Array.from({ length: 100 }, (_, i) => ({
      id: newId("inventoryItem"), organizationId, sku: `IVA-${i}`, name: `IVA-${i}`,
      unit: "pieza", priceMinor: 1, taxRateBps: i < 60 ? 1600 : i < 85 ? 5000 : null, stock: 3,
    }));
    await db().insert(schema.inventoryItem).values(items);
    const id = await borrador(items.map((a) => linea(a.id, 3)));
    await cambio(await confirmarId(id));
    const dto = await json<DatosPedido>(await get(id), 200);
    expect(dto.lines).toHaveLength(100);
    for (const r of dto.lines) {
      const previsto = items.find((a) => a.id === r.inventoryItemId);
      assert.ok(previsto);
      expect(r).toMatchObject({
        quantity: 3, unitPriceMinor: 1, taxRateBps: previsto.taxRateBps,
        lineSubtotalMinor: 3, lineTaxMinor: previsto.taxRateBps === 5000 ? 2 : 0,
      });
    }
    expect(dto.order).toMatchObject({ subtotalMinor: 300, taxMinor: 50, totalMinor: 350 });
    expect(dto.order.totalMinor).toBe(dto.lines.reduce((n, r) => n + r.lineSubtotalMinor + r.lineTaxMinor, 0));
    expect(await movimientos(id)).toEqual(Array(100).fill({ delta: -3, existencia: 0 }));
    expect(await historia(id)).toEqual([{ desde: "borrador", hasta: "confirmado", actor: userId }]);
  });

  it("acepta stock exacto y devuelve el artículo y las cantidades si falta una unidad", async () => {
    const justo = await articulo("JUSTO", 2);
    const corto = await articulo("CORTO", 1);
    const exacto = await borrador([linea(justo, 2)]);
    const insuficiente = await borrador([linea(corto, 2)]);
    await cambio(await confirmarId(exacto));
    expect(await stock(justo)).toBe(0);
    expect(await movimientos(exacto)).toEqual([{ delta: -2, existencia: 0 }]);
    const falta = await error(await confirmarId(insuficiente), 409, "insufficient_stock");
    expect(falta.details).toEqual({
      items: [{ sku: "CORTO", name: "Artículo CORTO", disponible: 1, pedido: 2 }],
    });
    expect(await stock(corto)).toBe(1);
    expect(await movimientos(insuficiente)).toEqual([]);
    expect(await historia(insuficiente)).toEqual([]);
  });

  it("solo uno de dos pedidos obtiene la última unidad", async () => {
    const item = await articulo("ULTIMA", 1);
    const ids = [await borrador([linea(item)]), await borrador([linea(item)])];
    const respuestas = await Promise.all(ids.map(confirmarId));
    expect(respuestas.map((r) => r.status).sort()).toEqual([200, 409]);
    for (const [i, respuesta] of respuestas.entries()) {
      const id = ids[i];
      assert.ok(id);
      if (respuesta.ok) {
        await cambio(respuesta);
        expect(await movimientos(id)).toEqual([{ delta: -1, existencia: 0 }]);
        expect(await historia(id)).toHaveLength(1);
      } else {
        const falta = await error(respuesta, 409, "insufficient_stock");
        expect(falta.details).toEqual({
          items: [{ sku: "ULTIMA", name: "Artículo ULTIMA", disponible: 0, pedido: 1 }],
        });
        expect(await movimientos(id)).toEqual([]);
        expect(await historia(id)).toEqual([]);
      }
    }
    expect(await stock(item)).toBe(0);
  });

  it("normaliza blancos, conserva Unicode y respeta topes: dirección 1000, nota 500", async () => {
    const item = await articulo("DATOS", 1);
    const id = await borrador([linea(item)], { deliveryAddress: " \n ", note: "  " });
    expect((await json<DatosPedido>(await get(id), 200)).order).toMatchObject({
      deliveryType: "retiro", deliveryAddress: null, note: null,
    });
    await error(await patch(id, { deliveryType: "domicilio" }), 422, "address_required");
    await error(await patch(id, { deliveryType: "domicilio", deliveryAddress: " \n " }), 422, "address_required");
    // Zod cuenta puntos de código Unicode, no unidades UTF-16.
    const completar = (texto: string, largo: number) => texto + "x".repeat(largo - [...texto].length);
    const direccion = completar("Álamos 🏠\nPiso Ñ; ", 1000);
    const nota = completar("Jalón 🔔\nSeñal; ", 500);
    expect((await json<DatosPedido>(await patch(id, {
      deliveryType: "domicilio", deliveryAddress: direccion, note: nota,
    }), 200)).order).toMatchObject({ deliveryAddress: direccion, note: nota });
    await error(await patch(id, { deliveryAddress: `${direccion}x` }), 422, "invalid_body");
    await error(await patch(id, { note: `${nota}x` }), 422, "invalid_body");
    await error(await patch(id, { deliveryAddress: "  " }), 422, "address_required");
    expect((await json<DatosPedido>(await get(id), 200)).order)
      .toMatchObject({ deliveryAddress: direccion, note: nota });
    expect((await json<DatosPedido>(await patch(id, {
      deliveryType: "retiro", deliveryAddress: "Ignorada", note: "  \n ",
    }), 200)).order).toMatchObject({ deliveryType: "retiro", deliveryAddress: null, note: null });
    const retiro = await borrador([linea(item)], { deliveryType: "retiro", deliveryAddress: "También ignorada" });
    expect((await json<DatosPedido>(await get(retiro), 200)).order.deliveryAddress).toBeNull();
  });

  it("guarda el texto literal en Postgres y el DTO JSON; no lo copia a la bitácora", async () => {
    const item = await articulo("LITERAL", 1);
    const id = await borrador([linea(item)]);
    const direccion = "'; DROP TABLE customer_order;--";
    const nota = "<script>1</script>\nPiso Ñ";
    await json(await patch(id, { deliveryType: "domicilio", deliveryAddress: direccion, note: nota }), 200);
    const [persistido] = await db().select().from(schema.customerOrder).where(eq(schema.customerOrder.id, id));
    expect(persistido).toMatchObject({ deliveryAddress: direccion, note: nota });
    const respuesta = await get(id);
    expect(respuesta.headers.get("content-type")).toContain("application/json");
    const dto = await json<DatosPedido & { changes: { kind: string }[] }>(respuesta, 200);
    expect(dto.order).toMatchObject({ deliveryAddress: direccion, note: nota });
    expect(dto.changes.map((c) => c.kind).sort()).toEqual(["direccion", "nota", "tipo"]);
    expect(JSON.stringify(dto.changes)).not.toContain(direccion);
    expect(JSON.stringify(dto.changes)).not.toContain("<script>");
  });

  it("tipa como address_required también el POST con domicilio sin dirección", async () => {
    const item = await articulo("DIRECCION-POST", 1);
    await error(await post([linea(item)], { deliveryType: "domicilio" }), 422, "address_required");
    await error(await post([linea(item)], { deliveryType: "domicilio", deliveryAddress: "  " }), 422, "address_required");
  });

  it("no duplica eventos ni reposición al cancelar y reabrir dos veces", async () => {
    const item = await articulo("REABRIR", 1);
    const id = await borrador([linea(item)]);
    await error(await aBorrador(id, "cancelado"), 409, "invalid_state");
    await cambio(await confirmarId(id));
    await error(await aBorrador(id, "cancelado"), 409, "invalid_state");
    await cambio(await status(id, { status: "cancelado" }));
    await cambio(await status(id, { status: "cancelado" }), false);
    await error(await aBorrador(id), 409, "invalid_state");
    await cambio(await aBorrador(id, "cancelado"));
    await error(await aBorrador(id, "cancelado"), 409, "invalid_state");
    expect(await stock(item)).toBe(1);
    expect(await movimientos(id)).toEqual([{ delta: -1, existencia: 0 }, { delta: 1, existencia: 1 }]);
    expect(await historia(id)).toEqual([
      { desde: "borrador", hasta: "confirmado", actor: userId },
      { desde: "confirmado", hasta: "cancelado", actor: userId },
      { desde: "cancelado", hasta: "borrador", actor: userId },
    ]);
  });

  it("no vuelve a borrador desde preparando o entregado, ni cancela un entregado", async () => {
    const item = await articulo("ENTREGA", 1);
    const id = await borrador([linea(item)]);
    await cambio(await confirmarId(id));
    await cambio(await status(id, { status: "preparando" }));
    await error(await aBorrador(id), 409, "invalid_state");
    await error(await status(id, { status: "borrador" }), 409, "invalid_state");
    await cambio(await status(id, { status: "entregado" }));
    await error(await aBorrador(id), 409, "invalid_state");
    await error(await status(id, { status: "borrador" }), 409, "invalid_state");
    await error(await status(id, { status: "cancelado" }), 409, "invalid_state");
    expect(await movimientos(id)).toEqual([{ delta: -1, existencia: 0 }]);
    expect(await stock(item)).toBe(0);
    expect(await historia(id)).toEqual([
      { desde: "borrador", hasta: "confirmado", actor: userId },
      { desde: "confirmado", hasta: "preparando", actor: userId },
      { desde: "preparando", hasta: "entregado", actor: userId },
    ]);
  });

  it("editar renglones de otra organización devuelve 404 sin tocar el original", async () => {
    const item = await articulo("PROPIO", 3);
    const id = await borrador([linea(item)]);
    vi.mocked(requireSession).mockResolvedValueOnce({ organizationId: await organizacion(), userId, role: "owner" });
    await error(await patch(id, { lines: [linea(item, 2)] }), 404, "not_found");
    const dto = await json<DatosPedido & { changes: unknown[] }>(await get(id), 200);
    expect(dto.lines).toMatchObject([linea(item)]);
    expect(dto.changes).toEqual([]);
  });

  it("no confirma un artículo desactivado; al activar toma el precio/IVA vigente y protege su historial", async () => {
    const itemId = await articulo("VIGENTE", 5, 100, 1600);
    const id = await borrador([linea(itemId, 2)]);
    const base = { organizationId, itemId };
    await updateInventoryItem({ ...base, patch: { active: false, priceMinor: 249, taxRateBps: 1250 } });
    const falta = await error(await confirmarId(id), 409, "insufficient_stock");
    expect(falta.details).toEqual({
      items: [{ sku: "VIGENTE", name: "Artículo VIGENTE", disponible: 0, pedido: 2 }],
    });
    expect(await stock(itemId)).toBe(5);
    expect(await historia(id)).toEqual([]);
    expect(await movimientos(id)).toEqual([]);
    await updateInventoryItem({ ...base, patch: { active: true } });
    // El importe ya no es el que se vio: primero se pide revisión y después se confirma con el vigente.
    await error(await confirmarId(id), 409, "importe_requiere_revision");
    await cambio(await confirmar(peticion(`${ruta}/${id}/confirm`, "POST", { totalVisto: 560 }), params(id)));
    expect(await deleteInventoryItem(base)).toEqual({ status: "tiene_historial" });
    const dto = await json<DatosPedido>(await get(id), 200);
    expect(dto.order).toMatchObject({ subtotalMinor: 498, taxMinor: 62, totalMinor: 560 });
    expect(dto.lines).toMatchObject([{ unitPriceMinor: 249, taxRateBps: 1250, lineSubtotalMinor: 498, lineTaxMinor: 62 }]);
    expect(await stock(itemId)).toBe(3);
  });

  it("protege el Laboratorio al crear y no devuelve eventos de pedido en el hilo", async () => {
    const item = await articulo("LAB", 1);
    const real = newId("conversation");
    const prueba = newId("conversation");
    const otroContacto = await contacto(organizationId);
    await db().insert(schema.conversation).values([
      { id: real, organizationId, contactId },
      { id: prueba, organizationId, contactId: otroContacto, isTest: true },
    ]);
    await error(await post([linea(item)], { conversationId: prueba, contactId: otroContacto }),
      409, "sandbox_violation");
    expect(await db().select().from(schema.customerOrder).where(eq(schema.customerOrder.conversationId, prueba))).toEqual([]);
    expect(await stock(item)).toBe(1);
    expect(await json(await getEventos(prueba), 200)).toEqual({ eventos: [] });

    const id = await borrador([linea(item)], { conversationId: real });
    await cambio(await confirmarId(id));
    await json(await patch(id, { note: "Nota privada" }), 200);
    const visibles = await json<{ eventos: { tipo: string }[] }>(await getEventos(real), 200);
    expect(visibles.eventos.map((e) => e.tipo)).toEqual(["pedido", "pedido"]);
    // Aun con una relación heredada anómala, el filtro del hilo impide mostrar esos eventos.
    await db().update(schema.customerOrder).set({ conversationId: prueba, contactId: otroContacto })
      .where(eq(schema.customerOrder.id, id));
    expect(await json(await getEventos(prueba), 200)).toEqual({ eventos: [] });
  });
});

describe("GET /api/orders · cursor", () => {
  const pagina = (limit: number, cursor?: string) => {
    const q = new URLSearchParams({ contactId, limit: `${limit}` });
    if (cursor !== undefined) q.set("cursor", cursor);
    return listar(peticion(`${ruta}?${q}`));
  };

  // Solo los casos de recorrido aíslan el resumen roto. La consulta de pedidos,
  // el cursor, la sesión, los filtros y Postgres son los mismos que en la ruta.
  async function sinResumen<T>(comprobar: () => Promise<T>) {
    const resumen = vi.spyOn(detalleServicio, "resumenDeLineas").mockResolvedValue(new Map());
    try {
      return await comprobar();
    } finally {
      resumen.mockRestore();
    }
  }

  it.each([0, 501])("rechaza limit=%i con 422", async (limite) => {
    await error(await pagina(limite), 422, "invalid_query");
  });

  it("rechaza un cursor corrupto o con fecha inválida con 422", async () => {
    await error(await pagina(1, "no-es-un-cursor"), 422, "invalid_query");
    const corrupto = Buffer.from(JSON.stringify({ createdAt: "ayer", id: "x" })).toString("base64url");
    await error(await pagina(1, corrupto), 422, "invalid_query");
    const fechaInexistente = Buffer.from(JSON.stringify({ createdAt: "2026-02-30T12:00:00.123456Z", id: "x" })).toString("base64url");
    await error(await pagina(1, fechaInexistente), 422, "invalid_query");
  });

  it.each([1, 500])("lista pedidos reales con limit=%i sin romper el resumen", async (limite) => {
    const item = await articulo("LISTA", 2);
    const ids = [await borrador([linea(item)]), await borrador([linea(item)])];
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const respuesta = await json<Pagina>(await pagina(limite), 200);
      expect(respuesta.orders).toHaveLength(Math.min(limite, ids.length));
      for (const pedido of respuesta.orders) {
        expect(ids).toContain(pedido.id);
        expect(pedido.lineCount).toBe(1);
        expect(pedido.lines).toMatchObject([linea(item)]);
      }
    } finally {
      registro.mockRestore();
    }
  });

  it("resume uno o varios pedidos reales sin mezclar organizaciones y limita las miniaturas a tres", async () => {
    const items = await Promise.all(Array.from({ length: 4 }, (_, i) => articulo(`RESUMEN-${i}`, 1)));
    const primero = await borrador(items.map((id) => linea(id)));
    const segundo = await borrador([linea(items[0]!)]);
    const otra = await organizacion();
    const suContacto = await contacto(otra);
    const ajeno = newOrderId();
    await db().insert(schema.customerOrder).values({ id: ajeno, organizationId: otra, contactId: suContacto, currency: "MXN" });

    const uno = await detalleServicio.resumenDeLineas(organizationId, [primero]);
    expect(uno.get(primero)?.lineCount).toBe(4);
    expect(uno.get(primero)?.lines).toHaveLength(3);
    const varios = await detalleServicio.resumenDeLineas(organizationId, [primero, segundo, ajeno]);
    expect([...varios.keys()].sort()).toEqual([primero, segundo].sort());
    expect(varios.get(segundo)).toMatchObject({ lineCount: 1, lines: [linea(items[0]!)] });
    expect(await detalleServicio.resumenDeLineas(organizationId, [])).toEqual(new Map());

    const respuesta = await json<Pagina>(await pagina(500), 200);
    expect(respuesta.orders.find((p) => p.id === primero)).toMatchObject({ lineCount: 4 });
    expect(respuesta.orders.find((p) => p.id === primero)?.lines).toHaveLength(3);
    expect(respuesta.orders.find((p) => p.id === segundo)).toMatchObject({ lineCount: 1 });
  });

  it("recorre 1.201 pedidos con límites 1 y 500 y empates en los cortes (sin resumen)", async () => sinResumen(async () => {
    const iguales = new Date("2026-11-08T12:00:00Z");
    const anterior = new Date("2026-11-08T11:59:59Z");
    const uno = await organizacion();
    const suContacto = await contacto(uno);
    const ajeno = await contacto(organizationId);
    const filas = Array.from({ length: 1201 }, (_, i) => ({
      organizationId, contactId, currency: "MXN",
      id: `${contactId}-p-${String(i).padStart(4, "0")}`, createdAt: i === 0 ? anterior : iguales,
    }));
    await db().insert(schema.customerOrder).values([
      ...filas,
      { id: newOrderId(), organizationId: uno, contactId: suContacto, currency: "MXN", createdAt: iguales },
      { id: newOrderId(), organizationId, contactId: ajeno, currency: "MXN", createdAt: iguales },
    ]);
    const ids = filas.map((f) => f.id).reverse();
    const primera = await json<Pagina>(await pagina(1), 200);
    expect(primera.orders.map((p) => p.id)).toEqual(ids.slice(0, 1));
    assert.ok(primera.nextCursor);
    const segunda = await json<Pagina>(await pagina(1, primera.nextCursor), 200);
    expect(segunda.orders.map((p) => p.id)).toEqual(ids.slice(1, 2));

    let cursor: string | undefined;
    const vistos: string[] = [];
    for (const largo of [500, 500, 201]) {
      const resultado = await json<Pagina>(await pagina(500, cursor), 200);
      expect(resultado.orders).toHaveLength(largo);
      vistos.push(...resultado.orders.map((p) => p.id));
      if (largo === 500) expect(resultado.nextCursor).toBeTruthy();
      else expect(resultado.nextCursor).toBeNull();
      cursor = resultado.nextCursor ?? undefined;
    }
    expect(vistos).toEqual(ids);
    expect(new Set(vistos).size).toBe(1201);
  }));

  it("no pierde un empatado ni la siguiente fila con microsegundos (sin resumen)", async () => sinResumen(async () => {
    const base = { organizationId, contactId, currency: "MXN" };
    const ids = ["c", "b", "a"].map((sufijo) => `${contactId}-${sufijo}`);
    const [primero, segundo, tercero] = ids;
    assert.ok(primero && segundo && tercero);
    await db().insert(schema.customerOrder).values([
      { ...base, id: primero, createdAt: sql`timestamp '2026-11-08 12:00:00.123456'` },
      { ...base, id: segundo, createdAt: sql`timestamp '2026-11-08 12:00:00.123456'` },
      { ...base, id: tercero, createdAt: sql`timestamp '2026-11-08 12:00:00.123455'` },
    ]);
    const resultado = await json<Pagina>(await pagina(1), 200);
    expect(resultado.orders.map((p) => p.id)).toEqual([primero]);
    assert.ok(resultado.nextCursor);
    const siguiente = await json<Pagina>(await pagina(2, resultado.nextCursor), 200);
    expect(siguiente.orders.map((p) => p.id)).toEqual([segundo, tercero]);
    expect(siguiente.nextCursor).toBeNull();
  }));
});
