import { afterEach, describe, expect, it, vi } from "vitest";
import { describirError, nivelDeError, protegerConsola } from "@/lib/log-seguro";
import { onRequestError } from "@/instrumentation";

// Mensajes copiados de Next 15.5 y Node; los datos sembrados van donde un cliente puede meterlos.
const SEMBRADOS = ["+593 99 123 4567", "bea@dominio.test", "sk-secreto-123456789012345"];
const COLA = "This request might be from an older or newer deployment.\nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action";

const accion = (id = "") =>
  Object.assign(new Error(`Failed to find Server Action${id ? ` "${id}"` : ""}. ${COLA}`), { __NEXT_ERROR_CODE: "E715" });

/** Lo que imprime la consola protegida ante un `console.error(err)` de Next. */
function comoLoImprimeNext(err: unknown): string {
  const lineas: string[] = [];
  const anotar = (...a: unknown[]) => void lineas.push(a.join(" "));
  const consola = { log: anotar, info: anotar, warn: anotar, error: anotar, debug: anotar } as unknown as Console;
  protegerConsola(consola);
  consola.error(err);
  return lineas.join("\n");
}

afterEach(() => vi.restoreAllMocks());

describe("errores de Next y Node sin código ni archivo", () => {
  it.each([
    [accion(), "aviso", "accion_de_servidor_inexistente"],
    [accion(SEMBRADOS.join(" ")), "aviso", "accion_de_servidor_inexistente"],
    [new Error(`The Server Reference ID did not match the expected format. Received "${SEMBRADOS[0]}".`), "aviso", "accion_de_servidor_inexistente"],
    [Object.assign(new Error("aborted"), { code: "ECONNRESET" }), "info", "cliente_corto_la_peticion"],
    [Object.assign(new Error(""), { name: "ResponseAborted" }), "info", "cliente_corto_la_respuesta"],
    [new Error("The router state header was sent but could not be parsed."), "aviso", "cabecera_de_router_invalida"],
  ])("sale con motivo de catálogo y sin el mensaje (%#)", (err, nivel, motivo) => {
    const linea = comoLoImprimeNext(err);
    expect(linea).toContain(`[servidor] error no capturado nivel=${nivel} `);
    expect(linea).toContain(`motivo=${motivo}`);
    for (const dato of [...SEMBRADOS, "Failed to find", "deployment", "router state"]) expect(linea).not.toContain(dato);
  });

  it("lo desconocido sigue siendo error, sin motivo ni mensaje; solo código y digest de Next", () => {
    const err = Object.assign(new Error(SEMBRADOS.join(" ")), { digest: "2849513276", __NEXT_ERROR_CODE: "E394" });
    const linea = comoLoImprimeNext(err);
    expect(linea).toContain("nivel=error error=Error next=E394 digest=2849513276");
    expect(linea).not.toContain("motivo=");
    for (const dato of SEMBRADOS) expect(linea).not.toContain(dato);
  });

  it("un digest o código con forma rara no sale", () => {
    for (const raro of SEMBRADOS) {
      const salida = describirError(Object.assign(new Error("x"), { digest: raro, __NEXT_ERROR_CODE: raro }));
      expect(salida).not.toContain(raro);
      expect(salida).not.toMatch(/digest=|next=/);
    }
  });

  it("un ECONNRESET hacia un proveedor o la base no se toma por el cliente", () => {
    const err = Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
    expect(nivelDeError(err)).toBe("error");
    expect(describirError(err)).not.toContain("motivo=");
  });

  it("onRequestError usa el mismo nivel", async () => {
    const info = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await onRequestError(Object.assign(new Error("aborted"), { code: "ECONNRESET" }), { path: "/login", method: "POST" });
    expect(error).not.toHaveBeenCalled();
    expect(String(info.mock.calls[0]?.[0])).toContain("nivel=info metodo=POST ruta=/login");
  });
});
