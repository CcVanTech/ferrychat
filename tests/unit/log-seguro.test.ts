import { afterEach, describe, expect, it, vi } from "vitest";
import { categoriaDeError, registrarErrorSeguro } from "@/lib/log-seguro";
import { withAuth } from "@/lib/api";

vi.mock("@/lib/auth/session", () => ({
  requireSession: async () => ({ organizationId: "org_a", userId: "u_1", role: "owner" }),
  UnauthorizedError: class extends Error {},
}));

const PII = ["Av. 9 de Octubre 123 Portón azul", "2026-12-24", "+593 99 123 4567"];

/** Imita un DrizzleQueryError: mensaje con el SQL y los parámetros, `params` y la causa de Postgres. */
function errorConDatos() {
  const causa = Object.assign(new Error(`duplicate key ... Key (street)=(${PII[0]}) already exists`), {
    name: "PostgresError", code: "23505", constraint_name: "contact_address_one_primary_uq",
  });
  return Object.assign(new Error(`Failed query: insert into "contact_address" params: ${PII.join(",")}`), {
    name: "DrizzleQueryError", params: PII, cause: causa,
  });
}

afterEach(() => vi.restoreAllMocks());

describe("087 registro de errores sin datos personales", () => {
  it("la categoría es solo nombre, código y restricción", () => {
    expect(categoriaDeError(errorConDatos())).toEqual({
      nombre: "DrizzleQueryError", codigo: "23505", restriccion: "contact_address_one_primary_uq",
    });
    expect(categoriaDeError("texto con +593 99 123 4567")).toEqual({ nombre: "string", codigo: undefined, restriccion: undefined });
  });

  it("el log no contiene la dirección, la fecha ni el teléfono", () => {
    const espia = vi.spyOn(console, "error").mockImplementation(() => {});
    const id = registrarErrorSeguro("[api] error no controlado", errorConDatos());
    const salida = JSON.stringify(espia.mock.calls);
    for (const dato of PII) expect(salida).not.toContain(dato);
    expect(salida).toContain(id);
    expect(salida).toContain("23505");
  });

  it("withAuth: el 500 sigue siendo genérico, mismo código HTTP, con id de correlación y sin datos en el log", async () => {
    const espia = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = withAuth(async () => { throw errorConDatos(); });
    const res = await handler();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: { code: "internal", message: "Error interno" } });
    const id = res.headers.get("x-request-id");
    expect(id).toBeTruthy();
    const salida = JSON.stringify(espia.mock.calls);
    expect(salida).toContain(id!);
    for (const dato of PII) expect(salida).not.toContain(dato);
    expect(salida).not.toContain("params");
  });
});
