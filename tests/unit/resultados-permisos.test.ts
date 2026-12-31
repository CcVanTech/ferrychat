import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/analytics/sales/route";
import { requireSession } from "@/lib/auth/session";
import { salesBlock } from "@/server/analytics/sales";
import { resolvePeriod } from "@/server/analytics/period";

const rango = { from: "2026-12-01", to: "2026-12-01", timezone: "America/Mexico_City" };

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class extends Error {},
}));
vi.mock("@/server/branding", () => ({ getBranding: async () => ({ currency: "MXN" }) }));
vi.mock("@/server/analytics/period", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/server/analytics/period")>();
  return { ...real, periodFromRequest: () => real.resolvePeriod(rango) };
});
vi.mock("@/server/analytics/sales", () => ({ salesBlock: vi.fn(async () => ({})) }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("143 — permisos internos de Resultados", () => {
  it.each([
    { bandera: "on", permitidos: [], pedidos: false, bandeja: false },
    { bandera: "off", permitidos: ["pedidos.ver", "conversaciones.ver"], pedidos: false, bandeja: true },
    { bandera: "on", permitidos: ["pedidos.ver"], pedidos: true, bandeja: false },
    { bandera: "on", permitidos: ["conversaciones.ver"], pedidos: false, bandeja: true },
  ])("PEDIDOS=$bandera y permisos $permitidos", async ({ bandera, permitidos, pedidos, bandeja }) => {
    vi.stubEnv("PEDIDOS", bandera);
    vi.mocked(requireSession).mockResolvedValue({
      organizationId: "org_prueba", role: "custom",
      efectivos: { permitidos: ["resultados.ver", ...permitidos] },
    } as never);
    const resultado = await GET(new Request("http://localhost/api/analytics/sales?from=2026-12-01&to=2026-12-01"));
    expect(resultado.status).toBe(200);
    expect(salesBlock).toHaveBeenCalledTimes(1);
    expect(salesBlock).toHaveBeenCalledWith("org_prueba", resolvePeriod(rango), "MXN", { pedidos, bandeja });
  });
});
