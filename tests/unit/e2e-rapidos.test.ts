import { mkdtempSync, statSync, rmSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  estadoDesdeCookie,
  huellaSesion,
  mensaje429,
  normalizarBase,
  obtenerSesion,
  parsearCookie,
  rutaSesion,
  sesionVigente,
  unirCookie,
} from "../../scripts/aux-sesion.mjs";
import {
  ALIAS_DEFECTO,
  GRUPOS_EXCLUSIVOS,
  analizarArgumentos,
  elegirSiguiente,
  formatearDuracion,
  formatearTabla,
  grupoExclusivo,
  puedenCorrerJuntos,
  seleccionarGuiones,
} from "../../scripts/lib/e2e-run.mjs";

const DISPONIBLES = [
  "cobro",
  "entrega",
  "envios",
  "familias",
  "familias-iconos",
  "inventario-reposicion",
  "pedidos",
  "seguimiento-cobro",
  "url-bandeja",
];

const temporales: string[] = [];
function temporal() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "ferrychat-e2e-test-"));
  temporales.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of temporales.splice(0)) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // nada
    }
  }
});

function respuesta(status: number, cuerpo: unknown = undefined, setCookies: string[] = []) {
  const headers = new Headers();
  for (const c of setCookies) headers.append("set-cookie", c);
  const texto = cuerpo === undefined ? null : typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo);
  return new Response(texto, { status, headers });
}

const EMAIL = "e2e-pedidos@ferrychat.test";
const PASSWORD = "password-e2e-pedidos";
const BASE = "http://127.0.0.1:55914";

describe("sesión compartida E2E (scripts/aux-sesion.mjs)", () => {
  it("solo acepta bases en localhost/127.0.0.1 (o [::1]) y normaliza al origen", () => {
    expect(normalizarBase("http://localhost:3000/algo?x=1")).toBe("http://localhost:3000");
    expect(normalizarBase("http://127.0.0.1:55914")).toBe("http://127.0.0.1:55914");
    expect(normalizarBase("http://[::1]:3000")).toBe("http://[::1]:3000");
    expect(() => normalizarBase("https://crm.ejemplo.com")).toThrow(/solo acepta localhost\/127\.0\.0\.1/);
    expect(() => normalizarBase("http://192.168.1.20:3000")).toThrow(/solo acepta/);
    expect(() => normalizarBase("no-es-url")).toThrow(/URL base inválida/);
    expect(() => normalizarBase("ftp://localhost:21")).toThrow(/protocolo/);
  });

  it("la huella y la ruta dependen de (base + correo) y viven en os.tmpdir()", () => {
    const tmp = temporal();
    const r1 = rutaSesion(BASE, EMAIL, tmp);
    const r2 = rutaSesion(BASE, EMAIL.toUpperCase(), tmp);
    const r3 = rutaSesion(BASE, "otra@ferrychat.test", tmp);
    const r4 = rutaSesion("http://127.0.0.1:55915", EMAIL, tmp);
    expect(r1).toBe(r2);
    expect(r1).not.toBe(r3);
    expect(r1).not.toBe(r4);
    expect(r1.startsWith(tmp)).toBe(true);
    expect(path.basename(r1)).toMatch(/^sesion-[0-9a-f]{32}\.json$/);
    expect(r1).not.toContain("@");
    expect(huellaSesion(BASE, EMAIL)).toHaveLength(32);
  });

  it("parsea, une y borra cookies sin perder valores con '='", () => {
    expect(parsearCookie("a=1; b=2=3; ; c=")).toEqual([
      { nombre: "a", valor: "1" },
      { nombre: "b", valor: "2=3" },
      { nombre: "c", valor: "" },
    ]);
    expect(
      unirCookie("a=1; b=2", [
        "b=tres; Path=/; HttpOnly",
        "c=cuatro; Path=/",
        "a=; Max-Age=0; Path=/",
      ])
    ).toBe("b=tres; c=cuatro");
    expect(unirCookie("", ["x=1; Path=/", "y=2; Path=/"])).toBe("x=1; y=2");
  });

  it("estadoDesdeCookie arma el storageState de Playwright para http local", () => {
    const estado = estadoDesdeCookie("http://127.0.0.1:55914", "better-auth.session_token=abc%2Fdef; otra=1");
    expect(estado.origins).toEqual([]);
    expect(estado.cookies).toHaveLength(2);
    expect(estado.cookies[0]).toMatchObject({
      name: "better-auth.session_token",
      value: "abc%2Fdef",
      domain: "127.0.0.1",
      path: "/",
      expires: -1,
      httpOnly: true,
      secure: false,
      sameSite: "Lax",
    });
    const https = estadoDesdeCookie("https://localhost:3443", "a=b");
    expect(https.cookies[0]?.secure).toBe(true);
  });

  it("sesionVigente exige session y el mismo correo", () => {
    expect(sesionVigente({ session: { id: "s" }, user: { email: EMAIL } }, EMAIL.toUpperCase())).toBe(true);
    expect(sesionVigente(null, EMAIL)).toBe(false);
    expect(sesionVigente({}, EMAIL)).toBe(false);
    expect(sesionVigente({ session: { id: "s" } }, EMAIL)).toBe(false);
    expect(sesionVigente({ session: { id: "s" }, user: { email: "otra@x.test" } }, EMAIL)).toBe(false);
  });

  it("mensaje429 es claro y no filtra la cookie", () => {
    const texto = mensaje429(BASE, EMAIL);
    expect(texto).toMatch(/429/);
    expect(texto).toMatch(/10 intentos por 10 minutos/);
    expect(texto).toContain(EMAIL);
    expect(texto).not.toMatch(/cookie=/i);
  });

  it("primera vez inicia sesión, guarda la cookie con permisos 600 y la reutiliza validándola", async () => {
    const tmp = temporal();
    const llamadas: string[] = [];
    const fetchFalso = async (url: string, init?: RequestInit) => {
      llamadas.push(`${init?.method ?? "GET"} ${new URL(url).pathname}`);
      if (url.endsWith("/api/auth/sign-in/email")) {
        return respuesta(200, { token: "no-se-imprime" }, [
          "better-auth.session_token=cookie-secreta; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax",
        ]);
      }
      if (url.endsWith("/api/auth/get-session")) return respuesta(200, { session: { id: "s" }, user: { email: EMAIL } });
      throw new Error(`URL inesperada: ${url}`);
    };

    const primera = await obtenerSesion({ base: BASE, email: EMAIL, password: PASSWORD, nombre: "Dueña", tmp, fetch: fetchFalso as typeof fetch });
    expect(primera.origen).toBe("inicio");
    expect(primera.cookie).toBe("better-auth.session_token=cookie-secreta");

    const ruta = rutaSesion(BASE, EMAIL, tmp);
    expect(statSync(ruta).mode & 0o777).toBe(0o600);
    expect(statSync(path.dirname(ruta)).mode & 0o777).toBe(0o700);
    expect(JSON.parse(readFileSync(ruta, "utf8")).email).toBe(EMAIL);

    const segunda = await obtenerSesion({ base: BASE, email: EMAIL, password: PASSWORD, tmp, fetch: fetchFalso as typeof fetch });
    expect(segunda.origen).toBe("cache");
    expect(segunda.cookie).toBe(primera.cookie);
    expect(llamadas.filter((l) => l.includes("sign-in"))).toHaveLength(1);
    expect(llamadas.filter((l) => l.includes("get-session"))).toHaveLength(1);
  });

  it("si la cookie guardada ya no vale, inicia sesión otra vez", async () => {
    const tmp = temporal();
    let sesionesVivas = true;
    let inicios = 0;
    const fetchFalso = async (url: string) => {
      if (url.endsWith("/api/auth/sign-in/email")) {
        inicios++;
        return respuesta(200, {}, ["better-auth.session_token=nueva; Path=/"]);
      }
      if (url.endsWith("/api/auth/get-session")) {
        return sesionesVivas
          ? respuesta(200, { session: { id: "s" }, user: { email: EMAIL } })
          : respuesta(200, null);
      }
      throw new Error(`URL inesperada: ${url}`);
    };
    await obtenerSesion({ base: BASE, email: EMAIL, password: PASSWORD, tmp, fetch: fetchFalso as typeof fetch });
    sesionesVivas = false;
    const otra = await obtenerSesion({ base: BASE, email: EMAIL, password: PASSWORD, tmp, fetch: fetchFalso as typeof fetch });
    expect(otra.origen).toBe("inicio");
    expect(inicios).toBe(2);
  });

  it("ante 429 en la validación falla al momento y no intenta iniciar sesión", async () => {
    const tmp = temporal();
    let modo = "login";
    let inicios = 0;
    const fetchFalso = async (url: string) => {
      if (url.endsWith("/api/auth/sign-in/email")) {
        inicios++;
        return respuesta(200, {}, ["better-auth.session_token=ok; Path=/"]);
      }
      if (url.endsWith("/api/auth/get-session")) {
        return modo === "login"
          ? respuesta(200, { session: { id: "s" }, user: { email: EMAIL } })
          : respuesta(429, { message: "Demasiados intentos; espera unos minutos" });
      }
      throw new Error(`URL inesperada: ${url}`);
    };
    await obtenerSesion({ base: BASE, email: EMAIL, password: PASSWORD, tmp, fetch: fetchFalso as typeof fetch });
    modo = "429";
    const inicio = Date.now();
    await expect(
      obtenerSesion({ base: BASE, email: EMAIL, password: PASSWORD, tmp, fetch: fetchFalso as typeof fetch })
    ).rejects.toThrow(/429.*10 intentos por 10 minutos/s);
    expect(Date.now() - inicio).toBeLessThan(1000);
    expect(inicios).toBe(1);
  });

  it("ante 429 en el login falla al momento sin probar sign-up", async () => {
    const tmp = temporal();
    const llamadas: string[] = [];
    const fetchFalso = async (url: string) => {
      llamadas.push(new URL(url).pathname);
      if (url.endsWith("/api/auth/sign-in/email")) return respuesta(429, { message: "Demasiados intentos" });
      if (url.endsWith("/api/auth/sign-up/email")) return respuesta(200, {});
      throw new Error(`URL inesperada: ${url}`);
    };
    await expect(
      obtenerSesion({ base: BASE, email: EMAIL, password: PASSWORD, tmp, fetch: fetchFalso as typeof fetch })
    ).rejects.toThrow(/429/);
    expect(llamadas).toEqual(["/api/auth/sign-in/email"]);
  });

  it("con crear:false no crea cuenta si el login falla", async () => {
    const tmp = temporal();
    const llamadas: string[] = [];
    const fetchFalso = async (url: string) => {
      llamadas.push(new URL(url).pathname);
      return respuesta(401, { message: "Credenciales inválidas" });
    };
    await expect(
      obtenerSesion({ base: BASE, email: EMAIL, password: PASSWORD, crear: false, tmp, fetch: fetchFalso as typeof fetch })
    ).rejects.toThrow(/HTTP 401/);
    expect(llamadas).toEqual(["/api/auth/sign-in/email"]);
  });

  it("dos procesos simultáneos comparten un solo inicio de sesión", async () => {
    const tmp = temporal();
    let inicios = 0;
    const fetchFalso = async (url: string) => {
      if (url.endsWith("/api/auth/sign-in/email")) {
        inicios++;
        await new Promise((r) => setTimeout(r, 60));
        return respuesta(200, {}, ["better-auth.session_token=compartida; Path=/"]);
      }
      if (url.endsWith("/api/auth/get-session")) {
        return respuesta(200, { session: { id: "s" }, user: { email: EMAIL } });
      }
      throw new Error(`URL inesperada: ${url}`);
    };
    const [a, b] = await Promise.all([
      obtenerSesion({ base: BASE, email: EMAIL, password: PASSWORD, tmp, fetch: fetchFalso as typeof fetch }),
      obtenerSesion({ base: BASE, email: EMAIL, password: PASSWORD, tmp, fetch: fetchFalso as typeof fetch }),
    ]);
    expect(inicios).toBe(1);
    expect(a.cookie).toBe("better-auth.session_token=compartida");
    expect(b.cookie).toBe(a.cookie);
    expect([a.origen, b.origen].sort()).toEqual(["cache", "inicio"]);
  });
});

describe("ejecutor E2E (scripts/lib/e2e-run.mjs)", () => {
  it("acepta varios nombres, alias, argumentos y --paralelo", () => {
    const r = analizarArgumentos(
      ["pedidos", "familias", "lista", "--paralelo=3", "--sin-ui", "--solo-cajones", "setup"],
      { alias: ALIAS_DEFECTO, disponibles: [...DISPONIBLES, "lista-compartida"] }
    );
    expect(r.errores).toEqual([]);
    expect(r.desconocido).toBeNull();
    expect(r.nombres).toEqual(["pedidos", "familias", "lista-compartida"]);
    expect(r.paralelo).toBe(3);
    expect(r.sinUi).toBe(true);
    expect(r.args).toEqual(["--solo-cajones", "setup"]);
  });

  it("analiza --all, --fallidos, --excluir, --paralelo N", () => {
    const r = analizarArgumentos(
      ["--all", "--yes", "--excluir=pedidos, envios", "--paralelo", "4", "--fallidos"],
      { alias: ALIAS_DEFECTO, disponibles: DISPONIBLES }
    );
    expect(r.todos).toBe(true);
    expect(r.yes).toBe(true);
    expect(r.excluir).toEqual(["pedidos", "envios"]);
    expect(r.paralelo).toBe(4);
    expect(r.fallidos).toBe(true);
    expect(r.errores.some((e: string) => e.includes("--all y --fallidos"))).toBe(true);
  });

  it("--paralelo inválido y primer nombre desconocido son errores claros", () => {
    expect(
      analizarArgumentos(["--paralelo=0", "pedidos"], { disponibles: DISPONIBLES }).errores.join(" ")
    ).toMatch(/entero mayor o igual a 1/);
    expect(
      analizarArgumentos(["--paralelo=x", "pedidos"], { disponibles: DISPONIBLES }).errores.join(" ")
    ).toMatch(/entero positivo/);
    const desconocido = analizarArgumentos(["pedidso"], { alias: ALIAS_DEFECTO, disponibles: DISPONIBLES });
    expect(desconocido.desconocido).toBe("pedidso");
    expect(desconocido.nombres).toEqual([]);
  });

  it("--fallidos no se combina con nombres explícitos", () => {
    const r = analizarArgumentos(["--fallidos", "pedidos"], { disponibles: DISPONIBLES });
    expect(r.errores.join(" ")).toMatch(/no se combina con nombres/);
  });

  it("selecciona todos, fallidos o nombres, aplica exclusiones y quita duplicados", () => {
    expect(
      seleccionarGuiones({ todos: true, disponibles: ["a", "b", "c"], excluir: ["b"] })
    ).toEqual(["a", "c"]);
    expect(
      seleccionarGuiones({ fallidos: true, fallidosUltimos: ["pedidos", "envios", "pedidos"], disponibles: DISPONIBLES })
    ).toEqual(["pedidos", "envios"]);
    expect(
      seleccionarGuiones({ nombres: ["pedidos", "familias", "pedidos"], disponibles: DISPONIBLES })
    ).toEqual(["pedidos", "familias"]);
    expect(
      seleccionarGuiones({ fallidos: true, fallidosUltimos: ["ya-no-existe"], disponibles: DISPONIBLES })
    ).toEqual([]);
  });

  it("marca el grupo whatsapp como exclusivo y deja correr juntos a los demás", () => {
    expect(GRUPOS_EXCLUSIVOS.whatsapp).toEqual(
      expect.arrayContaining(["pedidos", "envios", "entrega", "cobro", "seguimiento-cobro", "url-bandeja"])
    );
    expect(grupoExclusivo("pedidos")).toBe("whatsapp");
    expect(grupoExclusivo("familias")).toBeNull();
    expect(puedenCorrerJuntos("pedidos", "envios")).toBe(false);
    expect(puedenCorrerJuntos("pedidos", "pedidos")).toBe(false);
    expect(puedenCorrerJuntos("familias", "familias-iconos")).toBe(true);
    expect(puedenCorrerJuntos("pedidos", "familias")).toBe(true);
    expect(puedenCorrerJuntos("inventario-reposicion", "familias-iconos")).toBe(true);
  });

  it("el planificador respeta el grupo exclusivo y aprovecha los huecos libres", () => {
    const pendientes = ["pedidos", "envios", "familias", "familias-iconos"];
    expect(elegirSiguiente(pendientes, [], GRUPOS_EXCLUSIVOS)).toBe("pedidos");
    expect(elegirSiguiente(pendientes, ["pedidos"], GRUPOS_EXCLUSIVOS)).toBe("familias");
    expect(elegirSiguiente(["envios", "familias"], ["pedidos"], GRUPOS_EXCLUSIVOS)).toBe("familias");
    expect(elegirSiguiente(["envios"], ["pedidos", "familias"], GRUPOS_EXCLUSIVOS)).toBeNull();
    // Un iterador de un solo uso no debe agotarse entre candidatos.
    const enCurso = new Map([["pedidos", 1]]).keys();
    expect(elegirSiguiente(["envios", "entrega", "cobro"], enCurso, GRUPOS_EXCLUSIVOS)).toBeNull();
  });

  it("formatea duraciones y la tabla final con ✓/✗, código y log", () => {
    expect(formatearDuracion(0)).toBe("0.0 s");
    expect(formatearDuracion(1234)).toBe("1.2 s");
    expect(formatearDuracion(65000)).toBe("1m 05.0 s");
    const tabla = formatearTabla(
      [
        { nombre: "pedidos", codigo: 0, ms: 12300 },
        { nombre: "envios", codigo: 2, ms: 61000, log: "/tmp/envios.log" },
      ],
      { totalMs: 75000 }
    );
    expect(tabla).toContain("=== Resumen ===");
    expect(tabla).toMatch(/✓ pedidos\s+12\.3 s/);
    expect(tabla).toMatch(/✗ envios\s+1m 01\.0 s\s+\(código 2\)\s+log: \/tmp\/envios\.log/);
    expect(tabla).toContain("1/2 en verde · total 1m 15.0 s");
  });
});
