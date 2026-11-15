#!/usr/bin/env node
/**
 * Carga el conocimiento de UN cliente en el CRM desde un Markdown.
 *
 * El Markdown es la fuente que edita una persona; esto lo traduce a las dos
 * piezas que el agente lee por `/api/bot/profile`:
 *
 *   - `kb_entry`      → los `##` (bloques) y los `###` de «Preguntas frecuentes».
 *   - `agent_profile` → el JSON del bloque `<!-- perfil ... -->`.
 *
 * Reemplaza el knowledge base de la organización (borra lo anterior y carga
 * lo del archivo). No enciende ni apaga el agente: eso se decide en la UI.
 *
 * Uso:
 *   node scripts/cargar-cliente.mjs docs/clientes/agencia-viajes.md \
 *     --email dueno@negocio.com --password '...'
 *
 *   # Sin tocar la base: solo muestra lo que haría
 *   node scripts/cargar-cliente.mjs docs/clientes/agencia-viajes.md --dry-run
 *
 * La contraseña también se puede pasar por `CRM_PASSWORD` (recomendado: no
 * queda en el historial del shell). La URL, por `CRM_BASE_URL`.
 */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const TOOLS = new Set([
  "ficha",
  "etapa",
  "agendar",
  "reprogramar",
  "salida",
  "escalar",
]);

const LIMITS = {
  question: 500,
  answer: 4000,
  block: 8000,
};

function usage() {
  console.log(`
Uso:
  node scripts/cargar-cliente.mjs <archivo.md> [opciones]

Opciones:
  --email <correo>       Correo del dueño (o CRM_EMAIL)
  --password <clave>     Contraseña (o CRM_PASSWORD; evita el historial)
  --base-url <url>       CRM (o CRM_BASE_URL; default http://localhost:3200)
  --dry-run              No llama al CRM: muestra lo que cargaría
  -h, --help             Esta ayuda

Ejemplo:
  CRM_PASSWORD='...' node scripts/cargar-cliente.mjs docs/clientes/agencia-viajes.md \\
    --email dueno@negocio.com
`);
}

function parseArgs(argv) {
  const args = {
    file: null,
    email: process.env.CRM_EMAIL ?? "",
    password: process.env.CRM_PASSWORD ?? "",
    baseUrl: process.env.CRM_BASE_URL ?? "http://localhost:3200",
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      usage();
      process.exit(0);
    } else if (a === "--dry-run") {
      args.dryRun = true;
    } else if (a === "--email") {
      args.email = argv[++i] ?? "";
    } else if (a === "--password") {
      args.password = argv[++i] ?? "";
    } else if (a === "--base-url") {
      args.baseUrl = argv[++i] ?? "";
    } else if (!a.startsWith("-") && !args.file) {
      args.file = a;
    } else {
      throw new Error(`Opción desconocida: ${a}`);
    }
  }
  if (!args.file) throw new Error("Falta el archivo .md");
  if (!args.dryRun && (!args.email || !args.password)) {
    throw new Error("Faltan --email y --password (o CRM_EMAIL / CRM_PASSWORD)");
  }
  args.baseUrl = args.baseUrl.replace(/\/+$/, "");
  return args;
}

/**
 * Devuelve `{ profile, entries }`.
 *
 * - El bloque `<!-- perfil { ... } -->` es JSON.
 * - Cada `##` es un bloque, salvo «Preguntas frecuentes», que usa `###` como
 *   pregunta y el resto como respuesta.
 */
export function parseMarkdown(md) {
  // Exige que empiece por `{`: el propio Markdown menciona `<!-- perfil ... -->`
  // en las instrucciones, y sin esto se capturaba esa mención.
  const profileMatch = md.match(/<!--\s*perfil\s*(\{[\s\S]*?\})\s*-->/i);
  if (!profileMatch) {
    throw new Error(
      "Falta el bloque <!-- perfil { ... } --> con el nombre, tono e instrucciones"
    );
  }

  let profile;
  try {
    profile = JSON.parse(profileMatch[1]);
  } catch (err) {
    throw new Error(`El JSON del perfil no es válido: ${err.message}`);
  }

  if (!profile.name || typeof profile.name !== "string") {
    throw new Error("El perfil necesita un `name` (nombre del agente)");
  }
  if (profile.tools !== undefined) {
    if (!Array.isArray(profile.tools)) {
      throw new Error("`tools` debe ser una lista");
    }
    const desconocidas = profile.tools.filter((t) => !TOOLS.has(t));
    if (desconocidas.length) {
      throw new Error(
        `Herramientas desconocidas: ${desconocidas.join(", ")}. ` +
          `Válidas: ${[...TOOLS].join(", ")}`
      );
    }
  }

  const body = md.replace(profileMatch[0], "");
  const entries = [];
  const sections = body.split(/^##\s+/m).slice(1);

  for (const section of sections) {
    const nl = section.indexOf("\n");
    const title = (nl === -1 ? section : section.slice(0, nl)).trim();
    const content = (nl === -1 ? "" : section.slice(nl + 1)).trim();
    if (!title || !content) continue;

    if (/^preguntas/i.test(title)) {
      const qas = content.split(/^###\s+/m).slice(1);
      for (const qa of qas) {
        const qnl = qa.indexOf("\n");
        const question = (qnl === -1 ? qa : qa.slice(0, qnl)).trim();
        const answer = (qnl === -1 ? "" : qa.slice(qnl + 1)).trim();
        if (!question || !answer) continue;
        if (question.length > LIMITS.question) {
          throw new Error(
            `Pregunta demasiado larga (${question.length}/${LIMITS.question}): ${question.slice(0, 60)}…`
          );
        }
        if (answer.length > LIMITS.answer) {
          throw new Error(
            `Respuesta demasiado larga (${answer.length}/${LIMITS.answer}): ${question.slice(0, 60)}…`
          );
        }
        entries.push({ kind: "qa", question, answer });
      }
      continue;
    }

    const block = `## ${title}\n\n${content}`;
    if (block.length > LIMITS.block) {
      throw new Error(
        `El bloque «${title}» pasa de ${LIMITS.block} caracteres (${block.length})`
      );
    }
    entries.push({ kind: "block", content: block });
  }

  if (entries.length === 0) {
    throw new Error("El Markdown no tiene secciones `##` con contenido");
  }

  return { profile, entries };
}

export function resumen(profile, entries) {
  const blocks = entries.filter((e) => e.kind === "block").length;
  const qas = entries.length - blocks;
  const chars = entries.reduce(
    (n, e) =>
      n +
      (e.kind === "block"
        ? e.content.length
        : `P: ${e.question}\nR: ${e.answer}`.length),
    0
  );
  console.log(`  Agente: ${profile.name}`);
  if (profile.tone) console.log(`  Tono: ${profile.tone}`);
  console.log(`  Bloques: ${blocks}`);
  console.log(`  Preguntas: ${qas}`);
  console.log(`  Caracteres: ${chars.toLocaleString("es-MX")}`);
  console.log(
    `  Herramientas: ${profile.tools ? profile.tools.join(", ") : "(todas)"}`
  );
}

/** Sesión contra el CRM. Devuelve `api(path, opts)` con la cookie puesta. */
export async function createSession({ baseUrl, email, password }) {
  const base = baseUrl.replace(/\/+$/, "");
  const origin = new URL(base).origin;

  const login = await fetch(`${base}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ email, password }),
  });
  if (!login.ok) {
    const text = await login.text().catch(() => "");
    throw new Error(
      `No pude iniciar sesión (${login.status}): ${text.slice(0, 200)}`
    );
  }
  const cookies = login.headers.getSetCookie?.() ?? [];
  const cookie = cookies.map((c) => c.split(";")[0]).join("; ");
  if (!cookie) throw new Error("El login no devolvió cookie de sesión");

  async function api(pathname, { method = "GET", body } = {}) {
    const res = await fetch(`${base}${pathname}`, {
      method,
      headers: {
        cookie,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      // respuesta no JSON
    }
    if (!res.ok) {
      const message =
        json?.error?.message ?? json?.message ?? text.slice(0, 300);
      throw new Error(`${method} ${pathname} → ${res.status}: ${message}`);
    }
    return json;
  }

  return { api, base };
}

/** Reemplaza el knowledge base y el perfil. Devuelve los conteos. */
export async function replaceClient(api, { profile, entries }) {
  const actual = await api("/api/kb");
  const previas = actual?.entries ?? [];
  for (const entry of previas) {
    await api(`/api/kb/${entry.id}`, { method: "DELETE" });
  }

  for (const entry of entries) {
    // Solo los campos del contrato: un backup trae además id/organizationId.
    const body =
      entry.kind === "qa"
        ? { kind: "qa", question: entry.question, answer: entry.answer }
        : { kind: "block", content: entry.content };
    await api("/api/kb", { method: "POST", body });
  }

  const perfil = {
    name: profile.name,
    tone: profile.tone ?? null,
    instructions: profile.instructions ?? null,
    escalationRules: profile.escalationRules ?? null,
    greeting: profile.greeting ?? null,
  };
  if (profile.tools) perfil.tools = profile.tools;
  await api("/api/agent/profile", { method: "PUT", body: perfil });

  return { deleted: previas.length, created: entries.length };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const path = resolve(args.file);
  const md = await readFile(path, "utf8");
  const { profile, entries } = parseMarkdown(md);

  console.log(`\nArchivo: ${path}`);
  resumen(profile, entries);

  if (args.dryRun) {
    console.log("\n--dry-run: no se llamó al CRM.\n");
    return;
  }

  const { api } = await createSession(args);
  const counts = await replaceClient(api, { profile, entries });

  console.log(
    `\n✓ Knowledge base anterior borrado (${counts.deleted} entradas)`
  );
  console.log(`✓ Knowledge base cargado (${counts.created} entradas)`);
  console.log("✓ Perfil del agente actualizado");
  console.log(
    "\nListo. El agente toma el cambio en ≤5 minutos (TTL del perfil) o al reiniciar Nea.\n"
  );
}

const esMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (esMain) {
  main().catch((err) => {
    console.error(`\n✗ ${err.message}\n`);
    process.exit(1);
  });
}
