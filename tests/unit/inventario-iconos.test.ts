import { describe, expect, it } from "vitest";
import { CLAVES_ICONO, claveIconoSchema, iconoDeCategoria } from "@/lib/inventario-iconos";

describe("íconos de categoría", () => {
  it("son 36, sin repetidos, en minúsculas y sin espacios", () => {
    expect(CLAVES_ICONO).toHaveLength(36);
    expect(new Set(CLAVES_ICONO).size).toBe(36);
    for (const clave of CLAVES_ICONO) expect(clave).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });
  it("cada clave resuelve a un componente definido", () => {
    for (const clave of CLAVES_ICONO) {
      const icono = iconoDeCategoria(clave);
      expect(icono, clave).not.toBeNull();
      expect(icono, clave).toBeTruthy();
    }
  });
  it("clave desconocida, vacía o null → null sin lanzar", () => {
    for (const clave of ["no-existe", "", "Hammer", "constructor", "__proto__", null, undefined]) {
      expect(iconoDeCategoria(clave)).toBeNull();
    }
  });
  it("el esquema Zod acepta solo la lista", () => {
    expect(claveIconoSchema.safeParse("hammer").success).toBe(true);
    expect(claveIconoSchema.safeParse("nope").success).toBe(false);
  });
});
