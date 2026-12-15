import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  PasswordInput,
  etiquetaDeContrasena,
  tipoDeContrasena,
} from "@/components/ui/password-input";

describe("PasswordInput", () => {
  const html = renderToStaticMarkup(
    createElement(PasswordInput, {
      id: "password",
      autoComplete: "current-password",
      className: "mi-ancho",
    })
  );

  it("arranca oculta, con los atributos del campo intactos", () => {
    expect(html).toContain('type="password"');
    expect(html).toContain('id="password"');
    expect(html).toContain('autoComplete="current-password"');
  });

  it("aplica el className al input y deja lugar al ojo", () => {
    const input = html.match(/<input[^>]*>/)?.[0] ?? "";
    expect(input).toContain("mi-ancho");
    expect(input).toContain("pr-10");
  });

  it("trae el botón de mostrar, que no envía el formulario", () => {
    const boton = html.match(/<button[^>]*>/)?.[0] ?? "";
    expect(boton).toContain('type="button"');
    expect(boton).toContain('aria-label="Mostrar contraseña"');
    expect(boton).toContain('aria-pressed="false"');
  });

  it("deshabilita también el botón con disabled", () => {
    const off = renderToStaticMarkup(createElement(PasswordInput, { disabled: true }));
    expect(off.match(/<button[^>]*>/)?.[0]).toContain("disabled");
  });

  it("la alternancia cambia tipo y etiqueta", () => {
    expect(tipoDeContrasena(false)).toBe("password");
    expect(tipoDeContrasena(true)).toBe("text");
    expect(etiquetaDeContrasena(false)).toBe("Mostrar contraseña");
    expect(etiquetaDeContrasena(true)).toBe("Ocultar contraseña");
  });
});
