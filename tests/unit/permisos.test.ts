import { describe, expect, it } from "vitest";
import { leerPermisos, PERMISOS_POR_DEFECTO, puede } from "@/lib/permisos";

describe("permisos del Miembro", () => {
  it("sin nada guardado todo está apagado", () => {
    expect(leerPermisos(null)).toEqual(PERMISOS_POR_DEFECTO);
    expect(leerPermisos("x")).toEqual(PERMISOS_POR_DEFECTO);
  });
  it("solo un true explícito enciende un permiso", () => {
    const p = leerPermisos({ anularAbonos: true, inventario: "true", codigos: 1, otro: true });
    expect(p.anularAbonos).toBe(true);
    expect(p.inventario).toBe(false);
    expect(p.codigos).toBe(false);
    expect(Object.keys(p)).not.toContain("otro");
  });
  it("el propietario y el administrador pueden todo", () => {
    expect(puede("owner", PERMISOS_POR_DEFECTO, "ajustes")).toBe(true);
    expect(puede("admin", PERMISOS_POR_DEFECTO, "inventario")).toBe(true);
  });
  it("el Miembro solo puede lo que se le encendió", () => {
    const p = { ...PERMISOS_POR_DEFECTO, resultados: true };
    expect(puede("member", p, "resultados")).toBe(true);
    expect(puede("member", p, "anularAbonos")).toBe(false);
    expect(puede(null, p, "resultados")).toBe(true);
  });
});
