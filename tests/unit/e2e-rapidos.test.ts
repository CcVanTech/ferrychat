import { mkdtempSync, statSync, rmSync, readFileSync, readdirSync } from "node:fs";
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
  ENTORNO_BASE,
  ENTORNO_POR_GUION,
  GRUPOS_EXCLUSIVOS,
  MAX_TRABAJADORES,
  analizarArgumentos,
  elegirSiguiente,
  esNombreBasePermitida,
  esUrlPostgresLocal,
  formatearDuracion,
  formatearTabla,
  grupoExclusivo,
  gruposEfectivos,
  nombreBasePlantilla,
  nombreBaseTrabajador,
  puedenCorrerJuntos,
  repartirGuiones,
  requisitosEntorno,
  seleccionarGuiones,
  trabajadoresPara,
  urlConBaseDeDatos,
  urlDeMantenimiento,
  variablesFaltantes,
} from "../../scripts/lib/e2e-run.mjs";
import { opcionesNavegador } from "../../scripts/aux-navegador.mjs";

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

  it("analiza --aislado y --ver con sus reglas", () => {
    const r = analizarArgumentos(["familias", "cobro", "--aislado", "--paralelo=3"], {
      disponibles: DISPONIBLES,
    });
    expect(r.errores).toEqual([]);
    expect(r.aislado).toBe(true);
    expect(r.ver).toBe(false);
    expect(r.paralelo).toBe(3);
    const ver = analizarArgumentos(["familias", "--ver", "--paralelo=1"], { disponibles: DISPONIBLES });
    expect(ver.errores).toEqual([]);
    expect(ver.ver).toBe(true);
    expect(
      analizarArgumentos(["familias", "--ver", "--paralelo=2"], { disponibles: DISPONIBLES }).errores.join(" ")
    ).toMatch(/--ver solo se usa con --paralelo=1/);
    expect(
      analizarArgumentos(["--aislado", "--paralelo=4", "familias"], { disponibles: DISPONIBLES }).errores.join(" ")
    ).toMatch(new RegExp(`máximo ${MAX_TRABAJADORES} trabajadores`));
  });

  it("solo admite bases Postgres locales con el prefijo ferry_e2e_w y nombres seguros", () => {
    expect(esUrlPostgresLocal("postgresql://u:p@127.0.0.1:55439/ferry_e2e_rapidos")).toBe(true);
    expect(esUrlPostgresLocal("postgres://u:p@localhost:5432/x")).toBe(true);
    expect(esUrlPostgresLocal("postgresql://u:p@db.ejemplo.com:5432/x")).toBe(false);
    expect(esUrlPostgresLocal("mysql://u:p@localhost:3306/x")).toBe(false);
    expect(esUrlPostgresLocal("no-es-url")).toBe(false);

    expect(nombreBasePlantilla("abc123")).toBe("ferry_e2e_w_abc123_t");
    expect(nombreBaseTrabajador("abc123", 1)).toBe("ferry_e2e_w_abc123_1");
    expect(nombreBaseTrabajador("abc123", 3)).toBe("ferry_e2e_w_abc123_3");
    expect(() => nombreBasePlantilla("MAYUS")).toThrow(/Sufijo/);
    expect(() => nombreBaseTrabajador("abc123", 0)).toThrow(/Índice/);

    expect(esNombreBasePermitida("ferry_e2e_w_abc123_t")).toBe(true);
    expect(esNombreBasePermitida("ferry_e2e_w_abc_1")).toBe(true);
    expect(esNombreBasePermitida("ferry_e2e_w_")).toBe(false);
    expect(esNombreBasePermitida("ferry_e2e_rapidos")).toBe(false);
    expect(esNombreBasePermitida("postgres")).toBe(false);
    expect(esNombreBasePermitida("template0")).toBe(false);
    expect(esNombreBasePermitida("ferry_e2e_w_x; drop database y")).toBe(false);
    expect(esNombreBasePermitida("ferry_e2e_w_" + "a".repeat(60))).toBe(false);

    expect(urlConBaseDeDatos("postgresql://u:p@127.0.0.1:55914/ferry_e2e_rapidos?sslmode=disable", "ferry_e2e_w_z_1")).toBe(
      "postgresql://u:p@127.0.0.1:55914/ferry_e2e_w_z_1?sslmode=disable"
    );
    expect(() => urlConBaseDeDatos("postgresql://u:p@127.0.0.1:55914/x", "otra_base")).toThrow(/no permitido/);
    expect(urlDeMantenimiento("postgresql://u:p@127.0.0.1:55914/ferry_e2e_rapidos")).toBe(
      "postgresql://u:p@127.0.0.1:55914/postgres"
    );
  });

  it("reparte guiones entre trabajadores (máximo 3) y con --aislado quita los turnos", () => {
    const lista = [...DISPONIBLES];
    expect(repartirGuiones(lista, 1)).toEqual([lista]);
    const tres = repartirGuiones(lista, 3);
    expect(tres).toHaveLength(3);
    expect(tres.flat().sort()).toEqual([...lista].sort());
    expect(tres.map((c) => c.length)).toEqual([3, 3, 3]);
    expect(repartirGuiones(["a", "b", "c", "d"], 3)).toEqual([["a", "d"], ["b"], ["c"]]);
    expect(() => repartirGuiones(lista, 0)).toThrow(/inválido/);
    expect(() => repartirGuiones(lista, 4)).toThrow(/inválido/);

    expect(trabajadoresPara(lista, 3, true)).toBe(3);
    expect(trabajadoresPara(lista, 9, true)).toBe(3);
    expect(trabajadoresPara(["a"], 2, true)).toBe(1);
    expect(trabajadoresPara(lista, 2, false)).toBe(2);

    expect(puedenCorrerJuntos("pedidos", "envios")).toBe(false);
    expect(puedenCorrerJuntos("pedidos", "envios", gruposEfectivos(true))).toBe(true);
    expect(gruposEfectivos(true)).toEqual({});
  });

  it("el modo --ver abre con ventana y slowMo solo cuando está activo", () => {
    expect(opcionesNavegador({ ver: false })).toEqual({});
    expect(opcionesNavegador({ ver: true, slowMo: undefined })).toEqual({ headless: false, slowMo: 120 });
    expect(opcionesNavegador({ ver: true, slowMo: "250" })).toEqual({ headless: false, slowMo: 250 });
    expect(opcionesNavegador({ ver: true, slowMo: "x" })).toEqual({ headless: false, slowMo: 120 });
  });

  it("la tabla incluye la ruta de captura cuando la hay", () => {
    const tabla = formatearTabla(
      [{ nombre: "cobro", codigo: 1, ms: 5000, log: "/tmp/cobro.log", captura: "/tmp/fallos/cobro.png" }],
      { totalMs: 5000 }
    );
    expect(tabla).toMatch(/log: \/tmp\/cobro\.log\s+captura: \/tmp\/fallos\/cobro\.png/);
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

const RAIZ = path.resolve(import.meta.dirname, "../..");
const SCRIPTS = path.join(RAIZ, "scripts");
const DISPONIBLES_REALES = readdirSync(SCRIPTS)
  .filter((f) => /^e2e-.+\.mjs$/.test(f))
  .map((f) => f.slice(4, -4));

function leerEnvEjemplo(ruta: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const linea of readFileSync(ruta, "utf8").split(/\r?\n/)) {
    const limpia = linea.trim();
    if (!limpia || limpia.startsWith("#")) continue;
    const igual = limpia.indexOf("=");
    if (igual <= 0) continue;
    env[limpia.slice(0, igual).trim()] = limpia.slice(igual + 1).trim();
  }
  return env;
}

describe("entorno E2E (scripts/lib/e2e-run.mjs § variables que piden los guiones)", () => {
  it("combina la base con lo extra de cada guion, sin repetir", () => {
    const base = [...ENTORNO_BASE];
    expect(requisitosEntorno(["familias"])).toEqual(base);
    expect(requisitosEntorno([])).toEqual(base);
    const pedidos = requisitosEntorno(["pedidos"]);
    expect(pedidos).toEqual(expect.arrayContaining([...base, "PEDIDOS", "CHANNELS", "META_APP_SECRET", "IG_GRAPH_BASE_URL"]));
    expect(new Set(pedidos).size).toBe(pedidos.length);
    const despacho = requisitosEntorno(["despacho"]);
    expect(despacho).toEqual(expect.arrayContaining(["BRAIN_DISPATCH_URL", "OPENROUTER_API_TOKEN", "CHANNELS", "ZERNIO_BASE_URL"]));
    expect(requisitosEntorno(["cobro"])).toEqual(expect.arrayContaining(["PEDIDOS"]));
    expect(requisitosEntorno(["webhook-fallos"])).toEqual(
      expect.arrayContaining(["META_APP_SECRET", "CHANNELS", "ZERNIO_BASE_URL", "WEBHOOK_RETRY_FAST"])
    );
  });

  it("lista las variables ausentes o vacías que faltan para los guiones elegidos", () => {
    const todas = requisitosEntorno(["pedidos"]);
    expect(variablesFaltantes(["pedidos"], {})).toEqual(todas);
    const completas = Object.fromEntries(todas.map((v) => [v, "x"]));
    expect(variablesFaltantes(["pedidos"], completas)).toEqual([]);
    const conVacio = { ...completas, META_APP_SECRET: "  ", CHANNELS: "" };
    expect(variablesFaltantes(["pedidos"], conVacio)).toEqual(["CHANNELS", "META_APP_SECRET"]);
    // Solo pide lo de los guiones elegidos (META_APP_SECRET no sale en familias).
    expect(variablesFaltantes(["familias"], completas)).toEqual([]);
    const sinSecreto = { ...completas };
    delete sinSecreto.META_APP_SECRET;
    expect(variablesFaltantes(["familias"], sinSecreto)).toEqual([]);
    expect(variablesFaltantes(["pedidos"], sinSecreto)).toEqual(["META_APP_SECRET"]);
  });

  it("cada guion con extras existe y .env.e2e.example cubre a todos los guiones", () => {
    const ejemplo = leerEnvEjemplo(path.join(RAIZ, ".env.e2e.example"));
    for (const nombre of Object.keys(ENTORNO_POR_GUION)) {
      expect(DISPONIBLES_REALES).toContain(nombre);
    }
    for (const nombre of DISPONIBLES_REALES) {
      expect(variablesFaltantes([nombre], ejemplo), nombre).toEqual([]);
    }
    expect(ejemplo.PEDIDOS).toBe("on");
    expect(ejemplo.CHANNELS).toBe("whatsapp,instagram,messenger,tiktok");
    expect(ejemplo.WA_MOCK_ENABLED).toBe("true");
    expect(ejemplo.BETTER_AUTH_SECRET?.length).toBeGreaterThanOrEqual(16);
    expect(Buffer.from(ejemplo.ENCRYPTION_KEY ?? "", "base64")).toHaveLength(32);
  });
});
