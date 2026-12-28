import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/orders/labels/route";
import { requireSession } from "@/lib/auth/session";
import { CLAVE_INCLUIR_COBRO, guardarIncluirCobro, instruccionDeCobro, leerIncluirCobro } from "@/lib/etiquetas";
import { PERMISOS_PERFIL, PERFILES_SISTEMA } from "@/lib/permisos/perfiles";
import { evaluar, type Sujeto } from "@/lib/permisos/evaluar";
import { validarExcepcion } from "@/lib/permisos/excepciones";
import { datosParaEtiquetas } from "@/server/orders/etiquetas";

vi.mock("@/lib/auth/session", () => ({ requireSession: vi.fn(), UnauthorizedError: class extends Error {} }));
vi.mock("@/server/orders/etiquetas", () => ({ datosParaEtiquetas: vi.fn() }));

const pedido = { collectionMode: "contraentrega", totalMinor: 11_500, pagadoMinor: 4_000, currency: "USD" };

describe("128 · instrucción de cobro", () => {
  it("contraentrega con saldo: el importe solo con permiso", () => {
    expect(instruccionDeCobro(pedido, true)).toEqual({ saldoMinor: 7_500, currency: "USD" });
    expect(instruccionDeCobro(pedido, false)).toEqual({});
  });

  it.each([
    ["pagado", { pagadoMinor: 11_500 }],
    ["sobrepagado", { pagadoMinor: 20_000 }],
    ["total cero", { totalMinor: 0, pagadoMinor: 0 }],
    ["anticipado", { collectionMode: "anticipado" }],
    ["crédito", { collectionMode: "credito" }],
    ["legado", { collectionMode: null }],
  ])("%s: nada", (_, cambio) => {
    expect(instruccionDeCobro({ ...pedido, ...cambio }, true)).toBeUndefined();
    expect(instruccionDeCobro({ ...pedido, ...cambio }, false)).toBeUndefined();
  });

  it("la preferencia es un booleano, apagada de inicio y a prueba de almacenamiento bloqueado", () => {
    const datos = new Map<string, string>();
    const almacen = () => ({ getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) });
    expect(leerIncluirCobro(almacen)).toBe(false);
    guardarIncluirCobro(almacen, true);
    expect([...datos]).toEqual([[CLAVE_INCLUIR_COBRO, "1"]]);
    expect(leerIncluirCobro(almacen)).toBe(true);
    const bloqueado = () => { throw new Error("SecurityError"); };
    expect(leerIncluirCobro(bloqueado)).toBe(false);
    expect(() => guardarIncluirCobro(bloqueado, true)).not.toThrow();
  });
});

describe("128 · permiso «Ver saldo en etiquetas de contraentrega»", () => {
  const instancia = { organizacionId: "org", modulos: { pedidos: true, agenda: true, api: true } };
  const sujeto = (clave: (typeof PERFILES_SISTEMA)[number], excepciones: Sujeto["excepciones"] = []): Sujeto => ({
    usuarioId: "u", membresia: { organizacionId: "org", rolBase: "member" }, perfil: { tipo: "sistema", clave }, excepciones,
  });
  const puede = (s: Sujeto) => evaluar(s, "etiquetas.ver_saldo", instancia).permitido;

  it("lo traen los cuatro perfiles predefinidos y se retira por excepción", () => {
    for (const clave of PERFILES_SISTEMA) {
      expect(puede(sujeto(clave)), clave).toBe(true);
      expect(puede(sujeto(clave, [{ permiso: "etiquetas.ver_saldo", efecto: "denegar" }])), clave).toBe(false);
    }
    expect(validarExcepcion({ tipo: "sistema", clave: "bodega" }, "etiquetas.ver_saldo", "denegar")).toEqual({ ok: true });
  });

  it("no abre importes a Bodega y sin «Operar envíos» no surte efecto", () => {
    for (const p of ["pedidos.ver", "inventario.precios", "abonos.registrar"] as const) expect(PERMISOS_PERFIL.bodega.has(p), p).toBe(false);
    expect(puede(sujeto("bodega", [{ permiso: "envios.operar", efecto: "denegar" }]))).toBe(false);
  });
});

describe("128 · la ruta de etiquetas", () => {
  const sesion = vi.mocked(requireSession);
  const cargar = vi.mocked(datosParaEtiquetas);
  const pedir = (consulta: string) => GET(new Request(`http://localhost/api/orders/labels?${consulta}`));
  const efectivos = (...permitidos: string[]) => ({ permitidos }) as never;

  beforeEach(() => {
    vi.stubEnv("PEDIDOS", "on");
    cargar.mockReset().mockResolvedValue({ etiquetas: [], noEncontrados: [] } as never);
    sesion.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["con el permiso", ["envios.operar", "pedidos.ver", "etiquetas.ver_saldo"], true],
    ["sin el permiso, aunque el rol sea owner o vea pedidos", ["envios.operar", "pedidos.ver"], false],
  ])("%s", async (_, permitidos, verSaldo) => {
    sesion.mockResolvedValue({ organizationId: "org", userId: "u", role: "owner", efectivos: efectivos(...permitidos) });
    await pedir("ids=ord_1&cobro=1");
    expect(cargar).toHaveBeenCalledWith("org", ["ord_1"], { verSaldo });
  });

  it("sin pedirlo no viaja instrucción, ni se admite otro valor", async () => {
    sesion.mockResolvedValue({ organizationId: "org", userId: "u", role: "member", efectivos: efectivos("envios.operar", "pedidos.ver", "etiquetas.ver_saldo") });
    await pedir("ids=ord_1");
    expect(cargar).toHaveBeenCalledWith("org", ["ord_1"], undefined);
    expect((await pedir("ids=ord_1&cobro=true")).status).toBe(422);
  });

  it("sin perfiles aplicados sale el saldo, como hoy los importes", async () => {
    sesion.mockResolvedValue({ organizationId: "org", userId: "u", role: "member" });
    await pedir("ids=ord_1&cobro=1");
    expect(cargar).toHaveBeenCalledWith("org", ["ord_1"], { verSaldo: true });
  });
});
