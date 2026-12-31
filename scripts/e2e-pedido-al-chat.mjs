/**
 * Self-test E2E — 135: del pedido al momento del chat, e íconos de sus eventos.
 * Guion: tests/e2e/us-pedido-al-chat.md.
 *
 * Requiere la app viva con WA_MOCK_ENABLED=true, META_GRAPH_BASE_URL → wa-mock
 * y PEDIDOS=on. `E2E_EMAIL` / `E2E_PASSWORD` para una cuenta propietaria.
 *
 * Uso: node --env-file=<env> scripts/e2e-pedido-al-chat.mjs
 * Sale con 1 si algún check falla. Capturas: E2E_CAPTURAS_PEDIDO_CHAT o .tmp/.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const EMAIL = process.env.E2E_EMAIL ?? "e2e-chat@ferrychat.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "password-e2e-chat";
const S = Date.now().toString(36);
const PN = `PN-CH-${S}`;
const NOMBRE = `Rosa Chat ${S}`;
const capturas = process.env.E2E_CAPTURAS_PEDIDO_CHAT || ".tmp";

let failures = 0;
let checks = 0;
function ok(name, cond, extra = "") {
  checks++;
  if (cond) console.log(`  OK  ${name}`);
  else {
    failures++;
    console.log(`  FALLA  ${name}${extra ? ` — ${extra}` : ""}`);
  }
}
async function hasta(fn, ms = 30000) {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > fin) return v;
    await new Promise((r) => setTimeout(r, 250));
  }
}

mkdirSync(capturas, { recursive: true });
const browser = await lanzarNavegador();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
// En `next dev` la primera visita compila la página: el margen es amplio.
ctx.setDefaultTimeout(90000);
const api = async (ruta, method = "GET", data) => {
  const r = await ctx.request.fetch(`${BASE}${ruta}`, { method, data, headers: { origin: BASE } });
  return { status: r.status(), json: await r.json().catch(() => null) };
};

let termino = false;
try {
  console.log("== Preparación ==");
  let r = await api("/api/auth/sign-up/email", "POST", { email: EMAIL, password: PASSWORD, name: "Dueña" });
  if (r.status >= 400) r = await api("/api/auth/sign-in/email", "POST", { email: EMAIL, password: PASSWORD });
  ok("login", r.status === 200);
  await api("/api/settings/whatsapp", "PUT", { wabaId: "WABA-CH", phoneNumberId: PN, token: "tok-chat" });
  const alta = await api("/api/inventory", "POST", {
    sku: `CH-${S}`, name: `Cemento ${S}`, unit: "bulto", priceMinor: 1000, taxRateBps: null, stock: 20, minimumStock: 1,
  });
  const itemId = (alta.json?.item ?? alta.json)?.id;
  ok("artículo de prueba", Boolean(itemId), JSON.stringify(alta.json).slice(0, 200));

  const from = `52155542${Math.floor(1000 + Math.random() * 8999)}`;
  const entrante = (text) => api("/api/dev/wa-mock/inbound", "POST", { phoneNumberId: PN, from, name: NOMBRE, text });
  for (let i = 1; i <= 5; i++) await entrante(`antes ${i}`);
  const conv = await hasta(async () => (await api("/api/conversations")).json?.conversations?.find((c) => c.contact.name === NOMBRE));
  if (!conv) throw new Error("No apareció la conversación.");
  await entrante("quiero dos bultos");
  await hasta(async () => (await api(`/api/conversations/${conv.id}/messages`)).json?.messages?.length >= 6);
  const crear = (conversationId) => api("/api/orders", "POST", {
    contactId: conv.contact.id, ...(conversationId ? { conversationId } : {}), lines: [{ inventoryItemId: itemId, quantity: 2 }],
  });
  const orderId = (await crear(conv.id)).json?.order?.id;
  const sinChat = (await crear(null)).json?.order?.id;
  ok("pedidos con y sin conversación", Boolean(orderId && sinChat));
  for (let i = 1; i <= 55; i++) await entrante(i === 55 ? "lo último" : `después ${i}`);
  const llegados = await hasta(async () =>
    (await api(`/api/conversations/${conv.id}/messages?limit=50`)).json?.messages?.some((m) => m.text === "lo último"), 240000);
  if (!llegados) throw new Error("El wa-mock no terminó de entregar los entrantes.");

  const chat = (await api(`/api/orders/${orderId}/chat`)).json;
  for (const [tipo, credencial] of [["llave API", "vk_prueba"], ["OAuth", "vat_prueba"]]) {
    const anon = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const r = await anon.request.get(`${BASE}/api/orders/${orderId}/chat`, {
      headers: { Authorization: `Bearer ${credencial}` },
    });
    ok(`${tipo} sin sesión de la aplicación → 401`, r.status() === 401);
    await anon.close();
  }
  // El wa-mock entrega en segundo plano: se espera a que el ancla salga de la última página.
  ok("el ancla queda fuera de los últimos 50", Boolean(chat?.messageId) && await hasta(async () =>
    !(await api(`/api/conversations/${conv.id}/messages?limit=50`)).json.messages.some((m) => m.id === chat.messageId)));
  ok("pedido sin conversación → 404", (await api(`/api/orders/${sinChat}/chat`)).status === 404);

  const folio = (id) => `PED-${id.slice(id.indexOf("_") + 1).toUpperCase()}`;
  const errores = [];
  const nueva = async (contexto = ctx) => {
    const p = await contexto.newPage();
    p.on("pageerror", (e) => errores.push(e.message));
    return p;
  };
  const ultimo = (p) => p.locator("[data-message-id]").filter({ hasText: "lo último" });
  const boton = (p) => p.getByRole("link", { name: "Ver en el chat" });
  const ancla = (p) => p.locator(`[data-message-id="${chat.messageId}"]`);
  const enElMomento = async (p, caso) => {
    await p.locator(`[data-message-id="${chat.messageId}"].ring-brand`).waitFor();
    ok(`${caso}: resalta el mensaje del momento y lo deja a la vista`, await hasta(async () => {
      const e = await ancla(p).boundingBox();
      const alto = p.viewportSize().height;
      return e && e.y > 0 && e.y + e.height < alto;
    }, 5000));
    ok(`${caso}: es el último antes de crear el pedido`, (await ancla(p).innerText()).includes("quiero dos bultos"));
    ok(`${caso}: la dirección queda limpia`, await hasta(async () => !p.url().includes("creacion="), 5000), p.url());
  };

  console.log("\n== Desde Pedidos y con el enlace ==");
  const page = await nueva();
  await page.goto(`${BASE}/orders#pedido=${orderId}`);
  await boton(page).waitFor();
  const href = await boton(page).getAttribute("href");
  await page.screenshot({ path: join(capturas, "1440-claro-detalle.png") });
  await boton(page).click();
  await enElMomento(page, "desde Pedidos");
  await page.screenshot({ path: join(capturas, "1440-claro-chat.png") });
  ok("es un hilo largo: ofrece cargar lo posterior", await ultimo(page).count() === 0);
  const directo = await nueva();
  await directo.goto(`${BASE}${href}`);
  await enElMomento(directo, "enlace compartido");
  const manipulado = new URL(href, BASE);
  manipulado.searchParams.set("conversation", "cv_no_es_el_del_pedido");
  await directo.goto(manipulado.href);
  await enElMomento(directo, "enlace manipulado");
  ok("la dirección termina en el chat que resolvió el servidor", new URL(directo.url()).searchParams.get("conversation") === conv.id);
  await directo.close();

  console.log("\n== Dentro de la Bandeja ==");
  await page.goto(`${BASE}/inbox?conversation=${conv.id}`);
  await ultimo(page).waitFor();
  const abrirEnPanel = async (p) => {
    await p.getByRole("tab", { name: /^Pedidos/ }).click();
    await p.getByText(folio(orderId)).filter({ visible: true }).first().click();
    await boton(p).waitFor();
  };
  await abrirEnPanel(page);
  await page.evaluate(() => { window.__sinRecargar = true; });
  await boton(page).click();
  await enElMomento(page, "en la Bandeja");
  ok("salta sin recargar la página", await page.evaluate(() => window.__sinRecargar === true));

  console.log("\n== Desde Contactos ==");
  await page.goto(`${BASE}/contacts?q=${encodeURIComponent(NOMBRE)}`);
  await page.getByText(NOMBRE).first().click();
  await abrirEnPanel(page);
  await boton(page).click();
  await enElMomento(page, "desde Contactos");

  console.log("\n== Sin conversación y enlace viejo ==");
  await page.goto(`${BASE}/orders#pedido=${sinChat}`);
  await page.getByRole("button", { name: `Copiar folio ${folio(sinChat)}` }).waitFor();
  ok("sin conversación no hay botón", await boton(page).count() === 0);
  const lecturas = [];
  page.on("request", (r) => {
    if (r.method() === "PATCH" && new URL(r.url()).pathname.startsWith("/api/conversations/") &&
        r.postDataJSON()?.markRead === true) lecturas.push(r.url());
  });
  await page.goto(`${BASE}/inbox?conversation=${conv.id}&creacion=ord_noexiste`);
  await page.getByRole("alert").filter({ hasText: "No se pudo ir al momento del pedido" }).waitFor();
  ok("un enlace a un pedido inexistente avisa y abre el chat", await hasta(async () => (await ultimo(page).count()) > 0));
  ok("el enlace viejo no marca leído el chat alternativo", lecturas.length === 0);

  console.log("\n== Un salto pendiente no pisa una elección nueva ==");
  const otroNombre = `Otro Chat ${S}`;
  await api("/api/dev/wa-mock/inbound", "POST", {
    phoneNumberId: PN, from: `52155543${Math.floor(1000 + Math.random() * 8999)}`, name: otroNombre, text: "un chat distinto",
  });
  const otraFila = page.getByText(otroNombre, { exact: true }).first();
  await otraFila.waitFor();
  await abrirEnPanel(page);
  let liberar, interceptada, atendida;
  const pausa = new Promise((r) => { liberar = r; });
  const recibida = new Promise((r) => { interceptada = r; });
  const respondida = new Promise((r) => { atendida = r; });
  await page.route(`**/api/orders/${orderId}/chat`, async (route) => {
    interceptada();
    await pausa;
    await route.fulfill({ json: chat });
    atendida();
  }, { times: 1 });
  try {
    await boton(page).click();
    await recibida;
    await otraFila.click();
    await page.locator("[data-message-id]").filter({ hasText: "un chat distinto" }).waitFor();
  } finally {
    liberar();
  }
  await respondida;
  await page.unrouteAll({ behavior: "wait" });
  ok("no reabre ni marca leído el chat del salto cancelado",
    await page.locator("[data-message-id]").filter({ hasText: "un chat distinto" }).count() === 1 &&
    !lecturas.some((url) => new URL(url).pathname === `/api/conversations/${conv.id}`));

  console.log("\n== Temas y teléfono ==");
  for (const [ancho, alto] of [[1440, 900], [375, 844]]) {
    for (const [tema, cookie] of [["claro", "light"], ["oscuro", "dark"]]) {
      const c = await browser.newContext({
        viewport: { width: ancho, height: alto }, isMobile: ancho === 375, hasTouch: ancho === 375, storageState: await ctx.storageState(),
      });
      c.setDefaultTimeout(90000);
      await c.addCookies([{ name: "ferrychat-theme", value: cookie, url: BASE }]);
      const p = await nueva(c);
      await p.goto(`${BASE}/inbox?conversation=${conv.id}`);
      await ultimo(p).waitFor();
      if (ancho === 375) await p.getByRole("button", { name: "Mostrar detalles" }).click();
      await abrirEnPanel(p);
      await p.screenshot({ path: join(capturas, `${ancho}-${tema}-detalle.png`) });
      await boton(p).click();
      await enElMomento(p, `${ancho} px ${tema}`);
      if (ancho === 375) ok(`375 px ${tema}: el panel se cierra`, await hasta(async () => (await p.getByRole("button", { name: "Mostrar detalles" }).count()) === 1, 5000));
      ok(`${ancho} px ${tema}: sin desplazamiento horizontal`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
      await p.screenshot({ path: join(capturas, `${ancho}-${tema}-chat.png`) });
      await c.close();
    }
  }

  console.log("\n== Íconos de los eventos ==");
  r = await api(`/api/orders/${orderId}/confirm`, "POST");
  ok("confirmar el pedido", r.status === 200, JSON.stringify(r.json).slice(0, 200));
  const metodo = (await api(`/api/orders/${orderId}`)).json.paymentMethods.find((m) => m.active)?.key;
  const abono = await api(`/api/orders/${orderId}/payments`, "POST", { amountMinor: 500, method: metodo });
  const abonoId = abono.json?.payment?.id;
  ok("registrar un abono", Boolean(abonoId), JSON.stringify(abono.json).slice(0, 200));
  r = await api(`/api/orders/${orderId}/payments/${abonoId}/void`, "POST", { reason: "prueba" });
  ok("anularlo", r.status === 200, JSON.stringify(r.json).slice(0, 200));
  await page.goto(`${BASE}/inbox?conversation=${conv.id}`);
  const evento = (texto) => page.locator("[data-evento-id]").filter({ hasText: texto }).locator("svg").first();
  await page.getByText("Abono anulado en el pedido").first().waitFor();
  for (const [texto, icono] of [["confirmado", "clipboard-list"], ["Abono registrado", "wallet"], ["Abono anulado", "undo2"]]) {
    const clase = await evento(texto).getAttribute("class");
    ok(`«${texto}» lleva ${icono}, oculto a lectores`, clase.includes(`lucide-${icono}`) && (await evento(texto).getAttribute("aria-hidden")) === "true", clase);
  }
  await page.screenshot({ path: join(capturas, "1440-claro-iconos.png") });

  console.log("\n== Conversación borrada ==");
  r = await api(`/api/conversations/${conv.id}`, "DELETE");
  ok("borrar la conversación", r.status < 300, String(r.status));
  await page.goto(`${BASE}/orders#pedido=${orderId}`);
  await page.getByRole("button", { name: `Copiar folio ${folio(orderId)}` }).waitFor();
  ok("sin conversación ya no hay botón", await boton(page).count() === 0);
  await page.goto(`${BASE}${href}`);
  await page.getByRole("alert").filter({ hasText: "No se pudo ir al momento del pedido" }).waitFor();
  ok("el enlace viejo avisa", true);

  ok("sin errores de JavaScript", errores.length === 0, errores.join(" | "));
  termino = true;
} finally {
  await cerrarNavegador(browser, { fallo: !termino || failures > 0, nombre: "pedido-al-chat" });
}

console.log(`\n${checks - failures}/${checks} checks en verde`);
process.exit(failures > 0 ? 1 : 0);
