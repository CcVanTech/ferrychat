/**
 * E2E — 134: saldo pendiente en la lista de chats, la conversación y el Pipeline.
 * Guion: tests/e2e/us-saldo-a-la-vista.md. Instancia de prueba con PEDIDOS y
 * WA_MOCK_ENABLED. Capturas opcionales en E2E_CAPTURAS_SALDOS.
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";
import { cerrarAvisoEsperando } from "./aux-pedidos-cajones.mjs";
import { estadoDesdeCookie, obtenerSesion } from "./aux-sesion.mjs";

const base = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const run = Date.now().toString(36).toUpperCase();
const pn = `PN-SAL-${run}`;
const deudora = "Rosa Elena Andrade";
const alDia = "Marco Vinicio Paz";
const capturas = process.env.E2E_CAPTURAS_SALDOS;
if (capturas) await mkdir(capturas, { recursive: true });
const browser = await lanzarNavegador();
let fallo = true;
const sesion = await obtenerSesion({
  base, email: process.env.E2E_EMAIL ?? "e2e-saldos@ferrychat.test",
  password: process.env.E2E_PASSWORD ?? "password-e2e-saldos", nombre: "Dueña QA Saldos",
});

try {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { origin: base },
    storageState: estadoDesdeCookie(base, sesion.cookie),
  });
  async function api(metodo, ruta, datos, esperado = 200) {
    const r = await ctx.request.fetch(`${base}${ruta}`, { method: metodo, data: datos });
    assert.equal(r.status(), esperado, `${metodo} ${ruta}: ${r.status()} ${r.ok() ? "" : await r.text()}`);
    return r.json();
  }
  await api("PUT", "/api/settings/whatsapp", { wabaId: `WABA-${run}`, phoneNumberId: pn, token: "tok-e2e-saldos" });
  const { item } = await api("POST", "/api/inventory", {
    sku: `SAL-${run}`, name: "Cemento 50 kg", unit: "saco", priceMinor: 7500, taxRateBps: null, stock: 50,
  }, 201);
  async function cliente(name, from, text) {
    await api("POST", "/api/dev/wa-mock/inbound", { phoneNumberId: pn, from, name, text });
    for (let i = 0; i < 60; i++) {
      const { conversations } = await api("GET", "/api/conversations");
      const chat = conversations.find((c) => c.contact.name === name);
      if (chat) return chat;
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error(`no apareció la conversación de ${name}`);
  }
  const chat = await cliente(deudora, "593990000101", "Buenos días, ¿me confirman mi pedido?");
  await cliente(alDia, "593990000102", "Gracias, todo llegó bien.");
  async function pedido() {
    const { order } = await api("POST", "/api/orders", {
      contactId: chat.contact.id, conversationId: chat.id, lines: [{ inventoryItemId: item.id, quantity: 1 }],
    }, 201);
    await api("POST", `/api/orders/${order.id}/confirm`);
    return order.id;
  }
  const primero = await pedido();
  const folio = (id) => `PED-${id.slice(id.indexOf("_") + 1).toUpperCase()}`;

  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  page.on("console", (m) => m.text().includes("same key") && errores.push(m.text()));
  // Las capturas esperan a que el hilo y el panel hayan cargado.
  const cargada = async (p) => {
    await p.locator("p, span").filter({ hasText: "¿me confirman mi pedido?" }).last().waitFor();
    await p.getByText(/^Cargando|^Consultando/).first().waitFor({ state: "detached" });
  };
  const fila = (p, nombre) => p.locator("[data-chat]").filter({ hasText: nombre });
  const chip = (p, nombre) => fila(p, nombre).locator("[data-deuda]");
  const franja = (p) => p.getByRole("region", { name: "Saldo pendiente", exact: true });
  const debe = (p, nombre, importe) => chip(p, nombre).filter({ hasText: importe }).waitFor();
  const enChat = `${base}/inbox?conversation=${chat.id}`;
  const releer = (p) => p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

  await page.goto(enChat);
  await debe(page, deudora, "75.00");
  assert.equal(await chip(page, alDia).count(), 0, "quien no debe no lleva etiqueta");
  await franja(page).getByText(folio(primero)).waitFor();
  await cerrarAvisoEsperando(page);
  console.log("✓ Lista y franja con un pedido");

  // La franja abre ese pedido en Cobro; abonar y anular actualiza todo sin recargar.
  await franja(page).getByRole("button", { name: "Registrar abono" }).click();
  const cobro = page.getByRole("tab", { name: "Cobro", exact: true });
  await cobro.waitFor();
  assert.equal(await cobro.getAttribute("aria-selected"), "true");
  const pie = page.getByRole("region", { name: "Total y acción del pedido" });
  await pie.getByRole("button", { name: "Registrar abono" }).click();
  const formulario = page.getByRole("dialog", { name: "Registrar abono", exact: true });
  await formulario.getByRole("textbox", { name: /Importe/ }).fill("25");
  await formulario.getByRole("button", { name: "Registrar abono" }).click();
  await formulario.waitFor({ state: "hidden" });
  await debe(page, deudora, "50.00");
  await franja(page).getByText("50.00").waitFor();
  await page.getByRole("button", { name: "Anular", exact: true }).first().click();
  const anular = page.getByRole("dialog", { name: "Anular abono", exact: true });
  await anular.getByRole("textbox", { name: "Motivo de anulación" }).fill("Registro duplicado");
  await anular.getByRole("button", { name: "Anular abono" }).click();
  await debe(page, deudora, "75.00");
  console.log("✓ Abonar y anular actualizan la lista y la franja");

  // Dos pedidos: se elige cuál.
  const segundo = await pedido();
  await releer(page);
  await debe(page, deudora, "150.00");
  await franja(page).getByText("2 pedidos").waitFor();
  await franja(page).getByRole("button", { name: "Registrar abono" }).click();
  const elegir = page.getByRole("list", { name: "Elegir pedido para abonar" });
  assert.equal(await elegir.getByRole("button").count(), 2);
  await elegir.getByRole("button", { name: new RegExp(folio(segundo)) }).click();
  await page.getByRole("button", { name: `Copiar folio ${folio(segundo)}` }).waitFor();
  console.log("✓ Varios pedidos: lista para elegir");

  if (capturas) {
    await franja(page).getByRole("button", { name: "Registrar abono" }).click();
    await cargada(page);
    await page.screenshot({ path: join(capturas, "1440-claro-conversacion.png") });
    await ctx.addCookies([{ name: "ferrychat-theme", value: "dark", url: base }]);
    await page.goto(enChat);
    await debe(page, deudora, "150.00");
    await franja(page).waitFor();
    await cargada(page);
    await page.screenshot({ path: join(capturas, "1440-oscuro-conversacion.png") });
    await ctx.addCookies([{ name: "ferrychat-theme", value: "light", url: base }]);
  }

  // Cancelado por fuera de esta pantalla: deja de contar.
  await api("PATCH", `/api/orders/${segundo}/status`, { status: "cancelado" });
  await page.goto(enChat);
  await debe(page, deudora, "75.00");
  console.log("✓ Un pedido cancelado deja de contar");

  // Pipeline.
  await page.goto(`${base}/pipeline`);
  const tarjeta = page.getByRole("button", { name: `Abrir el trato de ${deudora}` });
  await tarjeta.locator("[data-deuda]").filter({ hasText: "75.00" }).waitFor();
  assert.equal(await page.getByRole("button", { name: `Abrir el trato de ${alDia}` }).locator("[data-deuda]").count(), 0);
  if (capturas) await page.screenshot({ path: join(capturas, "1440-claro-pipeline.png") });
  console.log("✓ Pipeline");

  // Camino infeliz: sin lectura no hay importes viejos ni silencio.
  const ruta = "**/api/orders/pending-balances?porContacto=1";
  await page.route(ruta, (r) => r.fulfill({ status: 503, json: {} }));
  await releer(page);
  const aviso = page.getByText("No se pudieron consultar los saldos.");
  await aviso.waitFor();
  assert.equal(await page.locator("[data-deuda]").count(), 0, "el importe anterior no se da por cierto");
  await page.unroute(ruta);
  await page.getByRole("button", { name: "Reintentar" }).click();
  await tarjeta.locator("[data-deuda]").waitFor();
  await page.goto(enChat);
  await debe(page, deudora, "75.00");
  await page.route(ruta, (r) => r.fulfill({ status: 503, json: {} }));
  await releer(page);
  await aviso.waitFor();
  assert.equal(await page.locator("[data-deuda]").count(), 0);
  assert.equal(await franja(page).count(), 0);
  if (capturas) await cargada(page);
  if (capturas) await page.screenshot({ path: join(capturas, "1440-claro-error.png") });
  await page.unroute(ruta);
  console.log("✓ Fallo de lectura: aviso, sin importes, y reintento");

  // Teléfono.
  for (const tema of ["light", "dark"]) {
    const movil = await browser.newContext({
      viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true,
      storageState: estadoDesdeCookie(base, sesion.cookie),
    });
    await movil.addCookies([{ name: "ferrychat-theme", value: tema, url: base }]);
    const tel = await movil.newPage();
    tel.setDefaultTimeout(30_000);
    const nombreTema = tema === "light" ? "claro" : "oscuro";
    const sinDesborde = async () => assert.ok(await tel.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await tel.goto(`${base}/inbox`);
    await debe(tel, deudora, "75.00");
    await sinDesborde();
    if (capturas) await tel.screenshot({ path: join(capturas, `375-${nombreTema}-lista.png`) });
    await tel.goto(enChat);
    await franja(tel).waitFor();
    await sinDesborde();
    await cargada(tel);
    const caja = await franja(tel).boundingBox();
    assert.ok(caja.height <= 64, `la franja mide ${caja.height} px`);
    assert.ok((await franja(tel).getByRole("button").boundingBox()).height >= 44);
    if (capturas) await tel.screenshot({ path: join(capturas, `375-${nombreTema}-conversacion.png`) });
    await cerrarAvisoEsperando(tel);
    await franja(tel).getByRole("button", { name: "Registrar abono" }).click();
    const pestana = tel.getByRole("tab", { name: "Cobro", exact: true });
    await pestana.waitFor();
    assert.equal(await pestana.getAttribute("aria-selected"), "true");
    await movil.close();
  }
  console.log("✓ 375 px: sin desbordes, franja baja y abre Cobro");

  // Pagado del todo: desaparece.
  await api("POST", `/api/orders/${primero}/payments`, { amountMinor: 7500, method: "efectivo" }, 201);
  await page.goto(enChat);
  await fila(page, deudora).waitFor();
  await Promise.all([page.waitForResponse((r) => r.url().includes("porContacto=1")), releer(page)]);
  assert.equal(await chip(page, deudora).count(), 0);
  assert.equal(await franja(page).count(), 0);
  assert.deepEqual(errores, []);
  console.log("✓ Sin saldo no queda etiqueta ni franja");
  fallo = false;
} finally {
  await cerrarNavegador(browser, { fallo, nombre: "saldo-a-la-vista" });
}
