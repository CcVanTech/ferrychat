import { describe, expect, it } from "vitest";
import {
  CLAVE_ORDEN_PIPELINE,
  ESTADO_TABLERO_VACIO,
  ORDENES_PIPELINE,
  ORDEN_POR_DEFECTO,
  consultaTablero,
  crearCursorPipeline,
  cursorPipelineCoincide,
  escribirEstadoTablero,
  fusionarPorId,
  guardarOrden,
  leerCursorPipeline,
  leerEstadoTablero,
  leerOrdenGuardado,
  leerParametrosTablero,
  leerVistaTablero,
  moverEnResumenes,
  ordenarLeads,
  totalesDeEtapa,
  type LeadOrdenable,
} from "@/lib/pipeline-tablero";

const url = (qs: string) => new URL(`http://localhost/api/pipeline/board${qs ? `?${qs}` : ""}`);

const lead = (
  id: string,
  o: Partial<LeadOrdenable> = {}
): LeadOrdenable => ({
  id,
  priority: null,
  lastActivityAt: null,
  createdAt: "2025-01-01T00:00:00.000Z",
  amountCents: null,
  currency: null,
  ...o,
});

describe("120 — parámetros del tablero (Zod)", () => {
  it("sin parámetros nuevos es el modo completo de siempre", () => {
    expect(leerParametrosTablero(url(""))).toEqual({ ok: true, parametros: { modo: "completo" } });
    expect(leerParametrosTablero(url("vista=promociones"))).toEqual({
      ok: true,
      parametros: { modo: "completo" },
    });
  });

  it("con partes=1 lee orden, búsqueda, filtros y límite con defaults", () => {
    const r = leerParametrosTablero(
      url("partes=1&orden=monto&q=José&prioridades=alta,baja&sinPrioridad=1&origenes=instagram,otro&sinOrigen=1&limite=35")
    );
    expect(r).toEqual({
      ok: true,
      parametros: {
        modo: "partes",
        orden: "monto",
        q: "José",
        filtros: {
          prioridades: ["alta", "baja"],
          sinPrioridad: true,
          origenes: ["instagram", "otro"],
          sinOrigen: true,
        },
        soloResumen: false,
        limite: 35,
      },
    });
    const r2 = leerParametrosTablero(url("partes=1"));
    expect(r2.ok && r2.parametros.modo === "partes" && r2.parametros.orden).toBe(ORDEN_POR_DEFECTO);
  });

  it("acepta página siguiente con cursor que coincide con etapa y orden", () => {
    const c = crearCursorPipeline({ orden: "antiguos", e: "st_1", k: { t: "2025-01-02T03:04:05.123456Z", id: "ld_9" } });
    const r = leerParametrosTablero(url(`partes=1&orden=antiguos&etapa=st_1&cursor=${c}`));
    expect(r.ok).toBe(true);
  });

  it("rechaza valores inválidos, combinaciones y cursores ajenos", () => {
    expect(leerParametrosTablero(url("partes=1&orden=azar"))).toMatchObject({ ok: false });
    expect(leerParametrosTablero(url("partes=1&prioridades=urgente"))).toMatchObject({ ok: false });
    expect(leerParametrosTablero(url("partes=1&origenes=whatsapp,tiktok"))).toMatchObject({ ok: true });
    expect(leerParametrosTablero(url("partes=1&origenes=whatsapp,telepatia"))).toMatchObject({ ok: false });
    expect(leerParametrosTablero(url("partes=1&limite=0"))).toMatchObject({ ok: false });
    expect(leerParametrosTablero(url("partes=1&limite=999"))).toMatchObject({ ok: false });
    expect(leerParametrosTablero(url("partes=1&cursor=abc"))).toMatchObject({ ok: false });
    expect(leerParametrosTablero(url("partes=1&soloResumen=1&etapa=st_1"))).toMatchObject({ ok: false });
    const c = crearCursorPipeline({ orden: "recientes", e: "st_1", k: { t: null, id: "ld_1" } });
    expect(
      leerParametrosTablero(url(`partes=1&orden=recientes&etapa=st_2&cursor=${c}`))
    ).toMatchObject({ ok: false, error: { code: "cursor_invalido" } });
    expect(
      leerParametrosTablero(url(`partes=1&orden=antiguos&etapa=st_1&cursor=${c}`))
    ).toMatchObject({ ok: false, error: { code: "cursor_invalido" } });
  });
});

describe("120 — cursores opacos", () => {
  it("ida y vuelta conserva microsegundos, nulos y desempate por id", () => {
    const casos = [
      { orden: "importantes" as const, e: "st_1", k: { r: 2, t: "2025-05-06T07:08:09.123456Z", id: "ld_a" } },
      { orden: "importantes" as const, e: "st_1", k: { r: 3, t: null, id: "ld_b" } },
      { orden: "recientes" as const, e: "st_1", k: { t: null, id: "ld_c" } },
      { orden: "antiguos" as const, e: "st_2", k: { t: "2024-02-29T23:59:59.000Z", id: "ld_d" } },
      { orden: "monto" as const, e: "st_2", k: { r: 0 as const, a: 1234500, id: "ld_e" } },
      { orden: "monto" as const, e: "st_2", k: { r: 1 as const, a: null, id: "ld_f" } },
    ];
    for (const caso of casos) {
      const token = crearCursorPipeline(caso);
      expect(leerCursorPipeline(token)).toEqual({
        orden: caso.orden,
        etapa: caso.e,
        clave: caso.k,
      });
    }
  });

  it("rechaza basura, versiones y fechas imposibles", () => {
    expect(leerCursorPipeline("no-es-un-cursor")).toBeNull();
    const token = crearCursorPipeline({ orden: "antiguos", e: "st_1", k: { t: "2025-01-01T00:00:00.000Z", id: "ld_1" } });
    const malo = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(token, "base64url").toString()), v: 2 })).toString("base64url");
    expect(leerCursorPipeline(malo)).toBeNull();
    const imposible = crearCursorPipeline({ orden: "antiguos", e: "st_1", k: { t: "2025-02-30T00:00:00.000Z", id: "ld_1" } });
    expect(leerCursorPipeline(imposible)).toBeNull();
    const c = leerCursorPipeline(token)!;
    expect(cursorPipelineCoincide(c, "antiguos", "st_1")).toBe(true);
    expect(cursorPipelineCoincide(c, "recientes", "st_1")).toBe(false);
  });
});

describe("120 — estado de pantalla (URL y orden recordado)", () => {
  it("lee búsqueda y filtros de la URL ignorando valores raros", () => {
    expect(
      leerEstadoTablero("q=Ana&prioridades=alta,alta,rara&sinPrioridad=1&origenes=instagram,otro&sinOrigen=true")
    ).toEqual({
      q: "Ana",
      filtros: {
        prioridades: ["alta"],
        sinPrioridad: true,
        origenes: ["instagram", "otro"],
        sinOrigen: true,
      },
    });
    expect(leerEstadoTablero("")).toEqual(ESTADO_TABLERO_VACIO);
  });

  it("escribe en la URL conservando vista=promociones y parámetros ajenos", () => {
    const qs = escribirEstadoTablero("?vista=promociones&otro=1&q=viejo", {
      q: "José",
      filtros: {
        prioridades: ["alta", "baja"],
        sinPrioridad: true,
        origenes: ["instagram"],
        sinOrigen: false,
      },
    });
    const p = new URLSearchParams(qs);
    expect(p.get("vista")).toBe("promociones");
    expect(p.get("otro")).toBe("1");
    expect(p.get("q")).toBe("José");
    expect(p.get("prioridades")).toBe("alta,baja");
    expect(p.get("sinPrioridad")).toBe("1");
    expect(p.get("origenes")).toBe("instagram");
    expect(p.get("sinOrigen")).toBeNull();
    expect(leerVistaTablero(`?${qs}`)).toBe("promociones");
    expect(leerVistaTablero("?q=algo")).toBe("pipeline");
  });

  it("construye la consulta de página y de resumen", () => {
    const estado = {
      q: "Ana",
      filtros: { prioridades: ["alta"] as const, sinPrioridad: false, origenes: [], sinOrigen: true },
    };
    const q1 = new URLSearchParams(consultaTablero({ ...estado, filtros: { ...estado.filtros, prioridades: [...estado.filtros.prioridades] } }, "importantes"));
    expect(q1.get("partes")).toBe("1");
    expect(q1.get("orden")).toBe("importantes");
    expect(q1.get("q")).toBe("Ana");
    expect(q1.get("prioridades")).toBe("alta");
    expect(q1.get("sinOrigen")).toBe("1");
    expect(q1.get("etapa")).toBeNull();
    const q2 = new URLSearchParams(
      consultaTablero(
        { q: "", filtros: { prioridades: [], sinPrioridad: false, origenes: [], sinOrigen: false } },
        "monto",
        { etapa: "st_1", cursor: "cur", limite: 20 }
      )
    );
    expect(q2.get("etapa")).toBe("st_1");
    expect(q2.get("cursor")).toBe("cur");
    expect(q2.get("limite")).toBe("20");
    const q3 = new URLSearchParams(
      consultaTablero(ESTADO_TABLERO_VACIO, "recientes", { soloResumen: true })
    );
    expect(q3.get("soloResumen")).toBe("1");
  });

  it("recuerda el orden por navegador y tolera almacenamiento roto", () => {
    const datos = new Map<string, string>();
    const almacen = {
      getItem: (k: string) => datos.get(k) ?? null,
      setItem: (k: string, v: string) => {
        datos.set(k, v);
      },
    };
    expect(leerOrdenGuardado(null)).toBe(ORDEN_POR_DEFECTO);
    guardarOrden(almacen, "monto");
    expect(datos.get(CLAVE_ORDEN_PIPELINE)).toBe("monto");
    expect(leerOrdenGuardado(almacen)).toBe("monto");
    datos.set(CLAVE_ORDEN_PIPELINE, "basura");
    expect(leerOrdenGuardado(almacen)).toBe(ORDEN_POR_DEFECTO);
    const roto = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
    };
    expect(leerOrdenGuardado(roto)).toBe(ORDEN_POR_DEFECTO);
    expect(() => guardarOrden(roto, "antiguos")).not.toThrow();
    expect(ORDENES_PIPELINE.map((o) => o.valor)).toEqual([
      "importantes",
      "recientes",
      "antiguos",
      "monto",
    ]);
    for (const o of ORDENES_PIPELINE) expect(o.explicacion.length).toBeGreaterThan(10);
  });
});

describe("120 — orden exacto (espejo de las reglas SQL)", () => {
  const lista = [
    lead("ld_sin_prio_reciente", { lastActivityAt: "2025-05-05T10:00:00.000Z" }),
    lead("ld_baja", { priority: "baja", lastActivityAt: "2025-05-05T10:00:00.000Z" }),
    lead("ld_alta_vieja", { priority: "alta", lastActivityAt: "2025-01-01T10:00:00.000Z" }),
    lead("ld_alta_nula", { priority: "alta", lastActivityAt: null }),
    lead("ld_alta_empate_b", { priority: "alta", lastActivityAt: "2025-03-03T10:00:00.000Z" }),
    lead("ld_alta_empate_a", { priority: "alta", lastActivityAt: "2025-03-03T10:00:00.000Z" }),
    lead("ld_media", { priority: "media", lastActivityAt: "2025-05-05T10:00:00.000Z" }),
    lead("ld_sin_prio_viejo", { lastActivityAt: "2024-01-01T00:00:00.000Z" }),
  ];

  it("importantes: prioridad, actividad reciente y nulos al final con id de desempate", () => {
    expect(ordenarLeads(lista, "importantes", "USD").map((l) => l.id)).toEqual([
      "ld_alta_empate_a",
      "ld_alta_empate_b",
      "ld_alta_vieja",
      "ld_alta_nula",
      "ld_media",
      "ld_baja",
      "ld_sin_prio_reciente",
      "ld_sin_prio_viejo",
    ]);
  });

  it("recientes: actividad descendente, nulos al final y empate por id", () => {
    const r = ordenarLeads(lista, "recientes", "USD");
    expect(r.slice(0, 5).map((l) => l.id)).toEqual([
      "ld_baja",
      "ld_media",
      "ld_sin_prio_reciente",
      "ld_alta_empate_a",
      "ld_alta_empate_b",
    ]);
    expect(r.at(-1)?.id).toBe("ld_alta_nula");
  });

  it("antiguos: creación ascendente y empate por id", () => {
    const l2 = [
      lead("ld_c", { createdAt: "2025-02-01T00:00:00.000Z" }),
      lead("ld_b", { createdAt: "2025-01-01T00:00:00.000Z" }),
      lead("ld_a", { createdAt: "2025-01-01T00:00:00.000Z" }),
    ];
    expect(ordenarLeads(l2, "antiguos", "USD").map((l) => l.id)).toEqual(["ld_a", "ld_b", "ld_c"]);
  });

  it("monto: mayor primero en la moneda del negocio; otras monedas y nulos al final", () => {
    const l2 = [
      lead("ld_mxn_sin_moneda", { amountCents: 50000, currency: null }),
      lead("ld_mxn_empate_a", { amountCents: 50000, currency: "MXN" }),
      lead("ld_mxn_empate_b", { amountCents: 50000, currency: "MXN" }),
      lead("ld_mxn_mayor", { amountCents: 90000, currency: "MXN" }),
      lead("ld_usd", { amountCents: 9999999, currency: "USD" }),
      lead("ld_sin_monto", { amountCents: null, currency: null }),
      lead("ld_sin_monto_b", { amountCents: null, currency: "MXN" }),
    ];
    expect(ordenarLeads(l2, "monto", "MXN").map((l) => l.id)).toEqual([
      "ld_mxn_mayor",
      "ld_mxn_empate_a",
      "ld_mxn_empate_b",
      "ld_mxn_sin_moneda",
      "ld_sin_monto",
      "ld_sin_monto_b",
      "ld_usd",
    ]);
  });
});

describe("120 — totales, resumen optimista y dedup", () => {
  it("suma centavos en la moneda del negocio separando sin monto y otra moneda", () => {
    expect(
      totalesDeEtapa(
        [
          { amountCents: 1000, currency: "MXN" },
          { amountCents: 250, currency: null },
          { amountCents: null, currency: null },
          { amountCents: 9999, currency: "USD" },
        ],
        "MXN"
      )
    ).toEqual({ totalCents: 1250, sinMonto: 1, otraMoneda: 1 });
  });

  it("mover un trato ajusta origen y destino sin tocar lo demás", () => {
    const base = {
      a: { cantidad: 3, filtrados: 2, totalCents: 10000, sinMonto: 1, otraMoneda: 0 },
      b: { cantidad: 1, filtrados: 1, totalCents: 0, sinMonto: 1, otraMoneda: 0 },
    };
    const r = moverEnResumenes(
      base,
      { amountCents: 5500, currency: "MXN" },
      "a",
      "b",
      "MXN"
    );
    expect(r.a).toEqual({ cantidad: 2, filtrados: 1, totalCents: 4500, sinMonto: 1, otraMoneda: 0 });
    expect(r.b).toEqual({ cantidad: 2, filtrados: 2, totalCents: 5500, sinMonto: 1, otraMoneda: 0 });
    // no muta la entrada
    expect(base.a.cantidad).toBe(3);
  });

  it("fusiona páginas por id sin duplicar y conserva el orden", () => {
    const r = fusionarPorId(
      [{ id: "a" }, { id: "b" }],
      [{ id: "b" }, { id: "c" }, { id: "a" }, { id: "d" }]
    );
    expect(r.map((x) => x.id)).toEqual(["a", "b", "c", "d"]);
  });
});
