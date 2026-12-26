import { describe, expect, it } from "vitest";
import { descripcionArticuloSchema, formatearPrecioArticulo, precioConIva } from "@/lib/inventario-ficha";
import { aplicarFiltros, chipsActivos, contarFacetas, FILTROS_INICIALES, quitarChip } from "@/lib/inventario-filtros";
import { fechaReposicionCorta, fechaReposicionSchema, reposicionSchema } from "@/lib/inventario-reposicion";
import { cuerpoDeCambios, estadoInicial } from "@/lib/inventario-edicion";

describe("ficha de inventario", () => {
  it("aplica la tasa en puntos base y redondea medio centavo hacia arriba", () => {
    expect(precioConIva(1_000, 1_500)).toBe(1_150n);
    expect(precioConIva(10, 1_500)).toBe(12n);
    expect(precioConIva(3, 1_500)).toBe(3n);
    expect(precioConIva(101, null)).toBe(101n);
    expect(precioConIva(101, 0)).toBe(101n);
    const alto = precioConIva(Number.MAX_SAFE_INTEGER, 10_000);
    expect(alto).toBe(18_014_398_509_481_982n);
    expect(formatearPrecioArticulo(alto, "USD")).toContain("180,143,985,094,819.82");
  });

  it("recorta la descripción, acepta quitarla y rechaza más de 2.000 caracteres", () => {
    expect(descripcionArticuloSchema.parse(" Texto útil \n")).toBe("Texto útil");
    expect(descripcionArticuloSchema.parse("   ")).toBeNull();
    expect(descripcionArticuloSchema.safeParse("x".repeat(2_001)).success).toBe(false);
    const inicial = estadoInicial({ name: "Tubo", sku: "T-1", description: "PVC", priceMinor: 500, taxRateBps: null, minimumStock: 0 });
    expect(cuerpoDeCambios(inicial, { ...inicial, description: "" }, true)).toEqual({ ok: true, cuerpo: { description: null } });
    expect(cuerpoDeCambios(inicial, { ...inicial, description: "x".repeat(2_001) }, true)).toMatchObject({ ok: false, campo: "description" });
  });
});

describe("reposición", () => {
  const fecha = "2028-02-29";
  const llegada = { modo: "llegada", fecha, cantidad: 4, idempotencyKey: "llegada-qa" };

  it.each(["", "2026-02-29", "2028-04-31", "2028-13-01", "0000-01-01", "29/02/2028", "2028-02-29T15:00:00Z"])(
    "rechaza la fecha inválida %s", (invalida) => {
      expect(fechaReposicionSchema.safeParse(invalida).success).toBe(false);
    }
  );

  it("acepta días bisiestos y muestra día/mes sin convertir a otra zona", () => {
    expect(fechaReposicionSchema.parse(fecha)).toBe(fecha);
    expect(fechaReposicionCorta(fecha, { zona: "UTC", hoy: "2026-12-21" })).toBe("29 feb, 2028");
    expect(fechaReposicionCorta(fecha, { zona: "UTC", hoy: "2028-01-01" })).toBe("29 feb");
  });

  it("planificar no acepta cantidad; una llegada exige una cantidad entera positiva y acotada", () => {
    expect(reposicionSchema.safeParse({ modo: "planificar", fecha }).success).toBe(true);
    expect(reposicionSchema.safeParse({ modo: "planificar", fecha, cantidad: 4 }).success).toBe(false);
    expect(reposicionSchema.safeParse(llegada).success).toBe(true);
    for (const cantidad of [undefined, "4", 0, -1, 1.5, 2_000_000_001]) {
      expect(reposicionSchema.safeParse({ ...llegada, cantidad }).success).toBe(false);
    }
  });

  it("separa bajo (incluye el mínimo) de agotado y combina los filtros con la fecha exacta", () => {
    const base = { name: "Tubo", sku: "T-1", minimumStock: 2, active: true, priceMinor: 500, taxRateBps: null, updatedAt: "2026-11-21T12:00:00Z" };
    const agotado = { ...base, stock: 0 };
    const bajo = { ...base, stock: 2, restockDate: fecha };
    const normal = { ...base, stock: 3, restockDate: fecha };
    const filtros = { ...FILTROS_INICIALES, fechaReposicion: fecha, disponibilidad: ["bajo"] as const };
    const ahora = new Date("2026-11-22T00:00:00Z");
    expect(contarFacetas([agotado, bajo, normal], FILTROS_INICIALES, ahora).disponibilidad).toEqual({ normal: 1, bajo: 1, agotado: 1 });
    expect(contarFacetas([agotado, bajo, normal], filtros, ahora).disponibilidad).toEqual({ normal: 1, bajo: 1, agotado: 0 });
    expect(aplicarFiltros([agotado, bajo, normal], filtros, { ahora })).toEqual([bajo]);
    expect(chipsActivos(filtros, String, undefined, undefined, { zona: "UTC", hoy: "2026-12-21" }))
      .toContainEqual({ id: "reposicion", etiqueta: "Reposición: 29 feb, 2028" });
    expect(quitarChip(filtros, "reposicion").fechaReposicion).toBeNull();
  });
});
