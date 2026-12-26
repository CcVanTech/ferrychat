import { afterEach, describe, expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";
import type { Permiso } from "@/lib/permisos/catalogo";
import type { Efectivos } from "@/server/permisos/efectivos";

const m = vi.hoisted(() => ({
  sesion: null as SessionContext | null,
  ajuste: vi.fn(async () => ({ stock: 8 })),
}));
vi.mock("@/lib/auth/session", () => {
  class UnauthorizedError extends Error {}
  return {
    UnauthorizedError,
    requireSession: async () => { if (!m.sesion) throw new UnauthorizedError(); return m.sesion; },
    sesionDeCabeceras: async () => m.sesion,
  };
});
vi.mock("@/server/orders/service", () => ({ adjustInventory: m.ajuste }));
vi.mock("@/server/agent/estado", () => ({
  moduloAgenteActivado: async () => false,
  politicaModuloAgente: async () => ({ activo: false, estado: "deshabilitado" }),
}));

import { POST as ajustar } from "@/app/api/inventory/[id]/adjust/route";
import { GET as eventos } from "@/app/api/events/route";
import { publish } from "@/server/events/bus";

function sesion(...permitidos: Permiso[]) {
  return {
    organizationId: "org_a", userId: "usr_a", role: "member",
    efectivos: { perfil: "personalizado", rolBase: "member", permitidos } as Efectivos,
  };
}
const pedirAjuste = () => ajustar(
  new Request("https://crm.test/api/inventory/i_demo/adjust", {
    method: "POST", body: JSON.stringify({ delta: 1, reason: "Dato sintético", idempotencyKey: "demo-00001" }),
  }),
  { params: Promise.resolve({ id: "i_demo" }) },
);

afterEach(() => {
  vi.unstubAllEnvs();
  m.ajuste.mockClear();
});

describe("098 — guardas reales antes de efectos", () => {
  it("401 sin sesión; 404 con flag apagada; 403 sin ajuste; revocación en la siguiente petición", async () => {
    m.sesion = null;
    expect((await pedirAjuste()).status).toBe(401);
    vi.stubEnv("PEDIDOS", "off");
    m.sesion = sesion();
    expect((await pedirAjuste()).status).toBe(404);
    vi.stubEnv("PEDIDOS", "on");
    m.sesion = sesion("inventario.ver");
    expect((await pedirAjuste()).status).toBe(403);
    expect(m.ajuste).not.toHaveBeenCalled();
    m.sesion = sesion("inventario.existencias");
    expect((await pedirAjuste()).status).toBe(200);
    m.sesion = sesion("inventario.ver");
    expect((await pedirAjuste()).status).toBe(403);
    expect(m.ajuste).toHaveBeenCalledTimes(1);
  });

  it("mantiene la operación previa sin activación de perfiles", async () => {
    vi.stubEnv("PEDIDOS", "on");
    m.sesion = { ...sesion(), efectivos: null };
    expect((await pedirAjuste()).status).toBe(200);
  });

  it("SSE filtra por familia, niega a Bodega y no emite el evento posterior a una revocación", async () => {
    vi.stubEnv("AGENDA", "on");
    const req = () => new Request("https://crm.test/api/events");
    m.sesion = sesion("inventario.ver", "envios.operar");
    expect((await eventos(req())).status).toBe(403);
    m.sesion = sesion("ventas.operar");
    const abierto = await eventos(req());
    const lector = abierto.body!.getReader();
    try {
      expect(abierto.status).toBe(200);
      const texto = new TextDecoder();
      expect(texto.decode((await lector.read()).value)).toContain("conectado");
      publish("org_a", { type: "message.new", data: { conversationId: "cv_demo", message: "NO_EMITIR" } });
      publish("org_a", { type: "booking.updated", data: { bookingId: "ci_demo" } });
      expect(texto.decode((await lector.read()).value)).toContain("ci_demo");
      m.sesion = sesion();
      publish("org_a", { type: "booking.updated", data: { bookingId: "ci_revocada" } });
      expect(await lector.read()).toEqual({ done: true, value: undefined });
    } finally {
      await lector.cancel();
    }
  });
});
