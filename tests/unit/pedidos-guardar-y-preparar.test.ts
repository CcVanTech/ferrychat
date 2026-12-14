import { describe, expect, it, vi } from "vitest";
import { copiarTexto, esGuardarYPreparar, guardarLuegoAccion, RUTA_TODOS_LOS_PEDIDOS } from "@/lib/pedidos-ui";

describe("guardar y preparar", () => {
  it("transiciona solo si el guardado salió bien", async () => {
    const luego = vi.fn(async () => {});
    expect(await guardarLuegoAccion(async () => true, luego)).toBe(true);
    expect(luego).toHaveBeenCalledTimes(1);
  });
  it("si el guardado falla no transiciona", async () => {
    const luego = vi.fn(async () => {});
    expect(await guardarLuegoAccion(async () => false, luego)).toBe(false);
    expect(luego).not.toHaveBeenCalled();
  });
  it("el primario cambia solo con cambios pendientes y preparar permitido", () => {
    expect(esGuardarYPreparar("preparando", true, true)).toBe(true);
    expect(esGuardarYPreparar("preparando", false, true)).toBe(false);
    expect(esGuardarYPreparar("preparando", true, false)).toBe(false);
    expect(esGuardarYPreparar("confirmar", true, true)).toBe(false);
    expect(esGuardarYPreparar("entregado", true, true)).toBe(false);
  });
});

describe("copiar folio y enlace a pedidos", () => {
  it("avisa solo si se copió", async () => {
    const escribir = vi.fn(async () => {});
    expect(await copiarTexto("PED-D9QJBA4P", escribir)).toBe(true);
    expect(escribir).toHaveBeenCalledWith("PED-D9QJBA4P");
  });
  it("falla sin éxito si el portapapeles rechaza o no existe", async () => {
    expect(await copiarTexto("x", async () => { throw new Error("denegado"); })).toBe(false);
    expect(await copiarTexto("x", undefined)).toBe(false);
  });
  it("«Ver todos» apunta a la página real de pedidos", () => {
    expect(RUTA_TODOS_LOS_PEDIDOS).toBe("/orders");
  });
});
