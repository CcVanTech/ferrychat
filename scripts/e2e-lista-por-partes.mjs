/**
 * Self-test E2E — 113 (fase B): la lista de chats por partes.
 * Guion: tests/e2e/us-lista-por-partes.md. Requiere una base propia (--aislado):
 * compara el ORDEN EXACTO de toda la lista.
 *
 * Uso: pnpm e2e lista-por-partes --aislado
 * `CAPTURAS_DIR` guarda las capturas a 1440 y 390.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import postgres from "postgres";

const BASE = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const EMAIL = process.env.E2E_EMAIL ?? "e2e@ferrychat.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "password-e2e-123";
const SALIDA = process.env.CAPTURAS_DIR ?? null;
const RUN = Date.now().toString(36);
const PN = `PN-LISTA-${RUN}`;
const TOTAL = 95;

const sql = postgres(process.env.DATABASE_URL, { max: 2, onnotice: () => {} });
let cookie = "";
let failures = 0;
let checks = 0;
function ok(nombre, cond, extra = "") {
  checks++;
  if (cond) console.log(`  OK  ${nombre}`);
  else {
    failures++;
    console.log(`  FAIL ${nombre}${extra ? ` — ${String(extra).slice(0, 500)}` : ""}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function hasta(fn, ms = 20000, paso = 200) {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > fin) return null;
    await sleep(paso);
  }
}
async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      origin: BASE,
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const set = res.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  const json = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, json };
}

const nombreDe = (i) => `Chat ${RUN} ${String(i).padStart(3, "0")}`;
const telefonoDe = (i) => `52155${String(Date.now()).slice(-5)}${String(i).padStart(3, "0")}`;
const telefonos = Array.from({ length: TOTAL }, (_, i) => telefonoDe(i));
/** Se buscan: los dos, fuera de la primera página. */
const ZAFIROS = [70, 85];
const SIN_LEER = [3, 45, 66, 88];
const FIJADOS = [50, 90];
const chats = [];

async function entrante(i, texto, nombre = nombreDe(i)) {
  const r = await api("/api/dev/wa-mock/inbound", {
    method: "POST",
    body: { phoneNumberId: PN, from: telefonos[i], name: nombre, text: texto },
  });
  if (!r.ok) throw new Error(`Entrante ${r.status}`);
}

async function preparar() {
  console.log("== Preparación: 95 chats ==");
  let r = await api("/api/auth/sign-in/email", { method: "POST", body: { email: EMAIL, password: PASSWORD } });
  if (!r.ok) {
    r = await api("/api/auth/sign-up/email", { method: "POST", body: { email: EMAIL, password: PASSWORD, name: "Dueña E2E" } });
  }
  ok("sesión", r.ok, r.status);
  r = await api("/api/settings/whatsapp", { method: "PUT", body: { wabaId: `WABA-${RUN}`, phoneNumberId: PN, token: "tok-lista" } });
  ok("WhatsApp al wa-mock", r.ok, r.status);
  const nombre = (i) => (ZAFIROS.includes(i) ? `Zafiro ${nombreDe(i)}` : nombreDe(i));
  for (let i = 0; i < TOTAL; i += 5) {
    await Promise.all(Array.from({ length: Math.min(5, TOTAL - i) }, (_, k) => entrante(i + k, `hola ${i + k}`, nombre(i + k))));
  }
  const filas = await hasta(async () => {
    const f = await sql`
      select cv.id, ct.id as contacto, ct.name from conversation cv join contact ct on ct.id = cv.contact_id
      where ct.name like ${`%Chat ${RUN} %`} and cv.last_message_at is not null`;
    return f.length === TOTAL ? f : null;
  }, 60000);
  if (!filas) throw new Error("No llegaron los 95 chats");
  await sleep(2500);
  const base = Date.now() - 60_000;
  for (const f of filas) {
    const i = Number(f.name.slice(-3));
    // Tríos con el MISMO instante (con microsegundos): desempata el id.
    const at = new Date(base - Math.floor(i / 3) * 60_000).toISOString().replace("Z", "456Z");
    await sql`update conversation set last_message_at = ${at}::timestamptz at time zone 'UTC',
      unread_count = ${SIN_LEER.includes(i) ? 2 : 0} where id = ${f.id}`;
    chats.push({ i, id: f.id, contacto: f.contacto, nombre: f.name, at });
  }
  chats.sort((a, b) => a.i - b.i);
  for (const i of FIJADOS) {
    r = await api(`/api/conversations/${chats[i].id}/pin`, { method: "POST" });
    ok(`fijado ${i}`, r.ok, r.status);
    await sleep(30);
  }
}

const porOrden = (a, b) => (a.at > b.at ? -1 : a.at < b.at ? 1 : a.id > b.id ? -1 : 1);
/** El orden que debe verse: fijados (el último primero) y el resto. */
function esperado(filtro = () => true, arriba = []) {
  const fijos = [...FIJADOS].reverse().map((i) => chats[i]).filter(filtro);
  const sube = arriba.map((i) => chats[i]).filter(filtro);
  const resto = chats.filter((c) => !FIJADOS.includes(c.i) && !arriba.includes(c.i)).filter(filtro).sort(porOrden);
  return [...fijos, ...sube, ...resto].map((c) => c.nombre);
}

const enPantalla = (page) =>
  page.$$eval("[data-lista-chats] li[data-chat]", (lis) =>
    lis.map((li) => li.querySelector("span.truncate.text-sm")?.textContent ?? "")
  );
const difiere = (a, b) => {
  const i = a.findIndex((x, k) => x !== b[k]);
  return `vistos ${a.length}, esperados ${b.length}, primera diferencia en ${i}: ${a[i]} / ${b[i]}`;
};
async function lista(page, quiero, nombre) {
  const v = await hasta(async () => {
    const vistos = await enPantalla(page);
    return JSON.stringify(vistos) === JSON.stringify(quiero) ? true : null;
  }, 15000);
  ok(nombre, Boolean(v), v ? "" : difiere(await enPantalla(page), quiero));
}
async function capturar(page, nombre) {
  if (!SALIDA) return;
  mkdirSync(SALIDA, { recursive: true });
  await page.screenshot({ path: join(SALIDA, nombre) });
}
async function contexto(browser, viewport, tema) {
  const ctx = await browser.newContext({ viewport });
  await ctx.addCookies(
    [...cookie.split("; "), `ferrychat-theme=${tema ?? "light"}`].map((par) => {
      const i = par.indexOf("=");
      return { name: par.slice(0, i), value: par.slice(i + 1), url: BASE };
    })
  );
  return ctx;
}
const abierto = (page, nombre) =>
  hasta(async () => (await page.locator("header p span.truncate").filter({ hasText: nombre }).count()) > 0, 20000);

async function principal(browser) {
  const ctx = await contexto(browser, { width: 1440, height: 900 });
  const page = await ctx.newPage();
  const pedidas = [];
  page.on("request", (q) => {
    const u = new URL(q.url());
    if (u.pathname === "/api/conversations") pedidas.push(u.search);
  });
  const todo = esperado();

  console.log("== Primera página y recorrido ==");
  // Falla una vez la segunda página: avisa y deja reintentar.
  let fallar = true;
  await page.route("**/api/conversations?*", async (route) => {
    if (fallar && route.request().url().includes("cursor=")) {
      return route.fulfill({ status: 500, body: "{}" });
    }
    await route.continue();
  });
  await page.goto(`${BASE}/inbox`, { waitUntil: "domcontentloaded" });
  await lista(page, todo.slice(0, 30), "abre con 30 en el orden exacto");
  ok("«Todas» y la cabecera salen del resumen (95)", await hasta(async () => (await page.locator('[data-pestana-count="all"]').innerText()) === "95"));
  await page.locator("[data-fin-lista]").scrollIntoViewIfNeeded();
  const reintento = page.locator("[data-fin-lista] button", { hasText: "Reintentar" });
  ok("si falla cargar más, ofrece reintentar", Boolean(await hasta(async () => (await reintento.count()) === 1)));
  ok("sin perder lo cargado", (await enPantalla(page)).length === 30);
  fallar = false;
  await reintento.click();
  const fin = await hasta(async () => {
    await page.locator("[data-fin-lista]").scrollIntoViewIfNeeded();
    return (await page.locator("[data-fin-lista]").innerText()).includes("No hay más chats");
  }, 30000);
  ok("llega al final y lo dice", Boolean(fin));
  await lista(page, todo, "los 95 en el orden exacto, sin huecos ni repetidos");
  ok("nunca pide la lista completa", pedidas.every((s) => s.includes("limit=")), pedidas.join(" "));

  console.log("== En vivo ==");
  await page.reload({ waitUntil: "domcontentloaded" });
  await lista(page, todo.slice(0, 30), "recarga: 30");
  await sleep(1500);
  const caja = page.locator("[data-lista-chats]").locator("xpath=ancestor::div[contains(@class,'overflow-y-auto')][1]");
  await caja.evaluate((el) => {
    el.scrollTop = 500;
    el.dispatchEvent(new Event("scroll", { bubbles: true }));
  });
  await sleep(300);
  const marca = todo[10];
  const altura = () => page.locator("[data-lista-chats] li", { hasText: marca }).evaluate((el) => el.getBoundingClientRect().top);
  const antes = await altura();
  pedidas.length = 0;
  await entrante(60, "mensaje en vivo");
  const vivo = esperado(undefined, [60]);
  await lista(page, vivo.slice(0, 31), "un chat no cargado sube tras los fijados y lo demás sigue");
  ok("el scroll no salta", Math.abs((await altura()) - antes) <= 2, `${antes} → ${await altura()}`);
  ok("un entrante, una petición de lista", pedidas.length <= 1, pedidas.length);
  await sleep(1000);
  pedidas.length = 0;
  await Promise.all([61, 62, 63, 64, 65].map((i) => entrante(i, "ráfaga")));
  // Que entren los 5 y terminen las recargas.
  await hasta(async () => (await enPantalla(page)).slice(2, 7).every((n) => /06[1-5]$/.test(n)), 30000);
  await sleep(2000);
  ok("los 5 de la ráfaga suben arriba", (await enPantalla(page)).slice(2, 7).every((n) => /06[1-5]$/.test(n)), (await enPantalla(page)).slice(0, 8).join(", "));
  // Las recargas seguidas se juntan (064): nunca una por mensaje ni dos a la vez.
  ok("una ráfaga de 5 pide menos de una vez por mensaje", pedidas.length >= 1 && pedidas.length < 5, pedidas.length);
  // Vuelven a su sitio para las comprobaciones de orden.
  for (const i of [60, 61, 62, 63, 64, 65]) {
    await sql`update conversation set last_message_at = ${chats[i].at}::timestamptz at time zone 'UTC', unread_count = 0 where id = ${chats[i].id}`;
  }

  console.log("== Filtros en el servidor ==");
  await page.reload({ waitUntil: "domcontentloaded" });
  await lista(page, todo.slice(0, 30), "recarga en orden");
  await page.locator('[role="tab"]', { hasText: "No leídas" }).click();
  await lista(page, esperado((c) => SIN_LEER.includes(c.i)), "«No leídas» encuentra los de fuera de la primera página");
  await page.locator('[role="tab"]', { hasText: "Todas" }).click();
  await lista(page, todo.slice(0, 30), "vuelve a «Todas»");
  await page.getByRole("textbox", { name: "Buscar conversación" }).fill("zafiro");
  await lista(page, esperado((c) => ZAFIROS.includes(c.i)), "la búsqueda encuentra chats no cargados");
  await capturar(page, "lista-1440-claro-busqueda.png");
  await page.getByRole("button", { name: "Limpiar búsqueda" }).click();
  await lista(page, todo.slice(0, 30), "al limpiar vuelve la lista");

  console.log("== Atajo al final ==");
  await page.locator("[data-lista-chats] li button[aria-current], [data-lista-chats] li > button").first().waitFor();
  await page.goto(`${BASE}/inbox?conversation=${chats.find((c) => c.nombre === todo[29]).id}`, { waitUntil: "domcontentloaded" });
  await abierto(page, todo[29]);
  await lista(page, todo.slice(0, 30), "30 cargados");
  await page.keyboard.press("Alt+j");
  ok("Alt+J al final carga más y pasa al siguiente", Boolean(await abierto(page, todo[30])));

  console.log("== Enlaces directos ==");
  const ultimo = chats.find((c) => c.nombre === todo[94]);
  await page.goto(`${BASE}/inbox?conversation=${ultimo.id}`, { waitUntil: "domcontentloaded" });
  ok("?conversation= de un chat no cargado abre con cabecera", Boolean(await abierto(page, ultimo.nombre)));
  ok("con su ventana", Boolean(await hasta(async () => (await page.locator("header", { hasText: "ventana abierta" }).count()) > 0)));
  ok("y su compositor", (await page.locator("textarea").count()) > 0);
  ok("sin estar en la lista", !(await enPantalla(page)).includes(ultimo.nombre));
  await capturar(page, "lista-1440-claro-enlace.png");
  const otro = chats.find((c) => c.nombre === todo[80]);
  await page.goto(`${BASE}/inbox?contact=${otro.contacto}`, { waitUntil: "domcontentloaded" });
  ok("?contact= de un chat no cargado lo abre", Boolean(await abierto(page, otro.nombre)));

  console.log("== Reenviar a un chat no cargado ==");
  const origen = chats.find((c) => c.nombre === todo[0]);
  await page.goto(`${BASE}/inbox?conversation=${origen.id}`, { waitUntil: "domcontentloaded" });
  await abierto(page, origen.nombre);
  const burbuja = page.locator("[data-message-id]").first();
  await burbuja.hover();
  await page.getByRole("button", { name: "Reenviar", exact: true }).first().click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByPlaceholder("Nombre o teléfono").fill(ultimo.nombre);
  const destino = dialogo.locator("label", { hasText: ultimo.nombre });
  await destino.click();
  await dialogo.getByRole("button", { name: `Reenviar a ${ultimo.nombre}` }).click();
  ok(
    "el reenvío llega al chat no cargado",
    Boolean(await hasta(async () => (await sql`select 1 from message where conversation_id = ${ultimo.id} and direction = 'out'`).length === 1))
  );
  await ctx.close();
}

async function capturas(browser) {
  console.log("== Capturas ==");
  for (const [ancho, alto] of [[1440, 900], [390, 844]]) {
    for (const tema of ["light", "dark"]) {
      const ctx = await contexto(browser, { width: ancho, height: alto }, tema);
      const page = await ctx.newPage();
      await page.goto(`${BASE}/inbox`, { waitUntil: "domcontentloaded" });
      await page.locator("[data-lista-chats] li").nth(29).waitFor({ timeout: 30000 });
      await sleep(600);
      ok(`${ancho} ${tema}: sin desplazamiento horizontal`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)));
      const n = tema === "light" ? "claro" : "oscuro";
      await capturar(page, `lista-${ancho}-${n}.png`);
      await page.locator("[data-fin-lista]").scrollIntoViewIfNeeded();
      await sleep(1500);
      await capturar(page, `lista-${ancho}-${n}-mas.png`);
      await ctx.close();
    }
  }
}

let browser;
try {
  await preparar();
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
  await principal(browser);
  await capturas(browser);
} catch (err) {
  failures++;
  console.error("Error conduciendo el guion:", err?.stack ?? err);
} finally {
  await browser?.close().catch(() => {});
  await sql.end();
}
console.log(`\n${checks - failures}/${checks} checks en verde`);
process.exit(failures > 0 ? 1 : 0);
