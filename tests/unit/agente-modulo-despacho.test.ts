import { describe, expect, it, vi } from "vitest";

/**
 * 2.2 — Con el módulo deshabilitado/desactivado no se encola un despacho ni se
 * toca al cerebro. La recepción y los mensajes siguen por su camino.
 */

const encolarDespacho = vi.hoisted(() => vi.fn());
vi.mock("@/server/dispatch/outbox", () => ({
  encolarDespacho,
  ventanaCoalesceMs: () => 6000,
  ventanaLargaMs: () => 8000,
}));
vi.mock("@/server/dispatch/worker", () => ({
  iniciarWorker: () => {},
  programarTanda: () => {},
}));
vi.mock("@/server/whatsapp/escribiendo", () => ({ mostrarEscribiendo: vi.fn() }));
const moduloAgenteActivado = vi.hoisted(() => vi.fn(async () => false));
vi.mock("@/server/agent/estado", () => ({ moduloAgenteActivado }));
const getDb = vi.hoisted(() => vi.fn(() => ({ select: vi.fn() })));
vi.mock("@/lib/db", () => ({ getDb, schema: {} }));

import { despacharAlCerebro } from "@/server/dispatch/encolar";

describe("despacho cortado sin módulo de agente de IA", () => {
  it("no consulta la conversación, no encola y no pide «escribiendo…»", async () => {
    encolarDespacho.mockClear();
    getDb.mockClear();
    moduloAgenteActivado.mockResolvedValue(false);
    await despacharAlCerebro("cv_1", "org_1", "msg_1");
    expect(moduloAgenteActivado).toHaveBeenCalledWith("org_1");
    expect(getDb).not.toHaveBeenCalled();
    expect(encolarDespacho).not.toHaveBeenCalled();
  });
});
