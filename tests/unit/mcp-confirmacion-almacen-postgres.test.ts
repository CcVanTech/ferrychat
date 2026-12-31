import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { build } from "esbuild";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { crearBdEfimera, type BdEfimera } from "./aux-bd-efimera";
import type { Llamada } from "@/server/mcp/herramientas";

/**
 * 137 — La aprobación humana guardada en Postgres: atada a la credencial, a la
 * petición exacta y a lo que se vio; de un solo uso también entre procesos.
 */
const SERVIDOR = process.env.POSTGRES_PRUEBAS_URL;
if (SERVIDOR) {
  Object.assign(process.env, {
    APP_BASE_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "mcp-test-secret-123456789",
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"), META_WEBHOOK_VERIFY_TOKEN: "mcp-test",
  });
}

const st = vi.hoisted(() => ({ vigente: true, turnos: [] as (() => boolean | Promise<boolean>)[] }));
vi.mock("@/server/mcp/vigencia", () => ({
  sigueVigente: async () => (st.turnos.length ? st.turnos.shift()!() : st.vigente),
}));

describe.skipIf(!SERVIDOR)("confirmaciones del MCP en Postgres", () => {
  let bd: BdEfimera | undefined;
  let m: typeof import("@/server/mcp/confirmacion");
  let db: ReturnType<typeof import("@/lib/db").getDb>;
  let schema: typeof import("@/lib/db").schema;
  let org: string;
  let usr: string;
  const proceso = path.resolve(`.tmp-consumir-confirmacion-${process.pid}.mjs`);

  beforeAll(async () => {
    bd = await crearBdEfimera(SERVIDOR!);
    // Sesiones con zona distinta de UTC: el vencimiento no puede depender de ella.
    (globalThis as unknown as { __ferrychatSql?: unknown }).__ferrychatSql = postgres(bd.url, {
      max: 10, onnotice: () => {}, connection: { TimeZone: "America/Mexico_City" },
    });
    await build({
      entryPoints: ["tests/fixtures/consumir-confirmacion.ts"], outfile: proceso, bundle: true,
      platform: "node", format: "esm", packages: "external", alias: { "@": "./src", "next/headers": "next/headers.js" }, logLevel: "warning",
    });
    const base = await import("@/lib/db");
    db = base.getDb();
    schema = base.schema;
    m = await import("@/server/mcp/confirmacion");
  }, 90_000);
  afterAll(async () => {
    rmSync(proceso, { force: true });
    await bd?.borrar();
  });
  beforeEach(async () => {
    st.vigente = true;
    st.turnos = [];
    org = `org_${randomUUID()}`;
    usr = `usr_${randomUUID()}`;
    await db.insert(schema.organization).values({ id: org, name: "QA" });
    await db.insert(schema.user).values({ id: usr, name: "Dueña", email: `${usr}@qa.test` });
  });

  const llamada = (body: unknown): Llamada => ({ handler: async () => new Response(), method: "PUT", path: "/api/v1/ai", body });
  const pedir = (extra: { credencialId?: string; body?: unknown } = {}) => ({
    origen: {
      organizationId: org, userId: usr, credencial: { tipo: "llave" as const, id: extra.credencialId ?? "ak_1" },
      alcance: "configure" as const, method: "PUT", path: "/api/v1/ai", moduloIa: true,
    },
    solicitante: "Llave de API «n8n»", herramienta: "save_ai_key", titulo: "Guardar la llave",
    llamada: llamada(extra.body ?? { provider: "openrouter", model: "m", token: "sk-or-secreto-1234" }),
  });
  async function solicitar(extra: Parameters<typeof pedir>[0] = {}) {
    const v = await m.resolverConfirmacion(pedir(extra));
    if (v.estado !== "pendiente") throw new Error(v.estado);
    return v.id;
  }
  const vista = async (id: string) => m.vistaDe((await m.solicitudDe(id, org, usr))!);
  const aprobar = async (id: string) => m.decidir(id, org, usr, true, (await vista(id)).version);
  const exigir = async (v: Awaited<ReturnType<typeof m.resolverConfirmacion>>) => {
    if (v.estado !== "aprobada") throw new Error(v.estado);
    await db.transaction((tx) => v.precondicion(tx));
  };
  const credencialIa = () => db.insert(schema.aiCredentials).values({
    id: `aic_${randomUUID()}`, organizationId: org, baseUrl: "https://usuario:CLAVE-EN-URL@ia.test", model: "antes",
    tokenCipher: "c", tokenIv: "iv-1", tokenTag: "t", tokenLast4: "9999",
  });
  const cambiarIa = (cambio: Record<string, string>) =>
    db.update(schema.aiCredentials).set(cambio).where(eq(schema.aiCredentials.organizationId, org));
  const filas = () => db.select().from(schema.mcpConfirmation).where(eq(schema.mcpConfirmation.organizationId, org));

  it("repetir la llamada no la aprueba; aprobada se gasta una sola vez", async () => {
    const id = await solicitar();
    expect(await solicitar()).toBe(id);
    expect((await aprobar(id)).resultado).toBe("aprobada");
    await expect(exigir(await m.resolverConfirmacion(pedir()))).resolves.toBeUndefined();
    expect((await m.resolverConfirmacion(pedir())).estado).toBe("pendiente");
  });

  it("solo decide la persona dueña, en su organización, y sobre lo que vio", async () => {
    const id = await solicitar();
    const { version } = await vista(id);
    expect((await m.decidir(id, org, "usr_otro", true, version)).resultado).toBe("no_existe");
    expect((await m.decidir(id, "org_ajena", usr, true, version)).resultado).toBe("no_existe");
    expect((await m.decidir(id, org, usr, true)).resultado).toBe("cambio");
    await credencialIa();
    expect((await m.decidir(id, org, usr, true, version)).resultado).toBe("cambio");
    expect((await m.solicitudDe(id, org, usr))?.cambioDesdeLaVista).toBe(true);
    expect((await aprobar(id)).resultado).toBe("aprobada");
  });

  it("si quien lo pidió ya no puede, no se enseña ni se decide", async () => {
    const id = await solicitar();
    st.vigente = false;
    expect(await m.consultar(id, org, usr)).toEqual({ acceso: false });
    expect((await m.decidir(id, org, usr, true, "x")).resultado).toBe("sin_acceso");
    expect((await m.decidir(id, org, usr, false)).resultado).toBe("sin_acceso");
    expect((await m.solicitudDe(id, org, usr))?.estado).toBe("pendiente");
  });

  it("perder el acceso mientras se lee no aprueba ni rechaza", async () => {
    const id = await solicitar();
    const { version } = await vista(id);
    for (const aprueba of [true, false]) {
      st.turnos = [() => true, () => false];
      expect((await m.decidir(id, org, usr, aprueba, version)).resultado).toBe("sin_acceso");
    }
    expect((await m.solicitudDe(id, org, usr))?.estado).toBe("pendiente");
  });

  it("dos decisiones a la vez: la que llega tarde no asigna nada", async () => {
    const id = await solicitar();
    const { version } = await vista(id);
    let soltar!: (v: boolean) => void;
    const espera = new Promise<boolean>((r) => (soltar = r));
    st.turnos = [() => true, () => true, () => true, () => espera];
    const primera = m.decidir(id, org, usr, true, version);
    const segunda = m.decidir(id, org, usr, false);
    const ganadora = await Promise.race([primera, segunda]);
    soltar(true);
    const resultados = (await Promise.all([primera, segunda])).map((r) => r.resultado);
    expect(resultados.filter((r) => r === "no_existe")).toHaveLength(1);
    expect((await m.solicitudDe(id, org, usr))?.estado).toBe(ganadora.resultado);
  });

  it("la precondición falla si lo aprobado cambió, incluida una llave con los mismos últimos 4", async () => {
    await credencialIa();
    await aprobar(await solicitar());
    const v = await m.resolverConfirmacion(pedir());
    await cambiarIa({ tokenIv: "iv-2" });
    const { PrecondicionIncumplida } = await import("@/server/peticion-interna");
    await expect(exigir(v)).rejects.toBeInstanceOf(PrecondicionIncumplida);
  });

  it("no vale para otros datos ni para otra credencial", async () => {
    await aprobar(await solicitar());
    for (const otra of [
      { body: { provider: "openrouter", model: "otro" } },
      { body: { provider: "openrouter", model: "m", token: "sk-or-OTRA-1234" } },
      { credencialId: "ak_otra" },
    ]) {
      expect((await m.resolverConfirmacion(pedir(otra))).estado).toBe("pendiente");
    }
    expect((await m.resolverConfirmacion(pedir())).estado).toBe("aprobada");
  });

  const reloj = sql`(clock_timestamp() at time zone 'UTC')`;
  const venceEn = (id: string, segundos: number) => db.update(schema.mcpConfirmation)
    .set({ expiresAt: sql`${reloj} + make_interval(secs => ${segundos})` }).where(eq(schema.mcpConfirmation.id, id));

  it("rechazada y caducada; las caducadas se borran al pedir otra", async () => {
    const [zona] = await db.execute<{ TimeZone: string }>(sql`show timezone`);
    expect(zona!.TimeZone).toBe("America/Mexico_City");
    const antes = Date.now();
    const id = await solicitar();
    const vida = (await m.solicitudDe(id, org, usr))!.expira - antes;
    expect(Math.abs(vida - m.VIDA_CONFIRMACION_MS)).toBeLessThan(30_000);
    await venceEn(id, -1);
    expect(await m.solicitudDe(id, org, usr)).toBeNull();
    expect((await m.decidir(id, org, usr, false)).resultado).toBe("no_existe");
    await solicitar({ body: { model: "otra" } });
    expect((await filas()).map((f) => f.id)).not.toContain(id);
    const otra = await solicitar();
    await m.decidir(otra, org, usr, false);
    expect((await m.resolverConfirmacion(pedir())).estado).toBe("rechazada");
  });

  const esperaUnBloqueo = async () => {
    for (let i = 0; i < 150; i++) {
      const [f] = await db.execute<{ n: number }>(sql`select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`);
      if (Number(f!.n) > 0) return;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error("nadie llegó a esperar el bloqueo");
  };
  /** Dentro de la transacción que bloquea: espera al otro y luego al vencimiento. */
  const hastaVencer = async (tx: Parameters<Parameters<typeof db.transaction>[0]>[0], id: string) => {
    await esperaUnBloqueo();
    await tx.execute(sql`select pg_sleep(greatest(0, extract(epoch from (expires_at - ${reloj}))) + 0.05)
      from mcp_confirmation where id = ${id}`);
  };
  const filaTomada = (id: string) => sql`select 1 from mcp_confirmation where id = ${id} for update`;
  const negocioTomado = () => sql`select pg_advisory_xact_lock(hashtextextended(${`mcp-confirmacion:${org}`}, 0))`;

  it("decidir: si la espera cruza el vencimiento, no se aprueba", async () => {
    const id = await solicitar();
    const { version } = await vista(id);
    await venceEn(id, 2);
    let resultado!: Promise<{ resultado: string }>;
    await db.transaction(async (tx) => {
      await tx.execute(filaTomada(id));
      resultado = m.decidir(id, org, usr, true, version);
      await hastaVencer(tx, id);
    });
    expect((await resultado).resultado).toBe("no_existe");
    expect((await filas())[0]!.state).toBe("pendiente");
  });

  it.each(["el bloqueo del negocio", "la fila"])("consumir: si la espera por %s cruza el vencimiento, no se gasta", async (que) => {
    const id = await solicitar();
    await aprobar(id);
    await venceEn(id, 1.5);
    let resultado!: ReturnType<typeof m.resolverConfirmacion>;
    await db.transaction(async (tx) => {
      await tx.execute(que === "la fila" ? filaTomada(id) : negocioTomado());
      resultado = m.resolverConfirmacion(pedir());
      await hastaVencer(tx, id);
    });
    const v = await resultado;
    expect(v.estado).toBe("pendiente");
    expect(v.estado === "pendiente" && v.id).not.toBe(id);
  });

  it("volver a pedir no gasta la aprobación nueva; la siguiente llamada sí", async () => {
    const id = await solicitar();
    await aprobar(id);
    expect(await m.volverAPedir(pedir())).toMatchObject({ estado: "ya_aprobada", id });
    expect((await filas())[0]!.state).toBe("aprobada");
    expect((await m.resolverConfirmacion(pedir())).estado).toBe("aprobada");
    const nueva = await m.volverAPedir(pedir());
    expect(nueva.estado).toBe("pendiente");
    expect((await filas())[0]!.changed).toBe(true);
    await m.decidir((nueva as { id: string }).id, org, usr, false);
    expect((await m.volverAPedir(pedir())).estado).toBe("rechazada");
    expect(await filas()).toHaveLength(1);
  });

  it("una solicitud que ya no se puede descifrar se pide de nuevo, sin error", async () => {
    const id = await solicitar();
    await aprobar(id);
    await db.update(schema.mcpConfirmation).set({ requestTag: Buffer.alloc(16).toString("base64") })
      .where(eq(schema.mcpConfirmation.id, id));
    expect(await m.consultar(id, org, usr)).toBeNull();
    const v = await m.resolverConfirmacion(pedir());
    expect(v.estado).toBe("pendiente");
    expect((await filas()).map((f) => f.id)).toEqual([(v as { id: string }).id]);
  });

  it("tras rotar ENCRYPTION_KEY las anteriores no ocupan cupo y su enlace no falla", async () => {
    const ids: string[] = [];
    for (let i = 0; i < m.MAX_POR_CREDENCIAL; i++) ids.push(await solicitar({ body: { model: String(i) } }));
    expect((await m.resolverConfirmacion(pedir({ body: { model: "de más" } }))).estado).toBe("saturada");
    vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
    vi.resetModules();
    try {
      const rotada = await import("@/server/mcp/confirmacion");
      expect(await rotada.consultar(ids[0]!, org, usr)).toBeNull();
      expect((await rotada.decidir(ids[0]!, org, usr, true, "x")).resultado).toBe("no_existe");
      const v = await rotada.resolverConfirmacion(pedir({ body: { model: "0" } }));
      expect(v.estado).toBe("pendiente");
      expect((await filas()).map((f) => f.id)).toEqual([(v as { id: string }).id]);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it("ni la base ni la pantalla guardan secretos en claro", async () => {
    await credencialIa();
    const id = await solicitar({
      body: { provider: "openai_compatible", model: "m", token: "sk-or-secreto-1234", baseUrl: "https://u:CLAVE-EN-URL@ia.test" },
    });
    const enBase = JSON.stringify(await filas());
    const [s, { detalle }] = [(await m.solicitudDe(id, org, usr))!, await vista(id)];
    for (const texto of [enBase, JSON.stringify([s, detalle])]) {
      expect(texto).not.toContain("sk-or-secreto");
      expect(texto).not.toContain("CLAVE-EN-URL");
    }
    expect(JSON.stringify(detalle)).not.toContain("iv-1");
    expect(detalle).toContainEqual({ etiqueta: "Llave de IA", valor: "••••1234" });
    expect(detalle[0]).toMatchObject({ etiqueta: "Proveedor de IA (ahora)" });
    expect(detalle).toContainEqual({ etiqueta: "Dirección del proveedor", valor: "https://ia.test" });
    expect(s.solicitante).toContain("n8n");
  });

  it("dos procesos del sistema: la solicitud sigue y la aprobación la gasta uno solo", async () => {
    const id = await solicitar();
    await aprobar(id);
    const { llamada: { handler: _handler, ...llamadaPlana }, ...resto } = pedir();
    const entrada = JSON.stringify({ ...resto, llamada: llamadaPlana });
    const hijos: ChildProcess[] = [];
    const mensaje = (h: ChildProcess) => new Promise<unknown>((ok, mal) => {
      const fallo = (codigo: number | null) => mal(new Error(`el proceso salió con ${codigo}`));
      h.once("exit", fallo);
      h.once("message", (m) => {
        h.off("exit", fallo);
        ok(m);
      });
    });
    try {
      for (let i = 0; i < 2; i++) {
        hijos.push(spawn(process.execPath, [proceso, entrada], { stdio: ["ignore", "inherit", "inherit", "ipc"] }));
      }
      expect(await Promise.all(hijos.map(mensaje))).toEqual(["listo", "listo"]);
      const respuestas = hijos.map(mensaje);
      for (const h of hijos) h.send(6);
      const veredictos = (await Promise.all(respuestas)).flat() as { estado: string; id?: string }[];
      expect(veredictos).toHaveLength(12);
      expect(veredictos.filter((v) => v.estado === "aprobada")).toHaveLength(1);
      expect(new Set(veredictos.flatMap((v) => (v.estado === "pendiente" ? [v.id] : []))).size).toBe(1);
    } finally {
      for (const h of hijos) if (h.exitCode === null) h.kill();
    }
  }, 60_000);

  it("la confirmación enseña el destino que de verdad se usará", async () => {
    const { detalle } = await vista(await solicitar({ body: { provider: "openrouter", model: "m", baseUrl: "https://ignorada.test" } }));
    expect(detalle).toContainEqual({ etiqueta: "Dirección del proveedor", valor: "https://openrouter.ai/api" });
  });

  it("topes de tamaño, por credencial y en total, también a la vez", async () => {
    expect((await m.resolverConfirmacion(pedir({ body: { model: "x".repeat(m.MAX_PETICION) } }))).estado).toBe("demasiado_grande");
    const mias = await Promise.all(
      Array.from({ length: m.MAX_POR_CREDENCIAL + 5 }, (_, i) => m.resolverConfirmacion(pedir({ body: { model: String(i) } }))),
    );
    expect(mias.filter((v) => v.estado === "pendiente")).toHaveLength(m.MAX_POR_CREDENCIAL);
    for (let i = m.MAX_POR_CREDENCIAL; i < m.MAX_EN_TOTAL; i++) await solicitar({ credencialId: `ak_t${i}` });
    expect((await m.resolverConfirmacion(pedir({ credencialId: "ak_de_mas" }))).estado).toBe("saturada");
    const [f] = await db.execute<{ n: number }>(sql`select count(*)::int as n from mcp_confirmation where organization_id = ${org}`);
    expect(Number(f!.n)).toBe(m.MAX_EN_TOTAL);
  }, 60_000);
});
