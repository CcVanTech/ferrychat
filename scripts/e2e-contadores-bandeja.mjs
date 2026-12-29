/**
 * Self-test E2E — 113: los contadores de la Bandeja salen del resumen.
 *
 * Cubre que el menú cuente sin pedir la lista completa:
 *  1. Fuera de la Bandeja: insignia y título con los no leídos; el menú pide
 *     `/api/conversations/resumen` y nunca `/api/conversations` completa.
 *  2. Un entrante sube el contador sin recargar; dentro de la Bandeja la
 *     insignia, las pestañas y los canales dicen lo mismo; marcar leído lo baja.
 *  3. «Esperando» aparece cuando un cliente espera a una persona y se va
 *     cuando la IA vuelve a atenderlo.
 *  4. Ctrl+K fuera de la Bandeja busca en el servidor con `limit` + `q` y
 *     encuentra un chat antiguo.
 *  5. Ráfagas de diez entrantes dentro y de cinco fuera: insignia y título al
 *     día, peticiones de lista acotadas (dentro) y del resumen acotadas (fuera).
 *  6. Un perfil sin acceso a la Bandeja (Bodega) no pide el resumen.
 *
 * Uso: node --env-file=.env.e2e scripts/e2e-contadores-bandeja.mjs
 */
import postgres from "postgres";
import { chromium } from "playwright";
import { primeraEntrada, temporalDe } from "./aux-primera-entrada.mjs";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const S = Date.now().toString(36);
const PN = `PN-CONT-${S}`;
const password = process.env.E2E_PASSWORD ?? "password-e2e-123";
const email = process.env.E2E_EMAIL ?? `e2e-contadores-${S}@ferrychat.test`;
const sql = postgres(process.env.DATABASE_URL, { max: 2, onnotice: () => {} });

let failures = 0;
function ok(name, cond, extra = "") {
  if (cond) console.log(`  OK  ${name}${extra ? ` — ${extra}` : ""}`);
  else {
    failures++;
    console.log(`  FALLA  ${name}${extra ? ` — ${extra}` : ""}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function hasta(fn, ms = 15000, paso = 200) {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > fin) return null;
    await sleep(paso);
  }
}

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
const errores = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const req = ctx.request;
  let r = await req.post(`${BASE}/api/auth/sign-up/email`, {
    headers: { origin: BASE },
    data: { email, password, name: "Dueña Contadores" },
  });
  if (!r.ok()) {
    r = await req.post(`${BASE}/api/auth/sign-in/email`, {
      headers: { origin: BASE },
      data: { email, password },
    });
  }
  ok("login del dueño", r.ok(), String(r.status()));
  const wa = await req.put(`${BASE}/api/settings/whatsapp`, {
    headers: { origin: BASE },
    data: { wabaId: "WABA-CONT", phoneNumberId: PN, token: "tok-cont" },
  });
  ok("número de pruebas guardado", wa.ok(), String(wa.status()));

  const nombres = [`Zorro Antiguo ${S}`];
  for (let i = 2; i <= 12; i++) nombres.push(`Cliente ${i} ${S}`);
  const telefonos = nuevosTelefonos(nombres.length);
  for (let i = 0; i < nombres.length; i++) {
    await req.post(`${BASE}/api/dev/wa-mock/inbound`, {
      headers: { origin: BASE },
      data: { phoneNumberId: PN, from: telefonos[i], name: nombres[i], text: `hola ${i} ${S}` },
    });
    await sleep(80);
  }
  const lista = async () => (await (await req.get(`${BASE}/api/conversations`)).json()).conversations ?? [];
  const todas = await hasta(async () => {
    const l = await lista();
    return nombres.every((n) => l.some((c) => c.contact.name === n)) ? l : null;
  }, 30000);
  ok("las doce conversaciones existen sin leer", Boolean(todas) && todas.filter((c) => c.unreadCount > 0).length === 12, String(todas?.filter((c) => c.unreadCount > 0).length));

  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => errores.push(e.message));
  const pedidas = [];
  page.on("request", (q) => {
    const u = new URL(q.url());
    if (u.pathname.startsWith("/api/conversations")) pedidas.push({ path: u.pathname, search: u.search });
  });
  const insignia = async () => {
    const loc = page.locator('[data-nav-escritorio="lateral"] a[aria-label="Bandeja"] span');
    return (await loc.count()) ? (await loc.last().textContent())?.trim() ?? null : null;
  };

  // 1 · Fuera de la Bandeja.
  await page.goto(`${BASE}/pipeline`, { waitUntil: "load" });
  ok("la insignia cuenta los 12 no leídos", await hasta(async () => (await insignia()) === "12"), String(await insignia()));
  ok("el título cuenta los 12 chats sin leer", await hasta(async () => (await page.title()).startsWith("(12) "), 5000), await page.title());
  await sleep(1200);
  const completas = pedidas.filter((p) => p.path === "/api/conversations" && !p.search.includes("limit="));
  ok("el menú no pide /api/conversations completa", completas.length === 0, JSON.stringify(completas));
  ok("el menú pide /api/conversations/resumen", pedidas.some((p) => p.path === "/api/conversations/resumen"));

  // 2 · Un entrante sube sin recargar, dentro también cuadra, y marcar leído baja.
  const nuevoTel = telefonos[0].slice(0, -2) + "99";
  await req.post(`${BASE}/api/dev/wa-mock/inbound`, {
    headers: { origin: BASE },
    data: { phoneNumberId: PN, from: nuevoTel, name: `Entrante Nuevo ${S}`, text: `nuevo ${S}` },
  });
  ok("un entrante sube la insignia sin recargar", await hasta(async () => (await insignia()) === "13"), String(await insignia()));
  ok("y el título sube a 13", await hasta(async () => (await page.title()).startsWith("(13) "), 5000), await page.title());

  await page.goto(`${BASE}/inbox`, { waitUntil: "load" });
  await page.getByText(nombres[0]).first().waitFor({ timeout: 20000 });
  ok("dentro de la Bandeja la insignia sigue en 13", await hasta(async () => (await insignia()) === "13"), String(await insignia()));
  ok("la pestaña Todas cuenta 13", await hasta(async () => (await page.locator('[data-pestana-count="all"]').innerText()).trim() === "13"), await page.locator('[data-pestana-count="all"]').innerText().catch(() => "?"));
  ok("la pestaña No leídas cuenta 13", await hasta(async () => (await page.locator('[data-pestana-count="unread"]').innerText()).trim() === "13"), await page.locator('[data-pestana-count="unread"]').innerText().catch(() => "?"));
  ok("la pestaña Esperando cuenta 0", (await page.locator('[data-pestana-count="esperando"]').innerText()).trim() === "0");
  await page.locator("[data-lista-chats] li button").first().click();
  ok("marcar leído baja la insignia a 12", await hasta(async () => (await insignia()) === "12"), String(await insignia()));
  ok("y el título baja a 12", await hasta(async () => (await page.title()).startsWith("(12) "), 5000), await page.title());

  // 3 · «Esperando» aparece y se va.
  const zorro = todas.find((c) => c.contact.name === nombres[0]);
  await sql`update conversation set ai_enabled = false, handoff_at = now(), last_team_out_at = null where id = ${zorro.id}`;
  await req.post(`${BASE}/api/dev/wa-mock/inbound`, {
    headers: { origin: BASE },
    data: { phoneNumberId: PN, from: telefonos[0], name: nombres[0], text: `sigo esperando ${S}` },
  });
  const cintillo = page.locator("[data-esperando-cintillo]");
  ok("«Esperando» aparece en el cintillo", Boolean(await hasta(async () => (await cintillo.count()) === 1, 10000)));
  ok("y la pestaña Esperando lo cuenta", await hasta(async () => Number((await page.locator('[data-pestana-count="esperando"]').innerText()).trim()) >= 1, 10000));
  await sql`update conversation set ai_enabled = true, handoff_at = null where id = ${zorro.id}`;
  await req.post(`${BASE}/api/dev/wa-mock/inbound`, {
    headers: { origin: BASE },
    data: { phoneNumberId: PN, from: telefonos[0], name: nombres[0], text: `ya contesta la ia ${S}` },
  });
  ok("«Esperando» se va cuando la IA vuelve", Boolean(await hasta(async () => (await cintillo.count()) === 0, 10000)));
  ok("y la pestaña vuelve a 0", Boolean(await hasta(async () => (await page.locator('[data-pestana-count="esperando"]').innerText()).trim() === "0", 10000)));

  // 4 · Ctrl+K fuera de la Bandeja: página del servidor y chat antiguo.
  await page.goto(`${BASE}/pipeline`, { waitUntil: "load" });
  await sleep(500);
  pedidas.length = 0;
  await page.keyboard.press("Control+K");
  const barra = page.getByRole("dialog", { name: "Barra de comandos" });
  await barra.waitFor();
  await page.keyboard.type(`zorro antiguo ${S}`);
  ok(
    "Ctrl+K encuentra un chat antiguo",
    Boolean(await hasta(async () => (await barra.getByRole("option").filter({ hasText: nombres[0] }).count()) === 1, 8000))
  );
  const deBarra = pedidas.filter((p) => p.path === "/api/conversations" && p.search.includes("limit=8") && p.search.includes("q="));
  ok("Ctrl+K pidió la página acotada (limit=8 y q)", deBarra.length >= 1, JSON.stringify(pedidas));
  ok("Ctrl+K no pidió la lista completa", pedidas.every((p) => p.path !== "/api/conversations" || p.search.includes("limit=")), JSON.stringify(pedidas));
  await page.keyboard.press("Escape");

  // 4b · Ráfagas: insignia y título al día dentro y fuera de la Bandeja, con
  // peticiones acotadas (064/113). Antes lo cubría `lista-compartida`.
  console.log("\n== Ráfagas e insignia con y sin la Bandeja ==");
  const telefonoRafaga = (i) => `52157${String(Date.now()).slice(-5)}${String(i).padStart(2, "0")}`;
  const resumenApi = async () => (await (await req.get(`${BASE}/api/conversations/resumen`)).json()) ?? {};
  const genteFuera = Array.from({ length: 5 }, (_, i) => ({ name: `Rafaga fuera ${i} ${S}`, from: telefonoRafaga(i) }));
  pedidas.length = 0;
  const antesFuera = await resumenApi();
  const insigniaFuera = Number(antesFuera.noLeidos ?? 0);
  const tituloFuera = Number(antesFuera.chatsSinLeer ?? 0);
  await Promise.all(
    genteFuera.map((g) =>
      req.post(`${BASE}/api/dev/wa-mock/inbound`, {
        headers: { origin: BASE },
        data: { phoneNumberId: PN, from: g.from, name: g.name, text: `hola fuera ${S}` },
      })
    )
  );
  ok("fuera de la Bandeja, cinco entrantes suben la insignia 5", await hasta(async () => (await insignia()) === String(insigniaFuera + 5)), String(await insignia()));
  ok("y el título sube 5", await hasta(async () => (await page.title()).startsWith(`(${tituloFuera + 5}) `), 5000), await page.title());
  await sleep(2500);
  const resumenesFuera = pedidas.filter((p) => p.path === "/api/conversations/resumen").length;
  const listasFuera = pedidas.filter((p) => p.path === "/api/conversations" && p.search.includes("limit=")).length;
  ok("la ráfaga fuera pide el resumen a lo más 4 veces y ninguna lista", resumenesFuera >= 1 && resumenesFuera <= 4 && listasFuera === 0, JSON.stringify({ resumenesFuera, listasFuera }));

  await page.goto(`${BASE}/inbox`, { waitUntil: "load" });
  await page.getByText(nombres[0]).first().waitFor({ timeout: 20000 });
  const genteDentro = Array.from({ length: 10 }, (_, i) => ({ name: `Rafaga dentro ${i} ${S}`, from: telefonoRafaga(10 + i) }));
  pedidas.length = 0;
  const antesDentro = await resumenApi();
  const insigniaDentro = Number(antesDentro.noLeidos ?? 0);
  const tituloDentro = Number(antesDentro.chatsSinLeer ?? 0);
  await Promise.all(
    genteDentro.map((g) =>
      req.post(`${BASE}/api/dev/wa-mock/inbound`, {
        headers: { origin: BASE },
        data: { phoneNumberId: PN, from: g.from, name: g.name, text: `hola dentro ${S}` },
      })
    )
  );
  ok("con la Bandeja abierta, diez entrantes suben la insignia 10", await hasta(async () => (await insignia()) === String(insigniaDentro + 10)), String(await insignia()));
  ok("y el título sube 10", await hasta(async () => (await page.title()).startsWith(`(${tituloDentro + 10}) `), 5000), await page.title());
  ok(
    "la lista enseña los diez chats nuevos",
    Boolean(await hasta(async () => {
      const texto = await page.locator("[data-lista-chats]").innerText().catch(() => "");
      return genteDentro.every((g) => texto.includes(g.name));
    }, 15000))
  );
  await sleep(2500);
  const listasDentro = pedidas.filter((p) => p.path === "/api/conversations" && p.search.includes("limit=")).length;
  ok("la ráfaga dentro pide la lista a lo más 6 veces (antes: ~40)", listasDentro >= 1 && listasDentro <= 6, String(listasDentro));

  pedidas.length = 0;
  await page.keyboard.press("Control+K");
  const barraDentro = page.getByRole("dialog", { name: "Barra de comandos" });
  await barraDentro.waitFor();
  await page.keyboard.type(genteDentro[0].name.toLowerCase());
  ok(
    "Ctrl+K dentro de la Bandeja encuentra un chat nuevo",
    Boolean(await hasta(async () => (await barraDentro.getByRole("option").filter({ hasText: genteDentro[0].name }).count()) === 1, 8000))
  );
  ok("y no pide la lista completa", pedidas.every((p) => p.path !== "/api/conversations" || p.search.includes("limit=")), JSON.stringify(pedidas));
  await page.keyboard.press("Escape");

  // 5 · Un perfil sin acceso a la Bandeja no pide el resumen.
  const orgRow = await sql`select m.organization_id, m.user_id from member m join "user" u on u.id = m.user_id where lower(u.email) = lower(${email}) limit 1`;
  if (orgRow[0]) {
    await sql`insert into authorization_audit (id, organization_id, actor_type, actor_id, action, result, target_type, target_id)
      values (${`aa_${S}`}, ${orgRow[0].organization_id}, 'sesion', ${orgRow[0].user_id}, 'autorizacion.politica_aplicada', 'permitido', 'organizacion', ${orgRow[0].organization_id})`;
  }
  const miembroEmail = `bodega-${S}@ferrychat.test`;
  const alta = await req.post(`${BASE}/api/settings/team`, {
    headers: { origin: BASE },
    data: { name: "Bodega Sin Bandeja", email: miembroEmail, password: temporalDe(password), perfil: { tipo: "sistema", clave: "bodega" } },
  });
  ok("miembro creado para el perfil sin Bandeja", alta.ok(), String(alta.status()));
  if (alta.ok()) {
    const equipo = await (await req.get(`${BASE}/api/settings/team`)).json();
    const miembro = equipo.members?.find((m) => String(m.email).toLowerCase() === miembroEmail);
    const asignar = miembro ? await req.put(`${BASE}/api/settings/team/permisos/miembros/${miembro.id}`, {
      headers: { origin: BASE },
      data: { destino: { tipo: "sistema", clave: "bodega" } },
    }) : null;
    ok("perfil Bodega asignado", Boolean(asignar?.ok()), String(asignar?.status()));
    const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const entrada = await primeraEntrada(async (ruta, data) =>
      (await ctx2.request.post(`${BASE}${ruta}`, { headers: { origin: BASE }, data })).status(), miembroEmail, password);
    ok("login del perfil sin Bandeja", entrada === 200, String(entrada));
    const page2 = await ctx2.newPage();
    page2.on("pageerror", (e) => errores.push(e.message));
    const dePerfil = [];
    page2.on("request", (q) => {
      const u = new URL(q.url());
      if (u.pathname.startsWith("/api/conversations")) dePerfil.push(u.pathname);
    });
    await page2.goto(`${BASE}/inventory`, { waitUntil: "load" });
    await sleep(2500);
    ok("el perfil sin Bandeja no pide el resumen ni la lista", dePerfil.length === 0, JSON.stringify(dePerfil));
    ok("ni ve la entrada Bandeja", (await page2.getByRole("link", { name: /Bandeja/ }).count()) === 0);
    await ctx2.close();
  }

  ok("sin errores de página", errores.length === 0, errores.join(" | ").slice(0, 300));
  await ctx.close();
} finally {
  await browser.close();
  await sql.end({ timeout: 2 }).catch(() => {});
}
console.log(`\n${failures ? `FALLÓ (${failures})` : "TODO OK"}`);
process.exit(failures ? 1 : 0);

function nuevosTelefonos(n) {
  const base = Date.now() % 1_000_000;
  return Array.from({ length: n }, (_, i) => `52155${String(base).padStart(6, "0")}${String(i).padStart(2, "0")}`);
}
