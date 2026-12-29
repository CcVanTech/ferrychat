import { describe, expect, it } from "vitest";
import { altaPersonaSchema } from "@/server/permisos/entradas";

/** El alta contesta en español cuando el correo no vale. */
describe("correo en el alta de una persona", () => {
  it("lo rechaza con un mensaje en español y acepta uno válido", () => {
    const base = { name: "Prueba", password: "12345678" };
    const malo = altaPersonaSchema.safeParse({ ...base, email: "no-es-correo" });
    expect(malo.error?.issues.map((i) => i.message)).toEqual(["Escribe un correo válido"]);
    expect(altaPersonaSchema.safeParse({ ...base, email: " a@ejemplo.test " }).success).toBe(true);
  });

  it("acepta el perfil y nunca «sin asignar»", () => {
    const base = { name: "Prueba", password: "12345678", email: "a@ejemplo.test" };
    expect(altaPersonaSchema.safeParse({ ...base, perfil: { tipo: "sistema", clave: "bodega" } }).success).toBe(true);
    expect(altaPersonaSchema.safeParse({ ...base, perfil: { tipo: "sin_asignar" } }).success).toBe(false);
  });
});
