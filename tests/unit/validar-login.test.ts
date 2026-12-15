import { describe, expect, it } from "vitest";
import { primerCampoInvalido, validarLogin } from "@/lib/auth/validar-login";

describe("validarLogin — validación cliente mínima", () => {
  it("un formulario completo y bien escrito no tiene errores", () => {
    expect(validarLogin({ email: "ana@ferreteria.mx", password: "x" })).toEqual({});
  });

  it("el correo vacío o solo con espacios pide escribirlo", () => {
    expect(validarLogin({ email: "", password: "x" }).email).toBe("Escribe tu correo.");
    expect(validarLogin({ email: "   ", password: "x" }).email).toBe("Escribe tu correo.");
  });

  it("un correo sin forma de correo se marca", () => {
    expect(validarLogin({ email: "ana@", password: "x" }).email).toMatch(/^Revisa el correo/);
    expect(validarLogin({ email: "ana.mx", password: "x" }).email).toMatch(/^Revisa el correo/);
    expect(validarLogin({ email: "ana @x.mx", password: "x" }).email).toMatch(/^Revisa el correo/);
  });

  it("recorta los espacios de alrededor antes de juzgar el correo", () => {
    expect(validarLogin({ email: "  ana@ferreteria.mx ", password: "x" }).email).toBeUndefined();
  });

  it("la contraseña vacía pide escribirla; no se mira su forma", () => {
    expect(validarLogin({ email: "ana@ferreteria.mx", password: "" }).password).toBe(
      "Escribe tu contraseña."
    );
    expect(validarLogin({ email: "ana@ferreteria.mx", password: "1" }).password).toBeUndefined();
  });

  it("puede marcar los dos campos a la vez", () => {
    expect(validarLogin({ email: "", password: "" })).toEqual({
      email: "Escribe tu correo.",
      password: "Escribe tu contraseña.",
    });
  });
});

describe("primerCampoInvalido — dónde va el foco", () => {
  it("sin errores no hay campo", () => {
    expect(primerCampoInvalido({})).toBeNull();
  });

  it("el correo gana a la contraseña porque va antes en el formulario", () => {
    expect(primerCampoInvalido({ email: "x", password: "y" })).toBe("email");
    expect(primerCampoInvalido({ password: "y" })).toBe("password");
  });
});
