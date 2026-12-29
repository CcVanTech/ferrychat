import { describe, expect, it } from "vitest";
import { codigoDeError, esErrorTransitorio } from "@/lib/db/errores";

const conCausa = (code: string) => new Error("Failed query", { cause: { code } });

describe("errores transitorios de la base", () => {
  it.each(["08006", "40001", "40P01", "53300", "55P03", "57P01", "CONNECTION_CLOSED", "ECONNRESET"])(
    "%s se reintenta",
    (code) => expect(esErrorTransitorio(conCausa(code))).toBe(true)
  );

  it.each(["23505", "23514", "22P02", "42703", "P0001"])("%s no", (code) =>
    expect(esErrorTransitorio(conCausa(code))).toBe(false)
  );

  it("sin código no es transitorio", () => {
    expect(esErrorTransitorio(new TypeError("x"))).toBe(false);
    expect(codigoDeError(null)).toBeNull();
  });
});
