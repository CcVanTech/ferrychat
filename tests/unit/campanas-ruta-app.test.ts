import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Spec 100 — `/campaigns` es la misma simulación dentro de AppShell: exige
 * sesión, respeta el candado de mocks fuera de producción y nunca llama a la
 * API. El prototipo público `/demo/campanas` sigue cubierto en
 * `campanas-simulacion.test.ts`.
 */

const getSessionOrNull = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth/session", () => ({ getSessionOrNull }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
  },
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("@/components/app-layout-server", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => children,
}));

import CampaignsPage from "@/app/campaigns/page";
import CampaignsLayout from "@/app/campaigns/layout";

const sesion = { userId: "usr_1", organizationId: "org_1", role: "owner" };

beforeEach(() => {
  getSessionOrNull.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("/campaigns autenticada y bajo candado de simulación", () => {
  it.each([
    ["false", "development"],
    ["true", "production"],
    ["", "development"],
  ])("sin mocks o en producción (WA_MOCK_ENABLED=%s, NODE_ENV=%s) responde 404", async (mock, entorno) => {
    vi.stubEnv("WA_MOCK_ENABLED", mock);
    vi.stubEnv("NODE_ENV", entorno);
    getSessionOrNull.mockResolvedValue(sesion);
    await expect(CampaignsPage()).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
    expect(getSessionOrNull).not.toHaveBeenCalled();
  });

  it("con mocks fuera de producción y sin sesión manda al login", async () => {
    vi.stubEnv("WA_MOCK_ENABLED", "true");
    vi.stubEnv("NODE_ENV", "development");
    getSessionOrNull.mockResolvedValue(null);
    await expect(CampaignsPage()).rejects.toThrow("redirect:/login");
  });

  it("con mocks fuera de producción y sesión monta el prototipo dentro del shell", async () => {
    vi.stubEnv("WA_MOCK_ENABLED", "true");
    vi.stubEnv("NODE_ENV", "development");
    getSessionOrNull.mockResolvedValue(sesion);
    const page = (await CampaignsPage()) as { props: { enShell?: boolean } };
    expect(page.props.enShell).toBe(true);
  });
});


describe("/campaigns: el candado del segmento va antes que el AppShell", () => {
  it("sin mocks o en producción el layout responde 404 antes de autenticar", () => {
    for (const [mock, entorno] of [["false", "development"], ["true", "production"]] as const) {
      vi.stubEnv("WA_MOCK_ENABLED", mock);
      vi.stubEnv("NODE_ENV", entorno);
      expect(() => CampaignsLayout({ children: null })).toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
    }
  });

  it("con mocks fuera de producción el layout envuelve en el AppShell común", () => {
    vi.stubEnv("WA_MOCK_ENABLED", "true");
    vi.stubEnv("NODE_ENV", "development");
    const el = CampaignsLayout({ children: "contenido" }) as { props: { children: string } };
    expect(el.props.children).toBe("contenido");
  });
});
