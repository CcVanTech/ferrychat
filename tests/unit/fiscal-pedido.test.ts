import { beforeAll, describe, expect, it } from "vitest";
import { evaluarFiscalPedido, ordenarVigencias, configurarArticuloFiscalSchema, type VigenciaArticulo } from "@/lib/fiscal-pedido";
import { cotizarPromo, type LineaParaPromo } from "@/lib/promos";
import { huellaMaterial } from "@/lib/impuestos";
import { previewDtoDeCotizacion } from "@/server/orders/promo";

beforeAll(() => {
  // El token HMAC de la cotización usa getEnv(); en una copia local/CI sin .env se fijan los mínimos.
  process.env.APP_BASE_URL ??= "http://localhost:3000";
  process.env.DATABASE_URL ??= "postgresql://localhost/ferrychat_test";
  process.env.BETTER_AUTH_SECRET ??= "secret-de-test-suficiente";
  process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
  process.env.META_WEBHOOK_VERIFY_TOKEN ??= "verify-de-test";
});

const ahora = new Date("2026-12-23T15:00:00Z");
const zona = "America/Guayaquil";
const periodo = (tarifaBps: number, desde = "2026-01-01", hasta: string | null = null): VigenciaArticulo => ({
  desde, hasta, tratamiento: { tipo: "gravado", tarifaBps },
});
const linea = (id: string, unitPriceMinor: number, taxRateBps: number | null, periodosFiscales: VigenciaArticulo[] | null) => ({
  lineId: id, inventoryItemId: id, familyId: null, quantity: 1, unitPriceMinor, taxRateBps, periodosFiscales,
});

function promocion(lineas: LineaParaPromo[]) {
  const cotizacion = cotizarPromo({
    ahora, currency: "USD", lineas, familias: [],
    promo: {
      id: "promo", code: "AHORRA10", kind: "percent", percentBps: 1000, fixedValueMinor: null, currency: null,
      appliesToAll: true, itemIds: [], familyIds: [], active: true, validFrom: null, validTo: null, timeZone: zona,
      maxUses: null, uses: 0,
    },
  });
  return previewDtoDeCotizacion(cotizacion, "AHORRA10");
}

describe("previsualización tributaria del pedido", () => {
  const evaluar = (lineas: ReturnType<typeof linea>[], conPromo = false) =>
    evaluarFiscalPedido({ lineas, zona, currency: "USD", monedaNegocio: "USD", ahora, promo: conPromo ? promocion(lineas) : null });

  it("aplica el reparto de 094 antes de IVA y distingue estimación del importe comercial", () => {
    const b = linea("b", 5000, 0, [periodo(0)]);
    const a = linea("a", 10000, 1500, [periodo(1500)]);
    const original = evaluar([a, b], true);
    expect(original).toMatchObject({
      estado: "revisable",
      fotografia: { subtotalMinor: 15000, discountMinor: 1500, netBaseMinor: 13500, taxMinor: 1350, totalMinor: 14850 },
    });
    expect(evaluar([{ ...a, periodosFiscales: [periodo(1800)] }, b], true)).toMatchObject({
      estado: "bloqueada", codigo: "fiscal_no_concuerda", fotografia: { totalMinor: 15120 },
    });
    const vigente = evaluar([{ ...a, taxRateBps: 1800, periodosFiscales: [periodo(1800)] }, b], true);
    expect(vigente).toMatchObject({ estado: "revisable", fotografia: { totalMinor: 15120 } });
    expect(huellaMaterial(original!.fotografia!)).not.toBe(huellaMaterial(vigente!.fotografia!));
  });

  it("no deduce exención de null y ni siquiera una coincidencia de importe redondeado admite otra tasa", () => {
    expect(evaluar([linea("a", 100, null, null)])).toBeNull();
    expect(evaluar([linea("a", 1, null, [periodo(0)])])).toMatchObject({ codigo: "fiscal_no_concuerda" });
    expect(evaluar([linea("a", 1, 1500, [periodo(1800)])])).toMatchObject({ codigo: "fiscal_no_concuerda" });
    expect(evaluar([linea("a", 1, null, [{ desde: "2026-01-01", hasta: null, tratamiento: { tipo: "exento" } }])]))
      .toMatchObject({ estado: "revisable", fotografia: { lineas: [{ tratamiento: { tipo: "exento" } }] } });
  });

  it("rechaza mezclas con artículos sin clasificación, huecos y zona ausente", () => {
    const a = linea("a", 100, 0, [periodo(0)]);
    expect(evaluar([a, linea("b", 100, null, null)])).toMatchObject({ codigo: "sin_clasificacion" });
    expect(evaluar([linea("b", 100, 0, [periodo(0, "2027-01-01")])])).toMatchObject({ codigo: "sin_tarifa_vigente" });
    expect(evaluarFiscalPedido({ lineas: [a], zona: null, currency: "USD", monedaNegocio: "USD", ahora, promo: null }))
      .toMatchObject({ codigo: "zona_invalida" });
    expect(evaluarFiscalPedido({ lineas: [a], zona, currency: "USD", monedaNegocio: "MXN", ahora, promo: null }))
      .toMatchObject({ codigo: "moneda_invalida" });
  });

  it("valida intervalos semiabiertos y tratamientos estrictos", () => {
    const vigencias = [periodo(1800, "2027-01-01"), periodo(1500, "2026-01-01", "2027-01-01")];
    expect(ordenarVigencias("a", vigencias).map((v) => v.desde)).toEqual(["2026-01-01", "2027-01-01"]);
    expect(() => ordenarVigencias("a", [periodo(1800), periodo(1500, "2027-01-01")])).toThrow(/solapados/);
    expect(configurarArticuloFiscalSchema.safeParse({
      zona, revision: "a".repeat(43), periodos: [{ ...vigencias[0], tratamiento: { tipo: "exento", tarifaBps: 0 } }],
    }).success).toBe(false);
  });
});
