import { describe, expect, it } from "vitest";
import { direccionCrearSchema, direccionEditarSchema } from "@/server/contacts-addresses";

describe("087 validación de direcciones del contacto", () => {
  it("solo la calle es obligatoria; los vacíos opcionales quedan en null", () => {
    const r = direccionCrearSchema.parse({ street: " Calle 5 ", label: "  ", city: "Guayaquil" });
    expect(r).toMatchObject({ street: "Calle 5", label: null, city: "Guayaquil" });
  });
  it("rechaza calle vacía, llaves extra y textos demasiado largos (no guarda una dirección parcial)", () => {
    expect(direccionCrearSchema.safeParse({ label: "Casa" }).success).toBe(false);
    expect(direccionCrearSchema.safeParse({ street: "   " }).success).toBe(false);
    expect(direccionCrearSchema.safeParse({ street: "x", contactId: "ct_1" }).success).toBe(false);
    expect(direccionCrearSchema.safeParse({ street: "x".repeat(201) }).success).toBe(false);
    expect(direccionCrearSchema.safeParse({ street: "x", reference: "r".repeat(301) }).success).toBe(false);
    expect(direccionCrearSchema.safeParse({ street: "x", label: "l".repeat(61) }).success).toBe(false);
  });
  it("editar exige algún campo; la principal solo se marca (true), no se desmarca", () => {
    expect(direccionEditarSchema.safeParse({}).success).toBe(false);
    expect(direccionEditarSchema.safeParse({ isPrimary: true }).success).toBe(true);
    expect(direccionEditarSchema.safeParse({ isPrimary: false }).success).toBe(false);
    expect(direccionEditarSchema.safeParse({ street: "" }).success).toBe(false);
    expect(direccionEditarSchema.safeParse({ reference: "" }).success).toBe(true);
  });
});
