import { afterEach, describe, expect, it, vi } from "vitest";
import { pedidosDisabledResponse, pedidosEnabled } from "@/server/orders/flag";

describe("bandera PEDIDOS", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("está apagada sin configuración o con un valor desconocido", () => {
    vi.stubEnv("PEDIDOS", "");
    expect(pedidosEnabled()).toBe(false);
    vi.stubEnv("PEDIDOS", "enabled");
    expect(pedidosEnabled()).toBe(false);
  });

  it("solo aparece con un valor afirmativo y responde 404 al apagarse", () => {
    vi.stubEnv("PEDIDOS", " on ");
    expect(pedidosEnabled()).toBe(true);
    vi.stubEnv("PEDIDOS", "off");
    expect(pedidosEnabled()).toBe(false);
    expect(pedidosDisabledResponse().status).toBe(404);
  });
});
