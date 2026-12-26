import { describe, expect, it } from "vitest";
import { calcularMargen, margenDeArticulo } from "@/lib/margen";
import {
  articuloSegunCosto, lineaSinCosto, permiteCambiarArticulo, veCostos,
} from "@/server/permisos/datos";
import { rechazoDePatch } from "@/server/orders/permisos";
import { CATALOGO } from "@/lib/permisos/catalogo";
import { ETIQUETA_PERMISO } from "@/lib/permisos/etiquetas";
import { PERMISOS_PERFIL, validarPerfilPersonalizado } from "@/lib/permisos/perfiles";
import { cuerpoDeCambios, estadoInicial } from "@/lib/inventario-edicion";

describe("115 — margen bruto estimado puro", () => {
  it("calcula importe y porcentaje con descuento aplicado antes del costo", () => {
    expect(calcularMargen({ precioUnitarioMinor: 10000, costoUnitarioMinor: 8000 }))
      .toEqual({ ventaNetaMinor: 10000, costoTotalMinor: 8000, margenMinor: 2000, porcentaje: 20, perdida: false });
    // Precio 100, costo 80 y descuento 30 %: venta 70, pérdida 10 por unidad.
    expect(calcularMargen({ precioUnitarioMinor: 10000, costoUnitarioMinor: 8000, descuentoMinor: 3000 }))
      .toEqual({ ventaNetaMinor: 7000, costoTotalMinor: 8000, margenMinor: -1000, porcentaje: -14.29, perdida: true });
    expect(calcularMargen({ precioUnitarioMinor: 2500, costoUnitarioMinor: 1000, cantidad: 3 }))
      .toMatchObject({ ventaNetaMinor: 7500, costoTotalMinor: 3000, margenMinor: 4500, porcentaje: 60, perdida: false });
  });

  it("sin costo no se estima nada; costo 0 es un costo conocido", () => {
    expect(margenDeArticulo(1000, null)).toBeNull();
    expect(margenDeArticulo(1000, undefined)).toBeNull();
    expect(margenDeArticulo(1000, 0)).toEqual({
      ventaNetaMinor: 1000, costoTotalMinor: 0, margenMinor: 1000, porcentaje: 100, perdida: false,
    });
  });

  it("venta neta cero: no hay porcentaje; con costo positivo es pérdida", () => {
    expect(calcularMargen({ precioUnitarioMinor: 0, costoUnitarioMinor: 0 }))
      .toEqual({ ventaNetaMinor: 0, costoTotalMinor: 0, margenMinor: 0, porcentaje: null, perdida: false });
    expect(calcularMargen({ precioUnitarioMinor: 0, costoUnitarioMinor: 500 }))
      .toEqual({ ventaNetaMinor: 0, costoTotalMinor: 500, margenMinor: -500, porcentaje: null, perdida: true });
    // Venta entera descontada hasta cero.
    expect(calcularMargen({ precioUnitarioMinor: 1000, costoUnitarioMinor: 0, descuentoMinor: 1000 }))
      .toMatchObject({ ventaNetaMinor: 0, porcentaje: null, perdida: false });
  });

  it("rechaza entradas inválidas o fuera del entero seguro", () => {
    expect(calcularMargen({ precioUnitarioMinor: -1, costoUnitarioMinor: 0 })).toBeNull();
    expect(calcularMargen({ precioUnitarioMinor: 1.5, costoUnitarioMinor: 0 })).toBeNull();
    expect(calcularMargen({ precioUnitarioMinor: 100, costoUnitarioMinor: 0, cantidad: 0 })).toBeNull();
    expect(calcularMargen({ precioUnitarioMinor: 100, costoUnitarioMinor: 0, descuentoMinor: 101 })).toBeNull();
    expect(calcularMargen({ precioUnitarioMinor: Number.MAX_SAFE_INTEGER, costoUnitarioMinor: 0, cantidad: 2 })).toBeNull();
    expect(calcularMargen({ precioUnitarioMinor: 100, costoUnitarioMinor: Number.MAX_SAFE_INTEGER, cantidad: 2 })).toBeNull();
  });
});

describe("115 — permiso inventario.costos", () => {
  it("está en el catálogo con etiqueta, en Admin y delegable a personalizados", () => {
    expect(CATALOGO["inventario.costos"]).toEqual({ modulo: "pedidos", requiere: ["inventario.ver"] });
    expect(ETIQUETA_PERMISO["inventario.costos"]).toBe("Ver y editar costos y márgenes");
    expect(PERMISOS_PERFIL.admin.has("inventario.costos")).toBe(true);
    expect(PERMISOS_PERFIL.supervisor.has("inventario.costos")).toBe(false);
    expect(PERMISOS_PERFIL.vendedor.has("inventario.costos")).toBe(false);
    expect(PERMISOS_PERFIL.bodega.has("inventario.costos")).toBe(false);
    expect(validarPerfilPersonalizado([
      { permiso: "inventario.ver", alcance: "todos" },
      { permiso: "inventario.costos", alcance: "todos" },
    ])).toEqual([]);
  });

  it("sin efectivos solo owner y admin; con efectivos manda el permiso", () => {
    expect(veCostos({}, "owner")).toBe(true);
    expect(veCostos({}, "admin")).toBe(true);
    expect(veCostos({}, "member")).toBe(false);
    expect(veCostos({}, "")).toBe(false);
    const conPermiso = { efectivos: { permitidos: ["inventario.costos"] } as never };
    const sinPermiso = { efectivos: { permitidos: ["inventario.precios"] } as never };
    expect(veCostos(conPermiso, "member")).toBe(true);
    expect(veCostos(sinPermiso, "admin")).toBe(false);
  });

  it("el costo exige su permiso en PATCH mixto y en el recorte de DTO", () => {
    const puedeCostos = { efectivos: { permitidos: ["inventario.costos"] } as never };
    expect(permiteCambiarArticulo(puedeCostos, { costMinor: 500 })).toBe(true);
    expect(permiteCambiarArticulo(puedeCostos, { priceMinor: 500 })).toBe(false);
    expect(rechazoDePatch("member", { costMinor: 500 })).toMatch(/costo/i);
    expect(rechazoDePatch("owner", { costMinor: 500 })).toBeNull();
    expect(rechazoDePatch("admin", { costMinor: null })).toBeNull();
    expect(articuloSegunCosto({ id: "a", costMinor: 123 }, false)).toEqual({ id: "a" });
    expect(articuloSegunCosto({ id: "a", costMinor: 123 }, true)).toEqual({ id: "a", costMinor: 123 });
    expect(lineaSinCosto({ id: "l", unitCostMinor: 9, quantity: 1 })).toEqual({ id: "l", quantity: 1 });
  });

  it("la edición envía costMinor solo cuando cambia y distingue vacío de cero", () => {
    const base = estadoInicial({ name: "A", sku: "A", priceMinor: 1000, taxRateBps: null, minimumStock: 0, costMinor: 600 });
    expect(base.cost).toBe("6.00");
    expect(cuerpoDeCambios(base, base, true)).toEqual({ ok: true, cuerpo: null });
    expect(cuerpoDeCambios(base, { ...base, cost: "7.50" }, true)).toEqual({ ok: true, cuerpo: { costMinor: 750 } });
    expect(cuerpoDeCambios(base, { ...base, cost: "0" }, true)).toEqual({ ok: true, cuerpo: { costMinor: 0 } });
    expect(cuerpoDeCambios(base, { ...base, cost: "" }, true)).toEqual({ ok: true, cuerpo: { costMinor: null } });
    expect(cuerpoDeCambios(base, { ...base, cost: "abc" }, true)).toMatchObject({ ok: false, campo: "cost" });
  });
});
