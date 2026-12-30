/**
 * Self-test E2E — 069: API pública v1, MCP y su OAuth.
 * Guion: tests/e2e/us-api-mcp.md.
 *
 * Contra la app viva con `API_V1=on`, el wa-mock y el cerebro falso (la
 * configuración estándar de `scripts/lib/cerebro-falso.mjs`):
 *
 *   1. Ajustes → API y MCP: solo quien configura crea llaves; el valor sale
 *      una vez.
 *   2. La puerta: sin llave 401, una cookie no abre, los permisos se recortan
 *      (read / operate / send / configure) y una llave revocada deja de servir.
 *   3. La API y la pantalla son el mismo código: lo que se cambia por la v1 se
 *      ve en `/api/*` de la UI.
 *   4. El MCP: initialize, tools/list según el permiso, tools/call, prompts.
 *   5. simulate_conversation con el cerebro de verdad (el falso): contesta,
 *      traspasa, calla después, no manda nada al wa-mock y no deja rastro.
 *   6. OAuth de punta a punta: metadatos, registro dinámico, pantalla de
 *      consentimiento, código con PKCE, token, MCP con el token, refresco que
 *      rota, reuso detectado, apps conectadas y desconectar.
 *   7. La pantalla: crear una llave desde Ajustes → API y MCP y la
 *      documentación.
 *
 * Uso: node --env-file=<env de .env.e2e.example> scripts/run-e2e.mjs api-mcp --aislado
 * (sin `--aislado` el preflight no deja escribir).
 */
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import postgres from "postgres";
import { chromium } from "playwright";
import { PreflightFallido, preflightAislado } from "./lib/e2e-preflight.mjs";
import { apagarAgente, levantarCerebroFalso, urlDelDespacho } from "./lib/cerebro-falso.mjs";
import { asignarPerfilSiAplica } from "./aux-permisos.mjs";
import { primeraEntrada, temporalDe } from "./aux-primera-entrada.mjs";

const BASE = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const BOT_KEY = process.env.BOT_API_KEY ?? "";
const PN = "PN-E2E-API";
const RUN = Date.now().toString(36);
const EMAIL = process.env.E2E_EMAIL ?? "e2e@ferrychat.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "password-e2e-123";

const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });

let failures = 0;
let checks = 0;
/** Los diagnósticos acaban en el log: sin llaves, tokens ni códigos de autorización. */
const sinSecretos = (texto) => texto
  .replace(/\b(vk|vat|vrt)_[A-Za-z0-9_-]+/g, "$1_•••")
  .replace(/("(?:secret|access_token|refresh_token)"\s*:\s*")[^"]*/g, "$1•••")
  .replace(/([?&]code=)[^&\s"]+/g, "$1•••");
function ok(name, cond, extra = "") {
  checks++;
  if (cond) console.log(`  OK  ${name}`);
  else {
    failures++;
    console.log(`  FALLA  ${name}${extra ? ` — ${sinSecretos(String(extra)).slice(0, 400)}` : ""}`);
  }
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** Una sesión de navegador (cookie) para la UI. */
function sesion() {
  let cookie = "";
  const api = async (path, opts = {}) => {
    const res = await fetch(`${BASE}${path}`, {
      redirect: "manual",
      ...opts,
      headers: {
        ...(opts.form ? {} : { "content-type": "application/json" }),
        origin: BASE,
        ...(cookie ? { cookie } : {}),
        ...(opts.headers ?? {}),
      },
      body: opts.form ? new URLSearchParams(opts.form) : opts.body,
    });
    const set = res.headers.getSetCookie?.() ?? [];
    if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
    const texto = await res.text();
    let json = null;
    try {
      json = texto ? JSON.parse(texto) : null;
    } catch {}
    return { res, json, texto };
  };
  api.cookie = () => cookie;
  return api;
}

/** Con una credencial (`vk_` o `vat_`), sin cookie. */
async function v1(cred, path, opts = {}) {
  const res = await fetch(`${BASE}/api/v1${path}`, {
    ...opts,
    headers: {
      "content-type": "application/json",
      ...(cred ? { authorization: `Bearer ${cred}` } : {}),
      ...(opts.headers ?? {}),
    },
  });
  const texto = await res.text();
  let json = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {}
  return { res, json };
}

let rpcId = 0;
async function mcp(cred, method, params) {
  const r = await v1(cred, "/mcp", {
    method: "POST",
    headers: { accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
  return r;
}
async function herramienta(cred, name, args = {}) {
  const r = await mcp(cred, "tools/call", { name, arguments: args });
  const res = r.json?.result;
  let datos = null;
  try {
    datos = res?.content?.[0]?.text ? JSON.parse(res.content[0].text) : null;
  } catch {}
  return { http: r.res.status, error: r.json?.error ?? null, isError: res?.isError === true, datos, crudo: r.json };
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("Falta DATABASE_URL.");
    process.exit(2);
  }
  // Antes de escribir nada: app local con mocks y la misma base aislada.
  try {
    await preflightAislado({ env: process.env, base: BASE, email: EMAIL, sql });
  } catch (err) {
    console.error(`Preflight: no se toca nada. ${err instanceof PreflightFallido ? err.message : "no se pudo verificar"}`);
    await sql.end({ timeout: 2 }).catch(() => {});
    process.exit(2);
  }
  mkdirSync(".tmp", { recursive: true });
  const cerebro = await levantarCerebroFalso({ base: BASE, botKey: BOT_KEY, url: urlDelDespacho(), responder: "todas" });
  const duena = sesion();
  try {
    await guion(cerebro, duena);
  } finally {
    await apagarAgente(duena).catch(() => {});
    await cerebro.esperar();
    await cerebro.apagar().catch(() => {});
    await sql.end();
  }
  console.log(`\n${checks - failures}/${checks} checks en verde`);
  process.exit(failures > 0 ? 1 : 0);
}

async function guion(cerebro, duena) {
  console.log("== Preparación ==");
  let r = await duena("/api/auth/sign-up/email", { method: "POST", body: JSON.stringify({ email: EMAIL, password: PASSWORD, name: "Dueña E2E" }) });
  if (!r.res.ok) r = await duena("/api/auth/sign-in/email", { method: "POST", body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
  ok("login de la dueña", r.res.ok, r.texto);
  // 2.2 — Lo de configurar el agente solo existe con el módulo activado; solo en el negocio de la cuenta E2E.
  await sql`
    insert into agent_module (organization_id, commercial_enabled, commercial_enabled_at, activated, activated_at, created_at, updated_at)
    select m.organization_id, true, now(), true, now(), now(), now()
    from member m join "user" u on u.id = m.user_id where u.email = ${EMAIL}
    on conflict (organization_id) do update set commercial_enabled = true, activated = true, updated_at = now()`;
  const modulo = await duena("/api/agent/profile");
  ok("la app tiene el módulo de agente disponible (revisa AGENTE_IA en la app)", modulo.res.ok, modulo.texto);
  if (!modulo.res.ok) return;
  await duena("/api/settings/whatsapp", { method: "PUT", body: JSON.stringify({ wabaId: "WABA-API", phoneNumberId: PN, token: "tok-api" }) });
  const mEmail = `miembro-api-${RUN}@ferrychat.test`;
  r = await duena("/api/settings/team", { method: "POST", body: JSON.stringify({ name: "Laura API", email: mEmail, password: temporalDe("password-miembro-api"), perfil: { tipo: "sistema", clave: "vendedor" } }) });
  ok("alta de un miembro del equipo", r.res.status === 201, r.texto);
  await asignarPerfilSiAplica(async (method, ruta, body) => {
    const x = await duena(ruta, { method, body: body && JSON.stringify(body) });
    return { status: x.res.status, json: x.json };
  }, mEmail);
  const miembro = sesion();
  const entrada = await primeraEntrada(async (ruta, cuerpo) => (await miembro(ruta, { method: "POST", body: JSON.stringify(cuerpo) })).res.status, mEmail, "password-miembro-api");
  ok("login del miembro", entrada === 200, entrada);

  console.log("\n== 1 · Ajustes → API y MCP ==");
  r = await duena("/api/settings/api-keys");
  ok("la dueña ve sus llaves", r.res.status === 200 && Array.isArray(r.json?.keys), r.texto);
  r = await miembro("/api/settings/api-keys");
  ok("un miembro del equipo no (403)", r.res.status === 403, r.res.status);
  r = await miembro("/api/settings/api-keys", { method: "POST", body: JSON.stringify({ name: "colada", scopes: ["configure"] }) });
  ok("ni puede crear una", r.res.status === 403, r.res.status);
  // 137 — Una llave abre una sola puerta: `secret` es la de la API y `mcp` la del MCP.
  const pedirLlave = async (name, scopes, channel) => {
    const x = await duena("/api/settings/api-keys", { method: "POST", body: JSON.stringify({ name, scopes, channel }) });
    return { status: x.res.status, secret: x.json?.secret, key: x.json?.key };
  };
  const crear = async (name, scopes) => {
    const api = await pedirLlave(name, scopes, "api");
    const delMcp = await pedirLlave(`${name} mcp`, scopes.filter((s) => s !== "send"), "mcp");
    return { ...api, status: api.status === 201 ? delMcp.status : api.status, mcp: delMcp.secret, keyMcp: delMcp.key };
  };
  const lectura = await crear(`lectura ${RUN}`, ["read"]);
  const n8n = await crear(`n8n ${RUN}`, ["operate", "send"]);
  const claude = await crear(`claude ${RUN}`, ["configure"]);
  ok("se crean llaves (201) con el valor una sola vez", [lectura, n8n, claude].every((k) => k.status === 201 && /^vk_/.test(k.secret ?? "")));
  ok("los permisos se normalizan (send arrastra operate; read siempre)", JSON.stringify(n8n.key?.scopes) === '["read","operate","send"]' && JSON.stringify(claude.key?.scopes) === '["read","configure"]', JSON.stringify([n8n.key?.scopes, claude.key?.scopes]));
  const lista = (await duena("/api/settings/api-keys")).json?.keys ?? [];
  ok("la lista no trae el valor, solo prefijo y últimos 4", !JSON.stringify(lista).includes(claude.secret) && lista.some((k) => k.last4 === claude.secret.slice(-4)));
  const filas = await sql`select hash from api_key where name = ${`claude ${RUN}`}`;
  ok("en la base solo está el sha256", filas[0]?.hash === createHash("sha256").update(claude.secret).digest("hex"));

  ok("«send» no se emite para el MCP (422)", (await pedirLlave(`envio mcp ${RUN}`, ["send"], "mcp")).status === 422);

  console.log("\n== 2 · La puerta ==");
  r = await v1(null, "/me");
  ok("sin llave: 401 missing_key", r.res.status === 401 && r.json?.error?.code === "missing_key", JSON.stringify(r.json));
  r = await fetch(`${BASE}/api/v1/me`, { headers: { cookie: duena.cookie() } });
  ok("una cookie de sesión no abre la API", r.status === 401);
  r = await v1("vk_inventada_" + "x".repeat(30), "/me");
  ok("llave inventada: 401 invalid_key", r.res.status === 401 && r.json?.error?.code === "invalid_key");
  r = await v1(lectura.secret, "/me");
  ok("whoami con la llave de lectura", r.res.ok && r.json?.organization?.id && JSON.stringify(r.json?.scopes) === '["read"]', JSON.stringify(r.json));
  ok("lectura lee contactos", (await v1(lectura.secret, "/contacts")).res.status === 200);
  r = await v1(lectura.secret, "/contacts", { method: "POST", body: JSON.stringify({ name: "No", phone: "5215500000001" }) });
  ok("lectura no crea (403 insufficient_scope)", r.res.status === 403 && r.json?.error?.code === "insufficient_scope");
  ok("lectura no configura (403)", (await v1(lectura.secret, "/agent/profile")).res.status === 403);
  ok("n8n (operate+send) no configura (403)", (await v1(n8n.secret, "/agent/profile")).res.status === 403);
  const tel = `52155${String(Date.now() % 1e8).padStart(8, "0")}`;
  r = await v1(n8n.secret, "/contacts", { method: "POST", body: JSON.stringify({ name: `Cliente API ${RUN}`, phone: tel }) });
  ok("n8n crea un contacto (201)", r.res.status === 201, JSON.stringify(r.json));
  const contactoApi = r.json?.contact ?? r.json;
  ok("claude (configure) no opera: no crea contactos (403)", (await v1(claude.secret, "/contacts", { method: "POST", body: JSON.stringify({ name: "x", phone: "5215500000002" }) })).res.status === 403);

  console.log("\n== 3 · Mismo código que la pantalla ==");
  r = await v1(claude.secret, "/agent/profile");
  ok("claude lee la configuración del agente", r.res.ok && typeof r.json?.profile?.name === "string", JSON.stringify(r.json));
  const nombre = `Agente ${RUN}`;
  r = await v1(claude.secret, "/agent/profile", { method: "PUT", body: JSON.stringify({ name: nombre }) });
  ok("claude cambia el nombre por la v1", r.res.ok, JSON.stringify(r.json));
  ok("…y la pantalla Agente lo ve", (await duena("/api/agent/profile")).json?.profile?.name === nombre);
  const dato = `Abrimos de lunes a sábado ${RUN}`;
  r = await v1(claude.secret, "/knowledge", { method: "POST", body: JSON.stringify({ kind: "block", content: dato }) });
  ok("claude agrega conocimiento (201)", r.res.status === 201, JSON.stringify(r.json));
  const kbId = r.json?.entry?.id;
  ok("…y la pantalla lo ve", ((await duena("/api/kb")).json?.entries ?? []).some((e) => e.content === dato));
  r = await v1(claude.secret, "/agent/readiness");
  const pend = r.json?.pendientes ?? [];
  ok("readiness trae pendientes con enlaces absolutos", r.res.ok && pend.every((p) => (p.enlaces ?? []).every((e) => /^https?:\/\//.test(e.url))), JSON.stringify(pend).slice(0, 300));
  r = await v1(claude.secret, "/brain");
  ok("el cerebro se lee", r.res.ok, JSON.stringify(r.json));
  r = await v1(claude.secret, "/ai");
  ok("el estado de la IA no trae la llave", r.res.ok && !/sk-/.test(JSON.stringify(r.json)), JSON.stringify(r.json));
  for (const baseUrl of ["https://usuario:clave@ia.test", "https://ia.test/v1?key=oculta", "https://ia.test/#f"]) {
    r = await v1(claude.secret, "/ai", { method: "PUT", body: JSON.stringify({ provider: "openai_compatible", model: "m", token: "sk-e2e-12345678", baseUrl }) });
    ok("una dirección del proveedor con usuario, query o fragmento es 422", r.res.status === 422, r.res.status);
  }
  r = await fetch(`${BASE}/api/v1/openapi.json`);
  const contrato = await r.json().catch(() => null);
  ok("openapi.json sin llave, con la URL pública de la instancia", r.ok && contrato?.servers?.[0]?.url === `${BASE}/api/v1`, JSON.stringify(contrato?.servers));

  console.log("\n== 3b · Enviar por la API pausa la IA (068) ==");
  const nombreApi = `Cliente API ${RUN}`;
  await fetch(`${BASE}/api/dev/wa-mock/inbound`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ phoneNumberId: PN, from: `52155${String(Date.now()).slice(-8)}`, name: nombreApi, text: `hola ${RUN}`, waMessageId: `wamid.api.${RUN}` }),
  });
  let convApi = null;
  for (let i = 0; i < 40 && !convApi; i++) {
    convApi = ((await v1(n8n.secret, "/conversations")).json?.conversations ?? []).find((c) => c.contact?.name === nombreApi) ?? null;
    if (!convApi) await new Promise((ok2) => setTimeout(ok2, 250));
  }
  ok("la conversación entra y la v1 la lista, con la IA encendida", convApi?.aiEnabled === true, JSON.stringify(convApi?.aiEnabled));
  r = await v1(n8n.secret, `/conversations/${convApi?.id}/messages`, { method: "POST", body: JSON.stringify({ text: `te atiende una persona ${RUN}` }) });
  ok("n8n contesta por la v1 (200)", r.res.ok, JSON.stringify(r.json));
  const trasEnviar = ((await v1(n8n.secret, "/conversations")).json?.conversations ?? []).find((c) => c.id === convApi?.id);
  ok("…y la IA de esa conversación queda en pausa (manual_reply)", trasEnviar?.aiEnabled === false && trasEnviar?.handoffReason === "manual_reply", JSON.stringify({ ai: trasEnviar?.aiEnabled, motivo: trasEnviar?.handoffReason }));

  console.log("\n== 4 · MCP ==");
  r = await mcp(null, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1" } });
  const www = r.res.headers.get("www-authenticate") ?? "";
  ok("sin credencial: 401 con resource_metadata de esta instancia", r.res.status === 401 && www.includes(`resource_metadata="${BASE}/.well-known/oauth-protected-resource/api/v1/mcp"`), www);
  r = await mcp(claude.mcp, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1" } });
  ok("initialize negocia versión e instrucciones", r.json?.result?.protocolVersion === "2025-06-18" && /get_setup_status/.test(r.json?.result?.instructions ?? ""));
  const nombres = async (cred) => ((await mcp(cred, "tools/list")).json?.result?.tools ?? []).map((t) => t.name);
  const deLectura = await nombres(lectura.mcp);
  const deClaude = await nombres(claude.mcp);
  const deN8n = await nombres(n8n.mcp);
  ok("lectura: sin configurar ni operar", !deLectura.includes("update_agent_config") && !deLectura.includes("move_lead") && deLectura.includes("search_contacts"));
  ok("claude: configurar primero (después de whoami), sin operar", deClaude[0] === "whoami" && deClaude[1] === "get_setup_status" && !deClaude.includes("move_lead"), deClaude.slice(0, 4).join(","));
  ok("n8n: opera pero nunca manda mensajes por el MCP", deN8n.includes("move_lead") && !deN8n.some((n) => n.includes("send")));
  let t = await herramienta(claude.mcp, "whoami");
  ok("tools/call whoami", t.datos?.organization?.id && !t.isError, JSON.stringify(t.crudo).slice(0, 300));
  t = await herramienta(claude.mcp, "get_setup_status");
  ok("tools/call get_setup_status resume", typeof t.datos?.listoParaContestar === "boolean" && Array.isArray(t.datos?.pendientes), JSON.stringify(t.crudo).slice(0, 300));
  t = await herramienta(claude.mcp, "list_knowledge");
  ok("tools/call list_knowledge ve lo que agregó la v1", JSON.stringify(t.datos).includes(dato));
  t = await herramienta(claude.mcp, "update_knowledge", { entryId: kbId, content: `${dato} y domingos` });
  ok("tools/call update_knowledge", !t.isError, JSON.stringify(t.crudo).slice(0, 300));
  t = await herramienta(lectura.mcp, "update_agent_config", { name: "colado" });
  ok("sin permiso, la herramienta no llega a la API", t.isError && JSON.stringify(t.crudo).includes("insufficient_scope"));
  t = await herramienta(claude.mcp, "get_contact", { contactId: "ct_no_existe" });
  ok("un 404 de la API llega como isError, no como fallo del protocolo", t.isError && !t.error);
  r = await mcp(claude.mcp, "prompts/get", { name: "configurar_ferrychat" });
  ok("prompt configurar_ferrychat", /Configurar y operar el agente de FerryChat/.test(r.json?.result?.messages?.[0]?.content?.text ?? ""));

  console.log("\n== 3b · 137: cada llave, su puerta ==");
  r = await mcp(claude.secret, "tools/list");
  ok("una llave de la API no abre el MCP (403 wrong_channel)", r.res.status === 403 && r.json?.error?.code === "wrong_channel", JSON.stringify(r.json));
  r = await v1(claude.mcp, "/me");
  ok("una llave del MCP no abre la API (403 wrong_channel)", r.res.status === 403 && r.json?.error?.code === "wrong_channel", JSON.stringify(r.json));
  r = await v1(claude.mcp, "/agent/profile", { method: "PUT", body: JSON.stringify({ instructions: "por la puerta de atrás" }) });
  ok("…así que lo sensible no se elude por REST", r.res.status === 403, r.res.status);
  // Una llave anterior a los canales: sin canal en la base.
  const vieja = `vk_${randomBytes(30).toString("base64url")}`;
  await sql`insert into api_key (id, organization_id, name, prefix, last4, hash, scopes, created_by_user_id)
    select ${`ak_vieja_${RUN}`}, organization_id, ${`vieja ${RUN}`}, ${vieja.slice(0, 10)}, ${vieja.slice(-4)},
      ${createHash("sha256").update(vieja).digest("hex")}, ${["read"]}, created_by_user_id
    from api_key where name = ${`lectura ${RUN}`}`;
  ok("la llave heredada sigue abriendo las dos puertas", (await v1(vieja, "/me")).res.status === 200 && (await mcp(vieja, "tools/list")).res.status === 200);
  const conHeredada = (await duena("/api/settings/api-keys")).json?.keys ?? [];
  ok("la lista distingue canal y heredada", conHeredada.find((k) => k.name === `vieja ${RUN}`)?.channel === null && conHeredada.find((k) => k.name === `claude ${RUN}`)?.channel === "api" && conHeredada.find((k) => k.name === `claude ${RUN} mcp`)?.channel === "mcp");

  console.log("\n== 4b · 137: confirmación humana de lo sensible ==");
  r = await duena("/api/quick-replies", { method: "POST", body: JSON.stringify({ atajo: `e2e${RUN}`, texto: `Texto a borrar ${RUN}` }) });
  ok("la dueña crea una respuesta rápida", r.res.status === 201, r.texto);
  const idRapida = r.json?.respuesta?.id;
  const sigue = async () => (await sql`select count(*)::int as n from quick_reply where id = ${idRapida ?? ""}`)[0].n === 1;
  const borrar = () => herramienta(claude.mcp, "delete_quick_reply", { quickReplyId: idRapida, confirm: true });
  t = await borrar();
  const enlace = t.datos?.error?.approvalUrl ?? "";
  ok("sin aprobación no borra, aunque el modelo diga confirm", t.isError && t.datos?.error?.code === "confirmation_required" && enlace.startsWith(`${BASE}/oauth/confirmar/`) && (await sigue()), JSON.stringify(t.crudo).slice(0, 300));
  ok("repetir la llamada no la aprueba", (await borrar()).datos?.error?.approvalUrl === enlace && (await sigue()));
  const idConfirmacion = enlace.split("/").pop();
  const decidir = (cookie, decision, id = idConfirmacion, origin = BASE, extra = {}, version = "") =>
    fetch(`${BASE}/api/oauth/confirmar`, {
      method: "POST",
      redirect: "manual",
      headers: { origin, ...(cookie ? { cookie } : {}), "content-type": "application/x-www-form-urlencoded", ...extra },
      body: new URLSearchParams({ id, decision, version }).toString(),
    });
  ok("la llave no abre la aprobación (401)", (await decidir(null, "aprobar", idConfirmacion, BASE, { authorization: `Bearer ${claude.secret}` })).status === 401);
  ok("desde otro origen: 403", (await decidir(duena.cookie(), "aprobar", idConfirmacion, "https://malo.example")).status === 403);
  ok("otra persona del equipo no puede aprobarla (404)", (await decidir(miembro.cookie(), "aprobar")).status === 404);
  r = await miembro(`/oauth/confirmar/${idConfirmacion}`, { headers: { accept: "text/html" } });
  ok("…ni ver qué es", !r.texto.includes(`Texto a borrar ${RUN}`), r.res.status);
  r = await duena(`/oauth/confirmar/${idConfirmacion}`, { headers: { accept: "text/html" } });
  ok("la dueña ve qué se va a borrar", r.res.status === 200 && r.texto.includes("confirmacion-mcp") && r.texto.includes(`Texto a borrar ${RUN}`), r.res.status);
  ok("la pantalla dice quién lo pide", r.texto.includes(`claude ${RUN}`));
  const version = r.texto.match(/name="version" value="([0-9a-f]{64})"/)?.[1] ?? "";
  ok("el éxito no sale de la URL", !(await duena(`/oauth/confirmar/${idConfirmacion}?hecho=aprobada`, { headers: { accept: "text/html" } })).texto.includes("Acción aprobada"));
  r = await decidir(duena.cookie(), "aprobar", idConfirmacion, BASE, {}, "0".repeat(64));
  ok("aprobar algo distinto de lo visto no aprueba", r.status === 303 && (await borrar()).datos?.error?.code === "confirmation_required" && (await sigue()), r.status);
  ok("aprobar (303)", (await decidir(duena.cookie(), "aprobar", idConfirmacion, BASE, {}, version)).status === 303);
  t = await borrar();
  ok("aprobada, la misma llamada se ejecuta", !t.isError && !(await sigue()), JSON.stringify(t.crudo).slice(0, 300));
  t = await borrar();
  ok("la aprobación sirve una sola vez", t.datos?.error?.code === "confirmation_required", JSON.stringify(t.crudo).slice(0, 300));
  const rechazo = (t.datos?.error?.approvalUrl ?? "").split("/").pop();
  await decidir(duena.cookie(), "rechazar", rechazo);
  t = await borrar();
  ok("rechazada: el modelo se entera y no se ejecuta", t.datos?.error?.code === "confirmation_rejected", JSON.stringify(t.crudo).slice(0, 300));

  const efimera = await pedirLlave(`efimera ${RUN}`, ["configure"], "mcp");
  const otraRapida = (await duena("/api/quick-replies", { method: "POST", body: JSON.stringify({ atajo: `rev${RUN}`, texto: `No mostrar ${RUN}` }) })).json?.respuesta?.id;
  t = await herramienta(efimera.secret, "delete_quick_reply", { quickReplyId: otraRapida });
  const deRevocada = (t.datos?.error?.approvalUrl ?? "").split("/").pop();
  await duena(`/api/settings/api-keys/${efimera.key?.id}`, { method: "DELETE" });
  r = await duena(`/oauth/confirmar/${deRevocada}`, { headers: { accept: "text/html" } });
  ok("revocada la llave, la pantalla no enseña nada", r.texto.includes("Ya no se puede confirmar") && !r.texto.includes(`No mostrar ${RUN}`), r.res.status);
  ok("…ni deja decidir (403)", (await decidir(duena.cookie(), "aprobar", deRevocada, BASE, {}, "0".repeat(64))).status === 403 && (await decidir(duena.cookie(), "rechazar", deRevocada)).status === 403);

  console.log("\n== 4c · 137: lecturas comerciales ==");
  const comercial = await crear(`comercial ${RUN}`, ["catalog_read", "stock_read", "orders_read", "promos_read"]);
  ok("llave con lecturas comerciales", comercial.status === 201, JSON.stringify(comercial));
  const SECRETO = `SECRETO-${RUN}`;
  r = await duena("/api/inventory", { method: "POST", body: JSON.stringify({ sku: `SKU-${RUN}`, name: `Taladro ${RUN}`, unit: "u", priceMinor: 1500, costMinor: 777, stock: 5, minimumStock: 1 }) });
  ok("alta de un artículo con costo", r.res.status === 201, r.texto);
  const articulo = r.json?.item?.id;
  r = await duena("/api/orders", { method: "POST", body: JSON.stringify({ contactId: contactoApi?.id, deliveryType: "domicilio", deliveryAddress: SECRETO, note: SECRETO, lines: [{ inventoryItemId: articulo, quantity: 2 }] }) });
  ok("pedido borrador con dirección y nota", r.res.status === 201, r.texto);
  const pedidoId = r.json?.order?.id;
  r = await duena("/api/promos", { method: "POST", body: JSON.stringify({ code: `E2E${RUN}`.toUpperCase(), kind: "percent", percentBps: 500, appliesToAll: true, active: true, validFrom: "2020-01-01", validTo: "2099-12-31" }) });
  ok("alta de una promoción vigente", r.res.status === 201, r.texto);
  const comerciales = ["list_products", "list_categories", "list_families", "list_stock", "list_stock_movements", "list_orders", "get_order", "list_active_promotions"];
  const deComercial = await nombres(comercial.mcp);
  ok("la llave comercial ve las 8 lecturas", comerciales.every((n) => deComercial.includes(n)), deComercial.join(","));
  for (const [quien, cred] of [["read", lectura], ["configure", claude], ["operate+send", n8n]]) {
    const vistas = await nombres(cred.mcp);
    t = await herramienta(cred.mcp, "list_orders");
    ok(`${quien}: ni las ve ni las puede llamar`, !comerciales.some((n) => vistas.includes(n)) && t.datos?.error?.code === "insufficient_scope" && (await v1(cred.secret, "/products")).res.status === 403);
  }
  const salidas = [];
  for (const [nombreHerramienta, args] of [
    ["list_products", { query: RUN }], ["list_stock", { query: RUN }], ["list_stock_movements", { productId: articulo }],
    ["list_orders", {}], ["get_order", { orderId: pedidoId }], ["list_active_promotions", {}],
    ["list_categories", {}], ["list_families", {}],
  ]) {
    t = await herramienta(comercial.mcp, nombreHerramienta, args);
    ok(`${nombreHerramienta} responde`, !t.isError && t.datos, JSON.stringify(t.crudo).slice(0, 300));
    salidas.push(t.datos);
  }
  const todo = JSON.stringify(salidas);
  ok("trae el producto, su precio, el pedido y la promoción", todo.includes(`Taladro ${RUN}`) && todo.includes('"priceMinor":1500') && todo.includes(pedidoId) && todo.includes(`E2E${RUN}`.toUpperCase()));
  ok("nunca costos, direcciones ni notas", !todo.includes(SECRETO) && !/cost|address|"note"/i.test(todo) && !todo.includes("777,"), todo.slice(0, 300));
  // Sin `read` la credencial no sabe de quién es un pedido ni puede filtrar por cliente.
  ok("sin read: ningún pedido lleva contactId", !todo.includes("contactId") && !todo.includes(contactoApi?.id), "");
  for (const contactId of [contactoApi?.id, "ct_no_existe"]) {
    t = await herramienta(comercial.mcp, "list_orders", { contactId });
    ok("sin read: filtrar por cliente es insufficient_scope (MCP)", t.datos?.error?.code === "insufficient_scope" && !JSON.stringify(t.crudo).includes(pedidoId), JSON.stringify(t.crudo).slice(0, 300));
  }
  r = await v1(comercial.secret, `/orders?contactId=${contactoApi?.id}`);
  ok("sin read: filtrar por cliente es 403 (REST)", r.res.status === 403 && r.json?.error?.code === "insufficient_scope", r.res.status);
  r = await v1(comercial.secret, `/orders/${pedidoId}`);
  ok("sin read: el detalle sale sin contactId", r.res.ok && !("contactId" in (r.json?.order ?? {})), r.res.status);
  t = await herramienta(comercial.mcp, "get_order", { orderId: "ord_no_existe" });
  ok("un pedido que no existe: isError", t.isError && t.datos?.error?.code === "not_found");
  ok("página fuera de rango vacía", (await v1(comercial.secret, "/orders?page=99")).json?.items?.length === 0);
  ok("parámetro desconocido: 422", (await v1(comercial.secret, "/stock/movements?q=x")).res.status === 422);
  // Hay un tope de llaves activas: las comerciales ya cumplieron, se revocan antes de crear otras.
  for (const llave of [comercial.key, comercial.keyMcp]) await duena(`/api/settings/api-keys/${llave.id}`, { method: "DELETE" });
  const conCliente = await crear(`historial ${RUN}`, ["read", "orders_read"]);
  ok("llave con read y pedidos", conCliente.status === 201, conCliente.status);
  t = await herramienta(conCliente.mcp, "list_orders", { contactId: contactoApi?.id });
  ok("con read, el historial del cliente por MCP", t.datos?.items?.some((o) => o.id === pedidoId && o.contactId === contactoApi?.id), JSON.stringify(t.crudo).slice(0, 300));
  r = await v1(conCliente.secret, `/orders?contactId=${contactoApi?.id}`);
  ok("con read, el historial del cliente por REST", r.res.ok && r.json?.items?.some((o) => o.contactId === contactoApi?.id), r.res.status);
  for (const llave of [conCliente.key, conCliente.keyMcp]) await duena(`/api/settings/api-keys/${llave.id}`, { method: "DELETE" });

  console.log("\n== 4d · 137: más de 200 contactos ==");
  const [{ organization_id: org }] = await sql`select organization_id from api_key where name = ${`comercial ${RUN}`}`;
  const masivos = Array.from({ length: 205 }, (_, i) => {
    const phone = `59390${String(Date.now() % 1e5).padStart(5, "0")}${String(i).padStart(3, "0")}`;
    return { id: `ct_e2e_${RUN}_${i}`, organization_id: org, name: `Masivo ${RUN} ${i}`, phone, wa_identity: phone };
  });
  await sql`insert into contact ${sql(masivos)}`;
  t = await herramienta(lectura.mcp, "search_contacts", { query: `Masivo ${RUN}`, limit: 200 });
  ok("el total cuenta los 205, no solo los 200", t.datos?.total === 205 && t.datos?.contacts?.length === 200 && t.datos?.nextPage === 2, JSON.stringify({ total: t.datos?.total, n: t.datos?.contacts?.length }));
  t = await herramienta(lectura.mcp, "search_contacts", { query: `Masivo ${RUN}`, limit: 200, page: 2 });
  ok("la segunda página trae los 5 que faltan", t.datos?.contacts?.length === 5 && t.datos?.truncated === false, JSON.stringify(t.datos?.contacts?.length));
  t = await herramienta(lectura.mcp, "search_contacts", { query: `Masivo ${RUN}`, limit: 200, page: 3 });
  ok("más allá del final: vacía", t.datos?.contacts?.length === 0 && t.datos?.total === 205);
  await sql`delete from contact where id like ${`ct_e2e_${RUN}_%`}`;

  console.log("\n== 5 · simulate_conversation con el cerebro conectado ==");
  const outbox = async () => ((await (await fetch(`${BASE}/api/dev/wa-mock/outbox`)).json()).outbox ?? []).length;
  const enviadosAntes = await outbox();
  const turnosAntes = cerebro.estado.recibidos.length;
  const nombreSim = `Sim ${RUN}`;
  t = await herramienta(claude.mcp, "simulate_conversation", {
    turns: [`hola, ¿qué horario tienen? ${RUN}`, "quiero hablar con un humano", "¿sigues ahí?"],
    contactName: nombreSim,
  });
  const turnos = t.datos?.turns ?? [];
  ok("la simulación responde", !t.isError && turnos.length === 3, JSON.stringify(t.crudo).slice(0, 500));
  ok("turno 1: el agente contestó (por el cerebro real)", (turnos[0]?.replies ?? []).length > 0 && !turnos[0]?.error, JSON.stringify(turnos[0]));
  ok("turno 2: traspasó a una persona", (turnos[1]?.actions ?? []).some((a) => a.type === "handoff"), JSON.stringify(turnos[1]));
  ok("turno 3: ya no contesta (está con una persona)", turnos[2]?.skipped === "handoff" && (turnos[2]?.replies ?? []).length === 0, JSON.stringify(turnos[2]));
  ok("el cerebro recibió los despachos de la prueba", cerebro.estado.recibidos.length > turnosAntes);
  await espera(800);
  ok("NADA salió al wa-mock", (await outbox()) === enviadosAntes);
  const rastro = await sql`select count(*)::int as n from contact where name = ${nombreSim}`;
  ok("no deja rastro: el contacto de prueba se borró", rastro[0]?.n === 0, JSON.stringify(rastro));
  const sinRastroConv = await sql`select count(*)::int as n from conversation c join contact k on k.id = c.contact_id where k.name = ${nombreSim}`;
  ok("…ni su conversación", sinRastroConv[0]?.n === 0);
  t = await herramienta(claude.mcp, "simulate_conversation", { turns: ["a", "b", "c", "d"] });
  ok("más de 3 turnos por llamada se rechaza antes de llamar", t.isError && JSON.stringify(t.crudo).includes("too_many_items"));
  r = await v1(lectura.secret, "/agent/simulate", { method: "POST", body: JSON.stringify({ turns: ["hola"] }) });
  ok("simular exige configure (403)", r.res.status === 403);

  console.log("\n== 6 · OAuth de punta a punta ==");
  const abre = async (cred) => (await mcp(cred, "tools/list")).res.status;
  r = await fetch(`${BASE}/.well-known/oauth-protected-resource/api/v1/mcp`);
  const recurso = await r.json().catch(() => null);
  ok("metadatos del recurso (RFC 9728)", recurso?.resource === `${BASE}/api/v1/mcp` && recurso?.authorization_servers?.[0] === BASE, JSON.stringify(recurso));
  r = await fetch(`${BASE}/.well-known/oauth-authorization-server`);
  const servidor = await r.json().catch(() => null);
  ok("metadatos del servidor (RFC 8414): emisor = APP_BASE_URL, PKCE S256", servidor?.issuer === BASE && servidor?.code_challenge_methods_supported?.includes("S256"), JSON.stringify(servidor));
  const REDIRECT = "http://127.0.0.1:53999/callback";
  r = await fetch(servidor.registration_endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: `Claude E2E ${RUN}`, redirect_uris: [REDIRECT], token_endpoint_auth_method: "none" }) });
  const cliente = await r.json().catch(() => null);
  ok("registro dinámico (201)", r.status === 201 && cliente?.client_id, JSON.stringify(cliente));
  r = await fetch(servidor.registration_endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: ["javascript:alert(1)"] }) });
  ok("un redirect peligroso no se registra", r.status === 400);

  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const campos = {
    response_type: "code",
    client_id: cliente.client_id,
    redirect_uri: REDIRECT,
    state: `st-${RUN}`,
    code_challenge: challenge,
    code_challenge_method: "S256",
    scope: "read operate configure",
    resource: `${BASE}/api/v1/mcp`,
  };
  const qs = new URLSearchParams(campos).toString();
  r = await fetch(`${BASE}/oauth/authorize?${qs}`, { redirect: "manual" });
  ok("sin sesión, la pantalla manda al login con next", [302, 303, 307].includes(r.status) && (r.headers.get("location") ?? "").includes("/login?next="), `${r.status} ${r.headers.get("location")}`);
  r = await duena(`/oauth/authorize?${qs}`, { headers: { accept: "text/html" } });
  ok("con sesión, la pantalla de consentimiento dice qué app y a dónde vuelve", r.res.status === 200 && r.texto.includes("consentimiento-oauth") && r.texto.includes(`Claude E2E ${RUN}`) && r.texto.includes("127.0.0.1:53999"), r.res.status);
  r = await duena("/api/oauth/authorize", { method: "POST", headers: { origin: "https://malo.example" }, form: { ...campos, decision: "permitir", permiso: "read" } });
  ok("el formulario desde otro origen se rechaza (403)", r.res.status === 403, r.res.status);
  const form = new URLSearchParams(campos);
  form.append("decision", "permitir");
  for (const p of ["read", "operate", "configure"]) form.append("permiso", p);
  // Los permisos van repetidos (`permiso=read&permiso=operate…`): se manda a mano.
  const resAut = await fetch(`${BASE}/api/oauth/authorize`, {
    method: "POST",
    redirect: "manual",
    headers: { origin: BASE, cookie: duena.cookie(), "content-type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  const vuelta = new URL(resAut.headers.get("location") ?? "http://x/");
  const code = vuelta.searchParams.get("code");
  ok("al permitir, vuelve a la app con code, state e iss", resAut.status === 303 && code && vuelta.searchParams.get("state") === `st-${RUN}` && vuelta.searchParams.get("iss") === BASE, resAut.headers.get("location"));
  const token = (cuerpo) =>
    fetch(servidor.token_endpoint, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(cuerpo).toString() }).then(async (x) => ({ status: x.status, json: await x.json().catch(() => null) }));
  let tk = await token({ grant_type: "authorization_code", client_id: cliente.client_id, code, redirect_uri: REDIRECT, code_verifier: "x".repeat(43) });
  ok("PKCE equivocado: invalid_grant", tk.status === 400 && tk.json?.error === "invalid_grant", JSON.stringify(tk.json));
  tk = await token({ grant_type: "authorization_code", client_id: cliente.client_id, code, redirect_uri: REDIRECT, code_verifier: verifier });
  ok("un código ya intentado no se canjea dos veces", tk.status === 400, JSON.stringify(tk.json));

  // Un código nuevo para el canje bueno (el anterior quedó gastado).
  const resAut2 = await fetch(`${BASE}/api/oauth/authorize`, {
    method: "POST",
    redirect: "manual",
    headers: { origin: BASE, cookie: duena.cookie(), "content-type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  const code2 = new URL(resAut2.headers.get("location") ?? "http://x/").searchParams.get("code");
  tk = await token({ grant_type: "authorization_code", client_id: cliente.client_id, code: code2, redirect_uri: REDIRECT, code_verifier: verifier });
  const acceso = tk.json?.access_token;
  const refresco = tk.json?.refresh_token;
  ok("canje con PKCE: token de acceso vat_ y refresco", tk.status === 200 && /^vat_/.test(acceso ?? "") && /^vrt_/.test(refresco ?? ""), JSON.stringify(tk.json));
  // 143 — La app pide paquetes anteriores; lo concedido son operaciones.
  ok("con las operaciones concedidas", tk.json?.scope?.includes("contacts.read") && tk.json.scope.includes("agent.update") && !tk.json.scope.includes("promotions.read"), tk.json?.scope);
  const conToken = await nombres(acceso);
  ok("el MCP con el token ve configurar y operar", conToken.includes("get_setup_status") && conToken.includes("move_lead"));
  t = await herramienta(acceso, "get_agent_config");
  ok("tools/call con el token", t.datos?.profile?.name === nombre, JSON.stringify(t.crudo).slice(0, 200));
  const rot = await token({ grant_type: "refresh_token", client_id: cliente.client_id, refresh_token: refresco });
  ok("el refresco rota", rot.status === 200 && rot.json?.refresh_token && rot.json.refresh_token !== refresco, JSON.stringify(rot.json));
  ok("el acceso viejo se apaga al refrescar", (await abre(acceso)) === 401);
  ok("el acceso nuevo sirve", (await abre(rot.json?.access_token)) === 200);
  r = await v1(rot.json?.access_token, "/me");
  ok("un token OAuth no abre la API REST (403 wrong_channel)", r.res.status === 403 && r.json?.error?.code === "wrong_channel", JSON.stringify(r.json));
  ok("…ni para escribir", (await v1(rot.json?.access_token, "/quick-replies", { method: "POST", body: JSON.stringify({ atajo: `vat${RUN}`, texto: "no" }) })).res.status === 403);
  const apps = (await duena("/api/settings/oauth-apps")).json?.apps ?? [];
  const app = apps.find((a) => a.clientName === `Claude E2E ${RUN}`);
  ok("Ajustes → Apps conectadas la lista", Boolean(app), JSON.stringify(apps).slice(0, 300));
  r = await duena(`/api/settings/oauth-apps/${app?.id}`, { method: "DELETE" });
  ok("desconectarla…", r.res.ok);
  ok("…apaga su token al instante", (await abre(rot.json?.access_token)) === 401);

  // Un miembro del equipo puede conectar una app, pero no le concede configurar.
  const formM = new URLSearchParams({ ...campos, state: "m" });
  formM.append("decision", "permitir");
  for (const p of ["read", "operate", "configure"]) formM.append("permiso", p);
  const verM = verifier;
  const resM = await fetch(`${BASE}/api/oauth/authorize`, {
    method: "POST",
    redirect: "manual",
    headers: { origin: BASE, cookie: miembro.cookie(), "content-type": "application/x-www-form-urlencoded" },
    body: formM.toString(),
  });
  const codeM = new URL(resM.headers.get("location") ?? "http://x/").searchParams.get("code");
  const tkM = await token({ grant_type: "authorization_code", client_id: cliente.client_id, code: codeM, redirect_uri: REDIRECT, code_verifier: verM });
  ok("un miembro concede leer y operar, nunca configurar", tkM.json?.scope?.includes("contacts.update") && !/agent\.|knowledge\.|stages\./.test(tkM.json.scope), JSON.stringify(tkM.json));

  // 137 — Lo comercial se ofrece sin marcar y solo se concede lo marcado.
  const qsC = new URLSearchParams({ ...campos, scope: "read orders_read" }).toString();
  r = await duena(`/oauth/authorize?${qsC}`, { headers: { accept: "text/html" } });
  const casilla = r.texto.match(/<input[^>]*value="orders\.read"[^>]*>/)?.[0] ?? "";
  ok("el consentimiento ofrece «Leer pedidos» sin marcar", casilla !== "" && !/checked/.test(casilla), casilla);

  console.log("\n== 6c · 137: Bodega conecta solo lo comercial ==");
  const bEmail = `bodega-api-${RUN}@ferrychat.test`;
  r = await duena("/api/settings/team", { method: "POST", body: JSON.stringify({ name: "Beto Bodega", email: bEmail, password: temporalDe("password-bodega-api"), perfil: { tipo: "sistema", clave: "bodega" } }) });
  ok("alta de una persona de Bodega", r.res.status === 201, r.texto);
  const conPolitica = await asignarPerfilSiAplica(async (method, ruta, body) => {
    const x = await duena(ruta, { method, body: body && JSON.stringify(body) });
    return { status: x.res.status, json: x.json };
  }, bEmail, "bodega");
  ok("la instalación nueva aplica perfiles (si no, este caso no dice nada)", conPolitica);
  const bodega = sesion();
  await primeraEntrada(async (ruta, cuerpo) => (await bodega(ruta, { method: "POST", body: JSON.stringify(cuerpo) })).res.status, bEmail, "password-bodega-api");
  const pide = "read operate configure catalog_read stock_read orders_read promos_read";
  r = await bodega(`/oauth/authorize?${new URLSearchParams({ ...campos, scope: pide })}`, { headers: { accept: "text/html" } });
  const leer = r.texto.match(/<input[^>]*name="permiso"[^>]*value="contacts\.read"[^>]*>/g) ?? [];
  ok("Bodega ve el consentimiento, con «Ver contactos» bloqueado", r.texto.includes("consentimiento-oauth") && leer.length === 1 && /disabled/.test(leer[0]) && !/checked/.test(leer[0]), leer.join(" "));
  const formB = new URLSearchParams({ ...campos, scope: pide, state: "b" });
  formB.append("decision", "permitir");
  for (const p of pide.split(" ")) formB.append("permiso", p);
  const resB = await fetch(`${BASE}/api/oauth/authorize`, { method: "POST", redirect: "manual", headers: { origin: BASE, cookie: bodega.cookie(), "content-type": "application/x-www-form-urlencoded" }, body: formB.toString() });
  const codeB = new URL(resB.headers.get("location") ?? "http://x/").searchParams.get("code");
  const tkB = await token({ grant_type: "authorization_code", client_id: cliente.client_id, code: codeB, redirect_uri: REDIRECT, code_verifier: verifier });
  ok("aunque marque todo, solo concede catálogo y existencias, sin read", tkB.json?.scope === "catalog.read stock.read stock_movements.read", JSON.stringify(tkB.json));
  const deBodega = await nombres(tkB.json?.access_token);
  ok("ve whoami y sus lecturas, nada de contactos ni conversaciones", deBodega.includes("whoami") && deBodega.includes("list_stock") && !deBodega.includes("search_contacts") && !deBodega.includes("list_conversations") && !deBodega.includes("list_orders"), deBodega.join(","));
  t = await herramienta(tkB.json?.access_token, "whoami");
  ok("whoami mínimo, sin la lista de permisos", !t.isError && t.datos?.organization?.id && !("permissions" in t.datos), JSON.stringify(t.crudo).slice(0, 300));
  ok("y lee existencias", !(await herramienta(tkB.json?.access_token, "list_stock")).isError);
  t = await herramienta(tkB.json?.access_token, "search_contacts");
  ok("contactos: insufficient_scope", t.datos?.error?.code === "insufficient_scope");

  console.log("\n== 6d · 143: delegar es un permiso aparte y se puede retirar ==");
  const equipo = (await duena("/api/settings/team")).json?.members ?? [];
  const beto = equipo.find((m) => String(m.email).toLowerCase() === bEmail.toLowerCase());
  const delegarStock = (efecto) => duena(`/api/settings/team/permisos/miembros/${beto?.id}/excepciones`, { method: "PUT", body: JSON.stringify({ permiso: "delegar.stock.read", efecto }) });
  r = await delegarStock("denegar");
  ok("la dueña le retira «delegar existencias»", r.res.status === 200, r.texto);
  const sinStock = await nombres(tkB.json?.access_token);
  ok("el token ya no la lista ni la llama, y conserva el catálogo", !sinStock.includes("list_stock") && sinStock.includes("list_products") && (await herramienta(tkB.json?.access_token, "list_stock")).datos?.error?.code === "insufficient_scope", sinStock.join(","));
  ok("…aunque Beto siga viendo el inventario en el CRM", (await bodega("/api/inventory")).res.status === 200);
  await delegarStock("heredar");
  ok("restituida, vuelve", (await nombres(tkB.json?.access_token)).includes("list_stock"));
  const soloPromos = await duena("/api/settings/api-keys", { method: "POST", body: JSON.stringify({ name: `promos ${RUN}`, scopes: ["promotions.read"], channel: "mcp" }) });
  ok("llave de una sola operación, sin lectura general", soloPromos.res.status === 201 && JSON.stringify(soloPromos.json?.key?.scopes) === '["promotions.read"]', soloPromos.texto);
  t = await herramienta(soloPromos.json?.secret, "whoami");
  ok("whoami enseña las promociones concedidas", JSON.stringify(t.datos?.operations) === '["promotions.read"]', JSON.stringify(t.crudo).slice(0, 300));
  ok("y no ve contactos ni pedidos", JSON.stringify((await nombres(soloPromos.json?.secret)).sort()) === '["list_active_promotions","whoami"]');
  await duena(`/api/settings/api-keys/${soloPromos.json?.key?.id}`, { method: "DELETE" });

  console.log("\n== 6e · 143: escrituras comerciales ==");
  const escribe = await duena("/api/settings/api-keys", { method: "POST", body: JSON.stringify({ name: `escribe ${RUN}`, channel: "mcp", scopes: ["orders.create", "orders.update", "products.price_update", "promotions.create"] }) });
  ok("llave con escrituras elegidas una a una", escribe.res.status === 201, escribe.texto);
  const w = escribe.json?.secret;
  const vistasW = await nombres(w);
  ok("ve solo esas herramientas", JSON.stringify([...vistasW].sort()) === '["create_order_draft","create_promotion","update_order_draft","update_product_price","whoami"]', vistasW.join(","));
  const stockDe = async () => (await sql`select stock, price_minor from inventory_item where id = ${articulo}`)[0];
  const antesStock = await stockDe();
  const pedidoArgs = { idempotencyKey: `e2e-pedido-${RUN}`, contactId: contactoApi?.id, lines: [{ inventoryItemId: articulo, quantity: 1 }] };
  t = await herramienta(w, "create_order_draft", pedidoArgs);
  const borrador = t.datos?.order?.id;
  const estadoBorrador = (await sql`select status from customer_order where id = ${borrador ?? ""}`)[0]?.status;
  ok("crea un borrador y devuelve solo el recibo", !t.isError && estadoBorrador === "borrador" && JSON.stringify(Object.keys(t.datos.order).sort()) === '["folio","id"]' && !("lines" in t.datos), JSON.stringify(t.crudo).slice(0, 300));
  t = await herramienta(w, "create_order_draft", pedidoArgs);
  ok("repetir con la misma clave no duplica", t.datos?.order?.id === borrador);
  t = await herramienta(w, "update_order_draft", { orderId: borrador, lines: [{ inventoryItemId: articulo, quantity: 3 }] });
  ok("edita el borrador", !t.isError && (await sql`select quantity from customer_order_line where order_id = ${borrador ?? ""}`)[0]?.quantity === 3, JSON.stringify(t.crudo).slice(0, 300));
  ok("sin tocar existencias", (await stockDe()).stock === antesStock.stock);
  const cambiarPrecio = () => herramienta(w, "update_product_price", { productId: articulo, priceMinor: 1800 });
  t = await cambiarPrecio();
  const urlPrecio = t.datos?.error?.approvalUrl ?? "";
  ok("cambiar el precio pide aprobación y no escribe", t.datos?.error?.code === "confirmation_required" && (await stockDe()).price_minor === antesStock.price_minor, JSON.stringify(t.crudo).slice(0, 300));
  r = await duena(urlPrecio.replace(BASE, ""), { headers: { accept: "text/html" } });
  ok("la pantalla enseña producto y precio actual", r.texto.includes(`Taladro ${RUN}`) && r.texto.includes(String(antesStock.price_minor)), r.res.status);
  const vPrecio = r.texto.match(/name="version" value="([0-9a-f]{64})"/)?.[1] ?? "";
  await decidir(duena.cookie(), "aprobar", urlPrecio.split("/").pop(), BASE, {}, vPrecio);
  t = await cambiarPrecio();
  ok("aprobada, cambia el precio", !t.isError && Number((await stockDe()).price_minor) === 1800, JSON.stringify(t.crudo).slice(0, 300));
  t = await herramienta(w, "create_promotion", { idempotencyKey: `e2e-promo-${RUN}`, code: `W${RUN}`.toUpperCase(), kind: "percent", percentBps: 100, appliesToAll: true });
  const promosW = async () => (await sql`select count(*)::int as n from promo_code where code = ${`W${RUN}`.toUpperCase()}`)[0].n;
  ok("crear una promoción pide aprobación", t.datos?.error?.code === "confirmation_required" && (await promosW()) === 0);
  const urlPromo = t.datos?.error?.approvalUrl ?? "";
  r = await duena(urlPromo.replace(BASE, ""), { headers: { accept: "text/html" } });
  const vPromo = r.texto.match(/name="version" value="([0-9a-f]{64})"/)?.[1] ?? "";
  await decidir(duena.cookie(), "aprobar", urlPromo.split("/").pop(), BASE, {}, vPromo);
  const crearPromoW = () => herramienta(w, "create_promotion", { idempotencyKey: `e2e-promo-${RUN}`, code: `W${RUN}`.toUpperCase(), kind: "percent", percentBps: 100, appliesToAll: true });
  t = await crearPromoW();
  const promoW = t.datos?.promotion?.id;
  ok("aprobada, la promoción se crea", !t.isError && Boolean(promoW) && (await promosW()) === 1, JSON.stringify(t.crudo).slice(0, 300));
  t = await crearPromoW();
  ok("repetir lo ya creado devuelve su recibo sin otra aprobación ni otra escritura", !t.isError && t.datos?.promotion?.id === promoW && (await promosW()) === 1, JSON.stringify(t.crudo).slice(0, 300));
  t = await herramienta(w, "update_product", { productId: articulo, name: "colado" });
  ok("sin la operación no edita el producto", t.datos?.error?.code === "insufficient_scope");
  ok("y no hay herramienta para confirmar ni cobrar", !vistasW.some((n) => /confirm|cancel|pay|stock|ship/.test(n)));
  await duena(`/api/settings/api-keys/${escribe.json?.key?.id}`, { method: "DELETE" });
  ok("revocada, deja de escribir", (await mcp(w, "tools/list")).res.status === 401);

  console.log("\n== 6b · client_id por URL (como se presenta Muse de Meta) ==");
  // La app publica su documento de metadatos en su dominio; aquí lo sirve un
  // servidor local (http de loopback solo vale con los mocks encendidos).
  ok("los metadatos anuncian client_id por URL", servidor?.client_id_metadata_document_supported === true, JSON.stringify(servidor).slice(0, 200));
  const { createServer } = await import("node:http");
  const NOMBRE_CIMD = `Muse E2E ${RUN}`;
  let docCimd = null;
  const srv = createServer((req, res) => {
    if (req.url?.startsWith("/oauth/client.json") && docCimd) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(docCimd));
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const urlCimd = `http://127.0.0.1:${srv.address().port}/oauth/client.json`;
  const camposCimd = (clientId) => ({ ...campos, client_id: clientId, state: `cimd-${RUN}` });
  const autorizarCimd = async (clientId) => {
    const f = new URLSearchParams(camposCimd(clientId));
    f.append("decision", "permitir");
    for (const p of ["read", "operate"]) f.append("permiso", p);
    const res = await fetch(`${BASE}/api/oauth/authorize`, {
      method: "POST",
      redirect: "manual",
      headers: { origin: BASE, cookie: duena.cookie(), "content-type": "application/x-www-form-urlencoded" },
      body: f.toString(),
    });
    return { status: res.status, code: new URL(res.headers.get("location") ?? "http://x/").searchParams.get("code") };
  };
  try {
    docCimd = { client_id: "http://127.0.0.1:1/otra.json", client_name: NOMBRE_CIMD, redirect_uris: [REDIRECT], token_endpoint_auth_method: "none" };
    r = await duena(`/oauth/authorize?${new URLSearchParams(camposCimd(urlCimd))}`, { headers: { accept: "text/html" } });
    ok("un documento que dice ser de otra URL no se acepta", !r.texto.includes("consentimiento-oauth") && r.texto.includes("otra dirección"), r.res.status);

    // El fallo queda en caché unos segundos: el caso bueno usa otra URL.
    const urlBuena = `${urlCimd}?v=${RUN}`;
    docCimd = { client_id: urlBuena, client_name: NOMBRE_CIMD, redirect_uris: [REDIRECT], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" };
    r = await duena(`/oauth/authorize?${new URLSearchParams(camposCimd(urlBuena))}`, { headers: { accept: "text/html" } });
    ok("con client_id por URL se ve el consentimiento con el nombre del documento", r.res.status === 200 && r.texto.includes("consentimiento-oauth") && r.texto.includes(NOMBRE_CIMD), r.res.status);
    r = await duena(`/oauth/authorize?${new URLSearchParams({ ...camposCimd(urlBuena), redirect_uri: "http://127.0.0.1:53999/otro" })}`, { headers: { accept: "text/html" } });
    ok("un regreso que el documento no publica no se acepta", !r.texto.includes("consentimiento-oauth"), r.res.status);

    const aC = await autorizarCimd(urlBuena);
    tk = await token({ grant_type: "authorization_code", client_id: urlBuena, code: aC.code, redirect_uri: REDIRECT, code_verifier: verifier });
    ok("Permitir + canje con el client_id por URL: token vat_", aC.status === 303 && /^vat_/.test(tk.json?.access_token ?? "") && tk.json?.scope?.includes("contacts.update") && !tk.json.scope.includes("agent."), JSON.stringify(tk.json).slice(0, 160));
    ok("el token por URL abre el MCP y no la API", (await abre(tk.json?.access_token)) === 200 && (await v1(tk.json?.access_token, "/me")).res.status === 403);
    const rC = await token({ grant_type: "refresh_token", client_id: urlBuena, refresh_token: tk.json?.refresh_token ?? "x" });
    ok("el refresco con client_id por URL rota el par", rC.status === 200 && /^vat_/.test(rC.json?.access_token ?? ""), JSON.stringify(rC.json).slice(0, 160));
    const appsC = (await duena("/api/settings/oauth-apps")).json?.apps ?? [];
    ok("Ajustes → Apps conectadas lista la app por URL", appsC.some((a) => a.clientName === NOMBRE_CIMD), JSON.stringify(appsC).slice(0, 300));
    const filasC = await sql`SELECT id FROM oauth_client WHERE name = ${NOMBRE_CIMD}`;
    ok("se guarda una sola copia local con id vcu_", filasC.length === 1 && filasC[0].id.startsWith("vcu_"), JSON.stringify(filasC));
    const revC = await fetch(`${BASE}/api/oauth/revoke`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: rC.json?.refresh_token ?? "x", client_id: urlBuena }).toString() });
    ok("revocar con el client_id por URL desconecta la app", revC.status === 200 && (await abre(rC.json?.access_token)) === 401, `${revC.status}`);
  } finally {
    srv.close();
  }

  console.log("\n== 2b · Revocar una llave ==");
  const lectId = lista.find((k) => k.name === `lectura ${RUN}`)?.id;
  r = await duena(`/api/settings/api-keys/${lectId}`, { method: "DELETE" });
  ok("revocar la llave de lectura", r.res.ok);
  ok("deja de servir en la siguiente petición", (await v1(lectura.secret, "/me")).res.status === 401);

  console.log("\n== 7 · La pantalla ==");
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const login = await ctx.request.post(`${BASE}/api/auth/sign-in/email`, { data: { email: EMAIL, password: PASSWORD }, headers: { origin: BASE } });
    ok("login en el navegador", login.ok());
    const page = await ctx.newPage();
    await page.goto(`${BASE}/settings/api`);
    await page.getByText("Heredada").first().waitFor({ timeout: 10000 });
    ok("la llave anterior se marca «Heredada» con su aviso", (await page.getByText("las acciones sensibles no piden confirmación").count()) === 1);
    ok("Ajustes muestra «API y MCP» en el menú", (await page.getByRole("link", { name: "API y MCP" }).count()) > 0);
    await page.getByRole("button", { name: "Nueva llave" }).click();
    await page.getByLabel("Nombre").fill(`desde la pantalla ${RUN}`);
    const formLlave = page.getByTestId("form-llave");
    ok("ningún permiso viene marcado y no se puede crear sin elegir", (await formLlave.getByRole("checkbox", { checked: true }).count()) === 0 && (await page.getByRole("button", { name: "Crear llave" }).isDisabled()));
    await formLlave.getByRole("button", { name: "Expandir todo" }).click();
    await formLlave.getByRole("checkbox", { name: "Ver agente y conocimiento" }).check();
    await page.getByRole("button", { name: "Crear llave" }).click();
    const nueva = page.getByTestId("llave-nueva");
    await nueva.waitFor({ timeout: 10000 }).catch(() => {});
    const valor = (await nueva.locator("code").innerText().catch(() => "")).trim();
    ok("crea la llave y enseña el valor una vez", /^vk_/.test(valor), valor);
    ok("la llave de la pantalla configura por la API", (await v1(valor, "/agent/profile")).res.ok);
    await page.screenshot({ path: ".tmp/e2e-069-api.png", fullPage: true });
    ok("la URL del MCP es la pública de la instancia", (await page.getByTestId("apps-conectadas").innerText()).includes(`${BASE}/api/v1/mcp`));
    await page.goto(`${BASE}/settings/api/docs`);
    ok("la documentación se dibuja del contrato", (await page.getByText("/agent/simulate").first().count()) > 0);
    console.log("\n== 7b · 137: login de vuelta y clics reales ==");
    const entrar = async (p) => {
      await p.locator("#email").fill(EMAIL);
      await p.locator("#password").fill(PASSWORD);
      await p.getByRole("button", { name: "Entrar" }).click();
    };

    const meta = await (await fetch(`${BASE}/.well-known/oauth-authorization-server`)).json();
    const REGRESO = "http://127.0.0.1:53999/callback";
    const cli = await (await fetch(meta.registration_endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: `Comercial E2E ${RUN}`, redirect_uris: [REGRESO], token_endpoint_auth_method: "none" }) })).json();
    const verificador = randomBytes(32).toString("base64url");
    const oa = await browser.newContext();
    const po = await oa.newPage();
    let regreso = null;
    await po.route("http://127.0.0.1:53999/**", (ruta) => {
      regreso = new URL(ruta.request().url());
      return ruta.fulfill({ status: 200, body: "ok" });
    });
    await po.goto(`${BASE}/oauth/authorize?${new URLSearchParams({ response_type: "code", client_id: cli.client_id, redirect_uri: REGRESO, state: "c", code_challenge: createHash("sha256").update(verificador).digest("base64url"), code_challenge_method: "S256", scope: "read orders_read" })}`);
    await po.waitForURL(/\/login\?next=/);
    await entrar(po);
    await po.getByTestId("consentimiento-oauth").waitFor({ timeout: 30000 });
    await po.getByRole("button", { name: "Expandir todo" }).click();
    const casillaPedidos = po.getByRole("checkbox", { name: "Ver pedidos" });
    ok("tras el login vuelve al consentimiento, con «Ver pedidos» sin marcar", !(await casillaPedidos.isChecked()));
    await casillaPedidos.check();
    await po.getByRole("button", { name: "Permitir" }).click();
    for (let i = 0; i < 40 && !regreso; i++) await espera(250);
    const canje = await (await fetch(meta.token_endpoint, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", client_id: cli.client_id, code: regreso?.searchParams.get("code") ?? "", redirect_uri: REGRESO, code_verifier: verificador }) })).json();
    ok("canje OAuth comercial: solo lo marcado", canje.scope === "orders.read", JSON.stringify(canje));
    const [{ id: pedidoReal }] = await sql`select o.id from customer_order o join api_key k on k.organization_id = o.organization_id where k.name = ${`comercial ${RUN}`} limit 1`;
    const leidos = await herramienta(canje.access_token, "list_orders");
    ok("el token OAuth lee el pedido de verdad", leidos.datos?.items?.some((o) => o.id === pedidoReal), JSON.stringify(leidos.crudo).slice(0, 300));
    const negado = await herramienta(canje.access_token, "list_products");
    ok("…y no el catálogo", negado.datos?.error?.code === "insufficient_scope" && !negado.datos?.items, JSON.stringify(negado.crudo).slice(0, 300));
    await oa.close();

    const alta = await duena("/api/quick-replies", { method: "POST", body: JSON.stringify({ atajo: `clic${RUN}`, texto: `Clic ${RUN}` }) });
    const idClic = alta.json?.respuesta?.id;
    const borrarClic = () => herramienta(claude.mcp, "delete_quick_reply", { quickReplyId: idClic });
    const url = (await borrarClic()).datos?.error?.approvalUrl ?? "";
    const cc = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pc = await cc.newPage();
    await pc.goto(url);
    await pc.waitForURL(/\/login\?next=/);
    await entrar(pc);
    await pc.getByTestId("confirmacion-mcp").waitFor({ timeout: 30000 });
    ok("tras el login vuelve a la confirmación", pc.url() === url, pc.url());
    const aprobarCon = async () => {
      await pc.waitForLoadState("networkidle"); // tras recargar, esperar a que sea interactiva
      await pc.getByRole("button", { name: "Aprobar" }).click();
      await pc.getByRole("dialog").getByRole("button", { name: "Aprobar" }).click();
    };
    for (const [ancho, alto] of [[375, 812], [800, 900], [1440, 900]]) {
      for (const tema of ["light", "dark"]) {
        await pc.setViewportSize({ width: ancho, height: alto });
        // El tema es de la app (cookie), no del navegador: se cambia con su botón.
        const oscuro = await pc.evaluate(() => getComputedStyle(document.documentElement).colorScheme.includes("dark"));
        if (oscuro !== (tema === "dark")) await pc.getByRole("button", { name: /^Tema:/ }).click();
        await pc.mouse.move(0, 0);
        await pc.waitForTimeout(600); // que terminen las transiciones de color
        await pc.screenshot({ path: `.tmp/e2e-137-confirmar-${ancho}-${tema}.png`, fullPage: true });
        const contraste = await pc.getByRole("button", { name: "Rechazar" }).evaluate((boton) => {
          // El lienzo resuelve cualquier formato de color del navegador a RGBA.
          const ctx2d = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
          const rgba = (c) => {
            ctx2d.clearRect(0, 0, 1, 1);
            ctx2d.fillStyle = c;
            ctx2d.fillRect(0, 0, 1, 1);
            return [...ctx2d.getImageData(0, 0, 1, 1).data];
          };
          let nodo = boton;
          while (nodo.parentElement && rgba(getComputedStyle(nodo).backgroundColor)[3] < 250) nodo = nodo.parentElement;
          const luz = ([r, g, b]) =>
            [r, g, b].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
              .reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
          const a = luz(rgba(getComputedStyle(boton).color));
          const b = luz(rgba(getComputedStyle(nodo).backgroundColor));
          return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
        });
        ok(`${ancho} ${tema}: «Rechazar» se lee (contraste ${contraste}:1)`, contraste >= 4.5, contraste);
        ok(`${ancho} ${tema}: sin desplazamiento horizontal`, await pc.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      }
    }
    await pc.setViewportSize({ width: 375, height: 812 });
    await pc.getByRole("button", { name: "Aprobar" }).click();
    await pc.screenshot({ path: ".tmp/e2e-137-confirmar-dialogo-375.png" });
    const velo = await pc.getByRole("dialog").evaluate((d) => d.parentElement.getBoundingClientRect().top);
    ok("el velo del diálogo cubre toda la pantalla", velo === 0, velo);
    await pc.getByRole("button", { name: "Volver" }).click();
    ok("«Volver» no aprueba", (await borrarClic()).datos?.error?.code === "confirmation_required");
    await duena(`/api/quick-replies/${idClic}`, { method: "PATCH", body: JSON.stringify({ atajo: `clic${RUN}`, texto: `Cambiado ${RUN}` }) });
    await aprobarCon();
    await pc.getByText("ya no es lo que viste").waitFor({ timeout: 15000 });
    ok("si cambió, avisa y enseña lo nuevo", (await pc.getByTestId("confirmacion-mcp").innerText()).includes(`Cambiado ${RUN}`));
    await aprobarCon();
    await pc.getByText("Acción aprobada").waitFor({ timeout: 15000 });
    const quedan = async () => (await sql`select count(*)::int as n from quick_reply where id = ${idClic ?? ""}`)[0].n;
    ok("aprobar no ejecuta por sí solo", (await quedan()) === 1);
    const ejecutada = await borrarClic();
    ok("aprobada con clic, la repetición borra la respuesta", !ejecutada.isError && !ejecutada.error && (await quedan()) === 0, JSON.stringify(ejecutada.crudo).slice(0, 300));
    await cc.close();

    const pm = await browser.newContext();
    await pm.request.post(`${BASE}/api/auth/sign-in/email`, { data: { email: mEmail, password: "password-miembro-api" }, headers: { origin: BASE } });
    const pageM = await pm.newPage();
    const resp = await pageM.goto(`${BASE}/settings/api`);
    ok("un miembro del equipo no ve Ajustes → API y MCP (404)", resp?.status() === 404, resp?.status());
  } finally {
    await browser.close();
  }

  // Limpieza: el contacto que creó la API.
  if (contactoApi?.id) await sql`delete from contact where id = ${contactoApi.id}`.catch(() => {});
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
