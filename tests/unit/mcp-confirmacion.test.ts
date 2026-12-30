import { beforeEach, describe, expect, it, vi } from "vitest";

/** 137 — La aprobación humana: atada a la credencial, a la petición exacta y a lo que se vio; de un solo uso. */
const st = vi.hoisted(() => ({
  filas: [] as Record<string, unknown>[], vigente: true, lecturas: 0,
  /** Lo que verá cada lectura, en orden; y respuestas de vigencia con las que cruzar decisiones. */
  porLectura: [] as Record<string, unknown>[][], turnos: [] as (() => boolean | Promise<boolean>)[],
}));
vi.mock("@/lib/db", async (original) => {
  const consulta = () => {
    st.lecturas++;
    const filas = st.porLectura.shift() ?? st.filas;
    const q = { from: () => q, where: () => q, limit: () => q, for: () => q, then: (r: (f: unknown) => unknown) => r(filas) };
    return q;
  };
  return { ...(await original<typeof import("@/lib/db")>()), getDb: () => ({ select: consulta }) };
});
vi.mock("@/server/mcp/vigencia", () => ({
  sigueVigente: async () => (st.turnos.length ? st.turnos.shift()!() : st.vigente),
}));

import {
  argumentosInvalidos, consultar, decidir, MAX_EN_TOTAL, MAX_PETICION, MAX_POR_CREDENCIAL, resolverConfirmacion,
  solicitudDe, VIDA_CONFIRMACION_MS, vistaDe,
} from "@/server/mcp/confirmacion";
import { PrecondicionIncumplida } from "@/server/peticion-interna";
import type { Llamada } from "@/server/mcp/herramientas";

const llamada = (body: unknown, extra: Partial<Llamada> = {}): Llamada => ({
  handler: async () => new Response(), method: "PUT", path: "/api/v1/ai", body, ...extra,
});
let n = 0;
const org = () => `org_${n}`;
const fila = { provider: "openrouter", model: "antes", baseUrl: "https://x", tokenLast4: "9999", tokenIv: "iv-1" };
function pedir(extra: { credencialId?: string; body?: unknown } = {}) {
  return {
    origen: {
      organizationId: org(), userId: "usr_1", credencial: { tipo: "llave" as const, id: extra.credencialId ?? `ak_${n}` },
      alcance: "configure" as const, method: "PUT", path: "/api/v1/ai", moduloIa: true,
    },
    solicitante: "Llave de API «n8n»", herramienta: "save_ai_key", titulo: "Guardar la llave",
    llamada: llamada(extra.body ?? { provider: "openrouter", model: "m", token: "sk-or-secreto-1234" }),
  };
}
function solicitar(extra: Parameters<typeof pedir>[0] = {}, ahora?: number) {
  const v = resolverConfirmacion(pedir(extra), ahora);
  if (v.estado !== "pendiente") throw new Error(v.estado);
  return v.id;
}
const vista = (id: string) => vistaDe(solicitudDe(id, org(), "usr_1")!);
const aprobar = async (id: string) => decidir(id, org(), "usr_1", true, (await vista(id)).version);
const exigir = async (v: ReturnType<typeof resolverConfirmacion>) => {
  if (v.estado !== "aprobada") throw new Error(v.estado);
  const q = { from: () => q, where: () => q, limit: () => q, for: () => q, then: (r: (f: unknown) => unknown) => r(st.filas) };
  await v.precondicion({ select: () => q } as never);
};

beforeEach(() => {
  n++;
  st.filas = [];
  st.vigente = true;
  st.lecturas = 0;
  st.porLectura = [];
  st.turnos = [];
});

describe("confirmación del MCP", () => {
  it("repetir la llamada no la aprueba; aprobada se gasta una sola vez", async () => {
    const id = solicitar();
    expect(solicitar()).toBe(id);
    expect((await aprobar(id)).resultado).toBe("aprobada");
    await expect(exigir(resolverConfirmacion(pedir()))).resolves.toBeUndefined();
    expect(resolverConfirmacion(pedir()).estado).toBe("pendiente");
  });

  it("solo decide la persona dueña, en su organización, y sobre lo que vio", async () => {
    const id = solicitar();
    const { version } = await vista(id);
    expect((await decidir(id, org(), "usr_otro", true, version)).resultado).toBe("no_existe");
    expect((await decidir(id, "org_ajena", "usr_1", true, version)).resultado).toBe("no_existe");
    expect((await decidir(id, org(), "usr_1", true)).resultado).toBe("cambio");
    st.filas = [fila];
    expect((await decidir(id, org(), "usr_1", true, version)).resultado).toBe("cambio");
    expect((await aprobar(id)).resultado).toBe("aprobada");
  });

  it("si quien lo pidió ya no puede, no se lee ni se decide nada", async () => {
    const id = solicitar();
    st.vigente = false;
    st.lecturas = 0;
    expect(await consultar(id, org(), "usr_1")).toEqual({ acceso: false });
    expect((await decidir(id, org(), "usr_1", true, "x")).resultado).toBe("sin_acceso");
    expect((await decidir(id, org(), "usr_1", false)).resultado).toBe("sin_acceso");
    expect(st.lecturas).toBe(0);
    expect(solicitudDe(id, org(), "usr_1")?.estado).toBe("pendiente");
  });

  it("dos decisiones a la vez sobre versiones distintas: la que llega tarde no asigna nada", async () => {
    const id = solicitar();
    const nueva = [{ ...fila, model: "despues", tokenIv: "iv-2" }];
    st.porLectura = [[fila], nueva];
    const v1 = (await vista(id)).version;
    const v2 = (await vista(id)).version;
    expect(v1).not.toBe(v2);
    // Las dos pasan la primera vigencia y leen (cada una su versión); la última comprobación de la
    // segunda se suelta cuando la primera ya decidió.
    let soltar!: (v: boolean) => void;
    const espera = new Promise<boolean>((r) => (soltar = r));
    st.porLectura = [[fila], nueva];
    st.turnos = [() => true, () => true, () => true, () => espera];
    const primera = decidir(id, org(), "usr_1", true, v1);
    const segunda = decidir(id, org(), "usr_1", true, v2);
    expect((await primera).resultado).toBe("aprobada");
    soltar(true);
    expect((await segunda).resultado).toBe("no_existe");
    const s = solicitudDe(id, org(), "usr_1")!;
    expect([s.estado, s.versionAprobada, s.cambioDesdeLaVista]).toEqual(["aprobada", v1, undefined]);
  });

  it("perder el acceso mientras se lee no aprueba ni rechaza", async () => {
    const id = solicitar();
    const { version } = await vista(id);
    for (const aprueba of [true, false]) {
      st.turnos = [() => true, () => false];
      expect((await decidir(id, org(), "usr_1", aprueba, version)).resultado).toBe("sin_acceso");
    }
    const s = solicitudDe(id, org(), "usr_1")!;
    expect([s.estado, s.versionAprobada]).toEqual(["pendiente", undefined]);
  });

  it("la precondición falla si lo aprobado cambió, incluida una llave con los mismos últimos 4", async () => {
    st.filas = [fila];
    await aprobar(solicitar());
    const v = resolverConfirmacion(pedir());
    st.filas = [{ ...fila, tokenIv: "iv-2" }];
    await expect(exigir(v)).rejects.toBeInstanceOf(PrecondicionIncumplida);
  });

  it("no vale para otros datos ni para otra credencial", async () => {
    await aprobar(solicitar());
    expect(resolverConfirmacion(pedir({ body: { provider: "openrouter", model: "otro" } })).estado).toBe("pendiente");
    expect(resolverConfirmacion(pedir({ body: { provider: "openrouter", model: "m", token: "sk-or-OTRA-1234" } })).estado).toBe("pendiente");
    expect(resolverConfirmacion(pedir({ credencialId: "ak_otra" })).estado).toBe("pendiente");
    expect(resolverConfirmacion(pedir()).estado).toBe("aprobada");
  });

  it("rechazada y caducada", async () => {
    const ahora = Date.now();
    const id = solicitar({}, ahora);
    expect(solicitudDe(id, org(), "usr_1", ahora + VIDA_CONFIRMACION_MS)).toBeNull();
    const otra = solicitar();
    await decidir(otra, org(), "usr_1", false);
    expect(resolverConfirmacion(pedir()).estado).toBe("rechazada");
  });

  it("los argumentos se validan con los esquemas reales", () => {
    expect(argumentosInvalidos("save_ai_key", llamada({ provider: "openrouter", model: "m" }))).toBeNull();
    for (const [herramienta, l] of [
      ["save_ai_key", llamada({ provider: "otro", model: "m" })],
      ["load_role", llamada({ role: "inventado" })],
      ["update_agent_config", llamada({ instructions: "x".repeat(8001) })],
      ["update_agent_config", llamada({ enabled: "sí" })],
      ["delete_knowledge", llamada(undefined, { params: { id: "../x" } })],
      ["delete_pipeline_stage", llamada(undefined, { params: { id: "st_1" }, query: { moveTo: "st_1" } })],
    ] as const) {
      expect(argumentosInvalidos(herramienta, l), herramienta).not.toBeNull();
    }
  });

  it("ni la solicitud ni la pantalla guardan la llave completa; muestran quién la pide y lo que hay hoy", async () => {
    st.filas = [fila];
    const id = solicitar();
    const s = solicitudDe(id, org(), "usr_1")!;
    const { detalle } = await vista(id);
    expect(s.solicitante).toContain("n8n");
    expect(JSON.stringify([s, detalle])).not.toContain("sk-or-secreto");
    expect(JSON.stringify(detalle)).not.toContain("iv-1");
    expect(detalle).toContainEqual({ etiqueta: "Llave de IA", valor: "••••1234" });
    expect(detalle[0]).toMatchObject({ etiqueta: "Proveedor de IA (ahora)" });
  });

  it("topes de tamaño, por credencial y en total", () => {
    expect(resolverConfirmacion(pedir({ body: { model: "x".repeat(MAX_PETICION) } })).estado).toBe("demasiado_grande");
    const mias = Array.from({ length: MAX_POR_CREDENCIAL + 5 }, (_, i) => resolverConfirmacion(pedir({ body: { model: String(i) } })));
    expect(mias.filter((v) => v.estado === "pendiente")).toHaveLength(MAX_POR_CREDENCIAL);
    const resto = Array.from({ length: MAX_EN_TOTAL }, (_, i) =>
      resolverConfirmacion(pedir({ credencialId: `ak_${n}_${i}`, body: { model: "t" } })));
    expect(resto.some((v) => v.estado === "saturada")).toBe(true);
  });
});
