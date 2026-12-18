import { afterEach, describe, expect, it, vi } from "vitest";
import { correrRecarga, TOPE_RECARGA_INVENTARIO_MS } from "@/lib/recarga-inventario";

function espiaEstado() {
  const eventos: string[] = [];
  return { eventos, estado: { empezar: () => eventos.push("empezar"), terminar: (r: string) => eventos.push(`terminar:${r}`) } };
}

afterEach(() => { vi.useRealTimers(); });

describe("correrRecarga: el botón siempre se libera", () => {
  it("éxito: empieza, termina ok", async () => {
    const { eventos, estado } = espiaEstado();
    expect(await correrRecarga(async () => {}, estado)).toBe("ok");
    expect(eventos).toEqual(["empezar", "terminar:ok"]);
  });

  it("la recarga rechaza (catálogo no llegó): termina con error", async () => {
    const { eventos, estado } = espiaEstado();
    expect(await correrRecarga(async () => { throw new Error("catalogo"); }, estado)).toBe("error");
    expect(eventos).toEqual(["empezar", "terminar:error"]);
  });

  it("la función lanza de forma síncrona: termina con error", async () => {
    const { eventos, estado } = espiaEstado();
    const sincrona = (() => { throw new Error("boom"); }) as unknown as () => Promise<void>;
    expect(await correrRecarga(sincrona, estado)).toBe("error");
    expect(eventos).toEqual(["empezar", "terminar:error"]);
  });

  it("la promesa nunca se resuelve: el tope la libera con error", async () => {
    vi.useFakeTimers();
    const { eventos, estado } = espiaEstado();
    const corrida = correrRecarga(() => new Promise<void>(() => {}), estado);
    await vi.advanceTimersByTimeAsync(TOPE_RECARGA_INVENTARIO_MS + 1);
    expect(await corrida).toBe("error");
    expect(eventos).toEqual(["empezar", "terminar:error"]);
  });

  it("una recarga rápida cancela el reloj del tope (no deja temporizadores)", async () => {
    vi.useFakeTimers();
    const { estado } = espiaEstado();
    await correrRecarga(async () => {}, estado);
    expect(vi.getTimerCount()).toBe(0);
  });
});
