import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ENVIOS_TABLA_POR_PAGINA, ENVIOS_TARJETAS_POR_PAGINA, PEDIDOS_POR_PAGINA, REFERENCIA_TTL_MS,
  crearReferencia, huellaDeConsulta, leerReferencia,
} from "@/lib/pedidos-paginacion";
import { textoPiePaginacion } from "@/components/lista/pie-paginacion";

const fuente = (ruta: string) => readFileSync(ruta, "utf8");

describe("102 — referencia estable de consulta", () => {
  const corte = "2026-12-23T05:30:00.123456Z";
  const consulta = huellaDeConsulta([["pantalla", "pedidos"], ["estado", "confirmado"], ["limit", 25]]);

  it("la huella es determinista y distingue filtros u orden", () => {
    expect(huellaDeConsulta([["pantalla", "pedidos"], ["estado", "confirmado"], ["limit", 25]])).toBe(consulta);
    expect(huellaDeConsulta([["pantalla", "pedidos"], ["estado", "borrador"], ["limit", 25]])).not.toBe(consulta);
    expect(huellaDeConsulta([["pantalla", "pedidos"], ["limit", 25], ["estado", "confirmado"]])).not.toBe(consulta);
  });

  it("crea y lee la referencia vigente conservando el corte con microsegundos", () => {
    const ahora = new Date("2026-12-23T05:30:00Z");
    const ref = crearReferencia({ consulta, corte, ahora });
    expect(leerReferencia(ref, { consulta, ahora: new Date(ahora.getTime() + 60_000) })).toEqual({ ok: true, corte });
  });

  it("rechaza otra consulta, un token roto o una fecha de corte inválida", () => {
    const ahora = new Date("2026-12-23T05:30:00Z");
    const ref = crearReferencia({ consulta, corte, ahora });
    expect(leerReferencia(ref, { consulta: huellaDeConsulta([["pantalla", "pedidos"]]) })).toEqual({ ok: false, motivo: "invalida" });
    expect(leerReferencia("no-es-base64-json", { consulta })).toEqual({ ok: false, motivo: "invalida" });
    const mala = Buffer.from(JSON.stringify({ v: 1, c: consulta, t: "2026-02-30T05:30:00.000000Z", e: Date.now() + 1000 })).toString("base64url");
    expect(leerReferencia(mala, { consulta })).toEqual({ ok: false, motivo: "invalida" });
    expect(leerReferencia(Buffer.from(JSON.stringify({ v: 2, c: consulta, t: corte, e: Date.now() + 1000 })).toString("base64url"), { consulta }))
      .toEqual({ ok: false, motivo: "invalida" });
  });

  it("informa la referencia vencida pasado el tiempo de vida", () => {
    const ahora = new Date("2026-12-23T05:30:00Z");
    const ref = crearReferencia({ consulta, corte, ahora });
    expect(leerReferencia(ref, { consulta, ahora: new Date(ahora.getTime() + REFERENCIA_TTL_MS) })).toEqual({ ok: true, corte });
    expect(leerReferencia(ref, { consulta, ahora: new Date(ahora.getTime() + REFERENCIA_TTL_MS + 1) }))
      .toEqual({ ok: false, motivo: "expirada" });
  });
});

describe("102 — pie compartido", () => {
  const pedidos = { singular: "pedido", plural: "pedidos" };

  it("sin rango conserva el texto histórico de Movimientos", () => {
    expect(textoPiePaginacion({ total: 47, pagina: 2, paginas: 3, sustantivo: { singular: "movimiento", plural: "movimientos" } }))
      .toBe("47 movimientos · Página 2 de 3");
  });

  it("con rango y total general muestra «Mostrando 1–25 de 37 · 142 en total · Página X de Y»", () => {
    expect(textoPiePaginacion({ total: 37, pagina: 1, paginas: 2, sustantivo: pedidos, mostrando: { desde: 1, hasta: 25 }, totalGeneral: 142 }))
      .toBe("Mostrando 1–25 de 37 · 142 en total · Página 1 de 2");
  });

  it("última página incompleta y cero resultados", () => {
    expect(textoPiePaginacion({ total: 37, pagina: 2, paginas: 2, sustantivo: pedidos, mostrando: { desde: 26, hasta: 37 }, totalGeneral: 142 }))
      .toBe("Mostrando 26–37 de 37 · 142 en total · Página 2 de 2");
    expect(textoPiePaginacion({ total: 0, pagina: 1, paginas: 1, sustantivo: pedidos, mostrando: { desde: 0, hasta: 0 }, totalGeneral: 142 }))
      .toBe("Mostrando 0 de 0 · 142 en total · Página 1 de 1");
  });
});

describe("102 — tamaños y puntos de integración", () => {
  it("tabla 25, tarjetas 24; Pedidos usa 25 y Envíos alterna 24/25", () => {
    expect(PEDIDOS_POR_PAGINA).toBe(25);
    expect(ENVIOS_TARJETAS_POR_PAGINA).toBe(24);
    expect(ENVIOS_TABLA_POR_PAGINA).toBe(25);
  });

  it("rutas validan la consulta paginada sin perder el contrato histórico", () => {
    const orders = fuente("src/app/api/orders/route.ts");
    expect(orders).toContain("pagina: z.coerce.number().int().min(1).max(1_000_000).optional()");
    expect(orders).toContain("limit: z.coerce.number().int().min(1).max(500).default(200)");
    expect(orders).toContain("nextCursor");
    expect(orders).toContain("listarPedidosPagina");
    const envios = fuente("src/app/api/orders/shipments/route.ts");
    expect(envios).toContain("listarEnviosPagina");
    expect(envios).toContain("contarEnviosBase");
    expect(envios).toContain("consultaSchema");
  });

  it("las pantallas usan la consulta en servidor y el pie compartido; Envíos conserva grupos y lote", () => {
    const pedidos = fuente("src/components/orders/orders-client.tsx");
    expect(pedidos).toContain("useListaPaginada<Order>");
    expect(pedidos).toContain("servidor={{");
    expect(pedidos).toContain("totalGeneral");
    const envios = fuente("src/components/orders/envios-tab.tsx");
    expect(envios).toContain("useListaPaginada<Envio>");
    expect(envios).toContain("<PiePaginacion");
    expect(envios).toContain("agruparPorDia(visibles)");
    expect(envios).toContain("<BarraDeLote");
    expect(envios).toContain("etiquetaNav=\"Paginación de envíos\"");
  });
});
