import { describe, expect, it } from "vitest";
import {
  HEAP_APP_MB,
  RSS_APP_MB,
  TOPE_APP_MS,
  TOPE_GUION_MS,
  bloqueoActivo,
  describirBloqueo,
  evaluarMemoria,
  formatearPico,
  numeroPositivo,
  parsearPs,
  rutaBloqueo,
  sumarArbolRss,
  superaTopeMemoria,
} from "../../scripts/lib/e2e-recursos.mjs";
import { analizarArgumentos } from "../../scripts/lib/e2e-run.mjs";

describe("recursos E2E (scripts/lib/e2e-recursos.mjs)", () => {
  it("el bloqueo está activo solo si el PID sigue vivo (y se describe con quién y dónde)", () => {
    expect(bloqueoActivo(null, () => true)).toBe(false);
    expect(bloqueoActivo({ pid: 0 }, () => true)).toBe(false);
    expect(bloqueoActivo({ pid: 1234, inicio: 1000, raiz: "/w/a", guiones: ["pedidos"] }, () => false)).toBe(false);
    expect(bloqueoActivo({ pid: 1234, inicio: 1000, raiz: "/w/a" }, () => true)).toBe(true);
    expect(bloqueoActivo({ pid: process.pid }, () => false)).toBe(true);
    const texto = describirBloqueo({ pid: 1234, inicio: 1000, raiz: "/w/a" });
    expect(texto).toContain("pid 1234");
    expect(texto).toContain("/w/a");
    expect(texto).toContain("1970-01-01T00:00:01.000Z");
    expect(rutaBloqueo("/tmp/x")).toBe("/tmp/x/ferrychat-e2e.lock");
  });

  it("los topes se leen de enteros positivos y si no, el defecto", () => {
    expect(numeroPositivo("120000", TOPE_GUION_MS)).toBe(120000);
    expect(numeroPositivo(undefined, TOPE_GUION_MS)).toBe(TOPE_GUION_MS);
    expect(numeroPositivo("0", TOPE_GUION_MS)).toBe(TOPE_GUION_MS);
    expect(numeroPositivo("-5", TOPE_APP_MS)).toBe(TOPE_APP_MS);
    expect(numeroPositivo("abc", RSS_APP_MB)).toBe(RSS_APP_MB);
    expect(numeroPositivo("x", HEAP_APP_MB)).toBe(HEAP_APP_MB);
    expect(TOPE_GUION_MS).toBe(5 * 60_000);
    expect(TOPE_APP_MS).toBe(90_000);
    expect(RSS_APP_MB).toBe(3 * 1024);
  });

  it("suma el RSS del árbol de procesos (no el de procesos ajenos)", () => {
    const procesos = parsearPs(
      [
        " 100 1 10000",
        " 200 100 50000",
        " 300 200 25000",
        " 400 100 5000",
        " 500 999 99999",
        " basura",
      ].join("\n")
    );
    expect(procesos).toHaveLength(5);
    expect(sumarArbolRss(procesos, 100)).toBe(90000);
    expect(sumarArbolRss(procesos, 200)).toBe(75000);
    expect(sumarArbolRss(procesos, 999)).toBe(99999);
    expect(superaTopeMemoria(3100, 3072)).toBe(true);
    expect(superaTopeMemoria(3000, 3072)).toBe(false);
    expect(superaTopeMemoria(5000, 0)).toBe(false);
    expect(formatearPico(2048)).toBe("2.0 GB");
    expect(formatearPico(512)).toBe("512 MB");
    expect(formatearPico(0)).toBe("0 MB");
  });

  it("baja a un trabajador si falta memoria libre o la carga supera los núcleos", () => {
    const sano = evaluarMemoria({ paralelo: 3, memoriaLibreMB: 8192, carga1m: 2, nucleos: 10 });
    expect(sano).toEqual({ paralelo: 3, bajado: false, motivos: [] });
    const pocaMemoria = evaluarMemoria({ paralelo: 3, memoriaLibreMB: 1024, carga1m: 2, nucleos: 10 });
    expect(pocaMemoria.paralelo).toBe(1);
    expect(pocaMemoria.bajado).toBe(true);
    expect(pocaMemoria.motivos.join(" ")).toContain("memoria libre");
    const cargado = evaluarMemoria({ paralelo: 2, memoriaLibreMB: 8192, carga1m: 74, nucleos: 10 });
    expect(cargado.paralelo).toBe(1);
    expect(cargado.motivos.join(" ")).toContain("carga");
    // Con paralelo 1 no anuncia bajada aunque falten recursos.
    const uno = evaluarMemoria({ paralelo: 1, memoriaLibreMB: 512, carga1m: 90, nucleos: 10 });
    expect(uno.paralelo).toBe(1);
    expect(uno.bajado).toBe(false);
  });

  it("--sin-espera se analiza como opción", () => {
    const r = analizarArgumentos(["pedidos", "--sin-espera"], { disponibles: ["pedidos"] });
    expect(r.errores).toEqual([]);
    expect(r.sinEspera).toBe(true);
    expect(r.nombres).toEqual(["pedidos"]);
    expect(analizarArgumentos(["pedidos"], { disponibles: ["pedidos"] }).sinEspera).toBe(false);
  });
});
