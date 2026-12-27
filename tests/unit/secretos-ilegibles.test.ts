import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ ENCRYPTION_KEY: "" }));
const filas = vi.hoisted(() => ({ actual: [] as unknown[] }));
vi.mock("@/lib/env", () => ({ getEnv: () => env }));
vi.mock("@/lib/db", () => ({
  getDb: () => ({ select: () => ({ from: () => ({ limit: async () => filas.actual }) }) }),
  schema: new Proxy({}, { get: () => ({}) }),
}));

import { decryptSecret, encryptSecret, SecretoIlegibleError } from "@/lib/crypto";
import { secretosLegibles } from "@/server/secretos";
import { tokenLegible } from "@/server/whatsapp/credentials";

const clave = (n: number) => Buffer.alloc(32, n).toString("base64");

beforeEach(() => {
  env.ENCRYPTION_KEY = clave(1);
  filas.actual = [];
});

describe("ENCRYPTION_KEY distinta a la de los datos", () => {
  it("descifrar lanza un error que dice la causa", () => {
    const guardado = encryptSecret("token");
    env.ENCRYPTION_KEY = clave(2);
    expect(() => decryptSecret(guardado)).toThrow(SecretoIlegibleError);
    expect(() => decryptSecret(guardado)).toThrow(/ENCRYPTION_KEY/);
  });

  it("se detecta con lo guardado, y sin nada guardado no se acusa", async () => {
    expect(await secretosLegibles()).toBe(true);
    filas.actual = [encryptSecret("token")];
    expect(await secretosLegibles()).toBe(true);
    env.ENCRYPTION_KEY = clave(2);
    expect(await secretosLegibles()).toBe(false);
  });

  it("el token ilegible sale como null; cualquier otro fallo sube", () => {
    expect(tokenLegible({ get token(): string { throw new SecretoIlegibleError(); } })).toBeNull();
    expect(() => tokenLegible({ get token(): string { throw new Error("otra"); } })).toThrow("otra");
  });
});
