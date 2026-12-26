import { describe, expect, it } from "vitest";
import { ErrorFiscal, fotografiaCuadra, type CodigoErrorFiscal, type FotografiaFiscal, type PeriodoFiscal } from "@/lib/impuestos";
import {
  cotizarPromo,
  type LineaParaPromo,
  type PromoParaCotizar,
} from "@/lib/promos";
import {
  adaptarLineasVentaFiscal,
  cotejarVentaFiscal,
  previsualizarVentaFiscal,
  revisarBorradorVentaFiscal,
  type ImportesVentaRegistrados,
  type LineaVentaFiscal,
  type LineaVentaRegistrada,
} from "@/lib/venta-fiscal";

// Tarifas y fechas ilustrativas: no son asesoría fiscal ni valores por defecto.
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

const PERIODOS: readonly PeriodoFiscal[] = [
  periodo("g15", "general", "2026-01-01", "2027-01-01", 1500),
  periodo("g18", "general", "2027-01-01", null, 1800),
  periodo("cero", "cero", "2026-01-01", null, 0),
  periodo("exenta", "exenta", "2026-01-01", null, "exento"),
];

const AHORA = new Date("2026-12-23T12:00:00Z");
const DESPUES = new Date("2027-01-02T12:00:00Z");

const contexto = (ahora: Date = AHORA) => ({
  periodos: PERIODOS,
  currency: "USD",
  zona: "America/Guayaquil",
  ahora,
});

const linea = (
  lineId: string,
  claveFiscal: string | null,
  unitPriceMinor: number | null,
  extra: Partial<LineaVentaFiscal> = {},
): LineaVentaFiscal => ({
  lineId,
  inventoryItemId: `art-${lineId}`,
  quantity: 1,
  unitPriceMinor,
  lineDiscountMinor: 0,
  taxRateBps: null,
  claveFiscal,
  ...extra,
});

const lineasEjemplo = (): LineaVentaFiscal[] => [
  linea("a", "general", 10_000, { lineDiscountMinor: 1_000, taxRateBps: 1500 }),
  linea("b", "cero", 5_000, { lineDiscountMinor: 500, taxRateBps: 0 }),
];

const lineasParaPromo = (): LineaParaPromo[] => [
  { lineId: "a", inventoryItemId: "art-a", quantity: 1, unitPriceMinor: 10_000, taxRateBps: 1500, familyId: null },
  { lineId: "b", inventoryItemId: "art-b", quantity: 1, unitPriceMinor: 5_000, taxRateBps: 0, familyId: null },
];

const promo = (extra: Partial<PromoParaCotizar> = {}): PromoParaCotizar => ({
  id: "prm_test",
  code: "DIEZ",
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

const codigoDe = (accion: () => unknown): CodigoErrorFiscal | null => {
  try {
    accion();
  } catch (error) {
    if (error instanceof ErrorFiscal) return error.codigo;
    throw error;
  }
  return null;
};

const registradoDe = (
  foto: FotografiaFiscal,
  extra: Partial<ImportesVentaRegistrados> = {},
): ImportesVentaRegistrados => ({
  currency: foto.currency,
  subtotalMinor: foto.subtotalMinor,
  discountMinor: foto.discountMinor,
  taxMinor: foto.taxMinor,
  totalMinor: foto.totalMinor,
  lineas: foto.lineas.map((l): LineaVentaRegistrada => ({
    lineId: l.lineId,
    inventoryItemId: l.inventoryItemId,
    quantity: l.quantity,
    unitPriceMinor: l.unitPriceMinor,
    lineSubtotalMinor: l.baseMinor,
    lineDiscountMinor: l.discountMinor,
    lineTaxMinor: l.taxMinor,
  })),
  ...extra,
});

describe("venta fiscal 3.1 · ejemplo y descuentos prorrateados", () => {
  it("reutiliza los descuentos de cotizarPromo: 148,50 con 15 % y 151,20 con 18 %", () => {
    const cotizacion = cotizarPromo({ promo: promo(), lineas: lineasParaPromo(), currency: "USD", ahora: AHORA, familias: [] });
    expect(cotizacion.ok).toBe(true);
    if (!cotizacion.ok) throw new Error(cotizacion.motivo);
    expect(cotizacion.lines.map((l) => l.discountMinor)).toEqual([1_000, 500]);

    const borrador = lineasParaPromo().map((l) => linea(l.lineId, l.lineId === "a" ? "general" : "cero", l.unitPriceMinor, {
      inventoryItemId: l.inventoryItemId,
      lineDiscountMinor: 0,
    }));
    const foto = previsualizarVentaFiscal({
      lineas: borrador,
      descuentos: cotizacion.lines,
      ...contexto(),
    });
    expect(foto.lineas.map((l) => [l.netBaseMinor, l.taxMinor])).toEqual([
      [9_000, 1_350],
      [4_500, 0],
    ]);
    expect(foto).toMatchObject({
      subtotalMinor: 15_000,
      discountMinor: 1_500,
      netBaseMinor: 13_500,
      taxMinor: 1_350,
      totalMinor: 14_850,
    });
    expect(foto.totalMinor).toBe(cotizacion.totalMinor);

    const fotoDespues = previsualizarVentaFiscal({
      lineas: borrador,
      descuentos: cotizacion.lines,
      ...contexto(DESPUES),
    });
    expect(fotoDespues).toMatchObject({ taxMinor: 1_620, totalMinor: 15_120 });
  });

  it("también acepta el descuento ya congelado en la línea (snapshot del pedido)", () => {
    const foto = previsualizarVentaFiscal({ lineas: lineasEjemplo(), ...contexto() });
    expect(foto).toMatchObject({ discountMinor: 1_500, taxMinor: 1_350, totalMinor: 14_850 });
  });

  it("transcribe un descuento fijo ya repartido por 094 sin volver a calcularlo", () => {
    const cotizacion = cotizarPromo({
      promo: promo({ kind: "fixed", percentBps: null, fixedValueMinor: 1_000, currency: "USD" }),
      lineas: lineasParaPromo(),
      currency: "USD",
      ahora: AHORA,
      familias: [],
    });
    expect(cotizacion.ok).toBe(true);
    if (!cotizacion.ok) throw new Error(cotizacion.motivo);
    expect(cotizacion.lines.map((l) => l.discountMinor)).toEqual([667, 333]);

    const borrador = lineasParaPromo().map((l) => linea(l.lineId, l.lineId === "a" ? "general" : "cero", l.unitPriceMinor, {
      inventoryItemId: l.inventoryItemId,
      lineDiscountMinor: 0,
    }));
    const foto = previsualizarVentaFiscal({
      lineas: borrador,
      descuentos: cotizacion.lines,
      ...contexto(),
    });
    expect(foto.lineas.map((l) => l.discountMinor)).toEqual([667, 333]);
    expect(foto.discountMinor).toBe(1_000);
    expect(foto.totalMinor).toBe(cotizacion.totalMinor);
  });

  it("adapta las líneas sin tocar el motor y rechaza mezclar snapshot con cotización", () => {
    const adaptadas = adaptarLineasVentaFiscal({ lineas: lineasEjemplo() });
    expect(adaptadas).toEqual([
      { lineId: "a", inventoryItemId: "art-a", claveFiscal: "general", quantity: 1, unitPriceMinor: 10_000, discountMinor: 1_000 },
      { lineId: "b", inventoryItemId: "art-b", claveFiscal: "cero", quantity: 1, unitPriceMinor: 5_000, discountMinor: 500 },
    ]);

    const cotizacion = cotizarPromo({ promo: promo(), lineas: lineasParaPromo(), currency: "USD", ahora: AHORA, familias: [] });
    if (!cotizacion.ok) throw new Error(cotizacion.motivo);
    const conSnapshot = lineasParaPromo().map((l, i) => linea(l.lineId, "general", l.unitPriceMinor, {
      inventoryItemId: l.inventoryItemId,
      lineDiscountMinor: i === 0 ? 1 : 0,
    }));
    expect(codigoDe(() => previsualizarVentaFiscal({
      lineas: conSnapshot,
      descuentos: cotizacion.lines,
      ...contexto(),
    }))).toBe("linea_invalida");
  });

  it("rechaza descuentos prorrateados duplicados, ajenos, ausentes o sobrantes", () => {
    const cotizacion = cotizarPromo({ promo: promo(), lineas: lineasParaPromo(), currency: "USD", ahora: AHORA, familias: [] });
    if (!cotizacion.ok) throw new Error(cotizacion.motivo);
    const lineas = lineasParaPromo().map((l) => linea(l.lineId, l.lineId === "a" ? "general" : "cero", l.unitPriceMinor, {
      inventoryItemId: l.inventoryItemId,
      lineDiscountMinor: 0,
    }));
    const cotizar = (descuentos: typeof cotizacion.lines) =>
      codigoDe(() => previsualizarVentaFiscal({ lineas, descuentos, ...contexto() }));

    expect(cotizar([...cotizacion.lines, { ...cotizacion.lines[0]! }])).toBe("linea_invalida");
    expect(cotizar(cotizacion.lines.map((l, i) => (i === 0 ? { ...l, inventoryItemId: "otro" } : l)))).toBe("linea_invalida");
    expect(cotizar(cotizacion.lines.slice(0, 1))).toBe("linea_invalida");
    expect(cotizar([...cotizacion.lines, {
      lineId: "c",
      inventoryItemId: "art-c",
      quantity: 1,
      unitPriceMinor: 100,
      taxRateBps: null,
      eligible: false,
      baseMinor: 100,
      discountMinor: 0,
      netBaseMinor: 100,
      taxMinor: 0,
    }])).toBe("linea_invalida");
  });
});

describe("venta fiscal 3.1 · tratamientos y entradas explícitas", () => {
  it("no infiere exento desde taxRateBps null ni desde tarifa 0", () => {
    const fotoNull = previsualizarVentaFiscal({
      lineas: [linea("a", "general", 10_000, { taxRateBps: null })],
      ...contexto(),
    });
    expect(fotoNull.lineas[0]).toMatchObject({
      tratamiento: { tipo: "gravado", tarifaBps: 1500 },
      taxMinor: 1_500,
      totalMinor: 11_500,
    });

    const exenta = previsualizarVentaFiscal({
      lineas: [linea("a", "exenta", 10_000, { taxRateBps: 1500 })],
      ...contexto(),
    });
    expect(exenta.lineas[0]).toMatchObject({ tratamiento: { tipo: "exento" }, taxMinor: 0, totalMinor: 10_000 });

    const cero = previsualizarVentaFiscal({
      lineas: [linea("a", "cero", 10_000, { taxRateBps: null })],
      ...contexto(),
    });
    expect(cero.lineas[0]).toMatchObject({
      tratamiento: { tipo: "gravado", tarifaBps: 0 },
      taxMinor: 0,
      totalMinor: 10_000,
    });
  });

  it("rechaza artículo sin clasificar y precio null; no los convierte en exento ni en 0", () => {
    expect(codigoDe(() => previsualizarVentaFiscal({
      lineas: [linea("a", null, 10_000, { taxRateBps: null })],
      ...contexto(),
    }))).toBe("sin_clasificacion");
    expect(codigoDe(() => previsualizarVentaFiscal({
      lineas: [linea("a", "general", null)],
      ...contexto(),
    }))).toBe("linea_invalida");
    expect(codigoDe(() => previsualizarVentaFiscal({
      lineas: [linea("a", "general", 1_000, { lineDiscountMinor: 1_001 })],
      ...contexto(),
    }))).toBe("linea_invalida");
  });

  it("exige zona, moneda, periodos e instante explícitos, sin defaults", () => {
    const lineas = lineasEjemplo();
    expect(codigoDe(() => previsualizarVentaFiscal({ ...contexto(), lineas, zona: "" }))).toBe("zona_invalida");
    expect(codigoDe(() => previsualizarVentaFiscal({ ...contexto(), lineas, currency: "usd" }))).toBe("moneda_invalida");
    expect(codigoDe(() => previsualizarVentaFiscal({ ...contexto(), lineas, ahora: new Date("no-es-fecha") }))).toBe("instante_invalido");
    expect(codigoDe(() => previsualizarVentaFiscal({
      ...contexto(),
      lineas,
      periodos: undefined as unknown as readonly PeriodoFiscal[],
    }))).toBe("periodo_invalido");
  });
});

describe("venta fiscal 3.1 · cotejo de importes", () => {
  it("coincide con el snapshot confirmado y detecta totales o moneda alterados", () => {
    const foto = previsualizarVentaFiscal({ lineas: lineasEjemplo(), ...contexto() });
    const snapshot = registradoDe(foto);
    expect(cotejarVentaFiscal(foto, snapshot)).toEqual({
      fotografiaValida: true,
      coincide: true,
      diferencias: [],
    });

    const totalAlterado = cotejarVentaFiscal(foto, { ...snapshot, totalMinor: snapshot.totalMinor + 1 });
    expect(totalAlterado.fotografiaValida).toBe(true);
    expect(totalAlterado.coincide).toBe(false);
    expect(totalAlterado.diferencias).toEqual([
      { ambito: "pedido", campo: "total", calculado: 14_850, registrado: 14_851 },
    ]);

    const monedaAjena = cotejarVentaFiscal(foto, { ...snapshot, currency: "EUR" });
    expect(monedaAjena.diferencias).toEqual([
      { ambito: "pedido", campo: "moneda", calculado: "USD", registrado: "EUR" },
    ]);
  });

  it("detecta líneas alteradas, faltantes y sobrantes con orden estable", () => {
    const foto = previsualizarVentaFiscal({ lineas: lineasEjemplo(), ...contexto() });
    const snapshot = registradoDe(foto);
    const lineas = snapshot.lineas!;
    const cotejo = cotejarVentaFiscal(foto, {
      ...snapshot,
      lineas: [
        {
          ...lineas[0]!,
          inventoryItemId: "art-x",
          quantity: 2,
          unitPriceMinor: 9_999,
          lineSubtotalMinor: 10_001,
          lineDiscountMinor: 999,
          lineTaxMinor: 1_351,
        },
        {
          lineId: "c",
          inventoryItemId: "art-c",
          quantity: 1,
          unitPriceMinor: 100,
          lineSubtotalMinor: 100,
          lineDiscountMinor: 0,
          lineTaxMinor: 15,
        },
      ],
    });
    expect(cotejo.fotografiaValida).toBe(true);
    expect(cotejo.coincide).toBe(false);
    expect(cotejo.diferencias).toEqual([
      { ambito: "linea", lineId: "a", campo: "inventario", calculado: "art-a", registrado: "art-x" },
      { ambito: "linea", lineId: "a", campo: "cantidad", calculado: 1, registrado: 2 },
      { ambito: "linea", lineId: "a", campo: "precio", calculado: 10_000, registrado: 9_999 },
      { ambito: "linea", lineId: "a", campo: "base", calculado: 10_000, registrado: 10_001 },
      { ambito: "linea", lineId: "a", campo: "descuento", calculado: 1_000, registrado: 999 },
      { ambito: "linea", lineId: "a", campo: "impuesto", calculado: 1_350, registrado: 1_351 },
      { ambito: "linea", lineId: "b", campo: "faltante", calculado: "art-b", registrado: null },
      { ambito: "linea", lineId: "c", campo: "sobrante", calculado: null, registrado: "art-c" },
    ]);
  });

  it("marca líneas registradas duplicadas en vez de elegir una en silencio", () => {
    const foto = previsualizarVentaFiscal({ lineas: lineasEjemplo(), ...contexto() });
    const snapshot = registradoDe(foto);
    const cotejo = cotejarVentaFiscal(foto, { ...snapshot, lineas: [...snapshot.lineas!, snapshot.lineas![0]!] });
    expect(cotejo.coincide).toBe(false);
    expect(cotejo.diferencias).toEqual([
      { ambito: "linea", lineId: "a", campo: "duplicada", calculado: 1, registrado: 2 },
    ]);
  });

  it("trata discountMinor ausente como 0 de snapshots anteriores a 094", () => {
    const sinDescuento = previsualizarVentaFiscal({
      lineas: [linea("a", "general", 10_000)],
      ...contexto(),
    });
    const registrado = registradoDe(sinDescuento);
    const sinCampo: ImportesVentaRegistrados = {
      currency: registrado.currency,
      subtotalMinor: registrado.subtotalMinor,
      taxMinor: registrado.taxMinor,
      totalMinor: registrado.totalMinor,
      lineas: registrado.lineas,
    };
    expect(cotejarVentaFiscal(sinDescuento, sinCampo).coincide).toBe(true);

    const conDescuento = previsualizarVentaFiscal({ lineas: lineasEjemplo(), ...contexto() });
    const registradoCon = registradoDe(conDescuento);
    const cotejo = cotejarVentaFiscal(conDescuento, {
      currency: registradoCon.currency,
      subtotalMinor: registradoCon.subtotalMinor,
      taxMinor: registradoCon.taxMinor,
      totalMinor: registradoCon.totalMinor,
      lineas: registradoCon.lineas,
    });
    expect(cotejo.diferencias).toEqual([
      { ambito: "pedido", campo: "descuento", calculado: 1_500, registrado: 0 },
    ]);
  });

  it("nunca da por buena una fotografía corrupta o alterada", () => {
    const foto = previsualizarVentaFiscal({ lineas: lineasEjemplo(), ...contexto() });
    const snapshot = registradoDe(foto);
    expect(cotejarVentaFiscal({ ...foto, totalMinor: foto.totalMinor + 1 }, snapshot)).toEqual({
      fotografiaValida: false,
      coincide: false,
      diferencias: [],
    });
    expect(cotejarVentaFiscal(null, snapshot)).toEqual({
      fotografiaValida: false,
      coincide: false,
      diferencias: [],
    });
  });
});

describe("venta fiscal 3.1 · borrador desactualizado e histórico", () => {
  it("pide revisión si cambió la tarifa o una línea/descuento; no por reordenar", () => {
    const foto = previsualizarVentaFiscal({ lineas: lineasEjemplo(), ...contexto() });
    expect(revisarBorradorVentaFiscal({
      lineas: lineasEjemplo(),
      ...contexto(),
      revisada: foto,
    })).toMatchObject({ estado: "vigente", actual: { totalMinor: 14_850 }, revisada: { totalMinor: 14_850 } });

    expect(revisarBorradorVentaFiscal({
      lineas: [...lineasEjemplo()].reverse(),
      ...contexto(),
      revisada: foto,
    }).estado).toBe("vigente");

    const cambioTarifa = revisarBorradorVentaFiscal({
      lineas: lineasEjemplo(),
      ...contexto(DESPUES),
      revisada: foto,
    });
    expect(cambioTarifa).toMatchObject({ estado: "requiere_revision", actual: { totalMinor: 15_120 } });

    const lineasCambiadas = lineasEjemplo();
    lineasCambiadas[1] = { ...lineasCambiadas[1]!, lineDiscountMinor: 501 };
    expect(revisarBorradorVentaFiscal({
      lineas: lineasCambiadas,
      ...contexto(),
      revisada: foto,
    }).estado).toBe("requiere_revision");
  });

  it("sin fotografía revisada no inventa vigencia ni rellena históricos", () => {
    const sinFoto = revisarBorradorVentaFiscal({ lineas: lineasEjemplo(), ...contexto() });
    expect(sinFoto).toMatchObject({ estado: "sin_fotografia", revisada: null });
    expect(sinFoto.actual.totalMinor).toBe(14_850);

    const foto = previsualizarVentaFiscal({ lineas: lineasEjemplo(), ...contexto() });
    const revisadaRota = revisarBorradorVentaFiscal({
      lineas: lineasEjemplo(),
      ...contexto(),
      revisada: { ...foto, totalMinor: foto.totalMinor + 1 },
    });
    expect(revisadaRota.estado).toBe("requiere_revision");
    expect(revisadaRota.revisada).toBeNull();
  });

  it("conserva la venta confirmada aunque cambie la tarifa y tras serializar", () => {
    const fotoAntes = previsualizarVentaFiscal({ lineas: lineasEjemplo(), ...contexto() });
    const snapshotAntes = registradoDe(fotoAntes);
    const guardada = JSON.parse(JSON.stringify(fotoAntes)) as FotografiaFiscal;
    expect(fotografiaCuadra(guardada)).toBe(true);

    const nueva = previsualizarVentaFiscal({ lineas: lineasEjemplo(), ...contexto(DESPUES) });
    expect(nueva.totalMinor).toBe(15_120);
    expect(guardada.totalMinor).toBe(14_850);
    expect(cotejarVentaFiscal(guardada, snapshotAntes).coincide).toBe(true);
    expect(cotejarVentaFiscal(guardada, registradoDe(nueva))).toMatchObject({
      fotografiaValida: true,
      coincide: false,
    });
    expect(revisarBorradorVentaFiscal({
      lineas: lineasEjemplo(),
      ...contexto(DESPUES),
      revisada: guardada,
    }).estado).toBe("requiere_revision");
  });
});
