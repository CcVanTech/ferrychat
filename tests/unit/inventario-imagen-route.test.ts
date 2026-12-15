import { beforeEach, describe, expect, it, vi } from "vitest";

/** 081 — PUT/DELETE /api/inventory/[id]/image: bandera, tasa, tope de cuerpo y errores tipados. */
const mocks = vi.hoisted(() => ({ session: vi.fn(), guardar: vi.fn(), quitar: vi.fn(), tasa: vi.fn() }));

vi.mock("@/lib/auth/session", async (original) => ({
  ...(await original<typeof import("@/lib/auth/session")>()),
  requireSession: mocks.session,
}));
vi.mock("@/server/orders/imagen", () => ({ guardarImagen: mocks.guardar, quitarImagen: mocks.quitar }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: mocks.tasa }));

import { DELETE, PUT } from "@/app/api/inventory/[id]/image/route";

const ctx = { params: Promise.resolve({ id: "sku_1" }) };
const pedir = (cuerpo: BodyInit | null, headers: Record<string, string> = {}) =>
  PUT(new Request("http://localhost/api/inventory/sku_1/image", { method: "PUT", body: cuerpo, headers }), ctx);

beforeEach(() => {
  vi.clearAllMocks();
  process.env.PEDIDOS = "on";
  mocks.session.mockResolvedValue({ organizationId: "org_a", userId: "u1", role: "member" });
  mocks.tasa.mockReturnValue({ allowed: true, remaining: 10 });
  mocks.guardar.mockResolvedValue({ status: "ok", imageAssetId: "ma_9", imageUrl: "/api/media/ma_9" });
  mocks.quitar.mockResolvedValue({ status: "ok", imageAssetId: null, imageUrl: null });
});

describe("081 — PUT /api/inventory/[id]/image", () => {
  it("un miembro sube la foto y recibe la URL nueva", async () => {
    const res = await pedir(new Uint8Array([1, 2, 3]));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ item: { id: "sku_1", imageAssetId: "ma_9", imageUrl: "/api/media/ma_9" } });
    expect(mocks.guardar).toHaveBeenCalledWith(expect.objectContaining({ organizationId: "org_a", itemId: "sku_1" }));
  });

  it("404 sin cuerpo con PEDIDOS apagado", async () => {
    process.env.PEDIDOS = "";
    expect((await pedir(new Uint8Array([1]))).status).toBe(404);
    expect((await DELETE(new Request("http://localhost/x", { method: "DELETE" }), ctx)).status).toBe(404);
    expect(mocks.guardar).not.toHaveBeenCalled();
  });

  it("413 por Content-Length sin leer el cuerpo", async () => {
    const res = await pedir(new Uint8Array([1]), { "content-length": "5000000" });
    expect(res.status).toBe(413);
    expect(mocks.guardar).not.toHaveBeenCalled();
  });

  it("413 al pasar el tope leyendo el flujo (sin Content-Length confiable)", async () => {
    const trozo = new Uint8Array(400_000);
    let enviados = 0;
    const flujo = new ReadableStream<Uint8Array>({
      pull(c) {
        if (enviados++ >= 10) return c.close();
        c.enqueue(trozo);
      },
    });
    const res = await PUT(
      new Request("http://localhost/x", { method: "PUT", body: flujo, duplex: "half" } as RequestInit),
      ctx
    );
    expect(res.status).toBe(413);
    // Dejó de leer en cuanto pasó el tope: no bufferizó los 4 MB completos.
    expect(enviados).toBeLessThan(10);
    expect(mocks.guardar).not.toHaveBeenCalled();
  });

  it("tipo no soportado y dimensiones son 422 con su código; archivo dañado también", async () => {
    for (const codigo of ["imagen_no_soportada", "imagen_dimensiones", "imagen_corrupta", "imagen_vacia"]) {
      mocks.guardar.mockResolvedValueOnce({ status: "error", codigo });
      const res = await pedir(new Uint8Array([1]));
      expect(res.status).toBe(422);
      expect((await res.json()).error.code).toBe(codigo);
    }
    mocks.guardar.mockResolvedValueOnce({ status: "error", codigo: "imagen_demasiado_grande" });
    expect((await pedir(new Uint8Array([1]))).status).toBe(413);
  });

  it("404 si el artículo no es de la organización", async () => {
    mocks.guardar.mockResolvedValueOnce({ status: "not_found" });
    expect((await pedir(new Uint8Array([1]))).status).toBe(404);
    mocks.quitar.mockResolvedValueOnce({ status: "not_found" });
    expect((await DELETE(new Request("http://localhost/x", { method: "DELETE" }), ctx)).status).toBe(404);
  });

  it("429 por límite de tasa, por organización", async () => {
    mocks.tasa.mockReturnValueOnce({ allowed: false, remaining: 0 });
    expect((await pedir(new Uint8Array([1]))).status).toBe(429);
    expect(mocks.tasa).toHaveBeenCalledWith("inv-img:org_a", { windowMs: 60_000, max: 30 });
    expect(mocks.guardar).not.toHaveBeenCalled();
  });

  it("DELETE quita la foto", async () => {
    const res = await DELETE(new Request("http://localhost/x", { method: "DELETE" }), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ item: { id: "sku_1", imageAssetId: null, imageUrl: null } });
  });
});
