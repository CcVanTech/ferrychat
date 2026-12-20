import { describe, expect, it } from "vitest";
import {
  ajustesPorDefecto,
  direccionSchema,
  empresaSchema,
  estadoDeEnvioSchema,
  impresionSchema,
  origenSchema,
  pagosSchema,
} from "@/lib/negocio-ajustes";

describe("ajustes del negocio", () => {
  it("un objeto vacío es válido y trae los valores por defecto", () => {
    const d = ajustesPorDefecto();
    expect(d.payments.methods.map((m) => m.key)).toEqual(["efectivo", "transferencia", "tarjeta", "otro"]);
    expect(d.payments.transfer.bank).toBe("");
    expect(d.company).toEqual({ tradeName: "", address: "", senderPhone: "" });
    // 092: la densidad por defecto es aditiva en el jsonb (sin migración).
    expect(d.printing).toEqual({ labelFormat: "etiqueta", labelSize: "10x15", labelsPerSheet: 8 });
  });
  it("no define RUC ni días de recordatorio", () => {
    const todo = JSON.stringify(ajustesPorDefecto()).toLowerCase();
    expect(todo).not.toContain("ruc");
    expect(todo).not.toContain("recordatorio");
    expect(Object.keys(empresaSchema.shape)).not.toContain("ruc");
  });
  it("rechaza claves de pago inválidas y formatos desconocidos", () => {
    expect(pagosSchema.safeParse({ methods: [{ key: "Tarjeta X", label: "T" }] }).success).toBe(false);
    expect(pagosSchema.safeParse({ methods: [{ key: "tarjeta", label: "" }] }).success).toBe(false);
    expect(impresionSchema.safeParse({ labelSize: "gigante" }).success).toBe(false);
  });
  it("origen y estado de envío coinciden con los CHECK de la base", () => {
    expect(origenSchema.options).toEqual(["instagram", "facebook", "tiktok", "whatsapp", "otro"]);
    expect(estadoDeEnvioSchema.options).toEqual(["pendiente", "en_camino"]);
  });
  it("la dirección exige calle y recorta espacios", () => {
    expect(direccionSchema.safeParse({ street: "  " }).success).toBe(false);
    expect(direccionSchema.parse({ street: "  Av. 1 ", city: "Guayaquil" }).street).toBe("Av. 1");
  });
});
