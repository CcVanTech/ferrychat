import { afterEach, describe, expect, it, vi } from "vitest";
import {
  describirError,
  enmascararCorreo,
  enmascararSecreto,
  enmascararTelefono,
  ErrorDeConfiguracion,
  log,
  protegerConsola,
  redactar,
  registrarDeTercero,
  rutaSegura,
  type DatosDeRegistro,
} from "@/lib/log-seguro";
import { MetaApiError } from "@/lib/meta/client";
import { huella } from "@/server/registro/huella";

const TELEFONO = "+593991234567";
const DIGITOS = "593991234567";
const CORREO = "bea.ficticia@ejemplo.com";
const DIRECCION = "Calle Inventada 123 y Falsa";
const TOKEN = "EAAGtokenFicticio1234567890abcdefXYZ";
const TEXTO = "quiero dos pizzas para Beatriz";
const PII = [DIGITOS, CORREO, DIRECCION, TOKEN, TEXTO];
const TODO = PII.join(" | ");

const errores = {
  drizzle: Object.assign(new Error(`Failed query: insert … params: ${TODO}`), {
    name: "DrizzleQueryError",
    params: PII,
    cause: Object.assign(new Error(`Key (phone)=(${DIGITOS})`), { name: "PostgresError", code: "23505", detail: TODO }),
  }),
  meta: new MetaApiError(TODO, { status: 400, code: 131009, type: "OAuthException", details: TODO }),
  fetch: Object.assign(new TypeError(`fetch failed https://x.test/?access_token=${TOKEN}&to=${DIGITOS}`), {
    cause: Object.assign(new Error(TODO), { code: "ECONNREFUSED" }),
  }),
  nombrado: Object.assign(new Error(TODO), { name: CORREO, code: DIGITOS }),
};

function capturar() {
  const lineas: string[] = [];
  for (const m of ["log", "warn", "error"] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void lineas.push(a.map(String).join(" ")));
  }
  return lineas;
}
const limpio = (salida: string) => {
  for (const dato of PII) expect(salida).not.toContain(dato);
};

afterEach(() => vi.restoreAllMocks());

describe("registro sin fugas", () => {
  it("errores de Drizzle, Meta y fetch: solo categoría y códigos", () => {
    const lineas = capturar();
    for (const err of Object.values(errores)) log.error("prueba", "falló", undefined, err);
    const salida = lineas.join("\n");
    limpio(salida);
    expect(salida).toContain("codigo=23505");
    expect(salida).toContain("http=400 codigoProveedor=131009 tipo=OAuthException");
    expect(salida).toContain("codigo=ECONNREFUSED");
    expect(lineas).toHaveLength(4);
  });

  it("datos: claves fuera de la lista se ignoran; valores que no encajan salen como ?", () => {
    const lineas = capturar();
    log.info("prueba", "hola", {
      nombre: TEXTO,
      cuerpo: TEXTO,
      contacto: DIGITOS,
      motivo: CORREO,
      razon: `${DIRECCION}`,
      causa: TODO,
      host: `x/${TOKEN}`,
    } as DatosDeRegistro);
    limpio(lineas.join("\n"));
    expect(lineas[0]).toBe("[prueba] hola nivel=info contacto=? motivo=? razon=? causa=? host=?");
  });

  it("enmascara teléfono, correo, secreto e identificador externo", () => {
    expect(enmascararTelefono(TELEFONO)).toBe("+593 •••• 4567");
    expect(enmascararCorreo(CORREO)).toBe("b•••@ejemplo.com");
    expect(enmascararSecreto(TOKEN)).toBe("••••fXYZ");
    expect(enmascararSecreto("corto")).toBe("••••");
    // El wamid lleva el teléfono dentro, en base64.
    const wamid = `wamid.${Buffer.from(`\x1c\x18\x0c${DIGITOS}\x15\x02`).toString("base64")}`;
    expect(Buffer.from(wamid.slice(6), "base64").toString()).toContain(DIGITOS);
    // Valor conocido, comprobado también en Postgres con la consulta de la guía.
    expect(huella("wamid.prueba")).toBe("5d8655a1c883");
    expect(huella(undefined)).toBeUndefined();
    const lineas = capturar();
    log.aviso("prueba", "mensaje {mensajeExterno}", { mensajeExterno: huella(wamid), telefono: TELEFONO });
    expect(lineas[0]).toBe(`[prueba] mensaje ${huella(wamid)} nivel=aviso telefono="+593 •••• 4567"`);
  });

  it("mensajeExterno solo admite la huella: un id crudo sale como ?", () => {
    const lineas = capturar();
    for (const crudo of ["wamid.HBgMNTkzOTkxMjM0NTY3FQIA", DIGITOS, "abcdef0123456"]) {
      log.info("prueba", "hola", { mensajeExterno: crudo });
    }
    expect(lineas).toEqual(Array(3).fill("[prueba] hola nivel=info mensajeExterno=?"));
  });

  it("un error de configuración propio conserva su mensaje; otro con la misma forma, no", () => {
    expect(describirError(new ErrorDeConfiguracion("Falta DATABASE_URL\n  revisa .env"))).toContain(
      'mensaje="Falta DATABASE_URL | revisa .env"'
    );
    expect(describirError(new Error(TODO))).not.toContain("mensaje=");
  });

  it("ruta sin query ni token de webhook; texto de terceros redactado", () => {
    expect(rutaSegura(`https://a.test/api/webhooks/wa/${TOKEN}?hub.verify_token=${TOKEN}`)).toBe("/api/webhooks/wa/…");
    limpio(redactar(`User not found ${CORREO} tel ${TELEFONO} https://a.test/x?t=${TOKEN} ${TOKEN}`));
    const lineas = capturar();
    registrarDeTercero("auth", "error", `User not found ${CORREO}`, errores.drizzle);
    limpio(lineas.join("\n"));
  });

  it("protegerConsola: lo que imprima Next o una librería sale sin datos", () => {
    const vistos: unknown[] = [];
    const escribe = (...a: unknown[]) => void vistos.push(...a);
    const consola = { log: escribe, info: escribe, warn: escribe, error: escribe, debug: escribe } as unknown as Console;
    protegerConsola(consola);
    consola.error(" ⨯", errores.drizzle, { email: CORREO });
    limpio(vistos.join(" "));
    expect(vistos.join(" ")).toContain("23505");
    expect(vistos).toContain("[objeto omitido]");
  });

  it("un fallo al registrar no rompe la operación", () => {
    vi.spyOn(console, "error").mockImplementation(() => {
      throw new Error("sin consola");
    });
    const raro = { get total(): number { throw new Error("boom"); } } as DatosDeRegistro;
    expect(() => log.error("prueba", "falló", raro, errores.meta)).not.toThrow();
    expect(describirError(null)).toContain("error=object");
  });
});
