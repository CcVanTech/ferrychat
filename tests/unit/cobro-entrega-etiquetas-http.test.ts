import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/orders/labels/route";
import { requireSession, UnauthorizedError } from "@/lib/auth/session";
import { datosParaEtiquetas } from "@/server/orders/etiquetas";

vi.mock("@/lib/auth/session", () => ({ requireSession: vi.fn(), UnauthorizedError: class extends Error {} }));
vi.mock("@/server/orders/etiquetas", () => ({ datosParaEtiquetas: vi.fn() }));
const sesion = vi.mocked(requireSession);
const cargar = vi.mocked(datosParaEtiquetas);
const etiquetas = (consulta: string) => GET(new Request(`http://localhost/api/orders/labels?${consulta}`));

describe("C08 · la ruta de etiquetas solo admite el formato logístico de 092", () => {
  beforeEach(() => {
    vi.stubEnv("PEDIDOS", "on");
    sesion.mockReset().mockResolvedValue({ organizationId: "org_propia", userId: "usuario", role: "member" });
    cargar.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("no cachea etiquetas con datos personales y toma el tenant de la sesión", async () => {
    const resultado = {
      etiquetas: [], noEncontrados: ["ord_ajeno"],
      remitente: { nombre: "Negocio", direccion: "", telefono: "" },
      impresion: { labelFormat: "hoja", labelSize: "a4", labelsPerSheet: 8 },
    } as const;
    cargar.mockResolvedValue({
      ...resultado, etiquetas: [], noEncontrados: ["ord_ajeno"],
    });
    const res = await etiquetas("ids=ord_ajeno");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual(resultado);
    expect(cargar).toHaveBeenCalledWith("org_propia", ["ord_ajeno"], undefined);
  });

  it.each(["imprimirSaldo=true", "modalidad=contraentrega", "organizationId=org_ajena"])(
    "rechaza una petición que intenta imponer %s", async (parametro) => {
      expect((await etiquetas(`ids=ord_123&${parametro}`)).status).toBe(422);
      expect(cargar).not.toHaveBeenCalled();
    },
  );

  it("no busca datos si la persona no tiene sesión o PEDIDOS está apagado", async () => {
    sesion.mockRejectedValueOnce(new UnauthorizedError());
    expect((await etiquetas("ids=ord_123")).status).toBe(401);
    vi.stubEnv("PEDIDOS", "off");
    expect((await etiquetas("ids=ord_123")).status).toBe(404);
    expect(cargar).not.toHaveBeenCalled();
  });
});
