import { describe, expect, it } from "vitest";
import {
  ErrorFiscal,
  calcularFiscal,
  fotografiaCuadra,
  requiereRevision,
  validarPeriodos,
  type CodigoErrorFiscal,
  type LineaFiscal,
  type PeriodoFiscal,
} from "@/lib/impuestos";
import { cotizarPromo } from "@/lib/promos";

// Tarifas y fechas ilustrativas: no son asesoría fiscal.
const periodo = (
  id: string,
  claveFiscal: string,
  desde: string,
  hasta: string | null,
  tarifaBps: number | "exento",
): PeriodoFiscal => ({
  id,
  claveFiscal,
  desde,
  hasta,
  tratamiento: tarifaBps === "exento" ? { tipo: "exento" } : { tipo: "gravado", tarifaBps },
});

const PERIODOS = [
  periodo("g15", "general", "2026-01-01", "2027-01-01", 1500),
  periodo("g18", "general", "2027-01-01", null, 1800),
  periodo("cero", "cero", "2026-01-01", null, 0),
  periodo("ex", "exenta", "2026-01-01", null, "exento"),
];

const linea = (
  lineId: string,
  claveFiscal: string | null,
  unitPriceMinor: number,
  discountMinor = 0,
  quantity = 1,
): LineaFiscal => ({ lineId, inventoryItemId: `item-${lineId}`, claveFiscal, quantity, unitPriceMinor, discountMinor });

const EJEMPLO = [linea("a", "general", 10_000, 1_000), linea("b", "cero", 5_000, 500)];

const calcular = (
  lineas: readonly LineaFiscal[],
  ahora = "2026-12-23T12:00:00Z",
  zona = "America/Guayaquil",
  periodos: readonly PeriodoFiscal[] = PERIODOS,
) => calcularFiscal({ lineas, periodos, currency: "USD", zona, ahora: new Date(ahora) });

function codigoDe(accion: () => unknown): CodigoErrorFiscal | null {
  try {
    accion();
  } catch (error) {
    if (error instanceof ErrorFiscal) return error.codigo;
    throw error;
  }
  return null;
}

describe("099 · ejemplo C07", () => {
  it("148,50 antes del cambio y 151,20 después", () => {
    const antes = calcular(EJEMPLO);
    expect(antes.lineas.map((l) => [l.netBaseMinor, l.taxMinor])).toEqual([
      [9_000, 1_350],
      [4_500, 0],
    ]);
    expect(antes).toMatchObject({ subtotalMinor: 15_000, discountMinor: 1_500, taxMinor: 1_350, totalMinor: 14_850 });

    const despues = calcular(EJEMPLO, "2027-01-02T12:00:00Z");
    expect(despues).toMatchObject({ taxMinor: 1_620, totalMinor: 15_120 });
    expect(requiereRevision(antes, despues)).toBe(true);
  });

  it("toma el descuento que reparte promos.ts y coincide con su total", () => {
    const promo = cotizarPromo({
      promo: {
        id: "p", code: "DIEZ", kind: "percent", percentBps: 1000, fixedValueMinor: null, currency: null,
        appliesToAll: true, itemIds: [], familyIds: [], active: true, validFrom: null, validTo: null,
        timeZone: "UTC", maxUses: null, uses: 0,
      },
      lineas: [
        { lineId: "a", inventoryItemId: "item-a", quantity: 1, unitPriceMinor: 10_000, taxRateBps: 1500, familyId: null },
        { lineId: "b", inventoryItemId: "item-b", quantity: 1, unitPriceMinor: 5_000, taxRateBps: 0, familyId: null },
      ],
      currency: "USD",
      ahora: new Date("2026-12-23T12:00:00Z"),
      familias: [],
    });
    if (!promo.ok) throw new Error(promo.motivo);
    const foto = calcular(EJEMPLO.map((l, i) => ({ ...l, discountMinor: promo.lines[i]!.discountMinor })));
    expect(foto.totalMinor).toBe(promo.totalMinor);
    expect(foto.totalMinor).toBe(14_850);
  });
});

describe("099 · vigencia por día civil de la organización", () => {
  const una = [linea("a", "general", 10_000)];

  it("inicio inclusivo y fin exclusivo en la zona de la organización", () => {
    expect(calcular(una, "2027-01-01T04:59:59.999Z")).toMatchObject({ fecha: "2026-12-31", taxMinor: 1_500 });
    expect(calcular(una, "2027-01-01T05:00:00Z")).toMatchObject({ fecha: "2027-01-01", taxMinor: 1_800 });
    expect(calcular(una, "2027-01-01T04:00:00Z", "Europe/Madrid")).toMatchObject({ taxMinor: 1_800 });
  });

  it("no usa una zona por defecto ni acepta un instante inválido", () => {
    expect(codigoDe(() => calcular(una, "2026-12-23T12:00:00Z", ""))).toBe("zona_invalida");
    expect(codigoDe(() => calcular(una, "2026-12-23T12:00:00Z", "Marte/Base"))).toBe("zona_invalida");
    expect(codigoDe(() => calcular(una, "no-es-fecha"))).toBe("instante_invalido");
  });

  it("rechaza antes del primer periodo y en los huecos, sin arrastrar tarifa", () => {
    expect(codigoDe(() => calcular(una, "2025-12-31T12:00:00Z"))).toBe("sin_tarifa_vigente");
    const conHueco = [
      periodo("x", "general", "2026-01-01", "2026-06-01", 1500),
      periodo("y", "general", "2026-07-01", null, 1800),
    ];
    expect(codigoDe(() => calcular(una, "2026-06-01T12:00:00Z", "UTC", conHueco))).toBe("sin_tarifa_vigente");
  });

  it("admite periodos contiguos en cualquier orden y la misma fecha en claves distintas", () => {
    expect(() => validarPeriodos([...PERIODOS].reverse())).not.toThrow();
  });

  it.each([
    ["cruce", "2026-01-01", "2026-07-01", "2026-06-30", null],
    ["mismo inicio", "2026-01-01", "2026-07-01", "2026-01-01", "2026-02-01"],
    ["contenido", "2026-01-01", "2027-01-01", "2026-03-01", "2026-04-01"],
    ["abierto antes de otro", "2026-01-01", null, "2027-01-01", null],
  ])("rechaza solape: %s", (_nombre, d1, h1, d2, h2) => {
    const periodos = [periodo("1", "k", d1!, h1, 1500), periodo("2", "k", d2!, h2, 1800)];
    expect(codigoDe(() => validarPeriodos(periodos))).toBe("periodos_solapados");
  });

  it.each([
    ["fin igual al inicio", periodo("p", "k", "2026-01-01", "2026-01-01", 0)],
    ["fecha imposible", periodo("p", "k", "2026-02-30", null, 0)],
    ["tarifa negativa", periodo("p", "k", "2026-01-01", null, -1)],
    ["tarifa fraccionaria", periodo("p", "k", "2026-01-01", null, 15.5)],
    ["tarifa mayor a 100 %", periodo("p", "k", "2026-01-01", null, 10_001)],
    ["sin clave", periodo("p", "", "2026-01-01", null, 0)],
  ])("rechaza periodo: %s", (_nombre, p) => {
    expect(codigoDe(() => validarPeriodos([p]))).toBe("periodo_invalido");
  });
});

describe("099 · tratamientos, redondeo y bordes", () => {
  it("distingue exento de tarifa 0 en la línea y en el desglose", () => {
    const foto = calcular([linea("a", "exenta", 100), linea("b", "cero", 200)]);
    expect(foto.taxMinor).toBe(0);
    expect(foto.desglose).toEqual([
      { tratamiento: { tipo: "exento" }, netBaseMinor: 100, taxMinor: 0 },
      { tratamiento: { tipo: "gravado", tarifaBps: 0 }, netBaseMinor: 200, taxMinor: 0 },
    ]);
    const comoCero = calcular([linea("a", "cero", 100), linea("b", "cero", 200)]);
    expect(requiereRevision(foto, comoCero)).toBe(true);
  });

  it("no trata un artículo sin clasificar como exento", () => {
    expect(codigoDe(() => calcular([linea("a", null, 100)]))).toBe("sin_clasificacion");
  });

  it("redondea mitad hacia arriba por línea y no sobre el agregado", () => {
    // 10 × 15 % = 1,5 → 2
    expect(calcular([linea("a", "general", 10)]).taxMinor).toBe(2);
    // 3 × 15 % = 0,45 → 0 por línea; sobre la suma (9 → 1,35) daría 1.
    const tres = calcular(["a", "b", "c"].map((id) => linea(id, "general", 3)));
    expect(tres.taxMinor).toBe(0);
    expect(tres.desglose[0]).toMatchObject({ netBaseMinor: 9, taxMinor: 0 });
  });

  it("descuenta sobre la base extendida por cantidad", () => {
    expect(calcular([linea("a", "general", 333, 100, 3)]).lineas[0]).toMatchObject({
      baseMinor: 999,
      netBaseMinor: 899,
      taxMinor: 135,
      totalMinor: 1_034,
    });
  });

  it("admite precio cero, descuento total y documento vacío", () => {
    expect(calcular([linea("a", "general", 0)]).totalMinor).toBe(0);
    expect(calcular([linea("a", "general", 500, 500)]).totalMinor).toBe(0);
    expect(calcular([])).toMatchObject({ totalMinor: 0, desglose: [] });
  });

  it("es exacto en el límite seguro y rechaza pasarlo", () => {
    const base = 7_000_000_000_000_001;
    const foto = calcular([linea("a", "general", base)]);
    expect(BigInt(foto.taxMinor)).toBe((BigInt(base) * 1500n + 5_000n) / 10_000n);
    expect(codigoDe(() => calcular([linea("a", "general", Number.MAX_SAFE_INTEGER)]))).toBe("fuera_de_rango");
    expect(codigoDe(() => calcular([linea("a", "cero", Number.MAX_SAFE_INTEGER, 0, 2)]))).toBe("fuera_de_rango");
  });

  it.each([
    ["cantidad cero", linea("a", "general", 100, 0, 0)],
    ["cantidad fraccionaria", linea("a", "general", 100, 0, 1.5)],
    ["precio negativo", linea("a", "general", -1)],
    ["descuento negativo", linea("a", "general", 100, -1)],
    ["descuento mayor que la base", linea("a", "general", 100, 101)],
    ["sin identidad", linea("", "general", 100)],
  ])("rechaza línea: %s", (_nombre, l) => {
    expect(codigoDe(() => calcular([l]))).toBe("linea_invalida");
  });

  it("rechaza líneas repetidas y moneda inválida", () => {
    expect(codigoDe(() => calcular([linea("a", "general", 1), linea("a", "general", 1)]))).toBe("linea_invalida");
    expect(
      codigoDe(() => calcularFiscal({ lineas: [], periodos: [], currency: "usd", zona: "UTC", ahora: new Date() })),
    ).toBe("moneda_invalida");
  });
});

describe("099 · fotografía histórica", () => {
  it("no cambia al mutar entradas y se reconcilia tras serializarse", () => {
    const lineas = EJEMPLO.map((l) => ({ ...l }));
    const tratamiento = { tipo: "gravado" as const, tarifaBps: 1500 };
    const periodos = [{ ...PERIODOS[0]!, tratamiento }, PERIODOS[2]!];
    const foto = calcular(lineas, undefined, undefined, periodos);
    tratamiento.tarifaBps = 1800;
    lineas[0]!.unitPriceMinor = 1;

    expect(foto.totalMinor).toBe(14_850);
    expect(Object.isFrozen(foto.lineas[0]!.tratamiento)).toBe(true);
    const guardada = JSON.parse(JSON.stringify(foto)) as typeof foto;
    expect(guardada).toEqual(foto);
    expect(fotografiaCuadra(guardada)).toBe(true);
  });

  it("detecta importes o desglose alterados", () => {
    const foto = calcular(EJEMPLO);
    expect(fotografiaCuadra({ ...foto, totalMinor: foto.totalMinor + 1 })).toBe(false);
    expect(fotografiaCuadra({ ...foto, desglose: [] })).toBe(false);
    expect(fotografiaCuadra({ ...foto, lineas: [{ ...foto.lineas[0]!, taxMinor: 1 }, foto.lineas[1]!] })).toBe(false);
    expect(fotografiaCuadra({ ...foto, lineas: [{ ...foto.lineas[0]!, quantity: 0 }, foto.lineas[1]!] })).toBe(false);
  });

  it("no pide revisión por reordenar ni por un periodo nuevo con la misma tarifa", () => {
    const antes = calcular(EJEMPLO);
    const mismos = [periodo("nuevo", "general", "2026-01-01", null, 1500), PERIODOS[2]!];
    const despues = calcular([...EJEMPLO].reverse(), "2027-03-01T12:00:00Z", "America/Guayaquil", mismos);
    expect(requiereRevision(antes, despues)).toBe(false);
  });
});

describe("099 · regresiones QA", () => {
  const foto = calcular(EJEMPLO);
  const primera = foto.lineas[0]!;
  const segunda = foto.lineas[1]!;
  const json = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

  it.each<[string, unknown]>([
    ["null", null],
    ["ausente", undefined],
    ["texto", "foto"],
    ["arreglo", []],
    ["objeto vacío", {}],
    ["sin líneas", { ...foto, lineas: undefined }],
    ["sin desglose", { ...foto, desglose: undefined }],
    ["línea null", { ...foto, lineas: [null, segunda] }],
    ["grupo null", { ...foto, desglose: [null, null] }],
    ["tratamiento null", { ...foto, lineas: [{ ...primera, tratamiento: null }, segunda] }],
    ["tratamiento desconocido", { ...foto, lineas: [{ ...primera, tratamiento: { tipo: "otro" } }, segunda] }],
    ["tratamiento de grupo ausente", { ...foto, desglose: [{ netBaseMinor: 0, taxMinor: 0 }, foto.desglose[1]] }],
    ["importe como texto", { ...foto, lineas: [{ ...primera, taxMinor: "1350" }, segunda] }],
    ["sin claveFiscal", { ...foto, lineas: [{ ...primera, claveFiscal: undefined }, segunda] }],
    ["lineId repetido", { ...foto, lineas: [primera, { ...segunda, lineId: primera.lineId }] }],
    ["versión desconocida", { ...foto, version: 2 }],
    ["fecha imposible", { ...foto, fecha: "2026-02-30" }],
    ["moneda mal formada", { ...foto, currency: "usd" }],
  ])("fotografiaCuadra devuelve false: %s", (_nombre, dato) => {
    expect(fotografiaCuadra(dato)).toBe(false);
  });

  it("lee un histórico cuya moneda ya no está en el catálogo de la app", () => {
    expect(fotografiaCuadra({ ...json(foto), currency: "XTS" })).toBe(true);
  });

  it.each<[string, unknown]>([
    ["lista ausente", undefined],
    ["periodo null", [null]],
    ["tratamiento null", [{ ...PERIODOS[0], tratamiento: null }]],
    ["sin id", [{ ...PERIODOS[0], id: undefined }]],
    ["sin clave", [{ ...PERIODOS[0], claveFiscal: undefined }]],
  ])("error tipado en periodos: %s", (_nombre, dato) => {
    const periodos = dato as PeriodoFiscal[];
    expect(codigoDe(() => validarPeriodos(periodos))).toBe("periodo_invalido");
    expect(
      codigoDe(() =>
        calcularFiscal({ lineas: EJEMPLO, periodos, currency: "USD", zona: "UTC", ahora: new Date("2026-12-23") }),
      ),
    ).toBe("periodo_invalido");
  });

  it("error tipado sin instante, sin líneas o con línea null", () => {
    const base = { lineas: EJEMPLO, periodos: PERIODOS, currency: "USD", zona: "UTC", ahora: new Date("2026-12-23") };
    for (const ahora of [undefined, null, "2026-12-23"]) {
      expect(codigoDe(() => calcularFiscal({ ...base, ahora: ahora as unknown as Date }))).toBe("instante_invalido");
    }
    for (const lineas of [undefined, [null]]) {
      expect(codigoDe(() => calcularFiscal({ ...base, lineas: lineas as unknown as LineaFiscal[] }))).toBe(
        "linea_invalida",
      );
    }
  });

  it("exige IDs de periodo únicos en todo el conjunto, no solo por clave", () => {
    const repetidos = [PERIODOS[0]!, { ...PERIODOS[2]!, id: PERIODOS[0]!.id }];
    expect(codigoDe(() => validarPeriodos(repetidos))).toBe("periodo_invalido");
  });

  it("pide revisión si cambia la clave fiscal aunque los importes coincidan", () => {
    const gemela = [...PERIODOS, periodo("otra15", "otra", "2026-01-01", null, 1500)];
    const otra = calcular([{ ...EJEMPLO[0]!, claveFiscal: "otra" }, EJEMPLO[1]!], undefined, undefined, gemela);
    expect(otra.totalMinor).toBe(foto.totalMinor);
    expect(requiereRevision(foto, otra)).toBe(true);
  });

  it("pide revisión si cualquiera de las dos fotografías no cuadra", () => {
    const alterada = { ...json(foto), totalMinor: foto.totalMinor + 1 };
    expect(requiereRevision(alterada, foto)).toBe(true);
    expect(requiereRevision(foto, alterada)).toBe(true);
    expect(requiereRevision(alterada, alterada)).toBe(true);
    expect(requiereRevision(null as unknown as typeof foto, foto)).toBe(true);
    expect(requiereRevision(json(foto), foto)).toBe(false);
  });
});
