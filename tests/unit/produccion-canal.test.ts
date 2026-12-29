import { describe, expect, it, vi } from "vitest";
import { mediaResponseHeaders } from "@/server/whatsapp/media-headers";
import { resumenDeError } from "@/server/webhooks/eventos";

const marcarProcesado = vi.hoisted(() => vi.fn());
const reintentarOAgotar = vi.hoisted(() => vi.fn(async () => new Date()));
const procesarFuente = vi.hoisted(() => vi.fn());
const fila = vi.hoisted(() => ({ id: "evt_1", attempts: 1, fuente: "whatsapp", payload: {} }));
vi.mock("@/server/webhooks/eventos", async (original) => ({
  ...(await original<typeof import("@/server/webhooks/eventos")>()),
  tomarEvento: async () => ({ ...fila }),
  marcarProcesado,
  reintentarOAgotar,
}));
vi.mock("@/server/webhooks/procesar", () => ({ procesarFuente }));

describe("primera salida a producción", () => {
  it("el error guardado no lleva mensaje ni parámetros SQL", () => {
    const err = Object.assign(new Error("Failed query: insert … params: +57 300 111 2233, hola"), {
      name: "DrizzleQueryError",
      cause: { code: "23505", constraint_name: "message_wa_message_id_unique" },
    });
    expect(resumenDeError(err, "evt_1")).toBe(
      "error=DrizzleQueryError codigo=23505 restriccion=message_wa_message_id_unique ref=evt_1"
    );
  });

  it("los adjuntos se revalidan en cada uso", () => {
    expect(mediaResponseHeaders({ mimeType: "image/png", fileName: null }, 1)["cache-control"]).toBe("private, no-cache");
  });

  it("un cuerpo que se pasa del tope se corta sin leerlo entero", async () => {
    const { leerConTope } = await import("@/lib/leer-con-tope");
    let pedidos = 0;
    const cuerpo = new ReadableStream<Uint8Array>({
      pull(c) {
        pedidos++;
        c.enqueue(new Uint8Array(1024));
      },
    });
    expect(await leerConTope(new Response(cuerpo), 4096)).toBeNull();
    expect(pedidos).toBeLessThan(10);
  });

  it("un acuse sin mensaje se reintenta dos veces y se cierra sin alarma", async () => {
    const { procesarEvento } = await import("@/server/webhooks/worker");
    const { AcuseSinMensaje } = await import("@/server/inbox/status");
    procesarFuente.mockRejectedValue(new AcuseSinMensaje());
    for (fila.attempts of [1, 2, 3]) await procesarEvento("evt_1");
    expect(reintentarOAgotar).toHaveBeenCalledTimes(2);
    expect(marcarProcesado).toHaveBeenCalledTimes(1);
  });
});

describe("arranque y exportación", () => {
  it("solo se reintenta lo que se arregla esperando", async () => {
    const { esFalloTransitorio } = await import("../../scripts/lib/error-migracion.mjs");
    expect(esFalloTransitorio({ code: "ECONNREFUSED" })).toBe(true);
    expect(esFalloTransitorio({ cause: { code: "57P03" } })).toBe(true);
    expect(esFalloTransitorio({ code: "28P01" })).toBe(false);
    expect(esFalloTransitorio({ cause: { code: "42601" } })).toBe(false);
  });

  it("sin precios, el CSV deja la celda vacía", async () => {
    const { catalogoACsv } = await import("@/lib/inventario-csv");
    const csv = catalogoACsv([
      { sku: "A", name: "Uno", unit: "pieza", stock: 1, minimumStock: 0, active: true, updatedAt: "2030-01-01T00:00:00Z" } as never,
    ]);
    expect(csv).not.toMatch(/NaN|undefined/);
  });
});

describe("el aviso de duda en el hilo en vivo", () => {
  it("sobrevive a una resincronización mientras siga pendiente, y se va con el acuse", async () => {
    const { fusionarMensaje } = await import("@/lib/hilo-por-partes");
    const duda = { id: "m1", status: "pending", error: "No sabemos si llegó" } as never;
    expect(fusionarMensaje(duda, duda).error).toBe("No sabemos si llegó");
    expect(fusionarMensaje(duda, { id: "m1", status: "delivered", error: null } as never).error).toBeNull();
  });
});

describe("la Bandeja mientras cargan los mensajes", () => {
  it("el hueco del hilo ocupa su sitio antes del esqueleto: el compositor no salta", async () => {
    const { readFileSync } = await import("node:fs");
    const fuente = readFileSync("src/components/inbox/inbox-client.tsx", "utf8");
    expect(fuente).toMatch(/<EsqueletoHilo [^>]*\/> : <div aria-hidden className="flex-1" \/>/);
  });
});
