/**
 * Self-test E2E — 142: el proxy de IA del cerebro (contrato 3.0.0) no sigue
 * redirecciones, y nada de lo que el proveedor conteste en un error llega a
 * Ajustes ni a la base. Guion: tests/e2e/us-bot-api.md (51–56).
 *
 * El proveedor es un servidor local de este proceso, con HTTP real. Los
 * «secretos» son marcadores sintéticos. Solo corre con `--aislado`:
 *
 *   node --env-file=<env de .env.e2e.example> scripts/run-e2e.mjs bot-api --aislado
 */
import { createServer } from "node:http";
import postgres from "postgres";
import { PreflightFallido, preflightAislado } from "./lib/e2e-preflight.mjs";

const BASE = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const BOT_KEY = process.env.BOT_API_KEY ?? "";
const EMAIL = process.env.E2E_EMAIL ?? "e2e@ferrychat.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "password-e2e-123";
const MARCA_URL = "MARCA-URL-HEREDADA-142";
const LLAVE = "sk-e2e-MARCA-LLAVE-142-9876";

const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });

let failures = 0;
let checks = 0;
function ok(name, cond, extra = "") {
  checks++;
  if (cond) console.log(`  OK  ${name}`);
  else {
    failures++;
    console.log(`  FALLA  ${name}${extra ? ` — ${String(extra).slice(0, 300)}` : ""}`);
  }
}

/** El proveedor falso: apunta lo que le llega y repite la petición en sus errores. */
const proveedor = { recibidas: [], estado: 200, location: false };
const servidor = createServer((req, res) => {
  proveedor.recibidas.push({ url: req.url, authorization: req.headers.authorization });
  const cabeceras = { "content-type": "application/json", ...(proveedor.location ? { location: "/destino" } : {}) };
  res.writeHead(proveedor.estado, cabeceras);
  if (proveedor.estado === 304) return void res.end();
  res.end(JSON.stringify({ error: { message: `${req.url} ${req.headers.authorization}` } }));
});

let cookie = "";
async function api(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    redirect: "manual",
    ...opts,
    headers: { "content-type": "application/json", origin: BASE, ...(cookie ? { cookie } : {}), ...(opts.headers ?? {}) },
  });
  const set = res.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  const texto = await res.text();
  let json = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {}
  return { res, json, texto };
}

const pensar = (estado, location = false) => {
  Object.assign(proveedor, { estado, location, recibidas: [] });
  return api("/api/bot/llm/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${BOT_KEY}`, cookie: "" },
    body: JSON.stringify({ model: "m", messages: [{ role: "user", content: "hola" }] }),
  });
};
const credencial = async () => (await sql`select status, status_reason from ai_credentials`)[0];
const sinMarcas = (texto) => !texto.includes(MARCA_URL) && !texto.includes("MARCA-LLAVE");

async function guion(base) {
  let r = await api("/api/auth/sign-up/email", { method: "POST", body: JSON.stringify({ email: EMAIL, password: PASSWORD, name: "Dueña E2E" }) });
  if (!r.res.ok) r = await api("/api/auth/sign-in/email", { method: "POST", body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
  ok("login de la dueña", r.res.ok, r.res.status);
  await sql`
    insert into agent_module (organization_id, commercial_enabled, activated)
    select organization_id, true, true from member
    on conflict (organization_id) do update set commercial_enabled = true, activated = true`;
  const guardar = () => api("/api/settings/ai", { method: "PUT", body: JSON.stringify({ provider: "openai_compatible", model: "m", token: LLAVE, baseUrl: `${base}/api` }) });
  r = await guardar();
  ok("el proveedor falso queda guardado en Ajustes → IA", r.res.ok, r.res.status);

  console.log("\n== 51 · contrato ==");
  r = await api("/api/bot/openapi.json");
  ok("contrato 3.0.0 servido, con el 502 del proxy", r.json?.info?.version === "3.0.0" && Boolean(r.json?.paths?.["/api/bot/llm/{ruta}"]?.post?.responses?.["502"]), r.json?.info?.version);

  console.log("\n== 52 · redirecciones ==");
  for (const estado of [301, 302, 303, 307, 308]) {
    r = await pensar(estado, true);
    ok(`${estado}: 502 direccion_del_proveedor, con forma de error y sin Location`,
      r.res.status === 502 && r.json?.error?.code === "direccion_del_proveedor" && typeof r.json.error.message === "string" &&
      r.res.headers.get("location") === null, `${r.res.status} ${r.texto}`);
    ok(`${estado}: un solo envío, con la llave del negocio y nada a /destino`,
      proveedor.recibidas.length === 1 && proveedor.recibidas[0].authorization === `Bearer ${LLAVE}` && proveedor.recibidas[0].url === "/api/v1/chat/completions",
      proveedor.recibidas.map((p) => p.url).join(","));
  }
  ok("redirigir no pausa la llave", (await credencial())?.status === "active");

  console.log("\n== 53 · lo demás pasa tal cual ==");
  for (const [estado, location] of [[300, false], [300, true], [302, false], [304, true], [429, false]]) {
    r = await pensar(estado, location);
    const cuerpo = estado === 304 ? "" : JSON.stringify({ error: { message: `/api/v1/chat/completions Bearer ${LLAVE}` } });
    ok(`${estado} (Location: ${location}): mismo código y cuerpo`, r.res.status === estado && r.texto === cuerpo && proveedor.recibidas.length === 1, r.res.status);
  }

  console.log("\n== 54 · 401 pausa con motivo propio ==");
  r = await pensar(401);
  ok("el 401 pasa tal cual", r.res.status === 401 && r.json?.error?.message?.includes("/api/v1/"), r.res.status);
  let fila = await credencial();
  ok("la llave queda pausada y status_reason es propio", fila?.status === "paused_invalid_token" && fila.status_reason === "El proveedor rechazó la llave (401)", fila?.status);

  console.log("\n== 55 · dirección heredada con secretos ==");
  await guardar();
  await sql`update ai_credentials set base_url = ${`${base}/api?key=${MARCA_URL}`}`;
  r = await api("/api/settings/ai");
  ok("Ajustes enseña la dirección saneada", r.json?.credencial?.baseUrl === `${base}/api` && sinMarcas(r.texto), r.res.status);
  for (const estado of [400, 401, 402, 404, 429, 500]) {
    for (const [ruta, extra] of [["test", { model: "m" }], ["models", {}]]) {
      Object.assign(proveedor, { estado, location: false, recibidas: [] });
      r = await api(`/api/settings/ai/${ruta}`, { method: "POST", body: JSON.stringify({ provider: "openai_compatible", baseUrl: `${base}/api`, ...extra }) });
      const llego = proveedor.recibidas[0]?.url.includes(MARCA_URL) === true;
      // «models» con 404 no es un error: el proveedor no publica la lista.
      const fallo = ruta === "models" && estado === 404 ? r.json?.soportado === false : !r.res.ok;
      ok(`${ruta} ${estado}: falla sin texto del proveedor`, llego && fallo && sinMarcas(r.texto), `${r.res.status} marcador-enviado=${llego}`);
    }
  }
  for (const estado of [401, 402]) {
    await sql`update ai_credentials set status = 'active', status_reason = null`;
    await pensar(estado);
    fila = await credencial();
    r = await api("/api/settings/ai");
    ok(`${estado}: ni status_reason ni Ajustes traen marcadores`, fila?.status !== "active" && sinMarcas(fila?.status_reason ?? "") && sinMarcas(r.texto), fila?.status);
  }

  console.log("\n== 56 · motivo heredado ==");
  await sql`update ai_credentials set status = 'paused_invalid_token', status_reason = ${`proveedor respondió 401: ${MARCA_URL} ${LLAVE}`}`;
  r = await api("/api/settings/ai");
  ok("se enseña el motivo propio", r.json?.credencial?.motivo === "El proveedor rechazó la llave (401)" && sinMarcas(r.texto), r.res.status);
}

async function main() {
  // Antes de escribir nada: app local con mocks y la misma base aislada.
  try {
    await preflightAislado({ env: process.env, base: BASE, email: EMAIL, sql });
  } catch (err) {
    console.error(`Preflight: no se toca nada. ${err instanceof PreflightFallido ? err.message : "no se pudo verificar"}`);
    await sql.end({ timeout: 2 }).catch(() => {});
    process.exit(2);
  }
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  try {
    await guion(`http://127.0.0.1:${servidor.address().port}`);
  } finally {
    await api("/api/settings/ai", { method: "DELETE" }).catch(() => {});
    servidor.closeAllConnections();
    servidor.close();
    await sql.end();
  }
  console.log(`\n${checks - failures}/${checks} checks en verde`);
  process.exit(failures > 0 ? 1 : 0);
}

await main();
