import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireSession } from "@/lib/auth/session";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { GET as listarMovimientosApi } from "@/app/api/inventory/movements/route";
import { crearReferencia, huellaDeConsulta } from "@/lib/pedidos-paginacion";
import { usarPostgresDePedidos } from "./fixture-pedidos";

/** 108 — Movimientos paginados (20 por página): >500, filtros, empates, corte, referencias y aislamiento. */

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedException: class UnauthorizedException extends Error {},
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();
let organizationId: string;
let organizationB: string;
let userId: string;

const req = (endpoint: string) => new Request(`http://localhost/api/${endpoint}`);
const BASE = Date.parse("2026-03-01T10:00:00Z");

type MovimientoRespuesta = {
  id: string; itemName: string; itemSku: string; kind: string;
  quantityDelta: number; stockAfter: number; reason: string; createdAt: string;
};

type Pagina = {
  items: MovimientoRespuesta[];
  total: number; totalGeneral: number; pagina: number; paginas: number;
  desde: number; hasta: number; ref: string;
};

async function json<T>(respuesta: Response, status = 200): Promise<T> {
  const cuerpo = await respuesta.json();
  expect(respuesta.status, JSON.stringify(cuerpo)).toBe(status);
  return cuerpo as T;
}

async function cuerpoError(respuesta: Response): Promise<{ error: { code: string } }> {
  return await respuesta.json() as { error: { code: string } };
}

beforeEach(async () => {
  organizationId = await organizacion();
  organizationB = await organizacion();
  userId = await usuario();
  vi.mocked(requireSession).mockResolvedValue({ organizationId, userId, role: "owner" });
});

describe("108 — Movimientos paginados (20 por página)", () => {
  it("recorre 531 movimientos con ref, empates, filtros, totales, inserción y referencias", async () => {
    const total = 531;
    const itemA = `it_${organizationId}_a`;
    const itemB = `it_${organizationId}_b`;
    const itemC = `it_${organizationB}_c`;
    const contactId = await contacto(organizationId);
    const orderId = newId("order");
    await db().insert(schema.inventoryItem).values([
      { id: itemA, organizationId, sku: "SKU-ALFA", name: "Martillo Alfa", unit: "pieza", priceMinor: 100, taxRateBps: null, stock: 100, minimumStock: 0 },
      { id: itemB, organizationId, sku: "SKU-BETA", name: "Cable Beta", unit: "pieza", priceMinor: 100, taxRateBps: null, stock: 100, minimumStock: 0 },
      { id: itemC, organizationId: organizationB, sku: "SKU-GAMMA", name: "Ajeno Gamma", unit: "pieza", priceMinor: 100, taxRateBps: null, stock: 100, minimumStock: 0 },
    ]);
    await db().insert(schema.customerOrder).values({
      id: orderId, organizationId, contactId, currency: "MXN",
    });

    const filas = Array.from({ length: total }, (_, i) => ({
      id: `mov_${String(i).padStart(5, "0")}`,
      organizationId,
      inventoryItemId: i % 3 === 0 ? itemB : itemA,
      orderId: i === 10 ? orderId : null,
      kind: (i % 5 === 0 ? "confirmacion" : i % 11 === 0 ? "cancelacion" : "ajuste") as "ajuste" | "confirmacion" | "cancelacion",
      quantityDelta: i % 2 === 0 ? 1 : -1,
      stockAfter: 500,
      reason: i === 10 ? "Compra especial QA" : i === 520 ? "Ajuste fuera del bloque" : `m${i}`,
      idempotencyKey: `k_${i}`,
      actorUserId: userId,
      // Grupos de 4 con la misma marca de tiempo: el id desempata.
      createdAt: new Date(BASE + Math.floor(i / 4) * 1000 + (i % 4) * 0),
    }));
    await db().insert(schema.inventoryMovement).values(filas);
    const ajenas = Array.from({ length: 5 }, (_, i) => ({
      id: `mov_ajeno_${i}`, organizationId: organizationB, inventoryItemId: itemC,
      kind: "ajuste" as const, quantityDelta: 1, stockAfter: 5, reason: "ajena",
      idempotencyKey: `ajeno_${i}`, createdAt: new Date(BASE),
    }));
    await db().insert(schema.inventoryMovement).values(ajenas);

    const porIdDesc = (a: { id: string }, b: { id: string }) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
    const esperado = [...filas].sort((a, b) =>
      b.createdAt.getTime() - a.createdAt.getTime() || porIdDesc(a, b)
    ).map((f) => f.id);

    let ref: string | null = null;
    const vistos: string[] = [];
    let pagina = 1;
    for (;;) {
      const params = new URLSearchParams({ pagina: String(pagina), limit: "20" });
      if (ref) params.set("ref", ref);
      const cuerpo = await json<Pagina>(await listarMovimientosApi(req(`inventory/movements?${params}`)));
      expect(cuerpo.total).toBe(total);
      expect(cuerpo.totalGeneral).toBe(total);
      expect(cuerpo.paginas).toBe(Math.ceil(total / 20));
      expect(cuerpo.desde).toBe((pagina - 1) * 20 + 1);
      expect(cuerpo.hasta).toBe(Math.min(pagina * 20, total));
      expect(cuerpo.ref).toBeTruthy();
      ref = cuerpo.ref;
      vistos.push(...cuerpo.items.map((m) => m.id));
      if (cuerpo.pagina === cuerpo.paginas) {
        expect(cuerpo.items).toHaveLength(total - (cuerpo.paginas - 1) * 20);
        break;
      }
      pagina++;
    }
    expect(vistos).toEqual(esperado);
    expect(new Set(vistos).size).toBe(total);

    // Contrato histórico: 20 por defecto, página fuera de rango a la última.
    const defecto = await json<Pagina>(await listarMovimientosApi(req("inventory/movements?pagina=1")));
    expect(defecto.items).toHaveLength(20);
    const ultima = await json<Pagina>(await listarMovimientosApi(req("inventory/movements?pagina=999")));
    expect(ultima.pagina).toBe(27);
    expect(ultima.items.map((m) => m.id)).toEqual(esperado.slice(-11));

    // Filtros antes de contar/paginar y total general sin filtros de la persona.
    const ajustes = await json<Pagina>(await listarMovimientosApi(req("inventory/movements?pagina=1&limit=20&tipo=ajuste")));
    const esperadosAjustes = filas.filter((f) => f.kind === "ajuste").length;
    expect(ajustes.total).toBe(esperadosAjustes);
    expect(ajustes.totalGeneral).toBe(total);
    expect(ajustes.items.every((m) => m.kind === "ajuste")).toBe(true);

    const busqueda = await json<Pagina>(await listarMovimientosApi(req("inventory/movements?pagina=1&limit=20&q=especial")));
    expect(busqueda.total).toBe(1);
    expect(busqueda.totalGeneral).toBe(total);
    expect(busqueda.items[0]!.id).toBe("mov_00010");

    const busquedaItem = await json<Pagina>(await listarMovimientosApi(req("inventory/movements?pagina=1&limit=20&q=beta")));
    expect(busquedaItem.total).toBe(filas.filter((f) => f.inventoryItemId === itemB).length);
    const busquedaPedido = await json<Pagina>(await listarMovimientosApi(req(`inventory/movements?pagina=1&limit=20&q=${encodeURIComponent(orderId.slice(0, 8))}`)));
    expect(busquedaPedido.total).toBe(1);
    expect(busquedaPedido.items[0]!.id).toBe("mov_00010");

    const porItem = await json<Pagina>(await listarMovimientosApi(req(`inventory/movements?pagina=1&limit=20&itemId=${itemA}`)));
    const deItemA = filas.filter((f) => f.inventoryItemId === itemA).length;
    expect(porItem.total).toBe(deItemA);
    expect(porItem.totalGeneral).toBe(deItemA);
    expect(porItem.items.every((m) => m.itemSku !== "SKU-BETA")).toBe(true);

    // Rango de fechas: [desde, hasta).
    const desde = new Date(BASE + 30 * 1000);
    const hasta = new Date(BASE + 60 * 1000);
    const rango = await json<Pagina>(await listarMovimientosApi(req(
      `inventory/movements?pagina=1&limit=20&desde=${encodeURIComponent(desde.toISOString())}&hasta=${encodeURIComponent(hasta.toISOString())}`
    )));
    const esperadosRango = filas.filter((f) => f.createdAt >= desde && f.createdAt < hasta);
    expect(rango.total).toBe(esperadosRango.length);
    expect(rango.totalGeneral).toBe(total);

    const combinado = await json<Pagina>(await listarMovimientosApi(req(
      "inventory/movements?pagina=1&limit=20&tipo=confirmacion&desde=" +
      encodeURIComponent(new Date(BASE).toISOString()) + "&hasta=" + encodeURIComponent(new Date(BASE + 100_000).toISOString())
    )));
    const esperadosCombo = filas.filter((f) => f.kind === "confirmacion" && f.createdAt >= new Date(BASE) && f.createdAt < new Date(BASE + 100_000));
    expect(combinado.total).toBe(esperadosCombo.length);

    const vacio = await json<Pagina>(await listarMovimientosApi(req("inventory/movements?pagina=1&q=zzz-no-existe")));
    expect(vacio).toMatchObject({ items: [], total: 0, totalGeneral: total, pagina: 1, paginas: 1, desde: 0, hasta: 0 });

    // Insertar durante el recorrido no cambia las páginas de la ref inicial.
    const primera = await json<Pagina>(await listarMovimientosApi(req("inventory/movements?pagina=1&limit=20")));
    const nuevaId = "mov_zzzz_nuevo";
    // El alta toma el reloj de la base (default now), posterior al corte inicial.
    await db().insert(schema.inventoryMovement).values({
      id: nuevaId, organizationId, inventoryItemId: itemA, kind: "ajuste",
      quantityDelta: 1, stockAfter: 600, reason: "nuevo", idempotencyKey: "k_nuevo",
    });
    const segundaConRef = await json<Pagina>(
      await listarMovimientosApi(req(`inventory/movements?pagina=2&limit=20&ref=${primera.ref}`))
    );
    expect(segundaConRef.total).toBe(total);
    expect(segundaConRef.items.map((m) => m.id)).toEqual(esperado.slice(20, 40));
    const renovada = await json<Pagina>(await listarMovimientosApi(req("inventory/movements?pagina=1&limit=20")));
    expect(renovada.totalGeneral).toBe(total + 1);
    expect(renovada.items[0]?.id).toBe(nuevaId);

    // Invalidos: ref de otra consulta, ref rota, vencida, query ilegible y rango invertido.
    const otra = await listarMovimientosApi(req(`inventory/movements?pagina=2&limit=20&tipo=ajuste&ref=${primera.ref}`));
    expect(otra.status).toBe(422);
    expect((await cuerpoError(otra)).error.code).toBe("invalid_ref");
    expect((await listarMovimientosApi(req("inventory/movements?pagina=2&limit=20&ref=rota"))).status).toBe(422);
    const expHuella = huellaDeConsulta([
      ["pantalla", "movimientos"], ["itemId", undefined], ["tipo", undefined],
      ["q", undefined], ["desde", undefined], ["hasta", undefined], ["limit", 20],
    ]);
    const vencida = crearReferencia({
      consulta: expHuella, corte: new Date().toISOString(),
      ahora: new Date(Date.now() - 31 * 60 * 1000),
    });
    const expirada = await listarMovimientosApi(req(`inventory/movements?pagina=2&limit=20&ref=${vencida}`));
    expect(expirada.status).toBe(410);
    expect((await cuerpoError(expirada)).error.code).toBe("referencia_vencida");
    expect((await listarMovimientosApi(req("inventory/movements?pagina=0"))).status).toBe(400);
    expect((await listarMovimientosApi(req("inventory/movements?pagina=abc"))).status).toBe(400);
    expect((await listarMovimientosApi(req("inventory/movements?desconocido=1"))).status).toBe(400);
    expect((await listarMovimientosApi(req("inventory/movements?desde=2026-03-02T00:00:00Z&hasta=2026-03-01T00:00:00Z"))).status).toBe(400);

    // Aislamiento de organización.
    vi.mocked(requireSession).mockResolvedValue({ organizationId: organizationB, userId, role: "owner" });
    const ajeno = await json<Pagina>(await listarMovimientosApi(req("inventory/movements?pagina=1&limit=20")));
    expect(ajeno.total).toBe(5);
    expect(ajeno.totalGeneral).toBe(5);
    expect(ajeno.items.every((m) => m.reason === "ajena")).toBe(true);
  });
});
