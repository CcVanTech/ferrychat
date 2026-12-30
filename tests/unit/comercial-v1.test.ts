import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 137 — Las lecturas comerciales de la v1: lo que NO puede salir por ellas y
 * qué permiso de la persona exige cada alcance. Los servicios de dominio se
 * sustituyen por filas llenas de campos prohibidos.
 */

const SECRETO = "SECRETO-no-debe-salir";
const st = vi.hoisted(() => ({
  alcances: [] as string[],
  efectivos: null as null | { permitidos: string[] },
  capacidades: ["read"] as string[],
  sesionEfectivos: null as null | { permitidos: string[] },
  consultas: [] as unknown[],
  promos: [] as Record<string, unknown>[],
}));

vi.mock("@/server/api-v1/handler", () => ({
  withApiKey: (alcance: string, handler: (s: unknown, ...a: unknown[]) => Promise<Response>) =>
    async (...args: unknown[]) => {
      st.alcances.push(alcance);
      return handler({
        organizationId: "org_1", userId: "u_1", role: "member",
        alcances: st.capacidades.includes("read") ? ["contacts.read"] : [], efectivos: st.sesionEfectivos,
      }, ...args);
    },
}));
vi.mock("@/server/branding", () => ({ getBranding: async () => ({ currency: "USD" }) }));
vi.mock("@/server/permisos/politica", async (original) => ({
  ...(await original<typeof import("@/server/permisos/politica")>()),
  cargarPolitica: async () => st.efectivos,
}));
vi.mock("@/server/orders/listado", () => ({
  corteDeConsulta: async () => "2026-12-29T00:00:00.000000Z",
  listarPedidosPagina: async (consulta: unknown) => {
    st.consultas.push(consulta);
    return { total: 30, paginas: 2, filas: [{ order: pedido(), contactName: SECRETO, pagadoMinor: 400 }] };
  },
}));
vi.mock("@/server/orders/detalle", () => ({
  detalleDePedido: async (org: string, id: string) =>
    org === "org_1" && id === "ord_1"
      ? {
          order: { ...pedido(), contactName: SECRETO, cobro: { pagadoMinor: 400 } },
          lines: [{ inventoryItemId: "it_1", sku: "A", name: "Taladro", unit: "u", quantity: 1, unitPriceMinor: 1000,
            unitCostMinor: 7, lineSubtotalMinor: 1000, lineDiscountMinor: 0, lineTaxMinor: 0 }],
          history: [{ fromStatus: null, toStatus: "borrador", occurredAt: "2026-12-01", actorUserId: SECRETO }],
          changes: [{ kind: SECRETO }],
          payments: [{ reference: SECRETO }],
        }
      : null,
}));
vi.mock("@/server/orders/inventario-listado", () => ({
  listarInventarioPagina: async () => ({
    total: 1, paginas: 1,
    filas: [{
      item: { id: "it_1", sku: "A", name: "Taladro", unit: "u", description: null, active: true, familyId: null,
        priceMinor: 1000, taxRateBps: 1500, costMinor: 7, periodosFiscales: SECRETO, stock: 2, minimumStock: 5,
        restockDate: null, imageAssetId: SECRETO },
      categoria: null,
    }],
  }),
}));
vi.mock("@/server/orders/movimientos", () => ({
  listarMovimientos: async () => ({
    total: 1, paginas: 1,
    items: [{ id: "mv_1", inventoryItemId: "it_1", itemName: "Taladro", itemSku: "A", kind: "ajuste",
      quantityDelta: -1, stockAfter: 2, reason: SECRETO, orderId: SECRETO, createdAt: "2026-12-01" }],
  }),
}));
vi.mock("@/server/orders/categorias", () => ({ listarCategorias: async () => ({ categories: [], uncategorized: 0 }) }));
vi.mock("@/server/orders/familias", () => ({ listarFamilias: async () => [] }));
vi.mock("@/server/promos", () => ({ listarPromos: async () => st.promos }));

function pedido() {
  return {
    id: "ord_abc", contactId: "ct_1", conversationId: SECRETO, status: "confirmado", deliveryType: "domicilio",
    deliveryAddress: SECRETO, deliveryAddressId: SECRETO, note: SECRETO, paymentFollowUpNote: SECRETO,
    paymentFollowUpDate: null, promoCode: SECRETO, deliveryDate: null, shipDate: null, shipmentState: "pendiente",
    currency: "USD", subtotalMinor: 1000, discountMinor: 0, taxMinor: 0, totalMinor: 1000,
    createdAt: new Date(0), confirmedAt: null,
  };
}

import * as v1 from "@/server/api-v1/comercial";
import { paginaDeContactos } from "@/lib/contactos-paginacion";
import { evaluar, type Sujeto } from "@/lib/permisos/evaluar";
import { expandirAlcances } from "@/lib/permisos/operaciones";

const leer = async (handler: typeof v1.PEDIDOS, query = "", id = "ord_1") => {
  const res = await handler(new Request(`https://crm.test/api/v1/x${query}`), { params: Promise.resolve({ id }) });
  const texto = await res.text();
  return { status: res.status, texto, json: texto ? JSON.parse(texto) : null };
};

beforeEach(() => {
  process.env.PEDIDOS = "on";
  st.alcances = [];
  st.efectivos = null;
  st.capacidades = ["read"];
  st.sesionEfectivos = null;
  st.consultas = [];
  st.promos = [];
});

describe("lista blanca", () => {
  it.each([
    ["PEDIDOS", ""], ["PEDIDO", ""], ["PRODUCTOS", ""], ["EXISTENCIAS", ""], ["MOVIMIENTOS", ""],
  ] as const)("%s no deja salir costos, direcciones, notas, motivos ni nombres", async (nombre, query) => {
    const r = await leer(v1[nombre], query);
    expect(r.status).toBe(200);
    expect(r.texto).not.toContain(SECRETO);
    expect(r.texto).not.toMatch(/cost|margin|address|note|reason|contactName|imageAsset|actorUser/i);
  });

  it("el pedido trae folio, saldo, renglones e historia de estados", async () => {
    const r = await leer(v1.PEDIDO);
    expect(r.json.order).toMatchObject({ id: "ord_abc", contactId: "ct_1", status: "confirmado", paidMinor: 400, balanceMinor: 600 });
    expect(r.json.lines).toEqual([expect.objectContaining({ productId: "it_1", unitPriceMinor: 1000 })]);
    expect(r.json.history).toEqual([{ from: null, to: "borrador", occurredAt: "2026-12-01" }]);
    expect((await leer(v1.PEDIDO, "", "ord_ajeno")).status).toBe(404);
  });

  it("el precio sigue a lo que ve la persona, no a la llave", async () => {
    expect((await leer(v1.PRODUCTOS)).json.items[0]).toMatchObject({ priceMinor: 1000 });
    st.efectivos = { permitidos: ["inventario.ver"] };
    expect((await leer(v1.PRODUCTOS)).json.items[0]).not.toHaveProperty("priceMinor");
    st.efectivos = { permitidos: ["inventario.ver", "pedidos.ver"] };
    expect((await leer(v1.PRODUCTOS)).json.items[0]).toHaveProperty("priceMinor");
  });
});

describe("el cliente de un pedido exige poder ver contactos", () => {
  const sinContactos = [
    ["la credencial no tiene read", [], null],
    ["la persona no tiene contactos.ver", ["read"], { permitidos: ["pedidos.ver"] }],
  ] as const;

  it.each(sinContactos)("%s: ni contactId ni filtro", async (_caso, capacidades, efectivos) => {
    st.capacidades = [...capacidades];
    st.sesionEfectivos = efectivos && { permitidos: [...efectivos.permitidos] };
    for (const [h, leido] of [[v1.PEDIDOS, "items"], [v1.PEDIDO, "order"]] as const) {
      const r = await leer(h);
      expect(r.status).toBe(200);
      expect([r.json[leido]].flat()[0]).not.toHaveProperty("contactId");
      expect(r.texto).not.toContain("ct_1");
    }
    st.consultas = [];
    for (const contacto of ["ct_1", "ct_no_existe"]) {
      const r = await leer(v1.PEDIDOS, `?contactId=${contacto}`);
      expect(r.status).toBe(403);
      expect(r.json.error).toMatchObject({ code: "insufficient_scope", message: expect.stringContaining("read") });
    }
    expect(st.consultas).toEqual([]);
  });

  it("con read, como siempre: listado, detalle y filtro", async () => {
    st.sesionEfectivos = { permitidos: ["contactos.ver", "pedidos.ver"] };
    expect((await leer(v1.PEDIDOS)).json.items[0].contactId).toBe("ct_1");
    expect((await leer(v1.PEDIDO)).json.order.contactId).toBe("ct_1");
    st.consultas = [];
    expect((await leer(v1.PEDIDOS, "?contactId=ct_1")).status).toBe(200);
    expect(st.consultas).toEqual([expect.objectContaining({ filtros: expect.objectContaining({ contactId: "ct_1" }) })]);
  });
});

describe("paginación, entradas y banderas", () => {
  it("una página fuera de rango sale vacía y con el total", async () => {
    expect((await leer(v1.PEDIDOS)).json).toMatchObject({ total: 30, page: 1, pages: 2, nextPage: 2 });
    expect((await leer(v1.PEDIDOS, "?page=3")).json).toEqual({ items: [], total: 30, page: 3, pages: 2 });
  });

  it("parámetros inválidos o desconocidos: 422", async () => {
    for (const query of ["?limit=101", "?page=0", "?otro=1", "?status=pagado", "?from=ayer"]) {
      expect((await leer(v1.PEDIDOS, query)).status, query).toBe(422);
    }
    // El texto libre de los movimientos no se puede sondear.
    expect((await leer(v1.MOVIMIENTOS, "?q=Ana")).status).toBe(422);
  });

  it("con Pedidos apagado: 404 antes de mirar la llave", async () => {
    process.env.PEDIDOS = "";
    expect((await leer(v1.PRODUCTOS)).status).toBe(404);
    expect(st.alcances).toEqual([]);
  });

  it("cada ruta exige su propio alcance", async () => {
    for (const h of [v1.PRODUCTOS, v1.CATEGORIAS, v1.FAMILIAS, v1.EXISTENCIAS, v1.MOVIMIENTOS, v1.PEDIDOS, v1.PEDIDO, v1.PROMOCIONES]) {
      await leer(h);
    }
    expect(st.alcances).toEqual([
      "catalog.read", "catalog.read", "catalog.read", "stock.read", "stock_movements.read", "orders.read", "orders.read",
      "promotions.read",
    ]);
  });
});

describe("promociones vigentes", () => {
  const promo = (extra: Record<string, unknown>) => ({
    id: "pr", code: "DIEZ", origin: "codigo", network: SECRETO, description: null, kind: "percent", percentBps: 1000,
    fixedValueMinor: null, currency: null, appliesToAll: true, itemIds: [], familyIds: [], active: true,
    validFrom: null, validTo: null, timeZone: "UTC", maxUses: null, uses: 0, ...extra,
  });

  it("solo las que hoy se pueden aplicar, sin claves internas", async () => {
    st.promos = [
      promo({ id: "ok" }),
      promo({ id: "auto", origin: "automatica", code: "INTERNA" }),
      promo({ id: "pausada", active: false }),
      promo({ id: "vencida", validTo: "2000-01-01" }),
      promo({ id: "futura", validFrom: "2999-01-01" }),
      promo({ id: "agotada", maxUses: 1, uses: 1 }),
      promo({ id: "otra-moneda", kind: "fixed", percentBps: null, fixedValueMinor: 100, currency: "MXN" }),
    ];
    const r = await leer(v1.PROMOCIONES);
    expect(r.json.promotions.map((p: { id: string }) => p.id)).toEqual(["ok", "auto"]);
    expect(r.json.promotions[1].code).toBeNull();
    expect(r.texto).not.toContain("INTERNA");
    expect(r.texto).not.toContain(SECRETO);
  });
});

describe("137 — páginas de contactos con el tamaño pedido", () => {
  it("el total de páginas sigue a `limit`, no a las 25 de la pantalla", () => {
    expect(paginaDeContactos(1, 205, 200)).toMatchObject({ paginas: 2, hasta: 200 });
    expect(paginaDeContactos(2, 205, 200)).toMatchObject({ desde: 201, hasta: 205 });
    expect(paginaDeContactos(1, 205)).toMatchObject({ paginas: 9, hasta: 25 });
  });
});

describe("intersección con los permisos de la persona", () => {
  const sujeto = (clave: "vendedor" | "bodega", alcances: string[]): Sujeto => ({
    usuarioId: "u_1",
    membresia: { organizacionId: "org_1", rolBase: "member" },
    perfil: { tipo: "sistema", clave },
    excepciones: [],
    credencial: { alcances: expandirAlcances(alcances) },
  });
  const instancia = { organizacionId: "org_1", modulos: { pedidos: true, agenda: false, api: true } };
  const puede = (s: Sujeto, permiso: string, alcanceCredencial: "contacts.read" | "catalog.read" | "stock.read" | "stock_movements.read" | "orders.read") =>
    evaluar(s, permiso, instancia, { alcanceCredencial }).permitido;

  it("`read` y `configure` no abren nada comercial", () => {
    const s = sujeto("vendedor", ["read", "operate", "send", "configure"]);
    for (const permiso of ["inventario.ver", "pedidos.ver", "promociones.aplicar", "inventario.existencias"]) {
      expect(puede(s, permiso, "contacts.read"), permiso).toBe(false);
    }
  });

  it("el alcance no da lo que la persona no tiene", () => {
    expect(puede(sujeto("vendedor", ["stock_read"]), "inventario.existencias", "stock_movements.read")).toBe(false);
    expect(puede(sujeto("bodega", ["stock_read"]), "inventario.existencias", "stock_movements.read")).toBe(true);
    expect(puede(sujeto("bodega", ["orders_read"]), "pedidos.ver", "orders.read")).toBe(false);
    expect(puede(sujeto("vendedor", ["orders_read"]), "pedidos.ver", "orders.read")).toBe(true);
    expect(puede(sujeto("vendedor", ["orders_read"]), "inventario.ver", "catalog.read")).toBe(false);
  });

  it("nunca el costo", () => {
    const owner: Sujeto = { ...sujeto("vendedor", ["catalog_read", "stock_read"]), membresia: { organizacionId: "org_1", rolBase: "owner" } };
    expect(puede(owner, "inventario.costos", "catalog.read")).toBe(false);
  });
});
