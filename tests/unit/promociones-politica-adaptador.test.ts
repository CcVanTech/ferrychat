import { describe, expect, it } from "vitest";
import { cotizarPromo, type PromoParaCotizar } from "@/lib/promos";
import {
  automaticasExplicitasAPolitica,
  cotejarCotizacion094ConPolitica,
  cupon094APolitica,
  evaluarPoliticaDePedido,
  lineaPedidoAPolitica,
  type LineaPedidoFuente,
  type PromocionAutomaticaFuente,
} from "@/server/orders/politica-promociones";
import type { ResultadoPolitica } from "@/lib/promos-politica";
import type { EntradaAdaptadorPolitica } from "@/server/orders/politica-promociones";

const AHORA = new Date("2026-12-21T12:00:00.000Z");
const ZONA = "America/Mexico_City";
const ORG = "org_ventas";

const linea = (
  item: string,
  precio: number,
  extra: Partial<LineaPedidoFuente> = {},
): LineaPedidoFuente => ({
  lineId: `ln_${item}`,
  inventoryItemId: item,
  quantity: 1,
  unitPriceMinor: precio,
  taxRateBps: 1600,
  familyId: null,
  ...extra,
});

const promo094 = (extra: Partial<PromoParaCotizar> = {}): PromoParaCotizar => ({
  id: "prm_094",
  code: "OBRA10",
  kind: "percent",
  percentBps: 1000,
  fixedValueMinor: null,
  currency: null,
  appliesToAll: true,
  itemIds: [],
  familyIds: [],
  active: true,
  validFrom: null,
  validTo: null,
  timeZone: "UTC",
  maxUses: null,
  uses: 0,
  ...extra,
});

const auto = (
  extra: Partial<PromocionAutomaticaFuente> = {},
): PromocionAutomaticaFuente => ({
  organizationId: ORG,
  id: "auto_1",
  code: null,
  kind: "percent",
  percentBps: 1000,
  fixedValueMinor: null,
  fixedScope: null,
  currency: null,
  alcance: { todoCatalogo: true },
  active: true,
  nueva: false,
  validFrom: null,
  validTo: null,
  timeZone: "UTC",
  maxUses: null,
  uses: 0,
  ...extra,
});

function evaluar(extra: Partial<EntradaAdaptadorPolitica>): ResultadoPolitica {
  return evaluarPoliticaDePedido({
    organizationId: ORG,
    lineas: [],
    familias: [],
    currency: "MXN",
    ahora: AHORA,
    zonaNegocio: ZONA,
    ...extra,
  });
}

function cotejar(
  cupon: PromoParaCotizar,
  lineas: LineaPedidoFuente[],
  extra: Partial<Parameters<typeof cotejarCotizacion094ConPolitica>[0]> = {},
) {
  return cotejarCotizacion094ConPolitica({
    organizationId: ORG,
    lineas,
    cupon,
    familias: [],
    currency: "MXN",
    ahora: AHORA,
    zonaNegocio: ZONA,
    ...extra,
  });
}

describe("117 adaptador — líneas, ámbitos y cupón 094", () => {
  it("traduce líneas conservando precio, IVA, familia, categorías y costo nulo vs cero", () => {
    const fuente: LineaPedidoFuente = linea("A", 10000, {
      quantity: 2,
      taxRateBps: 0,
      familyId: "fam_hija",
      categoryId: "cat_a",
      categoryIds: ["cat_b", "cat_a"],
      costMinor: 0,
      periodosFiscales: [{ tarifaBps: 1600 }],
    });
    const politica = lineaPedidoAPolitica(fuente);
    expect(politica).toEqual({
      lineId: "ln_A",
      inventoryItemId: "A",
      quantity: 2,
      unitPriceMinor: 10000,
      taxRateBps: 0,
      familyId: "fam_hija",
      categoryIds: ["cat_a", "cat_b"],
      costMinor: 0,
    });
    expect(politica).not.toHaveProperty("periodosFiscales");

    const desconocido = lineaPedidoAPolitica(linea("B", 500, { costMinor: null, categoryId: null }));
    expect(desconocido.costMinor).toBeNull();
    expect(desconocido.categoryIds).toEqual([]);

    const sinCosto = lineaPedidoAPolitica(linea("C", 500));
    expect(sinCosto.costMinor).toBeNull();
    expect(fuente.costMinor).toBe(0);
  });

  it("mapea el alcance 094 sin inventar exclusiones y conserva unión de inclusiones", () => {
    const cupon = promo094({
      appliesToAll: false,
      itemIds: ["A", "B"],
      familyIds: ["fam_1"],
    });
    const politica = cupon094APolitica(cupon);
    expect(politica.alcance).toEqual({
      todoCatalogo: false,
      itemIds: ["A", "B"],
      familyIds: ["fam_1"],
    });
    expect(politica.exclusiones).toBeUndefined();
    expect(politica.alcance.itemIds).not.toBe(cupon.itemIds);
    expect(politica.alcance.familyIds).not.toBe(cupon.familyIds);
  });

  it("cupón 094: fijo existente siempre global, vigencia abierta y límite anterior", () => {
    const fijo = cupon094APolitica(
      promo094({
        kind: "fixed",
        percentBps: null,
        fixedValueMinor: 500,
        currency: "MXN",
        validFrom: null,
        validTo: null,
        timeZone: "UTC",
        maxUses: 3,
        uses: 2,
      }),
    );
    expect(fijo).toMatchObject({
      kind: "fixed",
      fixedScope: "global",
      currency: "MXN",
      nueva: false,
      validFrom: null,
      validTo: null,
      timeZone: "UTC",
      maxUses: 3,
      uses: 2,
      perCustomerLimit: null,
      customerUses: 0,
    });

    const porcentaje = cupon094APolitica(promo094(), {
      customerUses: 5,
      perCustomerLimit: 1,
      nueva: true,
    });
    expect(porcentaje.fixedScope).toBeNull();
    expect(porcentaje.perCustomerLimit).toBe(1);
    expect(porcentaje.customerUses).toBe(5);
    expect(porcentaje.nueva).toBe(true);

    const legadoConUsosDelCliente = cupon094APolitica(promo094(), { customerUses: 99 });
    expect(legadoConUsosDelCliente.perCustomerLimit).toBeNull();
    expect(legadoConUsosDelCliente.customerUses).toBe(99);
  });

  it("admite automáticas explícitas solo de la organización y rechaza ajenas sin evaluar", () => {
    const candidata = auto({
      alcance: { todoCatalogo: false, itemIds: ["A"], familyIds: ["fam_1"] },
      exclusiones: { itemIds: ["B"] },
      minimoElegibleMinor: 1000,
      maxUses: 2,
      uses: 1,
    });
    const [politica] = automaticasExplicitasAPolitica(ORG, [candidata]);
    expect(politica).toMatchObject({
      id: "auto_1",
      alcance: { todoCatalogo: false, itemIds: ["A"], familyIds: ["fam_1"] },
      exclusiones: { itemIds: ["B"] },
      minimoElegibleMinor: 1000,
      maxUses: 2,
      uses: 1,
    });
    expect(politica).not.toHaveProperty("organizationId");
    expect(candidata.organizationId).toBe(ORG);

    const ajena = auto({ id: "auto_ajena", organizationId: "org_otra" });
    expect(() => automaticasExplicitasAPolitica(ORG, [candidata, ajena])).toThrow(/otra organización/);
    expect(() =>
      evaluar({ lineas: [linea("A", 1000)], automaticas: [candidata, ajena] }),
    ).toThrow(/otra organización/);
  });
});

describe("117 adaptador — cotejo con 094 en casos representativos", () => {
  it("porcentaje con unión producto+familia descuenta una sola vez y cuadra total con IVA", () => {
    const familias = [
      { id: "fam_raiz", parentId: null },
      { id: "fam_1", parentId: "fam_raiz" },
    ];
    const cupon = promo094({
      appliesToAll: false,
      itemIds: ["A"],
      familyIds: ["fam_1"],
    });
    const lineas = [
      linea("A", 10000, { familyId: "fam_1", taxRateBps: 1600 }),
      linea("B", 5000, { familyId: "fam_1", taxRateBps: 0 }),
    ];
    const cotejo = cotejar(cupon, lineas, { familias });
    expect(cotejo).toMatchObject({
      coincide: true,
      estado: "valida",
      subtotalMinor: 15000,
      discountMinor: 1500,
      taxMinor: 1440,
      totalMinor: 14940,
    });
    if (!cotejo.coincide || cotejo.estado !== "valida") return;
    const actual = cotizarPromo({
      promo: cupon,
      lineas,
      currency: "MXN",
      ahora: AHORA,
      familias,
    });
    expect(actual.ok).toBe(true);
    if (actual.ok) expect(cotejo.huella).toBe(actual.huella);

    const politica = evaluar({
      lineas,
      cupon,
      familias,
    });
    expect(politica.estado).toBe("aplicada");
    if (politica.estado !== "aplicada") return;
    expect(politica.lineas.find((l) => l.inventoryItemId === "A")).toMatchObject({
      baseMinor: 10000,
      discountMinor: 1000,
      netBaseMinor: 9000,
    });
    expect(politica.lineas.find((l) => l.inventoryItemId === "B")).toMatchObject({
      baseMinor: 5000,
      discountMinor: 500,
      netBaseMinor: 4500,
    });
    expect(politica.ahorroTotalMinor).toBe(1500);
  });

  it("fijo global existente se reparte entre líneas sin multiplicarse por línea", () => {
    const cupon = promo094({
      kind: "fixed",
      percentBps: null,
      fixedValueMinor: 500,
      currency: "MXN",
    });
    const lineas = [
      linea("A", 10000, { taxRateBps: 0 }),
      linea("B", 5000, { taxRateBps: 0 }),
    ];
    const cotejo = cotejar(cupon, lineas);
    expect(cotejo).toMatchObject({
      coincide: true,
      estado: "valida",
      subtotalMinor: 15000,
      discountMinor: 500,
      taxMinor: 0,
      totalMinor: 14500,
    });
    const politica = evaluar({ lineas, cupon });
    expect(politica.estado).toBe("aplicada");
    if (politica.estado !== "aplicada") return;
    expect(politica.lineas.map((l) => [l.inventoryItemId, l.discountMinor])).toEqual([
      ["A", 333],
      ["B", 167],
    ]);
    expect(politica.codigoAplicado).toBe("OBRA10");
  });

  it("fijo global 101 sobre 100/1/1 conserva reparto exacto y centavos en 094 y 117", () => {
    const cupon = promo094({
      kind: "fixed",
      percentBps: null,
      fixedValueMinor: 101,
      currency: "MXN",
    });
    const lineas = [
      linea("C", 1, { taxRateBps: 0 }),
      linea("A", 100, { taxRateBps: 0 }),
      linea("B", 1, { taxRateBps: 0 }),
    ];
    const cotejo = cotejar(cupon, lineas);
    expect(cotejo).toMatchObject({
      coincide: true,
      estado: "valida",
      subtotalMinor: 102,
      discountMinor: 101,
      taxMinor: 0,
      totalMinor: 1,
    });
    const politica = evaluar({ lineas, cupon });
    expect(politica.estado).toBe("aplicada");
    if (politica.estado !== "aplicada") return;
    expect(politica.lineas.map((l) => [l.inventoryItemId, l.discountMinor])).toEqual([
      ["A", 99],
      ["B", 1],
      ["C", 1],
    ]);
  });

  it("legado conserva vigencia abierta y solo cupo global; no inventa límite por cliente", () => {
    const abierto = promo094({ validFrom: null, validTo: null, maxUses: null });
    expect(cotejar(abierto, [linea("A", 10000)], {
      ahora: new Date("2040-06-15T12:00:00.000Z"),
    })).toMatchObject({ coincide: true, estado: "valida" });

    const conCupo = promo094({ maxUses: 1, uses: 0 });
    expect(cotejar(conCupo, [linea("A", 10000)])).toMatchObject({
      coincide: true,
      estado: "valida",
    });
    expect(cotejar(promo094({ maxUses: 1, uses: 1 }), [linea("A", 10000)])).toEqual({
      coincide: true,
      estado: "rechazada",
      motivo: "agotado",
      motivoPolitica: "agotado",
    });

    const legado = evaluar({
      lineas: [linea("A", 10000)],
      cupon: promo094({ maxUses: null }),
      opcionesCupon: { customerUses: 99 },
    });
    expect(legado.estado).toBe("aplicada");
    if (legado.estado === "aplicada") expect(legado.codigoAplicado).toBe("OBRA10");

    const nuevaSinFechas = evaluar({
      lineas: [linea("A", 10000)],
      cupon: promo094({ validFrom: null, validTo: null }),
      opcionesCupon: { nueva: true },
    });
    expect(nuevaSinFechas).toMatchObject({ estado: "aplicada", ahorroTotalMinor: 0 });
    if (nuevaSinFechas.estado === "aplicada") {
      expect(nuevaSinFechas.descartes.find((d) => d.promoId === "prm_094")?.motivo).toBe(
        "vigencia_incompleta",
      );
    }
  });

  it("rechazos 094 y 117 coinciden con su motivo traducido", () => {
    const pausada = cotejar(promo094({ active: false }), [linea("A", 10000)]);
    expect(pausada).toEqual({
      coincide: true,
      estado: "rechazada",
      motivo: "pausada",
      motivoPolitica: "pausada",
    });

    const moneda = cotejar(
      promo094({
        kind: "fixed",
        percentBps: null,
        fixedValueMinor: 500,
        currency: "USD",
      }),
      [linea("A", 10000)],
    );
    expect(moneda).toEqual({
      coincide: true,
      estado: "rechazada",
      motivo: "moneda_incompatible",
      motivoPolitica: "moneda_incompatible",
    });

    const sinElegibles = cotejar(
      promo094({ appliesToAll: false, itemIds: ["Z"] }),
      [linea("A", 10000)],
    );
    expect(sinElegibles).toEqual({
      coincide: true,
      estado: "rechazada",
      motivo: "sin_lineas_elegibles",
      motivoPolitica: "sin_alcance",
    });

    const vencidaUtc = cotejar(
      promo094({ validFrom: "2026-12-01", validTo: "2026-12-31", timeZone: "UTC" }),
      [linea("A", 10000)],
      { ahora: new Date("2027-01-01T00:00:00.000Z") },
    );
    expect(vencidaUtc).toEqual({
      coincide: true,
      estado: "rechazada",
      motivo: "vencida",
      motivoPolitica: "vencida",
    });
  });

  it("detecta discrepancias si 094 y 117 no coinciden (configuración inválida fuera de BD)", () => {
    const invalido = cotejar(promo094({ percentBps: 0 }), [linea("A", 10000)]);
    expect(invalido.coincide).toBe(false);
    if (invalido.coincide) return;
    expect(invalido.discrepancias).toContainEqual({
      campo: "motivo",
      actual094: "sin_beneficio",
      politica117: "valor_invalido",
    });
  });
});

describe("117 adaptador — automáticas explícitas, sin duplicar descuento y sin consumir", () => {
  it("automática y cupón compiten por la misma línea y nunca se acumulan", () => {
    const lineas = [linea("A", 10000, { taxRateBps: 1600 })];
    const cupon = promo094({ percentBps: 1000 });
    const automatica = auto({ percentBps: 2000 });
    const resultado = evaluar({
      lineas,
      cupon,
      automaticas: [automatica],
    });
    expect(resultado.estado).toBe("aplicada");
    if (resultado.estado !== "aplicada") return;
    const A = resultado.lineas[0]!;
    expect(A.discountMinor).toBe(2000);
    expect(A.netBaseMinor).toBe(8000);
    expect(A.ganador).toMatchObject({ promoId: "auto_1", origen: "automatica" });
    expect(resultado.ahorroTotalMinor).toBe(2000);
    expect(resultado.codigoAplicado).toBeNull();
    expect(resultado.descartes).toEqual([
      expect.objectContaining({
        promoId: "prm_094",
        motivo: "no_mejora",
        ahorroActualMinor: 2000,
      }),
    ]);
    // Total final antes de IVA: descuento 2000, no 2000 + 1000 ni 2000 + 2000.
    expect(A.baseMinor - A.discountMinor).toBe(8000);
  });

  it("en empate gana la automática y el cupón no se aplica", () => {
    const lineas = [linea("A", 10000, { taxRateBps: 0 })];
    const resultado = evaluar({
      lineas,
      cupon: promo094({
        kind: "fixed",
        percentBps: null,
        fixedValueMinor: 1000,
        currency: "MXN",
      }),
      automaticas: [auto({ percentBps: 1000 })],
    });
    expect(resultado.estado).toBe("aplicada");
    if (resultado.estado !== "aplicada") return;
    expect(resultado.lineas[0]).toMatchObject({
      discountMinor: 1000,
      netBaseMinor: 9000,
      ganador: { promoId: "auto_1" },
    });
    expect(resultado.codigoAplicado).toBeNull();
    expect(resultado.descartes.find((d) => d.promoId === "prm_094")?.motivo).toBe(
      "empate_automatica",
    );
  });

  it("automática fija global explícita respeta su alcance y se reparte una sola vez", () => {
    const automatica = auto({
      kind: "fixed",
      percentBps: null,
      fixedValueMinor: 500,
      fixedScope: "global",
      currency: "MXN",
    });
    const resultado = evaluar({
      lineas: [linea("A", 10000), linea("B", 5000)],
      automaticas: [automatica],
    });
    expect(resultado.estado).toBe("aplicada");
    if (resultado.estado !== "aplicada") return;
    expect(resultado.lineas.map((l) => [l.inventoryItemId, l.discountMinor])).toEqual([
      ["A", 333],
      ["B", 167],
    ]);
    expect(resultado.ahorroTotalMinor).toBe(500);

    const sinAlcance = evaluar({
      lineas: [linea("A", 10000)],
      automaticas: [auto({ kind: "fixed", percentBps: null, fixedValueMinor: 500, fixedScope: null, currency: "MXN" })],
    });
    expect(sinAlcance).toMatchObject({
      estado: "requiere_revision",
      motivos: [{ codigo: "fijo_sin_alcance" }],
    });
  });

  it("no muta la entrada ni consume cupos en borrador", () => {
    const lineas = [linea("A", 10000, { costMinor: 0 })];
    const cupon = promo094({ maxUses: 1, uses: 0 });
    const automatica = auto({ maxUses: 1, uses: 0, percentBps: 500 });
    const antes = JSON.stringify({ lineas, cupon, automatica });
    const primero = evaluar({ lineas, cupon, automaticas: [automatica] });
    const segundo = evaluar({ lineas, cupon, automaticas: [automatica] });
    expect(JSON.stringify({ lineas, cupon, automatica })).toBe(antes);
    expect(segundo).toEqual(primero);
    expect(cupon.uses).toBe(0);
    expect(automatica.uses).toBe(0);

    const agotado = evaluar({
      lineas,
      cupon: promo094({ maxUses: 1, uses: 1 }),
      automaticas: [automatica],
    });
    expect(agotado.estado).toBe("aplicada");
    if (agotado.estado === "aplicada") {
      expect(agotado.codigoAplicado).toBeNull();
      expect(agotado.descartes.find((d) => d.promoId === "prm_094")?.motivo).toBe("agotado");
      expect(agotado.lineas[0]?.ganador?.promoId).toBe("auto_1");
    }
  });

  it("la señal de costo viaja al resultado sin exponer el costo", () => {
    const lineas = [linea("A", 10000, { costMinor: 8000 })];
    const cupon = promo094({ percentBps: 3000 });
    const resultado = evaluar({ lineas, cupon });
    expect(resultado.estado).toBe("aplicada");
    if (resultado.estado !== "aplicada") return;
    expect(resultado.lineas[0]).toMatchObject({
      discountMinor: 3000,
      netBaseMinor: 7000,
    });
    expect(resultado.senalCosto).toEqual({
      requiereAutorizacion: true,
      lineasBajoCosto: ["ln_A"],
    });
    expect(JSON.stringify(resultado)).not.toContain("8000");
    expect(cotejar(cupon, lineas)).toMatchObject({ coincide: true, estado: "valida" });
  });
});
