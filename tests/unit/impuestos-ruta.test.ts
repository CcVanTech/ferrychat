import { afterEach, describe, expect, it, vi } from "vitest";

const sesion = vi.hoisted(() => ({ userId: "u", organizationId: "org_sesion", role: "member" }));
vi.mock("@/lib/auth/session", () => ({ requireSession: async () => sesion, UnauthorizedError: Error }));
vi.mock("@/server/orders/fiscal", () => ({
  leerConfiguracionFiscal: vi.fn(async () => null),
  guardarConfiguracionFiscal: vi.fn(),
}));

import { GET, PUT } from "@/app/api/inventory/[id]/impuestos/route";
import { guardarConfiguracionFiscal, leerConfiguracionFiscal } from "@/server/orders/fiscal";

const contexto = { params: Promise.resolve({ id: "it_ajeno" }) };
const url = "http://127.0.0.1/api/inventory/it_ajeno/impuestos";

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("frontera de impuestos por artículo", () => {
  it("con la bandera apagada las dos operaciones devuelven 404 sin leer ni mutar", async () => {
    vi.stubEnv("PEDIDOS", "off");
    expect((await GET(new Request(url), contexto)).status).toBe(404);
    expect((await PUT(new Request(url, { method: "PUT" }), contexto)).status).toBe(404);
    expect(leerConfiguracionFiscal).not.toHaveBeenCalled();
    expect(guardarConfiguracionFiscal).not.toHaveBeenCalled();
  });

  it("usa la organización de sesión y no admite escrituras de miembros", async () => {
    vi.stubEnv("PEDIDOS", "on");
    expect((await GET(new Request(url), contexto)).status).toBe(404);
    expect(leerConfiguracionFiscal).toHaveBeenCalledWith("org_sesion", "it_ajeno");
    expect((await PUT(new Request(url, { method: "PUT" }), contexto)).status).toBe(403);
    expect(guardarConfiguracionFiscal).not.toHaveBeenCalled();
  });
});
