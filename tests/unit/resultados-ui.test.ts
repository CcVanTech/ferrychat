import { describe, expect, it } from "vitest";
import { comparable, rate, type AdsBlockDto, type FunnelStepDto } from "@/lib/analytics";
import {
  comparacionEnPalabras,
  conteosOrigen,
  alertaCancelacion,
  etiquetaBucket,
  filasDeOrigen,
  filtrarOrigen,
  formatearDias,
  haySerie,
  indicesDeMarcas,
  importeResultados,
  mayorCaida,
  partesImporte,
  rangoCorto,
  resumenHoy,
  topProductos,
  techoBonito,
  textoMuestra,
  tonoDeDelta,
  trazoMini,
} from "@/components/results/resultados";
import {
  diaElegible,
  diasDelMes,
  diasDelRango,
  elegirDia,
  fechaCompleta,
  fechaLegible,
  moverFoco,
  moverMes,
  ordenarRango,
  posicionEnRango,
  rejillaDelMes,
  diaDeSemana,
  MAX_DIAS_RANGO,
} from "@/lib/resultados-calendario";

const paso = (
  name: string,
  reached: number,
  advance: { value: number | null; sample: number; reliable: boolean } | null
): FunnelStepDto => ({
  stageId: name,
  name,
  kind: "open",
  reached,
  advanceRate: advance,
});

describe("#14 · resultados: comparación en palabras", () => {
  it("dice cuánto subió o bajó y cuál era el valor anterior real", () => {
    const c = comparacionEnPalabras(comparable(128_400, 109_700), {
      formatoAnterior: (v) => `$${v}`,
    });
    expect(c?.texto).toBe("17 % más · antes $109700");
    expect(c?.corto).toBe("+17 %");
    expect(c?.direccion).toBe("sube");
    expect(c?.tono).toBe("mejor");
  });

  it("sin base previa no hay nada que decir", () => {
    expect(comparacionEnPalabras(comparable(9, 0))).toBeNull();
    expect(comparacionEnPalabras(null)).toBeNull();
  });

  it("invierte mejor/peor donde bajar es bueno, sin depender del color", () => {
    const bajarMejor = comparacionEnPalabras(comparable(3, 10), { invertir: true });
    expect(bajarMejor?.texto).toBe("70 % menos · antes 10");
    expect(bajarMejor?.corto).toBe("−70 %");
    expect(bajarMejor?.tono).toBe("mejor");
    expect(bajarMejor?.direccion).toBe("baja");

    const subirMal = comparacionEnPalabras(comparable(10, 3), { invertir: true });
    expect(subirMal?.tono).toBe("peor");
    expect(tonoDeDelta(0)).toBe("neutro");
  });

  it("llama «igual» a la variación cero", () => {
    expect(comparacionEnPalabras(comparable(5, 5))?.texto).toBe("igual · antes 5");
    expect(comparacionEnPalabras(comparable(5, 5))?.tono).toBe("neutro");
  });
});

describe("#14 · resultados: mayor caída del embudo", () => {
  it("marca la tasa más baja con muestra fiable", () => {
    const pasos = [
      paso("Nuevo", 57, rate(44, 57)),
      paso("En conversación", 44, rate(22, 44)),
      paso("Interesado", 22, rate(16, 22)),
      paso("Cliente", 16, null),
    ];
    expect(mayorCaida(pasos)).toBe(1);
  });

  it("ignora las tasas con muestra chica y sin tasa", () => {
    const pasos = [
      paso("Nuevo", 9, rate(6, 9)),
      paso("En conversación", 6, rate(3, 6)),
      paso("Interesado", 3, null),
    ];
    expect(mayorCaida(pasos)).toBeNull();
    expect(mayorCaida([{ ...pasos[0]!, advanceRate: rate(10, 10) }])).toBeNull();
  });

  it("con dos fiables marca solo la menor", () => {
    const pasos = [
      paso("Nuevo", 100, rate(80, 100)),
      paso("En conversación", 80, rate(30, 80)),
      paso("Interesado", 30, rate(20, 30)),
    ];
    expect(mayorCaida(pasos)).toBe(1);
  });
});

describe("#14 · resultados: marcas del eje y formatos", () => {
  const labels = ["24 nov", "27 nov", "30 nov", "3 dic", "6 dic", "9 dic", "12 dic", "15 dic", "18 dic", "21 dic"];

  it("en móvil deja menos marcas, a intervalos regulares y sin tocarse", () => {
    const angosto = indicesDeMarcas(labels, 300);
    expect(angosto.length).toBeLessThan(6);
    expect(angosto[0]).toBe(0);
    for (let k = 1; k < angosto.length; k += 1) {
      expect(angosto[k]! - angosto[k - 1]!).toBe(angosto[1]! - angosto[0]!);
    }
    const x = (i: number) => (i / (labels.length - 1)) * 300;
    for (let k = 1; k < angosto.length; k += 1) {
      const a = angosto[k - 1]!;
      const b = angosto[k]!;
      const derA = a === 0 ? x(a) + labels[a]!.length * 6.3 : x(a) + labels[a]!.length * 3.15;
      const izqB = b === labels.length - 1 ? x(b) - labels[b]!.length * 6.3 : x(b) - labels[b]!.length * 3.15;
      expect(derA + 10).toBeLessThanOrEqual(izqB + 0.5);
    }
  });

  it("en 30 días de escritorio marca cada 2 días y en móvil cada 9", () => {
    const treinta = Array.from({ length: 30 }, (_, i) => etiquetaBucket(
      (() => { const d = new Date(Date.UTC(2026, 10, 24 + i)); return d.toISOString().slice(0, 10); })(),
      "day",
      2026
    ));
    expect(indicesDeMarcas(treinta, 1020)).toEqual(Array.from({ length: 15 }, (_, k) => k * 2));
    expect(indicesDeMarcas(treinta, 230)).toEqual(Array.from({ length: 4 }, (_, k) => k * 9));
  });

  it("en escritorio caben todas", () => {
    expect(indicesDeMarcas(labels, 1000)).toEqual(labels.map((_, i) => i));
  });

  it("conserva el día o el mes según la granularidad", () => {
    expect(etiquetaBucket("2026-11-24", "day", 2026)).toBe("24 nov");
    expect(etiquetaBucket("2025-11-24", "day", 2026)).toBe("24 nov 25");
    expect(etiquetaBucket("2026-08", "month", 2026)).toBe("ago 26");
    expect(etiquetaBucket("2025-12", "month", 2026)).toBe("dic 25");
  });

  it("formatea días y tasas con su muestra", () => {
    expect(formatearDias(0.5)).toBe("0,5 días");
    expect(formatearDias(1)).toBe("1 día");
    expect(formatearDias(3.2)).toBe("3,2 días");
    expect(textoMuestra(rate(3, 6), "prospectos")).toBe("de 6 prospectos · muestra chica");
    expect(textoMuestra(rate(44, 57), "prospectos")).toBe("de 57 prospectos");
    expect(textoMuestra(rate(1, 1), "tratos cerrados", "trato cerrado")).toBe(
      "de 1 trato cerrado · muestra chica"
    );
  });

  it("resume el rango sin repetir el mes y con año solo si cruza", () => {
    expect(rangoCorto("2026-12-09", "2026-12-15")).toBe("9–15 dic");
    expect(rangoCorto("2026-11-24", "2026-12-23")).toBe("24 nov – 23 dic");
    expect(rangoCorto("2025-12-20", "2026-01-05")).toBe("20 dic 2025 – 5 ene 2026");
    expect(rangoCorto("2026-12-09", "2026-12-09")).toBe("9 dic");
  });

  it("usa el mismo formato monetario en eje, tabla y tarjetas, con moneda explícita", () => {
    expect(techoBonito(196)).toBe(200);
    expect(techoBonito(1)).toBe(4);
    expect(importeResultados(0, "USD")).toBe("USD\u00a00.00");
    expect(importeResultados(123_456_789, "USD")).toBe("USD\u00a01,234,567.89");
    expect(importeResultados(-2075, "MXN")).toBe("MXN\u00a0-20.75");
  });

  it("alerta desde el 20 %, sin inventar un denominador ni limitar a 100 %", () => {
    expect(alertaCancelacion(1000, 199)).toBeNull();
    expect(alertaCancelacion(1000, 200)).toBe("Cancelaste el 20 % de lo confirmado");
    expect(alertaCancelacion(1000, 1300)).toBe("Cancelaste el 130 % de lo confirmado");
    expect(alertaCancelacion(0, 1300)).toBe("Cancelaste pedidos sin confirmar otros en este periodo.");
    expect(alertaCancelacion(0, 0)).toBeNull();
  });
});

describe("#14 · resultados: mini gráfica", () => {
  it("no dibuja con menos de dos días con datos", () => {
    expect(haySerie([0, 0, 5, 0])).toBe(false);
    expect(haySerie([0, 2, 5, 0])).toBe(true);
    expect(trazoMini([0, 0, 5, 0])).toBeNull();
  });

  it("la curva suave no rebasa los valores de la serie", () => {
    const t = trazoMini([0, 0, 10, 10, 0, 4, 0], 100, 36, 3)!;
    const ys = [...t.linea.matchAll(/,(-?[\d.]+)/g)].map((m) => Number(m[1]));
    expect(t.linea).toContain("C");
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(3);
    expect(Math.max(...ys)).toBeLessThanOrEqual(33);
  });

  it("separa los decimales solo si el importe los tiene", () => {
    expect(partesImporte("$13,560.00")).toEqual({ entero: "$13,560", decimal: ".00" });
    expect(partesImporte("-$1.234,50")).toEqual({ entero: "-$1.234", decimal: ",50" });
    expect(partesImporte("$13,560")).toEqual({ entero: "$13,560", decimal: "" });
    expect(partesImporte("57")).toEqual({ entero: "57", decimal: "" });
    expect(partesImporte("—")).toEqual({ entero: "—", decimal: "" });
  });

  it("alinea los puntos abajo y produce trazo y área", () => {
    const t = trazoMini([0, 10, 5], 100, 36, 3);
    expect(t).not.toBeNull();
    expect(t!.puntos[1]!.y).toBe(3);
    expect(t!.puntos[0]!.y).toBe(33);
    expect(t!.linea.startsWith("M")).toBe(true);
    expect(t!.area.endsWith("Z")).toBe(true);
  });
});

describe("#14 · resultados: de dónde llegan", () => {
  const base = (over: Partial<AdsBlockDto>): AdsBlockDto => ({
    period: {
      from: "2026-11-24",
      to: "2026-12-23",
      previousFrom: "2026-10-25",
      previousTo: "2026-11-23",
      timezone: "America/Mexico_City",
      granularity: "day",
      days: 30,
    },
    conversations: comparable(10, 8),
    adShare: rate(4, 10),
    sources: [
      {
        value: "anuncio",
        label: "Anuncio",
        conversations: 4,
        leads: 6,
        won: 2,
        winRate: rate(2, 6),
      },
      {
        value: "desconocida",
        label: "Sin identificar",
        conversations: 6,
        leads: 9,
        won: 1,
        winRate: rate(1, 9),
      },
    ],
    ads: [
      {
        key: "r1",
        sourceId: "r1",
        sourceType: "ad",
        headline: "Promo fin de año",
        imageAssetId: null,
        conversations: 4,
        leads: 6,
        won: 2,
        winRate: rate(2, 6),
      },
    ],
    empty: false,
    ...over,
  });

  it("junta origen y anuncio sin contar dos veces al anuncio agregado", () => {
    const filas = filasDeOrigen(base({}));
    expect(filas.map((f) => f.titulo).sort()).toEqual(["Promo fin de año", "Sin identificar"]);
    expect(conteosOrigen(filas)).toEqual({ todos: 10, anuncio: 4, origen: 6 });
  });

  it("una publicación no se cuenta dos veces: queda en su origen sin anuncio", () => {
    const conPost = base({
      ads: [
        { key: "r1", sourceId: "r1", sourceType: "ad", headline: "Promo fin de año", imageAssetId: null, conversations: 4, leads: 6, won: 2, winRate: rate(2, 6) },
        { key: "p1", sourceId: "p1", sourceType: "post", headline: "Historia de repuestos", imageAssetId: null, conversations: 1, leads: 1, won: 0, winRate: rate(0, 1) },
      ],
    });
    const filas = filasDeOrigen(conPost);
    expect(filas.some((f) => f.titulo === "Historia de repuestos")).toBe(false);
    expect(conteosOrigen(filas)).toEqual({ todos: 10, anuncio: 4, origen: 6 });
  });

  it("si no hay anuncios detallados usa la fila agregada «Anuncio»", () => {
    const filas = filasDeOrigen(base({ ads: [] }));
    expect(filas.some((f) => f.titulo === "Anuncio" && f.tipo === "anuncio")).toBe(true);
    expect(conteosOrigen(filas)).toEqual({ todos: 10, anuncio: 4, origen: 6 });
  });

  it("filtra por con anuncio y sin anuncio", () => {
    const filas = filasDeOrigen(base({}));
    expect(filtrarOrigen(filas, "anuncio")).toHaveLength(1);
    expect(filtrarOrigen(filas, "origen").map((f) => f.titulo)).toEqual(["Sin identificar"]);
  });
});

describe("#14 · calendario de rango: rejilla y meses", () => {
  it("empieza en lunes y siempre mide 6 semanas", () => {
    // 1 de diciembre de 2026 cae martes: una celda vacía delante (lunes).
    const dic = rejillaDelMes(2026, 12);
    expect(dic).toHaveLength(42);
    expect(dic[0]).toBeNull();
    expect(dic[1]).toBe("2026-12-01");
    expect(dic[31]).toBe("2026-12-31");
    expect(dic.slice(32).every((c) => c === null)).toBe(true);
    expect(diaDeSemana("2026-12-24")).toBe(3); // jueves, con lunes = 0
  });

  it("cambia de año al avanzar o retroceder meses", () => {
    expect(moverMes(2026, 12, 1)).toEqual({ anio: 2027, mes: 1 });
    expect(moverMes(2026, 1, -1)).toEqual({ anio: 2025, mes: 12 });
    expect(moverMes(2026, 3, -14)).toEqual({ anio: 2025, mes: 1 });
    expect(moverMes(2026, 11, 14)).toEqual({ anio: 2028, mes: 1 });
  });

  it("cuenta bien febrero en bisiesto y no bisiesto", () => {
    expect(diasDelMes(2024, 2)).toBe(29);
    expect(diasDelMes(2026, 2)).toBe(28);
    expect(diasDelMes(2000, 2)).toBe(29);
    expect(diasDelMes(1900, 2)).toBe(28);
    expect(rejillaDelMes(2024, 2).filter(Boolean)).toHaveLength(29);
    expect(rejillaDelMes(2024, 2).at(-1)).toBeNull();
  });

  it("formatea fechas legibles y completas sin ISO visible", () => {
    expect(fechaLegible("2026-11-24")).toBe("24 nov 2026");
    expect(fechaCompleta("2026-11-24")).toBe("martes, 24 de noviembre de 2026");
  });
});

describe("#14 · calendario de rango: elegir extremos", () => {
  const hoy = "2026-12-23";
  const inicial = { from: "2026-11-24", to: "2026-12-23" };

  it("elegir «Desde» actualiza el inicio y pasa solo a «Hasta»", () => {
    const r = elegirDia(inicial, "from", "2026-11-10", { hoy });
    expect(r).toEqual({
      ok: true,
      rango: { from: "2026-11-10", to: "2026-12-23" },
      extremo: "to",
      aplicado: false,
    });
  });

  it("al elegir «Hasta» completa y aplica; si queda antes del inicio, intercambia", () => {
    const draft = { from: "2026-12-10", to: "2026-12-23" };
    const r = elegirDia(draft, "to", "2026-12-01", { hoy });
    expect(r).toEqual({
      ok: true,
      rango: { from: "2026-12-01", to: "2026-12-10" },
      extremo: null,
      aplicado: true,
    });
  });

  it("no deja elegir después de hoy ni un rango de más de 366 días", () => {
    expect(elegirDia(inicial, "to", "2026-12-24", { hoy })).toEqual({
      ok: false,
      motivo: "despues_de_hoy",
    });
    // 366 días justos: 25 dic 2025 → 25 dic 2026 es 366; con hoy 23 dic, usamos
    // un «hoy» propio para probar el tope sin depender del calendario real.
    const h = "2026-12-31";
    const a = { from: "2026-01-01", to: "2026-12-31" }; // 365 días
    expect(elegirDia(a, "to", "2026-12-31", { hoy: h }).ok).toBe(true);
    const b = { from: "2025-12-30", to: "2026-12-30" };
    const excede = elegirDia(b, "to", "2026-12-31", { hoy: h });
    expect(excede.ok).toBe(false);
    if (!excede.ok) expect(excede.motivo).toBe("rango_muy_largo");
    expect(MAX_DIAS_RANGO).toBe(366);
    expect(diasDelRango({ from: "2025-12-31", to: "2026-12-31" })).toBe(366);
    expect(diaElegible({ from: "2025-12-30", to: "2026-12-30" }, "to", "2026-12-31", { hoy: h })).toBe(false);
    expect(diaElegible({ from: "2025-12-31", to: "2026-12-31" }, "to", "2026-12-31", { hoy: h })).toBe(true);
  });

  it("ordena extremos y marca inicio, fin y días intermedios", () => {
    expect(ordenarRango("2026-12-01", "2026-11-10")).toEqual({
      from: "2026-11-10",
      to: "2026-12-01",
    });
    const r = { from: "2026-11-24", to: "2026-12-23" };
    expect(posicionEnRango(r, "2026-11-24")).toBe("from");
    expect(posicionEnRango(r, "2026-12-23")).toBe("to");
    expect(posicionEnRango(r, "2026-12-01")).toBe("medio");
    expect(posicionEnRango(r, "2026-11-23")).toBeNull();
  });

  it("el foco del teclado salta días no elegibles y no pasa de hoy", () => {
    expect(moverFoco("2026-12-23", 1, inicial, "to", { hoy })).toBeNull();
    expect(moverFoco("2026-12-22", 1, inicial, "to", { hoy })).toBe("2026-12-23");
    // Al editar «Desde» con fin 23 dic, no puede ir más allá de 366 días atrás.
    const r = { from: "2026-11-24", to: "2026-12-23" };
    expect(moverFoco("2025-12-23", -1, r, "from", { hoy })).toBeNull();
    expect(moverFoco("2025-12-24", -1, r, "from", { hoy })).toBe("2025-12-23");
  });
});

describe("resultados · ajustes de UX", () => {
  it("resume «Hoy» plegada con avisos y urgentes", () => {
    expect(resumenHoy({ closingWindows: [1, 2], silentCount: 7, failedMessages: [1] })).toBe("3 avisos · 1 urgente");
    expect(resumenHoy({ closingWindows: [], silentCount: 2, failedMessages: [] })).toBe("1 aviso");
    expect(resumenHoy({ closingWindows: [], silentCount: 0, failedMessages: [] })).toBe("Sin alertas urgentes");
  });

  it("el ranking cuadra con Vendido en cualquier orden y tamaño", () => {
    const ranking = Array.from({ length: 12 }, (_, i) => ({ key: `p${i}`, label: `P${i}`, totalMinor: 100 + i, unidades: 20 - i }));
    for (const orden of ["importe", "unidades"] as const) {
      for (const n of [5, 10]) {
        const filas = topProductos(ranking, 900, n, orden);
        expect(filas).toHaveLength(n + 1);
        expect(filas.reduce((s, f) => s + f.totalMinor, 0)).toBe(900);
      }
    }
    expect(topProductos(ranking, 900, 5, "importe")[0]!.key).toBe("p11");
    expect(topProductos(ranking, 900, 5, "unidades")[0]!.key).toBe("p0");
    expect(topProductos(ranking.slice(0, 1), 100, 5, "importe")).toHaveLength(1);
  });
});
