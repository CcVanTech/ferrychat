/**
 * `--aislado`: cada trabajador corre su propia app (`next dev` en un puerto
 * libre, con su `distDir` y su `MEDIA_DIR`) contra su propia base Postgres
 * clonada de una plantilla migrada una vez. Solo borra las bases que creó
 * esta corrida y lo hace también con Ctrl+C o error.
 */
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  PREFIJO_BASE_AISLADA,
  esNombreBasePermitida,
  esUrlPostgresLocal,
  nombreBasePlantilla,
  nombreBaseTrabajador,
  urlConBaseDeDatos,
  urlDeMantenimiento,
} from "./e2e-run.mjs";
import {
  HEAP_APP_MB,
  RSS_APP_MB,
  TOPE_APP_MS,
  parsearPs,
  sumarArbolRss,
  superaTopeMemoria,
} from "./e2e-recursos.mjs";

/** Sufijo corto y único para las bases de esta corrida. */
export function sufijoUnico() {
  return `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
}

function dormir(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function puertoLibre() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const direccion = srv.address();
      const puerto = typeof direccion === "object" && direccion ? direccion.port : 0;
      srv.close(() => resolve(puerto));
    });
  });
}

function citar(nombre) {
  if (!esNombreBasePermitida(nombre)) throw new Error(`Nombre de base no permitido: «${nombre}»`);
  return `"${nombre}"`;
}

export function crearGestorAislado({ raiz, envBase, cantidad, dirLogs, recursos = {} }) {
  const sufijo = sufijoUnico();
  const topeAppMs = recursos.topeAppMs ?? TOPE_APP_MS;
  const rssTopeMB = recursos.rssMb ?? RSS_APP_MB;
  const heapMb = recursos.heapMb ?? HEAP_APP_MB;
  const rssIntervaloMs = recursos.rssIntervaloMs ?? 2000;
  const databaseUrl = envBase.DATABASE_URL;
  if (!databaseUrl) throw new Error("--aislado necesita DATABASE_URL en `.env` o en el entorno.");
  if (!esUrlPostgresLocal(databaseUrl)) {
    throw new Error("--aislado solo funciona con DATABASE_URL en localhost/127.0.0.1 (no toca bases remotas).");
  }
  const plantilla = nombreBasePlantilla(sufijo);
  const nombres = Array.from({ length: cantidad }, (_, i) => nombreBaseTrabajador(sufijo, i + 1));
  const prefijoCorrida = `${PREFIJO_BASE_AISLADA}${sufijo}_`;
  const creadas = [];
  const apps = new Map();
  const picos = new Map();
  const hijos = new Set();
  let vigilancia = null;
  const dirNext = path.join(raiz, `.next-e2e-${sufijo}`);
  const dirMedia = path.join(os.tmpdir(), `ferrychat-e2e-media-${sufijo}`);
  // `next dev` con distDir propio reescribe `tsconfig.json` y `next-env.d.ts`
  // para apuntar a ese distDir. Se restauran al limpiar para no ensuciar el repo.
  const archivosProtegidos = ["tsconfig.json", "next-env.d.ts"]
    .map((rel) => {
      const ruta = path.join(raiz, rel);
      try {
        return { ruta, contenido: readFileSync(ruta) };
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  let sqlAdmin = null;
  let limpio = false;

  async function crearBase(nombre, dePlantilla) {
    sqlAdmin ??= postgres(urlDeMantenimiento(databaseUrl), { max: 1, onnotice: () => {} });
    if (dePlantilla) {
      await sqlAdmin.unsafe(`CREATE DATABASE ${citar(nombre)} TEMPLATE ${citar(dePlantilla)}`);
    } else {
      await sqlAdmin.unsafe(`CREATE DATABASE ${citar(nombre)}`);
    }
    creadas.push(nombre);
  }

  async function esperarSalud(app) {
    const fin = Date.now() + topeAppMs;
    for (;;) {
      if (app.hijo.exitCode !== null) {
        throw new Error(
          `La app del trabajador ${app.indice} terminó antes de estar lista (código ${app.hijo.exitCode}). Log: ${app.log}`
        );
      }
      try {
        const r = await fetch(`${app.base}/api/health`);
        if (r.ok) {
          const cuerpo = await r.json().catch(() => null);
          if (cuerpo?.ok) return;
        }
      } catch {
        // todavía compilando o arrancando
      }
      if (Date.now() > fin) {
        throw new Error(
          `La app del trabajador ${app.indice} no respondió en ${Math.round(topeAppMs / 1000)} s ` +
            `(paso: esperando /api/health). Log: ${app.log}`
        );
      }
      await dormir(300);
    }
  }

  async function sembrarCuenta(base, env) {
    const email = env.E2E_EMAIL?.trim() || "e2e-pedidos@ferrychat.test";
    const password = env.E2E_PASSWORD?.trim() || "password-e2e-pedidos";
    const cabeceras = { "content-type": "application/json", origin: base };
    const alta = await fetch(`${base}/api/auth/sign-up/email`, {
      method: "POST",
      headers: cabeceras,
      body: JSON.stringify({ email, password, name: "Dueña E2E" }),
    });
    if (alta.ok) return sembrarModuloAgente(base, env, alta);
    const texto = await alta.text().catch(() => "");
    const entrada = await fetch(`${base}/api/auth/sign-in/email`, {
      method: "POST",
      headers: cabeceras,
      body: JSON.stringify({ email, password }),
    });
    if (!entrada.ok) {
      throw new Error(
        `No se pudo sembrar la cuenta ${email} en ${base}: sign-up ${alta.status} ${texto.slice(0, 160)}; sign-in ${entrada.status}`
      );
    }
    return sembrarModuloAgente(base, env, entrada);
  }

  /**
   * 2.2 — La siembra deja el módulo de agente de IA activado: con `AGENTE_IA=on`
   * el operador lo habilita comercialmente (aquí, directo en la base local) y
   * el responsable lo activa por la ruta real; en modo de actualización
   * (`AGENTE_IA` ausente) la fila queda como la dejaría la migración. Sin esto,
   * la app responde `module_disabled` y los guiones del agente no pueden correr.
   */
  async function sembrarModuloAgente(base, env, respuesta) {
    const nivel = (env.AGENTE_IA ?? "").trim().toLowerCase();
    if (["off", "0", "false", "no"].includes(nivel)) return;
    const enLinea = ["on", "1", "true", "si", "sí"].includes(nivel);
    if (!enLinea && nivel !== "") return;
    if (!env.DATABASE_URL) return;
    const galletas = respuesta.headers.getSetCookie?.() ?? [];
    const cookie = galletas.map((c) => c.split(";")[0]).join("; ");
    const sql = postgres(env.DATABASE_URL, { max: 1, onnotice: () => {} });
    try {
      await sql`
        insert into agent_module (organization_id, commercial_enabled, commercial_enabled_at, activated, activated_at, created_at, updated_at)
        select id, true, now(), ${!enLinea}, ${enLinea ? null : sql`now()`}, now(), now() from organization
        on conflict (organization_id) do update
          set commercial_enabled = true,
              commercial_enabled_at = coalesce(agent_module.commercial_enabled_at, now()),
              activated = excluded.activated,
              activated_at = excluded.activated_at,
              updated_at = now()
      `;
    } finally {
      await sql.end({ timeout: 2 }).catch(() => {});
    }
    if (!enLinea) return;
    const r = await fetch(`${base}/api/settings/agent/activar`, {
      method: "POST",
      headers: { origin: base, ...(cookie ? { cookie } : {}) },
    });
    if (!r.ok) {
      const texto = await r.text().catch(() => "");
      throw new Error(
        `No se pudo activar el módulo de agente de IA en ${base}: ${r.status} ${texto.slice(0, 160)}`
      );
    }
  }

  async function iniciarApp(nombre, indice) {
    const puerto = await puertoLibre();
    const base = `http://127.0.0.1:${puerto}`;
    // Los mocks de Zernio y Zoom viven en la app del trabajador: si el entorno
    // los apunta a una base local (p. ej. la de `.env.e2e` con otro puerto), se
    // reescriben al puerto de ESTA app; si no, fallan en `--aislado`.
    const alMockLocal = (variable, mock) => {
      const raw = envBase[variable]?.trim();
      if (!raw) return {};
      try {
        const u = new URL(raw);
        return ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)
          ? { [variable]: `${base}/api/dev/${mock}` }
          : {};
      } catch {
        return {};
      }
    };
    const env = {
      ...envBase,
      DATABASE_URL: urlConBaseDeDatos(databaseUrl, nombre),
      APP_BASE_URL: base,
      BASE_URL: base,
      META_GRAPH_BASE_URL: `${base}/api/dev/wa-mock/graph`,
      IG_GRAPH_BASE_URL: `${base}/api/dev/wa-mock/graph`,
      ...alMockLocal("ZERNIO_BASE_URL", "zernio-mock"),
      ...alMockLocal("ZOOM_BASE_URL", "zoom-mock"),
      ...alMockLocal("ZOOM_OAUTH_BASE_URL", "zoom-mock"),
      OPENROUTER_BASE_URL: `${base}/api/dev/ai-mock`,
      MEDIA_DIR: path.join(dirMedia, `w${indice}`),
      FERRYCHAT_NEXT_DIST_DIR: path.join(`.next-e2e-${sufijo}`, `w${indice}`),
    };
    // `next dev` fija NODE_ENV=development; si venía `production` los mocks
    // (`isMockEnabled`) responderían 404.
    delete env.NODE_ENV;
    delete env.E2E_VER;
    delete env.E2E_CAPTURA_FALLO_DIR;
    delete env.E2E_GUION_NOMBRE;

    mkdirSync(dirLogs, { recursive: true });
    mkdirSync(path.join(dirMedia, `w${indice}`), { recursive: true });
    const log = path.join(dirLogs, `app-w${indice}.log`);
    const fd = openSync(log, "a", 0o600);
    const nextBin = path.join(raiz, "node_modules", "next", "dist", "bin", "next");
    // Turbopack (el mismo de `pnpm dev`) evita el webpack de `--aislado`, y el
    // heap acotado evita que una app se coma la memoria del equipo.
    const hijo = spawn(
      process.execPath,
      [
        `--max-old-space-size=${heapMb}`,
        nextBin,
        "dev",
        "--turbopack",
        "--port",
        String(puerto),
        "--hostname",
        "127.0.0.1",
        "--disable-source-maps",
      ],
      { cwd: raiz, env, stdio: ["ignore", fd, fd], detached: true }
    );
    closeSync(fd);
    hijos.add(hijo);
    hijo.once("exit", () => hijos.delete(hijo));
    hijo.once("error", () => hijos.delete(hijo));

    const app = { indice, nombre, base, puerto, hijo, log, env, reiniciar: false };
    apps.set(indice, app);
    await esperarSalud(app);
    await sembrarCuenta(base, env);
    return app;
  }

  /** RSS del árbol de cada app viva; anota el pico y marca reinicio si pasa el tope. */
  function medirRss() {
    let salida = "";
    try {
      salida = execFileSync("ps", ["-axo", "pid=,ppid=,rss="], {
        encoding: "utf8",
        maxBuffer: 8 * 1024 * 1024,
      });
    } catch {
      return;
    }
    const procesos = parsearPs(salida);
    for (const [indice, app] of apps) {
      if (!app.hijo || app.hijo.exitCode !== null || app.hijo.signalCode !== null) continue;
      const mb = Math.round(sumarArbolRss(procesos, app.hijo.pid) / 1024);
      if (mb > (picos.get(indice) ?? 0)) picos.set(indice, mb);
      if (!app.reiniciar && superaTopeMemoria(mb, rssTopeMB)) {
        app.reiniciar = true;
        console.error(
          `(aviso) trabajador ${indice}: RSS ${mb} MB supera el tope de ${rssTopeMB} MB; ` +
            "se reiniciará entre guiones (nunca a mitad de uno)."
        );
      }
    }
  }

  function iniciarVigilancia() {
    if (vigilancia) return;
    medirRss();
    vigilancia = setInterval(medirRss, rssIntervaloMs);
    vigilancia.unref?.();
  }

  async function detenerApp(indice) {
    const app = apps.get(indice);
    if (!app) return;
    const h = app.hijo;
    if (h && h.exitCode === null && h.signalCode === null) {
      try {
        process.kill(-h.pid, "SIGKILL");
      } catch {
        try {
          h.kill("SIGKILL");
        } catch {
          // ya cerró
        }
      }
      await Promise.race([new Promise((resolve) => h.once("close", resolve)), dormir(3000)]);
    }
    hijos.delete(h);
    apps.delete(indice);
  }

  async function reiniciarApp(indice) {
    const vieja = apps.get(indice);
    if (!vieja) throw new Error(`Trabajador ${indice} no iniciado.`);
    const nombre = vieja.nombre;
    await detenerApp(indice);
    const nueva = await iniciarApp(nombre, indice);
    nueva.reiniciar = false;
    return nueva;
  }

  /** Antes de lanzar el siguiente guion: reinicia la app si su RSS pasó el tope. */
  async function asegurarTrabajador(indice) {
    const app = apps.get(indice);
    if (!app) throw new Error(`Trabajador ${indice} no iniciado.`);
    if (!app.reiniciar) return;
    const pico = picos.get(indice) ?? 0;
    console.log(`  ↻ trabajador ${indice}: pico ${pico} MB; reinicio antes del siguiente guion`);
    await reiniciarApp(indice);
  }

  function picoDeTrabajador(indice) {
    return picos.get(indice) ?? 0;
  }

  async function iniciar() {
    await crearBase(plantilla, null);
    const sqlPlantilla = postgres(urlConBaseDeDatos(databaseUrl, plantilla), {
      max: 1,
      onnotice: () => {},
      connection: { TimeZone: "UTC" },
    });
    try {
      await migrate(drizzle(sqlPlantilla), { migrationsFolder: path.join(raiz, "drizzle") });
    } finally {
      await sqlPlantilla.end({ timeout: 2 }).catch(() => {});
    }
    for (const nombre of nombres) await crearBase(nombre, plantilla);
    await Promise.all(nombres.map((nombre, i) => iniciarApp(nombre, i + 1)));
    iniciarVigilancia();
  }

  function envDeTrabajador(indice, extra = {}) {
    const app = apps.get(indice);
    if (!app) throw new Error(`Trabajador ${indice} no iniciado.`);
    return { ...app.env, ...extra };
  }

  /** Registra un proceso hijo (guion) para matarlo en la limpieza. */
  function rastrear(hijo) {
    hijos.add(hijo);
    hijo.once("close", () => hijos.delete(hijo));
    hijo.once("error", () => hijos.delete(hijo));
    return hijo;
  }

  async function matarHijos() {
    const vivos = () => [...hijos].filter((h) => h.exitCode === null && h.signalCode === null);
    for (const h of vivos()) {
      try {
        process.kill(-h.pid, "SIGTERM");
      } catch {
        try {
          h.kill("SIGTERM");
        } catch {
          // ya cerró
        }
      }
    }
    const fin = Date.now() + 800;
    while (vivos().length && Date.now() < fin) await dormir(50);
    for (const h of vivos()) {
      try {
        process.kill(-h.pid, "SIGKILL");
      } catch {
        try {
          h.kill("SIGKILL");
        } catch {
          // ya cerró
        }
      }
    }
  }

  async function limpiar() {
    if (limpio) return;
    limpio = true;
    if (vigilancia) {
      clearInterval(vigilancia);
      vigilancia = null;
    }
    await matarHijos();
    apps.clear();
    if (sqlAdmin) {
      for (const nombre of [...creadas].reverse()) {
        // Cinturón y tirantes: solo nombres de ESTA corrida y con el prefijo.
        if (!esNombreBasePermitida(nombre) || !nombre.startsWith(prefijoCorrida)) continue;
        try {
          await sqlAdmin.unsafe(`DROP DATABASE IF EXISTS ${citar(nombre)} WITH (FORCE)`);
        } catch (error) {
          console.error(`(aviso) no se pudo borrar la base ${nombre}: ${error.message}`);
        }
      }
      await sqlAdmin.end({ timeout: 2 }).catch(() => {});
      sqlAdmin = null;
    }
    rmSync(dirNext, { recursive: true, force: true });
    rmSync(dirMedia, { recursive: true, force: true });
    for (const { ruta, contenido } of archivosProtegidos) {
      try {
        if (!readFileSync(ruta).equals(contenido)) writeFileSync(ruta, contenido);
      } catch {
        try {
          writeFileSync(ruta, contenido);
        } catch {
          // sin permiso de escritura: el aviso de fallo no debe tapar el resultado
        }
      }
    }
  }

  return {
    sufijo,
    plantilla,
    bases: creadas,
    iniciar,
    envDeTrabajador,
    asegurarTrabajador,
    picoDeTrabajador,
    rastrear,
    limpiar,
  };
}
