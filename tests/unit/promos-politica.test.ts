import { describe, expect, it } from "vitest";
import {
  evaluarPoliticaPromociones,
  validarVigenciaNuevaPromocion,
  type EntradaPolitica,
  type LineaPolitica,
  type PromocionPolitica,
  type ResultadoPolitica,
} from "@/lib/promos-politica";

const AHORA = new Date("2026-12-21T12:00:00.000Z");
const ZONA = "America/Mexico_City";

const linea = (
  item: string,
  precio: number,
  extra: Partial<LineaPolitica> = {},
): LineaPolitica => ({
  lineId: `ln_${item}`,
  inventoryItemId: item,
  quantity: 1,
  unitPriceMinor: precio,
  taxRateBps: 1600,
  familyId: null,
  categoryIds: [],
  costMinor: null,
  ...extra,
});

const promo = (extra: Partial<PromocionPolitica> = {}): PromocionPolitica => ({
  id: "p_base",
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
  maxUses: null,
  uses: 0,
  ...extra,
});

function evaluar(extra: Partial<EntradaPolitica>): ResultadoPolitica {
  return evaluarPoliticaPromociones({
    lineas: [],
    automaticas: [],
    familias: [],
    currency: "MXN",
    ahora: AHORA,
    zonaNegocio: ZONA,
    ...extra,
  });
}

type Aplicada = Extract<ResultadoPolitica, { estado: "aplicada" }>;

function aplicada(resultado: ResultadoPolitica): Aplicada {
  expect(resultado.estado).toBe("aplicada");
  if (resultado.estado !== "aplicada") throw new Error("Se esperaba una política aplicada");
  return resultado;
}

function porItem(resultado: Aplicada, item: string) {
  const encontrada = resultado.lineas.find((l) => l.inventoryItemId === item);
  if (!encontrada) throw new Error(`Falta la línea ${item}`);
  return encontrada;
}

const FAMILIAS = [
  { id: "raiz", parentId: null },
  { id: "pintura", parentId: "raiz" },
  { id: "interior", parentId: "pintura" },
  { id: "muros", parentId: "interior" },
];

describe("C06 P-01–P-04 y P-06 — mejor beneficio por línea, sin acumular", () => {
  it("P-01: gana el mayor beneficio (familia 30 %) y no acumula 15 % ni 10 %", () => {
    const resultado = aplicada(
      evaluar({
        familias: FAMILIAS,
        lineas: [linea("A", 10000, { familyId: "muros" })],
        automaticas: [
          promo({ id: "p_familia", percentBps: 3000, alcance: { familyIds: ["pintura"] } }),
          promo({ id: "p_subfamilia", percentBps: 1500, alcance: { familyIds: ["muros"] } }),
          promo({ id: "p_producto", percentBps: 1000, alcance: { itemIds: ["A"] } }),
        ],
      }),
    );
    const A = porItem(resultado, "A");
    expect(A.baseMinor).toBe(10000);
    expect(A.discountMinor).toBe(3000);
    expect(A.netBaseMinor).toBe(7000);
    expect(A.ganador?.promoId).toBe("p_familia");
    expect(resultado.ahorroTotalMinor).toBe(3000);
    expect(resultado.descartes.map((d) => d.promoId).sort()).toEqual(["p_producto", "p_subfamilia"]);
  });

  it("P-02: la misma oferta por familia y categoría descuenta una sola vez; gana familia", () => {
    const resultado = aplicada(
      evaluar({
        familias: FAMILIAS,
        lineas: [linea("A", 10000, { familyId: "muros", categoryIds: ["cat1"] })],
        automaticas: [
          promo({ id: "p_categoria", percentBps: 2000, alcance: { categoryIds: ["cat1"] } }),
          promo({ id: "p_familia", percentBps: 2000, alcance: { familyIds: ["muros"] } }),
        ],
      }),
    );
    const A = porItem(resultado, "A");
    expect(A.discountMinor).toBe(2000);
    expect(A.netBaseMinor).toBe(8000);
    expect(A.ganador?.promoId).toBe("p_familia");
    expect(resultado.ahorroTotalMinor).toBe(2000);
    expect(resultado.descartes[0]).toMatchObject({ promoId: "p_categoria", motivo: "superada_por_otra" });
  });

  it("P-03: un código fijo de 1000 gana al 20 % (800) si cumple condiciones y queda aplicado", () => {
    const resultado = aplicada(
      evaluar({
        lineas: [linea("A", 4000)],
        automaticas: [promo({ id: "p_auto", percentBps: 2000, alcance: { itemIds: ["A"] } })],
        codigoManual: promo({
          id: "p_codigo",
          code: "FIJO10",
          kind: "fixed",
          fixedValueMinor: 1000,
          fixedScope: "global",
          currency: "MXN",
          percentBps: null,
          alcance: { itemIds: ["A"] },
        }),
      }),
    );
    const A = porItem(resultado, "A");
    expect(A.discountMinor).toBe(1000);
    expect(A.netBaseMinor).toBe(3000);
    expect(A.ganador).toMatchObject({ promoId: "p_codigo", origen: "codigo", codigo: "FIJO10" });
    expect(resultado.codigoAplicado).toBe("FIJO10");
    expect(resultado.descartes.find((d) => d.promoId === "p_auto")?.motivo).toBe("superada_por_global");
  });

  it("P-04: la automática de 25 % gana al código de 20 %; el código se descarta sin aplicarse", () => {
    const resultado = aplicada(
      evaluar({
        lineas: [linea("A", 10000)],
        automaticas: [promo({ id: "p_auto", percentBps: 2500 })],
        codigoManual: promo({
          id: "p_codigo",
          code: "VEINTE",
          percentBps: 2000,
        }),
      }),
    );
    const A = porItem(resultado, "A");
    expect(A.discountMinor).toBe(2500);
    expect(A.netBaseMinor).toBe(7500);
    expect(A.ganador?.promoId).toBe("p_auto");
    expect(resultado.codigoAplicado).toBeNull();
    expect(resultado.descartes).toEqual([
      {
        promoId: "p_codigo",
        origen: "codigo",
        codigo: "VEINTE",
        motivo: "no_mejora",
        mensaje: "El código no mejora la promoción actual.",
        ahorroActualMinor: 2500,
      },
    ]);
  });

  it("en empate gana la automática y el código no se consume", () => {
    const resultado = aplicada(
      evaluar({
        lineas: [linea("A", 10000)],
        automaticas: [promo({ id: "p_auto", percentBps: 1000 })],
        codigoManual: promo({
          id: "p_codigo",
          code: "DIEZ",
          kind: "fixed",
          fixedValueMinor: 1000,
          fixedScope: "global",
          currency: "MXN",
          percentBps: null,
        }),
      }),
    );
    expect(porItem(resultado, "A").ganador?.promoId).toBe("p_auto");
    expect(resultado.codigoAplicado).toBeNull();
    expect(resultado.descartes.find((d) => d.promoId === "p_codigo")?.motivo).toBe("empate_automatica");
  });

  it("P-06: dos líneas con ofertas distintas conservan ambos ganadores y suman 80 + 45", () => {
    const resultado = aplicada(
      evaluar({
        lineas: [linea("A", 10000), linea("B", 5000)],
        automaticas: [
          promo({ id: "p_veinte", percentBps: 2000, alcance: { itemIds: ["A"] } }),
          promo({ id: "p_diez", percentBps: 1000, alcance: { itemIds: ["B"] } }),
        ],
      }),
    );
    const A = porItem(resultado, "A");
    const B = porItem(resultado, "B");
    expect(A).toMatchObject({ discountMinor: 2000, netBaseMinor: 8000 });
    expect(B).toMatchObject({ discountMinor: 500, netBaseMinor: 4500 });
    expect(A.ganador?.promoId).toBe("p_veinte");
    expect(B.ganador?.promoId).toBe("p_diez");
    expect(resultado.ahorroTotalMinor).toBe(2500);
    expect(resultado.descartes).toEqual([]);
  });
});

describe("Alcance, familias descendientes, categorías, exclusiones y especificidad", () => {
  it("una familia seleccionada cubre descendientes a cualquier profundidad, no ancestros ni hermanas", () => {
    const familias = [
      { id: "r", parentId: null },
      { id: "a", parentId: "r" },
      { id: "a1", parentId: "a" },
      { id: "a2", parentId: "a1" },
      { id: "b", parentId: "r" },
    ];
    const resultado = aplicada(
      evaluar({
        familias: [...familias].reverse(),
        lineas: [
          linea("dentro", 1000, { familyId: "a2" }),
          linea("raiz", 1000, { familyId: "r" }),
          linea("hermana", 1000, { familyId: "b" }),
        ],
        automaticas: [promo({ id: "p_fam", percentBps: 1000, alcance: { familyIds: ["a"] } })],
      }),
    );
    expect(porItem(resultado, "dentro").discountMinor).toBe(100);
    expect(porItem(resultado, "raiz").discountMinor).toBe(0);
    expect(porItem(resultado, "raiz").ganador).toBeNull();
    expect(porItem(resultado, "hermana").discountMinor).toBe(0);
    expect(resultado.ahorroTotalMinor).toBe(100);
  });

  it("la exclusión prevalece dentro de su promoción y no afecta a las demás", () => {
    const resultado = aplicada(
      evaluar({
        familias: FAMILIAS,
        lineas: [
          linea("A", 10000),
          linea("B", 5000, { familyId: "muros", categoryIds: ["cat1"] }),
        ],
        automaticas: [
          promo({
            id: "p_catalogo",
            percentBps: 2000,
            exclusiones: { itemIds: ["B"] },
          }),
          promo({ id: "p_b", percentBps: 1000, alcance: { itemIds: ["B"] } }),
        ],
      }),
    );
    expect(porItem(resultado, "A")).toMatchObject({ discountMinor: 2000, netBaseMinor: 8000 });
    expect(porItem(resultado, "A").ganador?.promoId).toBe("p_catalogo");
    expect(porItem(resultado, "B")).toMatchObject({ discountMinor: 500, netBaseMinor: 4500 });
    expect(porItem(resultado, "B").ganador?.promoId).toBe("p_b");
    expect(resultado.ahorroTotalMinor).toBe(2500);
  });

  it("excluir una familia cubre sus descendientes; incluir y excluir lo mismo no cubre", () => {
    const excluida = aplicada(
      evaluar({
        familias: FAMILIAS,
        lineas: [
          linea("A", 1000),
          linea("B", 1000, { familyId: "muros" }),
        ],
        automaticas: [
          promo({
            id: "p_catalogo",
            percentBps: 1000,
            exclusiones: { familyIds: ["pintura"] },
          }),
        ],
      }),
    );
    expect(porItem(excluida, "A").discountMinor).toBe(100);
    expect(porItem(excluida, "B").discountMinor).toBe(0);
    expect(porItem(excluida, "B").ganador).toBeNull();

    const contradictoria = aplicada(
      evaluar({
        lineas: [linea("A", 1000)],
        automaticas: [
          promo({
            id: "p_contradice",
            alcance: { itemIds: ["A"] },
            exclusiones: { itemIds: ["A"] },
          }),
        ],
      }),
    );
    expect(porItem(contradictoria, "A").discountMinor).toBe(0);
    expect(contradictoria.descartes[0]).toMatchObject({
      promoId: "p_contradice",
      motivo: "sin_alcance",
    });
  });

  it("desempate estable: producto directo > familia más cercana > familia superior > categoría > catálogo > ID", () => {
    const familias = [
      { id: "f0", parentId: null },
      { id: "f1", parentId: "f0" },
      { id: "f2", parentId: "f1" },
      { id: "f3", parentId: "f2" },
      { id: "f4", parentId: "f3" },
    ];
    const línea = linea("A", 10000, { familyId: "f4", categoryIds: ["c1"] });

    const familiaCercana = aplicada(
      evaluar({
        familias: [...familias].reverse(),
        lineas: [línea],
        automaticas: [
          promo({ id: "p_lejana", percentBps: 1000, alcance: { familyIds: ["f1"] } }),
          promo({ id: "p_cercana", percentBps: 1000, alcance: { familyIds: ["f3"] } }),
        ],
      }),
    );
    expect(porItem(familiaCercana, "A").ganador?.promoId).toBe("p_cercana");

    const directo = aplicada(
      evaluar({
        familias,
        lineas: [línea],
        automaticas: [
          promo({ id: "p_catalogo", percentBps: 1000 }),
          promo({ id: "p_categoria", percentBps: 1000, alcance: { categoryIds: ["c1"] } }),
          promo({ id: "p_familia", percentBps: 1000, alcance: { familyIds: ["f3"] } }),
          promo({ id: "p_item", percentBps: 1000, alcance: { itemIds: ["A"] } }),
        ],
      }),
    );
    expect(porItem(directo, "A").ganador?.promoId).toBe("p_item");
    expect(directo.descartes.map((d) => d.promoId).sort()).toEqual([
      "p_catalogo",
      "p_categoria",
      "p_familia",
    ]);

    const categoriaSobreCatalogo = aplicada(
      evaluar({
        lineas: [linea("A", 10000, { categoryIds: ["c1"] })],
        automaticas: [
          promo({ id: "p_catalogo", percentBps: 1000 }),
          promo({ id: "p_categoria", percentBps: 1000, alcance: { categoryIds: ["c1"] } }),
        ],
      }),
    );
    expect(porItem(categoriaSobreCatalogo, "A").ganador?.promoId).toBe("p_categoria");
  });

  it("mismo origen y misma especificidad desempatan por ID estable, sin importar el orden de entrada", () => {
    const uno = aplicada(
      evaluar({
        lineas: [linea("A", 10000)],
        automaticas: [
          promo({ id: "p_b", percentBps: 1000 }),
          promo({ id: "p_a", percentBps: 1000 }),
        ],
      }),
    );
    const otro = aplicada(
      evaluar({
        lineas: [linea("A", 10000)],
        automaticas: [
          promo({ id: "p_a", percentBps: 1000 }),
          promo({ id: "p_b", percentBps: 1000 }),
        ],
      }),
    );
    expect(porItem(uno, "A").ganador?.promoId).toBe("p_a");
    expect(otro).toEqual(uno);
  });
});

describe("Fijo global, fijo por línea y reparto exacto", () => {
  it("fijo global 101 sobre bases 100/1/1 reparte 99/1/1 sin perder unidades", () => {
    const resultado = aplicada(
      evaluar({
        lineas: [linea("C", 1), linea("A", 100), linea("B", 1)],
        automaticas: [
          promo({
            id: "p_fijo",
            kind: "fixed",
            fixedValueMinor: 101,
            fixedScope: "global",
            currency: "MXN",
            percentBps: null,
          }),
        ],
      }),
    );
    expect(resultado.lineas.map((l) => [l.inventoryItemId, l.discountMinor])).toEqual([
      ["A", 99],
      ["B", 1],
      ["C", 1],
    ]);
    expect(resultado.ahorroTotalMinor).toBe(101);
    expect(resultado.lineas.every((l) => l.ganador?.promoId === "p_fijo")).toBe(true);
  });

  it("50 % sobre bases 1/1 redondea el objetivo total a 1 y asigna estable por ID", () => {
    const base = {
      familias: [],
      automaticas: [
        promo({ id: "p_mitad", percentBps: 5000, alcance: { itemIds: ["A", "B"] } }),
      ],
    };
    const normal = aplicada(
      evaluar({ ...base, lineas: [linea("A", 1), linea("B", 1)] }),
    );
    const invertido = aplicada(
      evaluar({ ...base, lineas: [linea("B", 1), linea("A", 1)] }),
    );
    expect(normal.ahorroTotalMinor).toBe(1);
    expect(porItem(normal, "A").discountMinor).toBe(1);
    expect(porItem(normal, "B").discountMinor).toBe(0);
    expect(invertido).toEqual(normal);
  });

  it("un fijo global se reparte una vez entre sus líneas, no se suma por línea", () => {
    const resultado = aplicada(
      evaluar({
        lineas: [linea("A", 10000), linea("B", 5000)],
        automaticas: [
          promo({
            id: "p_global",
            kind: "fixed",
            fixedValueMinor: 500,
            fixedScope: "global",
            currency: "MXN",
            percentBps: null,
          }),
        ],
      }),
    );
    expect(porItem(resultado, "A").discountMinor).toBe(333);
    expect(porItem(resultado, "B").discountMinor).toBe(167);
    expect(resultado.ahorroTotalMinor).toBe(500);
  });

  it("fijo por línea aplica por cada línea elegible y se limita a su base", () => {
    const resultado = aplicada(
      evaluar({
        lineas: [linea("A", 10000), linea("B", 300), linea("C", 5000, { familyId: "fuera" })],
        automaticas: [
          promo({
            id: "p_linea",
            kind: "fixed",
            fixedValueMinor: 500,
            fixedScope: "linea",
            currency: "MXN",
            percentBps: null,
            alcance: { itemIds: ["A", "B"] },
          }),
        ],
      }),
    );
    expect(porItem(resultado, "A").discountMinor).toBe(500);
    expect(porItem(resultado, "B").discountMinor).toBe(300);
    expect(porItem(resultado, "C").discountMinor).toBe(0);
    expect(resultado.ahorroTotalMinor).toBe(800);
  });

  it("compara el fijo global como alternativa completa y evita duplicar la base", () => {
    const gana = aplicada(
      evaluar({
        lineas: [linea("A", 10000), linea("B", 5000)],
        automaticas: [
          promo({
            id: "p_global",
            kind: "fixed",
            fixedValueMinor: 1800,
            fixedScope: "global",
            currency: "MXN",
            percentBps: null,
          }),
          promo({ id: "p_b", percentBps: 1000, alcance: { itemIds: ["B"] } }),
        ],
      }),
    );
    expect(porItem(gana, "A")).toMatchObject({ discountMinor: 1200, ganador: { promoId: "p_global" } });
    expect(porItem(gana, "B")).toMatchObject({ discountMinor: 600, ganador: { promoId: "p_global" } });
    expect(gana.ahorroTotalMinor).toBe(1800);
    expect(gana.descartes.find((d) => d.promoId === "p_b")?.motivo).toBe("superada_por_global");

    const pierde = aplicada(
      evaluar({
        lineas: [linea("A", 10000), linea("B", 5000)],
        automaticas: [promo({ id: "p_b", percentBps: 2000, alcance: { itemIds: ["B"] } })],
        codigoManual: promo({
          id: "p_global_codigo",
          code: "GLOBAL",
          kind: "fixed",
          fixedValueMinor: 500,
          fixedScope: "global",
          currency: "MXN",
          percentBps: null,
        }),
      }),
    );
    expect(porItem(pierde, "B").ganador?.promoId).toBe("p_b");
    expect(porItem(pierde, "A").discountMinor).toBe(0);
    expect(pierde.codigoAplicado).toBeNull();
    expect(pierde.descartes.find((d) => d.promoId === "p_global_codigo")).toMatchObject({
      motivo: "no_mejora",
      ahorroActualMinor: 1000,
    });
  });

  it("en empate total entre fijo global del código y oferta automática, gana la automática", () => {
    const resultado = aplicada(
      evaluar({
        lineas: [linea("A", 10000)],
        automaticas: [promo({ id: "p_auto", percentBps: 1000 })],
        codigoManual: promo({
          id: "p_codigo",
          code: "MIL",
          kind: "fixed",
          fixedValueMinor: 1000,
          fixedScope: "global",
          currency: "MXN",
          percentBps: null,
        }),
      }),
    );
    expect(porItem(resultado, "A").ganador?.promoId).toBe("p_auto");
    expect(resultado.codigoAplicado).toBeNull();
    expect(resultado.descartes.find((d) => d.promoId === "p_codigo")?.motivo).toBe("empate_automatica");
  });

  it("dos fijos globales con líneas en común exigen revisión; disjuntos se aplican", () => {
    const fondo = {
      lineas: [linea("A", 10000), linea("B", 5000)],
    };
    const fijo = (id: string, valor: number, item: string) =>
      promo({
        id,
        kind: "fixed",
        fixedValueMinor: valor,
        fixedScope: "global",
        currency: "MXN",
        percentBps: null,
        alcance: { itemIds: [item] },
      });

    const solapados = evaluar({
      ...fondo,
      automaticas: [fijo("g1", 500, "A"), fijo("g2", 300, "A")],
    });
    expect(solapados).toEqual({
      estado: "requiere_revision",
      requiereRevision: true,
      motivos: [
        {
          codigo: "globales_solapados",
          mensaje: expect.any(String),
          promoIds: ["g1", "g2"],
        },
      ],
    });

    const disjuntos = aplicada(
      evaluar({
        ...fondo,
        automaticas: [fijo("g_a", 1000, "A"), fijo("g_b", 400, "B")],
      }),
    );
    expect(porItem(disjuntos, "A").discountMinor).toBe(1000);
    expect(porItem(disjuntos, "B").discountMinor).toBe(400);
    expect(disjuntos.ahorroTotalMinor).toBe(1400);
  });

  it("un fijo sin alcance declarado o IDs duplicados devuelven requiere_revision", () => {
    const sinAlcance = evaluar({
      lineas: [linea("A", 1000)],
      automaticas: [
        promo({
          id: "p_ambiguo",
          kind: "fixed",
          fixedValueMinor: 100,
          currency: "MXN",
          percentBps: null,
          fixedScope: null,
        }),
      ],
    });
    expect(sinAlcance).toMatchObject({
      estado: "requiere_revision",
      motivos: [{ codigo: "fijo_sin_alcance", promoIds: ["p_ambiguo"] }],
    });

    const duplicado = evaluar({
      lineas: [linea("A", 1000)],
      automaticas: [promo({ id: "mismo" })],
      codigoManual: promo({ id: "mismo", code: "DUP" }),
    });
    expect(duplicado).toMatchObject({
      estado: "requiere_revision",
      motivos: [{ codigo: "ids_duplicados", promoIds: ["mismo"] }],
    });
  });
});

describe("Cupos, límites por cliente, mínimos y borrador", () => {
  it("respeta cupo global y cupo por cliente del código (1 por defecto, configurable)", () => {
    const codigo = (extra: Partial<PromocionPolitica> = {}) =>
      promo({ id: "p_codigo", code: "UNO", ...extra });

    expect(
      aplicada(
        evaluar({
          lineas: [linea("A", 1000)],
          codigoManual: codigo({ maxUses: 1, uses: 0, customerUses: 0 }),
        }),
      ).codigoAplicado,
    ).toBe("UNO");

    expect(
      aplicada(
        evaluar({
          lineas: [linea("A", 1000)],
          codigoManual: codigo({ maxUses: 1, uses: 1 }),
        }),
      ).descartes.find((d) => d.promoId === "p_codigo")?.motivo,
    ).toBe("agotado");

    expect(
      aplicada(
        evaluar({
          lineas: [linea("A", 1000)],
          codigoManual: codigo({ customerUses: 1 }),
        }),
      ).descartes.find((d) => d.promoId === "p_codigo")?.motivo,
    ).toBe("limite_cliente");

    expect(
      aplicada(
        evaluar({
          lineas: [linea("A", 1000)],
          codigoManual: codigo({ perCustomerLimit: 2, customerUses: 1 }),
        }),
      ).codigoAplicado,
    ).toBe("UNO");

    expect(
      aplicada(
        evaluar({
          lineas: [linea("A", 1000)],
          codigoManual: codigo({ perCustomerLimit: null, customerUses: 50 }),
        }),
      ).codigoAplicado,
    ).toBe("UNO");

    expect(
      aplicada(
        evaluar({
          lineas: [linea("A", 1000)],
          codigoManual: codigo({ perCustomerLimit: 0, customerUses: 0 }),
        }),
      ).descartes.find((d) => d.promoId === "p_codigo")?.motivo,
    ).toBe("limite_cliente");
  });

  it("las automáticas son repetibles salvo límite declarado", () => {
    const repetible = aplicada(
      evaluar({
        lineas: [linea("A", 1000)],
        automaticas: [promo({ id: "p_auto", customerUses: 99 })],
      }),
    );
    expect(repetible.ahorroTotalMinor).toBe(100);

    const limitada = aplicada(
      evaluar({
        lineas: [linea("A", 1000)],
        automaticas: [promo({ id: "p_auto", perCustomerLimit: 1, customerUses: 1 })],
      }),
    );
    expect(limitada.descartes.find((d) => d.promoId === "p_auto")?.motivo).toBe("limite_cliente");

    const agotada = aplicada(
      evaluar({
        lineas: [linea("A", 1000)],
        automaticas: [promo({ id: "p_auto", maxUses: 2, uses: 2 })],
      }),
    );
    expect(agotada.descartes.find((d) => d.promoId === "p_auto")?.motivo).toBe("agotado");
  });

  it("evalúa el mínimo sobre la base elegible antes de descontar", () => {
    const base = {
      lineas: [linea("A", 10000), linea("B", 5000)],
      automaticas: [
        promo({
          id: "p_min",
          minimoElegibleMinor: 10001,
          alcance: { itemIds: ["A"] },
        }),
      ],
    };
    const bajo = aplicada(evaluar(base));
    expect(bajo.ahorroTotalMinor).toBe(0);
    expect(bajo.descartes.find((d) => d.promoId === "p_min")?.motivo).toBe("minimo_no_alcanzado");

    const exacto = aplicada(
      evaluar({
        ...base,
        automaticas: [promo({ id: "p_min", minimoElegibleMinor: 10000, alcance: { itemIds: ["A"] } })],
      }),
    );
    expect(exacto.ahorroTotalMinor).toBe(1000);
    expect(exacto.descartes).toEqual([]);
  });

  it("borrador sin líneas no aplica nada y reporta sin_lineas", () => {
    const resultado = aplicada(
      evaluar({
        lineas: [],
        automaticas: [promo({ id: "p_auto" })],
        codigoManual: promo({ id: "p_codigo", code: "X1" }),
      }),
    );
    expect(resultado.lineas).toEqual([]);
    expect(resultado.ahorroTotalMinor).toBe(0);
    expect(resultado.codigoAplicado).toBeNull();
    expect(resultado.descartes.map((d) => [d.promoId, d.motivo])).toEqual([
      ["p_auto", "sin_lineas"],
      ["p_codigo", "sin_lineas"],
    ]);
  });
});

describe("Vigencia: zona del negocio, fin inclusivo y promociones antiguas", () => {
  const nueva = (extra: Partial<PromocionPolitica> = {}) =>
    promo({
      id: "p_vig",
      nueva: true,
      validFrom: "2026-12-31",
      validTo: "2026-12-31",
      ...extra,
    });

  it("inicio y fin son obligatorios en promociones nuevas, con fin posterior o igual", () => {
    expect(validarVigenciaNuevaPromocion({ validFrom: null, validTo: "2026-12-31" }).ok).toBe(false);
    expect(validarVigenciaNuevaPromocion({ validFrom: "2026-12-31", validTo: null }).ok).toBe(false);
    expect(validarVigenciaNuevaPromocion({ validFrom: "2026-12-31", validTo: "2026-12-30" }).ok).toBe(false);
    expect(validarVigenciaNuevaPromocion({ validFrom: "2026-02-30", validTo: "2026-03-01" }).ok).toBe(false);
    expect(validarVigenciaNuevaPromocion({ validFrom: "2026-12-31", validTo: "2026-12-31" })).toEqual({ ok: true });

    for (const extra of [
      { validFrom: null, validTo: null },
      { validFrom: "2026-12-31", validTo: null },
      { validFrom: null, validTo: "2026-12-31" },
      { validFrom: "2026-12-31", validTo: "2026-12-30" },
    ]) {
      const resultado = aplicada(evaluar({ lineas: [linea("A", 1000)], automaticas: [nueva(extra)] }));
      expect(resultado.descartes[0]).toMatchObject({ promoId: "p_vig", motivo: "vigencia_incompleta" });
      expect(resultado.ahorroTotalMinor).toBe(0);
    }
  });

  it("evalúa en la zona del negocio con fin inclusivo (último instante local)", () => {
    const casos: Array<[string, number]> = [
      ["2026-12-30T05:59:59.999Z", 0],
      ["2026-12-31T05:59:59.999Z", 0],
      ["2026-12-31T06:00:00.000Z", 100],
      ["2027-01-01T05:59:59.999Z", 100],
      ["2027-01-01T06:00:00.000Z", 0],
    ];
    for (const [instante, esperado] of casos) {
      const resultado = aplicada(
        evaluar({
          ahora: new Date(instante),
          zonaNegocio: ZONA,
          lineas: [linea("A", 1000)],
          automaticas: [nueva()],
        }),
      );
      expect(resultado.ahorroTotalMinor, instante).toBe(esperado);
      if (esperado === 0) {
        const motivo = resultado.descartes[0]?.motivo;
        expect(["aun_no", "vencida"], instante).toContain(motivo);
      }
    }
  });

  it("las promociones antiguas con fechas nulas siguen abiertas y respetan su zona histórica", () => {
    const vieja = promo({ id: "p_vieja", validFrom: null, validTo: null, nueva: false });
    const resultado = aplicada(
      evaluar({
        ahora: new Date("2035-06-15T00:00:00.000Z"),
        lineas: [linea("A", 1000)],
        automaticas: [vieja],
      }),
    );
    expect(resultado.ahorroTotalMinor).toBe(100);

    const conZonaUtc = promo({
      id: "p_utc",
      validFrom: "2026-12-01",
      validTo: "2026-12-31",
      timeZone: "UTC",
      nueva: false,
    });
    const enMexicoAun = aplicada(
      evaluar({
        ahora: new Date("2027-01-01T00:00:00.000Z"),
        zonaNegocio: ZONA,
        lineas: [linea("A", 1000)],
        automaticas: [conZonaUtc],
      }),
    );
    expect(enMexicoAun.ahorroTotalMinor).toBe(0);
    expect(enMexicoAun.descartes[0]?.motivo).toBe("vencida");
  });

  it("una promoción nueva usa la zona del negocio aunque traiga otra zona histórica", () => {
    const resultado = aplicada(
      evaluar({
        ahora: new Date("2027-01-01T00:00:00.000Z"),
        zonaNegocio: ZONA,
        lineas: [linea("A", 1000)],
        automaticas: [nueva({ timeZone: "UTC" })],
      }),
    );
    expect(resultado.ahorroTotalMinor).toBe(100);
  });
});

describe("C06b — señal interna de costo (sin exponer importes)", () => {
  const auto = (extra: Partial<PromocionPolitica> = {}) =>
    promo({ id: "p_auto", percentBps: 3000, ...extra });

  it("vender bajo costo conocido devuelve solo la señal interna y no el costo", () => {
    const resultado = aplicada(
      evaluar({
        lineas: [linea("A", 10000, { costMinor: 8123 })],
        automaticas: [auto()],
      }),
    );
    expect(porItem(resultado, "A").netBaseMinor).toBe(7000);
    expect(resultado.senalCosto).toEqual({
      requiereAutorizacion: true,
      lineasBajoCosto: ["ln_A"],
    });
    expect(JSON.stringify(resultado)).not.toContain("8123");
  });

  it("costo desconocido (null) no es cero ni dispara la señal; igualar el costo tampoco", () => {
    const desconocido = aplicada(
      evaluar({
        lineas: [linea("A", 10000, { costMinor: null })],
        automaticas: [auto()],
      }),
    );
    expect(desconocido.senalCosto).toEqual({ requiereAutorizacion: false, lineasBajoCosto: [] });

    const cero = aplicada(
      evaluar({
        lineas: [linea("A", 1000, { costMinor: 0 })],
        automaticas: [promo({ id: "p_cien", percentBps: 10000 })],
      }),
    );
    expect(porItem(cero, "A").netBaseMinor).toBe(0);
    expect(cero.senalCosto.requiereAutorizacion).toBe(false);

    const igual = aplicada(
      evaluar({
        lineas: [linea("A", 10000, { costMinor: 7000 })],
        automaticas: [auto()],
      }),
    );
    expect(igual.senalCosto.requiereAutorizacion).toBe(false);

    const apenasPierde = aplicada(
      evaluar({
        lineas: [linea("A", 10000, { costMinor: 7001 })],
        automaticas: [auto()],
      }),
    );
    expect(apenasPierde.senalCosto.requiereAutorizacion).toBe(true);
  });

  it("solo cuenta líneas con descuento > 0: una línea sin descuento bajo costo no dispara la señal", () => {
    const soloA = promo({
      id: "p_solo_a", percentBps: 3000,
      alcance: { todoCatalogo: false, itemIds: ["A"] },
    });
    const mixta = aplicada(
      evaluar({
        lineas: [
          linea("A", 10000, { costMinor: 6000 }),
          linea("B", 1000, { costMinor: 9000 }),
        ],
        automaticas: [soloA],
      }),
    );
    expect(porItem(mixta, "A").discountMinor).toBe(3000);
    expect(porItem(mixta, "B").discountMinor).toBe(0);
    expect(mixta.senalCosto).toEqual({ requiereAutorizacion: false, lineasBajoCosto: [] });

    const conB = aplicada(
      evaluar({
        lineas: [
          linea("A", 10000, { costMinor: 6000 }),
          linea("B", 1000, { costMinor: 9000 }),
        ],
        automaticas: [promo({ id: "p_todo", percentBps: 3000 })],
      }),
    );
    expect(porItem(conB, "B").discountMinor).toBe(300);
    expect(conB.senalCosto).toEqual({ requiereAutorizacion: true, lineasBajoCosto: ["ln_B"] });
  });

  it("compara el costo total por cantidad contra la venta neta de la línea", () => {
    const igual = aplicada(
      evaluar({
        lineas: [linea("A", 5000, { quantity: 2, costMinor: 4500 })],
        automaticas: [promo({ id: "p_diez", percentBps: 1000 })],
      }),
    );
    expect(igual.senalCosto.requiereAutorizacion).toBe(false);

    const pierde = aplicada(
      evaluar({
        lineas: [linea("A", 5000, { quantity: 2, costMinor: 4500 })],
        automaticas: [
          promo({
            id: "p_fijo",
            kind: "fixed",
            fixedValueMinor: 1001,
            fixedScope: "global",
            currency: "MXN",
            percentBps: null,
          }),
        ],
      }),
    );
    expect(porItem(pierde, "A").netBaseMinor).toBe(8999);
    expect(pierde.senalCosto).toEqual({
      requiereAutorizacion: true,
      lineasBajoCosto: ["ln_A"],
    });
  });
});

describe("Límites, entradas inválidas, orden estable y ausencia de efectos", () => {
  it("valores límite de porcentaje y fijo", () => {
    const unoBps = aplicada(
      evaluar({
        lineas: [linea("A", 10000)],
        automaticas: [promo({ id: "p_uno", percentBps: 1 })],
      }),
    );
    expect(unoBps.ahorroTotalMinor).toBe(1);

    const cien = aplicada(
      evaluar({
        lineas: [linea("A", 12345)],
        automaticas: [promo({ id: "p_cien", percentBps: 10000 })],
      }),
    );
    expect(porItem(cien, "A").discountMinor).toBe(12345);
    expect(porItem(cien, "A").netBaseMinor).toBe(0);

    for (const percentBps of [0, -1, 10001, 150.5]) {
      const r = aplicada(
        evaluar({
          lineas: [linea("A", 1000)],
          automaticas: [promo({ id: "p_malo", percentBps })],
        }),
      );
      expect(r.descartes[0]?.motivo, String(percentBps)).toBe("valor_invalido");
    }

    for (const fixedValueMinor of [0, -5, 1.5]) {
      const r = aplicada(
        evaluar({
          lineas: [linea("A", 1000)],
          automaticas: [
            promo({
              id: "p_malo",
              kind: "fixed",
              fixedValueMinor,
              fixedScope: "global",
              currency: "MXN",
              percentBps: null,
            }),
          ],
        }),
      );
      expect(r.descartes[0]?.motivo, String(fixedValueMinor)).toBe("valor_invalido");
    }

    const fijoMayor = aplicada(
      evaluar({
        lineas: [linea("A", 5000)],
        automaticas: [
          promo({
            id: "p_grande",
            kind: "fixed",
            fixedValueMinor: 9000,
            fixedScope: "global",
            currency: "MXN",
            percentBps: null,
          }),
        ],
      }),
    );
    expect(porItem(fijoMayor, "A").discountMinor).toBe(5000);
    expect(porItem(fijoMayor, "A").netBaseMinor).toBe(0);
  });

  it("moneda, topes inválidos y pausa", () => {
    const moneda = aplicada(
      evaluar({
        currency: "USD",
        lineas: [linea("A", 1000)],
        automaticas: [
          promo({
            id: "p_mxn",
            kind: "fixed",
            fixedValueMinor: 100,
            fixedScope: "global",
            currency: "MXN",
            percentBps: null,
          }),
          promo({ id: "p_pct", percentBps: 1000, currency: "MXN" }),
        ],
      }),
    );
    expect(moneda.descartes.find((d) => d.promoId === "p_mxn")?.motivo).toBe("moneda_incompatible");
    expect(porItem(moneda, "A").ganador?.promoId).toBe("p_pct");

    for (const extra of [
      { maxUses: -1 },
      { uses: -1 },
      { perCustomerLimit: -1 },
      { minimoElegibleMinor: -1 },
    ]) {
      const r = aplicada(
        evaluar({
          lineas: [linea("A", 1000)],
          automaticas: [promo({ id: "p_tope", ...extra })],
        }),
      );
      expect(r.descartes[0]?.motivo, JSON.stringify(extra)).toBe("valor_invalido");
    }

    const pausada = aplicada(
      evaluar({
        lineas: [linea("A", 1000)],
        automaticas: [promo({ id: "p_pausada", active: false })],
      }),
    );
    expect(pausada.descartes[0]?.motivo).toBe("pausada");
  });

  it("entradas estructuralmente inválidas lanzan error", () => {
    expect(() => evaluar({ lineas: [linea("A", 1000)], automaticas: [promo()], ahora: new Date("no") })).toThrow();
    expect(() =>
      evaluar({
        lineas: [linea("A", 1000), { ...linea("A", 1000) }],
        automaticas: [promo()],
      }),
    ).toThrow(/duplicada/);
    expect(() => evaluar({ lineas: [linea("A", -1)], automaticas: [promo()] })).toThrow();
    expect(() => evaluar({ lineas: [linea("A", 1000, { quantity: 0 })], automaticas: [promo()] })).toThrow();
    expect(() =>
      evaluar({
        lineas: [linea("A", Number.MAX_SAFE_INTEGER, { quantity: 2 })],
        automaticas: [promo()],
      }),
    ).toThrow();
    expect(() =>
      evaluar({
        lineas: [linea("A", 1000, { costMinor: -1 })],
        automaticas: [promo()],
      }),
    ).toThrow();
    expect(() => evaluar({ lineas: [], automaticas: [], currency: "" })).toThrow();
  });

  it("no muta la entrada ni consume cupos; es determinista frente al orden de entrada", () => {
    const entrada: EntradaPolitica = {
      familias: [
        { id: "r", parentId: null },
        { id: "a", parentId: "r" },
        { id: "b", parentId: "a" },
      ],
      lineas: [
        linea("C", 5000, { familyId: "b" }),
        linea("A", 10000, { costMinor: 0 }),
        linea("B", 5000, { familyId: "b" }),
      ],
      automaticas: [
        promo({ id: "p_fam", percentBps: 1500, alcance: { familyIds: ["a"] } }),
        promo({
          id: "p_global",
          kind: "fixed",
          fixedValueMinor: 500,
          fixedScope: "global",
          currency: "MXN",
          percentBps: null,
        }),
      ],
      codigoManual: promo({
        id: "p_codigo",
        code: "DIEZ",
        percentBps: 1000,
        maxUses: 1,
        uses: 0,
        customerUses: 0,
      }),
      currency: "MXN",
      ahora: AHORA,
      zonaNegocio: ZONA,
    };
    const antes = JSON.stringify(entrada);
    const primero = evaluarPoliticaPromociones(entrada);
    const segundo = evaluarPoliticaPromociones(entrada);
    expect(JSON.stringify(entrada)).toBe(antes);
    expect(segundo).toEqual(primero);

    const reordenada: EntradaPolitica = {
      ...entrada,
      familias: [...entrada.familias].reverse(),
      lineas: [...entrada.lineas].reverse(),
      automaticas: [...entrada.automaticas].reverse(),
    };
    expect(evaluarPoliticaPromociones(reordenada)).toEqual(primero);
    expect(primero.estado).toBe("aplicada");
    if (primero.estado === "aplicada") {
      expect(primero.lineas.map((l) => l.inventoryItemId)).toEqual(["A", "B", "C"]);
    }
  });

  it("una promoción pausada no bloquea y el código sólo se reporta si gana alguna línea", () => {
    const resultado = aplicada(
      evaluar({
        lineas: [linea("A", 10000), linea("B", 10000)],
        automaticas: [
          promo({ id: "p_pausada", active: false }),
          promo({ id: "p_auto", percentBps: 500, alcance: { itemIds: ["A"] } }),
        ],
        codigoManual: promo({
          id: "p_codigo",
          code: "QUINCE",
          percentBps: 1500,
          alcance: { itemIds: ["B"] },
        }),
      }),
    );
    expect(porItem(resultado, "A").ganador?.promoId).toBe("p_auto");
    expect(porItem(resultado, "B").ganador?.promoId).toBe("p_codigo");
    expect(resultado.codigoAplicado).toBe("QUINCE");
    expect(resultado.descartes.map((d) => d.promoId)).toEqual(["p_pausada"]);
  });
});
