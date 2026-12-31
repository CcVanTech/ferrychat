import { resetRateLimit } from "@/lib/rate-limit";
import { readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";
import { definicionDe, PERMISOS, type Permiso } from "@/lib/permisos/catalogo";
import { PERMISOS_PERFIL } from "@/lib/permisos/perfiles";
import { reglaCumplida, clasificarRuta, SESION, V1 } from "@/lib/permisos/superficies";
import type { Efectivos } from "@/server/permisos/efectivos";

/**
 * 098 — Petición directa a los handlers reales con cada perfil: lo que la tabla
 * niega responde 403 antes de tocar datos. La base está cortada a propósito:
 * si una guarda faltara, el handler no devolvería 403.
 */

const st = vi.hoisted(() => ({
  sesion: null as SessionContext | null,
  permisos: [] as string[],
  perfil: "personalizado",
  modulo: true,
}));

vi.mock("@/lib/auth/session", () => {
  class UnauthorizedError extends Error {}
  return {
    UnauthorizedError,
    requireSession: async () => st.sesion,
    getSessionOrNull: async () => st.sesion,
    sesionDeCabeceras: async () => st.sesion,
  };
});
vi.mock("@/lib/db", async (orig) => ({
  schema: (await orig<typeof import("@/lib/db")>()).schema,
  // Solo se puede anotar el uso de la llave; leer datos revienta.
  getDb: () => ({
    update: () => ({ set: () => ({ where: () => Promise.resolve() }) }),
    select: () => { throw new Error("sin base"); },
    transaction: () => { throw new Error("sin base"); },
  }),
}));
vi.mock("@/server/agent/estado", () => ({
  moduloAgenteActivado: async () => st.modulo,
  politicaModuloAgente: async () => ({ activo: st.modulo, estado: st.modulo ? "activado" : "deshabilitado" }),
}));
vi.mock("@/server/bot/auth", () => ({ resolveInstanceOrg: async () => "org_a" }));
vi.mock("@/server/oauth/servidor", () => ({ accesoPorValor: async () => null, registrarUsoGrant: async () => {} }));
vi.mock("@/server/api-v1/llaves", async (orig) => ({
  ...await orig<typeof import("@/server/api-v1/llaves")>(),
  llavePorValor: async () => ({
    id: "ak_1", organizationId: "org_a", prefix: "vk_aaaaaaa", last4: "aaaa", name: "n8n",
    scopes: ["read", "operate", "send", "configure"], createdByUserId: "usr_a",
  }),
}));
vi.mock("@/server/permisos/politica", async (orig) => ({
  ...await orig<typeof import("@/server/permisos/politica")>(),
  // La llave trae los cuatro alcances: solo quedan los permisos de la persona.
  cargarPolitica: async () => efectivos(
    st.perfil,
    (st.permisos as Permiso[]).filter((p) => definicionDe(p).credencial?.length),
  ),
}));

import { HERRAMIENTAS } from "@/server/mcp/herramientas";
import { responderMcp } from "@/server/mcp/servidor";

function efectivos(perfil: string, permitidos: Permiso[]) {
  return { perfil, rolBase: "member", permitidos } as unknown as Efectivos;
}

const PERFILES: Record<string, { perfil: string; permisos: Permiso[] }> = {
  admin: { perfil: "admin", permisos: [...PERMISOS_PERFIL.admin] },
  supervisor: { perfil: "supervisor", permisos: [...PERMISOS_PERFIL.supervisor] },
  vendedor: { perfil: "vendedor", permisos: [...PERMISOS_PERFIL.vendedor] },
  bodega: { perfil: "bodega", permisos: [...PERMISOS_PERFIL.bodega] },
  "personalizado vacío": { perfil: "personalizado", permisos: [] },
  "sin asignar": { perfil: "sin_asignar", permisos: [] },
  desconocido: { perfil: "desconocido", permisos: [] },
};

function entrarComo(nombre: string) {
  const { perfil, permisos } = PERFILES[nombre]!;
  st.perfil = perfil;
  st.permisos = permisos;
  st.sesion = { organizationId: "org_a", userId: "usr_a", role: "member", efectivos: efectivos(perfil, permisos) };
}

type Metodo = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

async function llamar(patron: string, metodo: Metodo, body?: unknown, query = "") {
  const dir = patron.replace(/:(\w+)/g, "[$1]");
  const modulo = await import(resolve("src/app/api", dir, "route.ts")) as Record<string, (r: Request, c: unknown) => Promise<Response>>;
  const url = `https://crm.test/api/${patron.replace(/:(\w+)/g, "x_$1")}${query}`;
  const nombres = [...patron.matchAll(/:(\w+)/g)].map((m) => m[1]!);
  return modulo[metodo]!(
    new Request(url, {
      method: metodo,
      headers: { authorization: `Bearer vk_${"a".repeat(40)}`, "content-type": "application/json" },
      body: metodo === "GET" || metodo === "DELETE" ? undefined : JSON.stringify(body ?? {}),
    }),
    { params: Promise.resolve(Object.fromEntries(nombres.map((n) => [n, `x_${n}`]))) },
  );
}

const operaciones = (tabla: typeof SESION) => Object.entries(tabla).flatMap(([patron, metodos]) =>
  Object.entries(metodos).map(([metodo, regla]) => ({ patron, metodo: metodo as Metodo, regla: regla! })));

beforeEach(() => {
  for (const [k, v] of Object.entries({
    PEDIDOS: "on", AGENDA: "on", API_V1: "on", ATRIBUCION: "on",
    CHANNELS: "whatsapp,instagram,messenger,tiktok", APP_BASE_URL: "https://crm.test",
    // Sintéticas: algunas banderas se leen junto con el resto del entorno.
    DATABASE_URL: "postgres://nadie@127.0.0.1:1/nada", BETTER_AUTH_SECRET: "secreto-solo-de-pruebas",
    ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"), META_WEBHOOK_VERIFY_TOKEN: "verificacion",
  })) vi.stubEnv(k, v);
  st.modulo = true;
  // 137 — Un `tools/call` denegado también cuenta contra el límite.
  resetRateLimit();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe.each(Object.keys(PERFILES))("098 — %s por petición directa", (nombre) => {
  const conPerfil = !["sin asignar", "desconocido"].includes(nombre);

  it("toda ruta de sesión que la tabla le niega responde 403", async () => {
    entrarComo(nombre);
    const tiene = (p: Permiso) => PERFILES[nombre]!.permisos.includes(p);
    const negadas = operaciones(SESION).filter((o) => o.regla !== "gestion" && !reglaCumplida(o.regla, tiene, conPerfil));
    for (const { patron, metodo } of negadas) {
      expect((await llamar(patron, metodo)).status, `${metodo} ${patron}`).toBe(403);
    }
  }, 30_000);

  it("toda ruta v1 que la tabla le niega responde 403 con la llave más amplia", async () => {
    entrarComo(nombre);
    const tiene = (p: Permiso) => PERFILES[nombre]!.permisos.includes(p) && !!definicionDe(p).credencial?.length;
    const negadas = operaciones(V1).filter((o) => !reglaCumplida(o.regla, tiene, conPerfil));
    for (const { patron, metodo } of negadas) {
      expect((await llamar(patron, metodo)).status, `${metodo} ${patron}`).toBe(403);
    }
  }, 30_000);

  it("MCP: tools/call deniega exactamente lo que tools/list no ofrece", async () => {
    entrarComo(nombre);
    const rpc = async (method: string, params?: unknown) => {
      const res = await responderMcp(new Request("https://crm.test/api/v1/mcp", {
        method: "POST",
        headers: { authorization: `Bearer vk_${"a".repeat(40)}`, "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }));
      return { status: res.status, texto: await res.text() };
    };
    const lista = await rpc("tools/list");
    if (lista.status !== 200) {
      expect(lista.status).toBe(403);
      return;
    }
    const ofrecidas = new Set((JSON.parse(lista.texto) as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name));
    for (const t of HERRAMIENTAS) {
      const args = Object.fromEntries((t.inputSchema.required ?? []).map((r) => [r, "x"]));
      const { texto } = await rpc("tools/call", { name: t.name, arguments: args });
      expect(texto.includes("insufficient_scope"), t.name).toBe(!ofrecidas.has(t.name));
    }
  }, 30_000);
});

describe("098 — negativas que no dependen de la tabla", () => {
  const casos: [string, Metodo, unknown?][] = [
    ["inventory/:id", "PATCH", { priceMinor: 1 }],
    ["inventory/:id", "PATCH", { taxRateBps: null }],
    ["inventory/:id/adjust", "POST"],
    ["inventory/:id/restock", "POST"],
    ["inventory/import/apply", "POST"],
    ["inventory/export.csv", "GET"],
    ["inventory/movements/export.csv", "GET"],
    ["inventory/imports/:id/backup.csv", "GET"],
    ["analytics/sales", "GET"],
    ["settings/company", "PUT"],
    ["settings/whatsapp", "GET"],
    ["settings/team/permisos/revision", "POST"],
    ["agent/profile", "PUT"],
    ["contacts/import", "POST"],
    ["orders/:id/refunds", "POST"],
    ["inventory/:id/impuestos", "GET"],
    ["inventory/:id/impuestos", "PUT"],
    ["settings/payments/collection-mode", "PUT"],
  ];

  it("Vendedor: ni precios, IVA, existencias, exportaciones, resultados ni configuración", async () => {
    entrarComo("vendedor");
    // La gestión de perfiles la niega su propia guarda (owner), que necesita base.
    for (const [patron, metodo, body] of casos.filter(([p]) => !p.startsWith("settings/team/permisos"))) {
      expect((await llamar(patron, metodo, body)).status, `${metodo} ${patron}`).toBe(403);
    }
  }, 30_000);

  it("Bodega: ni saldos, ni impuestos, ni avisos o responsable de cobro", async () => {
    entrarComo("bodega");
    for (const [patron, metodo] of [
      ["orders/collection-alerts", "GET"], ["orders/:id/collection-responsible", "PATCH"],
      ["inventory/:id/impuestos", "GET"], ["orders/:id", "GET"], ["conversations/resumen", "GET"],
    ] as const) {
      expect((await llamar(patron, metodo)).status, `${metodo} ${patron}`).toBe(403);
    }
  });

  it("un admin rebajado a otro perfil no conserva devoluciones por su rol base", async () => {
    entrarComo("vendedor");
    st.sesion!.role = "admin";
    expect((await llamar("orders/:id/refunds", "POST")).status).toBe(403);
  });

  it("Bodega: no filtra por precio ni saldo, ni busca movimientos por pedido", async () => {
    entrarComo("bodega");
    expect((await llamar("inventory", "GET", undefined, "?precioMin=1")).status).toBe(403);
    expect((await llamar("inventory", "GET", undefined, "?orden=precio")).status).toBe(403);
    expect((await llamar("orders/shipments", "GET", undefined, "?conSaldo=true")).status).toBe(403);
    expect((await llamar("inventory/movements", "GET", undefined, "?q=ord")).status).toBe(403);
  });

  it("una ruta o método que la tabla no conoce se deniega", () => {
    expect(clasificarRuta(SESION, "/api/ruta-nueva", "GET")).toBeUndefined();
    expect(clasificarRuta(SESION, "/api/contacts", "DELETE")).toBeUndefined();
    expect(reglaCumplida(undefined, () => true, true)).toBe(false);
    expect(PERMISOS.length).toBeGreaterThan(0);
  });

  it("con la bandera apagada responde 404 y no 403, aun sin permisos", async () => {
    entrarComo("personalizado vacío");
    for (const k of ["PEDIDOS", "AGENDA", "API_V1", "ATRIBUCION", "CHANNELS"]) vi.stubEnv(k, "");
    st.modulo = false;
    const { banderaAusente } = await import("@/server/permisos/guardas");
    const modulo = ["agent", "kb", "lab", "analytics/bot", "onboarding/status", "settings/ai"];
    const apagadas = [...operaciones(SESION), ...operaciones(V1)].filter(({ patron, regla }) =>
      regla !== "gestion" && (banderaAusente(`/api/${patron}`) ||
        modulo.some((m) => patron === m || patron.startsWith(`${m}/`))));
    expect(apagadas.length).toBeGreaterThan(50);
    for (const { patron, metodo } of apagadas) {
      expect((await llamar(patron, metodo)).status, `${metodo} ${patron}`).toBe(404);
    }
  }, 30_000);
});

describe("098 — páginas clasificadas", () => {
  it("cada página pasa por la guarda o está exenta a propósito", async () => {
    const { readFileSync } = await import("node:fs");
    const paginas = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? paginas(join(dir, e.name)) : e.name === "page.tsx" ? [join(dir, e.name)] : []);
    // Entrada, sin acceso, consentimiento OAuth (guarda propia) y la demo de campañas (solo con mocks).
    const exentas = ["page.tsx", "sin-acceso/page.tsx", "campaigns/page.tsx",
      "(auth)/cambiar-contrasena/page.tsx", "(auth)/login/page.tsx", "(auth)/register/page.tsx", "(auth)/oauth/authorize/page.tsx",
      // 137 — Como el consentimiento: valida sesión y dueño de la solicitud ella misma.
      "(auth)/oauth/confirmar/[id]/page.tsx"];
    const sinGuarda = paginas("src/app")
      .filter((f) => !readFileSync(f, "utf8").includes("await sesionParaPagina("))
      .map((f) => relative("src/app", f));
    expect(sinGuarda.sort()).toEqual(exentas.sort());
  });
});
