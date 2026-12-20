/**
 * D14: cobrar, corregir y elegir un folio pendiente desde Bandeja.
 * Instancia de prueba con PEDIDOS y WA_MOCK_ENABLED. CAPTURAS_T2 es opcional.
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { cerrarAvisoEsperando } from "./aux-pedidos-cajones.mjs";

const base = (process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const email = process.env.E2E_EMAIL ?? "e2e-pedidos@ferrychat.test";
const password = process.env.E2E_PASSWORD ?? "password-e2e-pedidos";
const run = Date.now().toString(36).toUpperCase();
const pn = `PN-COB-${run}`;
const nombre = `Cliente Cobro ${run}`;
const capturas = process.env.CAPTURAS_T2;
const browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { origin: base } });
  async function respuesta(metodo, ruta, datos, esperado) {
    const r = await ctx.request.fetch(`${base}${ruta}`, { method: metodo, data: datos });
    assert.equal(r.status(), esperado, `${metodo} ${ruta}: ${r.status()} ${r.ok() ? "" : await r.text()}`);
    return r.json();
  }
  const sesion = await ctx.request.post(`${base}/api/auth/sign-in/email`, { data: { email, password } });
  if (!sesion.ok()) await respuesta("POST", "/api/auth/sign-up/email", { email, password, name: "Dueña QA Cobro" }, 200);
  await respuesta("PUT", "/api/settings/whatsapp", { wabaId: `WABA-${run}`, phoneNumberId: pn, token: "tok-e2e-cobro" }, 200);
  const { item } = await respuesta("POST", "/api/inventory", {
    sku: `COB-${run}`, name: "Artículo de cobro", unit: "pieza", priceMinor: 1000, taxRateBps: null, stock: 10,
  }, 201);
  const entrante = await ctx.request.post(`${base}/api/dev/wa-mock/inbound`, { data: {
    phoneNumberId: pn, from: `59399${String(Date.now()).slice(-7)}`, name: nombre,
    text: "Hola, quiero conocer mi saldo", waMessageId: `wamid.e2e.cobro.${run}.1`,
  } });
  assert.ok(entrante.ok(), await entrante.text());
  let chat;
  for (let i = 0; i < 30 && !chat; i++) {
    const { conversations } = await respuesta("GET", "/api/conversations", undefined, 200);
    chat = conversations.find((c) => c.contact.name === nombre);
    if (!chat) await new Promise((r) => setTimeout(r, 300));
  }
  assert.ok(chat, "la conversación simulada debe aparecer");
  async function crearPedido(entrega = {}) {
    const { order } = await respuesta("POST", "/api/orders", {
      contactId: chat.contact.id, conversationId: chat.id, lines: [{ inventoryItemId: item.id, quantity: 1 }], ...entrega,
    }, 201);
    await respuesta("POST", `/api/orders/${order.id}/confirm`, undefined, 200);
    return order.id;
  }
  const id = await crearPedido({ deliveryType: "domicilio", deliveryAddress: "Av. 9 de Octubre 123 · Guayaquil" });
  const segundo = await crearPedido();
  const folio = (x) => `PED-${x.slice(x.indexOf("_") + 1).toUpperCase()}`;
  const url = `${base}/orders?pedido=${encodeURIComponent(id)}`;
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(url);
  const cajon = page.getByRole("dialog", { name: "Pedido", exact: true });
  const tabs = cajon.getByRole("tablist", { name: "Detalle del pedido" });
  const tab = (name) => tabs.getByRole("tab", { name, exact: true });
  await tab("Pedido").focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await tab("Entrega").getAttribute("aria-selected"), "true");
  assert.ok(await tab("Entrega").evaluate((el) => el === document.activeElement));
  await page.keyboard.press("ArrowRight");
  assert.equal(await tab("Cobro").getAttribute("aria-selected"), "true");
  assert.ok(await tab("Cobro").evaluate((el) => el === document.activeElement));
  await cajon.getByRole("button", { name: `Copiar folio ${folio(id)}` }).waitFor();

  const boton = cajon.getByRole("region", { name: "Total y acción del pedido" }).getByRole("button", { name: "Registrar abono" });
  const formulario = page.getByRole("dialog", { name: "Registrar abono", exact: true });
  const importe = formulario.getByRole("textbox", { name: /Importe/ });
  await cerrarAvisoEsperando(page);
  await boton.click();
  await importe.waitFor();
  assert.ok(await importe.evaluate((el) => el === document.activeElement));
  assert.equal(await importe.inputValue(), "10.00");
  const ajustes = (await respuesta("GET", "/api/settings/payments", undefined, 200)).payments;
  assert.equal(await formulario.getByRole("combobox").inputValue(), ajustes.methods.find((m) => m.active)?.key);
  await page.keyboard.press("Escape");
  await formulario.waitFor({ state: "hidden" });
  assert.ok(await boton.evaluate((el) => el === document.activeElement), "Esc devuelve el foco al pie");
  await boton.click();
  await importe.fill("11");
  await formulario.getByRole("button", { name: "Registrar abono" }).click();
  await formulario.getByRole("alert").filter({ hasText: "supera el saldo" }).waitFor();
  assert.deepEqual((await respuesta("GET", `/api/orders/${id}`, undefined, 200)).payments, []);
  assert.equal((await respuesta("POST", `/api/orders/${id}/payments`, { amountMinor: 1100, method: "efectivo" }, 409)).error.code, "supera_saldo");
  await importe.fill("4");
  await formulario.getByRole("textbox", { name: /Referencia/ }).fill("Recibo de prueba");
  const registrar = async () => {
    const [r] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith(`/orders/${id}/payments`) && res.request().method() === "POST"),
      formulario.getByRole("button", { name: "Registrar abono" }).click(),
    ]);
    assert.equal(r.status(), 201);
    await formulario.waitFor({ state: "hidden" });
  };
  await registrar();
  await cajon.getByText("Abonado", { exact: true }).waitFor();
  await boton.click();
  assert.equal(await importe.inputValue(), "6.00");
  await registrar();
  await boton.and(cajon.locator("button:disabled")).waitFor();
  assert.ok(await boton.isDisabled());
  await cajon.getByRole("button", { name: "Anular", exact: true }).first().click();
  const anular = page.getByRole("dialog", { name: "Anular abono", exact: true });
  await anular.getByRole("textbox", { name: "Motivo de anulación" }).fill("Registro duplicado");
  await anular.getByRole("button", { name: "Anular abono" }).click();
  await cajon.getByText("Registro duplicado", { exact: false }).waitFor();
  assert.equal((await respuesta("PATCH", `/api/orders/${id}/status`, { status: "borrador" }, 409)).error.code, "abonos_activos");
  console.log("✓ Teclado, foco, error de importe, cobro exacto y anulación");

  await page.goto(`${base}/inbox?conversation=${encodeURIComponent(chat.id)}`);
  const mostrar = page.getByRole("button", { name: "Mostrar detalles" });
  await Promise.race([mostrar.waitFor(), page.getByRole("tab", { name: "Detalles", exact: true }).waitFor()]).catch(() => {});
  if (await mostrar.isVisible()) await mostrar.click();
  await page.getByRole("tab", { name: "Detalles", exact: true }).click();
  const alerta = page.getByRole("region", { name: "Saldos pendientes" });
  await alerta.getByText("2 pedidos con saldo pendiente").waitFor();
  await page.getByRole("tab", { name: "Pedidos", exact: true }).click();
  await alerta.getByText("2 pedidos con saldo pendiente").waitFor();
  await alerta.getByRole("button", { name: `Registrar abono en ${folio(segundo)}` }).click();
  await page.getByRole("tab", { name: "Cobro", exact: true, selected: true }).waitFor();
  await page.getByRole("button", { name: `Copiar folio ${folio(segundo)}` }).waitFor();
  const eventos = (await respuesta("GET", `/api/conversations/${chat.id}/eventos`, undefined, 200)).eventos;
  assert.ok(eventos.some((e) => e.texto === `Abono registrado en el pedido ${folio(id)}`));
  assert.ok(eventos.some((e) => e.texto === `Abono anulado en el pedido ${folio(id)}`));
  assert.ok(!JSON.stringify(eventos).includes("Recibo de prueba"));
  await page.goto(`${base}/orders`);
  const [filtrado] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/orders?conSaldo=true")),
    page.getByRole("checkbox", { name: "Con saldo" }).check(),
  ]);
  assert.ok(filtrado.ok());
  assert.ok((await filtrado.json()).orders.some((o) => o.id === segundo));
  await page.getByRole("link", { name: /Pedidos.*con saldo pendiente/ }).first().waitFor();
  console.log("✓ Alerta con varios folios, filtro, contador y eventos sin datos de pago");

  if (capturas) {
    await mkdir(capturas, { recursive: true });
    async function capturar(nombreVista, tema, ancho, alcance) {
      await alcance.waitFor();
      await cerrarAvisoEsperando(page);
      assert.equal(await page.locator("html").getAttribute("data-theme"), tema);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
        `${nombreVista}, ${tema} ${ancho}: el documento se sale del ancho de la pantalla`);
      assert.ok(await alcance.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        `${nombreVista}, ${tema} ${ancho}: desborde horizontal`);
      await page.screenshot({
        path: join(capturas, `${nombreVista}-${tema}-${ancho}.png`), animations: "disabled",
        style: "nextjs-portal { display: none !important; }", // La evidencia no incluye el inspector de desarrollo.
      });
    }
    for (const tema of ["light", "dark"]) {
      await ctx.addCookies([{ name: "ferrychat-theme", value: tema, url: base }]);
      for (const ancho of [1440, 390]) {
        await page.setViewportSize({ width: ancho, height: ancho === 390 ? 844 : 900 });
        await page.goto(url);
        for (const [nombrePestana, archivo] of [["Pedido", "pedido"], ["Entrega", "entrega"], ["Cobro", "cobro"]]) {
          await tab(nombrePestana).click();
          const panel = cajon.getByRole("tabpanel", { name: nombrePestana, exact: true });
          if (archivo === "entrega") await panel.getByText(/Av\. 9 de Octubre 123/).waitFor();
          if (archivo === "cobro") await panel.getByText("Abonado", { exact: true }).waitFor();
          const pie = cajon.getByRole("region", { name: "Total y acción del pedido" });
          await pie.waitFor();
          assert.ok(await pie.evaluate((el) => el.getBoundingClientRect().bottom <= window.innerHeight + 1),
            `${archivo}, ${tema} ${ancho}: el pie queda fuera de la pantalla`);
          await capturar(archivo, tema, ancho, panel);
        }

        await page.goto(`${base}/orders`);
        await cerrarAvisoEsperando(page);
        const [r] = await Promise.all([
          page.waitForResponse((res) => res.url().includes("/api/orders?conSaldo=true")),
          page.getByRole("checkbox", { name: "Con saldo" }).check(),
        ]);
        assert.ok(r.ok());
        await page.getByText(segundo, { exact: true }).waitFor();
        await capturar("pedidos-con-saldo", tema, ancho, page.locator("body"));

        await page.goto(`${base}/inbox?conversation=${encodeURIComponent(chat.id)}`);
        const detalles = page.getByRole("tab", { name: "Detalles", exact: true });
        await Promise.race([mostrar.waitFor(), detalles.waitFor()]);
        if (await mostrar.isVisible()) await mostrar.click();
        await detalles.click();
        await alerta.getByText("2 pedidos con saldo pendiente").waitFor();
        await alerta.scrollIntoViewIfNeeded();
        await capturar("alerta-saldo", tema, ancho, alerta);

        await page.goto(`${base}/settings/payments`);
        await page.getByRole("heading", { name: "Pagos", exact: true }).waitFor();
        await capturar("ajustes-pagos", tema, ancho, page.getByRole("group", { name: "Datos de transferencia" }));
      }
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await cerrarAvisoEsperando(page);
  await cajon.getByRole("button", { name: "Más acciones" }).click();
  await cajon.getByRole("menuitem", { name: "Cancelar pedido…" }).click();
  const cancelar = page.getByRole("dialog", { name: "¿Cancelar el pedido?" });
  await cancelar.getByText(/la devolución se hace por fuera/).waitFor();
  const [r] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`/orders/${id}/status`) && res.request().method() === "PATCH"),
    cancelar.getByRole("button", { name: "Cancelar pedido", exact: true }).click(),
  ]);
  assert.ok(r.ok());
  assert.equal((await r.json()).abonadoAlCancelarMinor, 400);
  console.log("✓ Cancelar advierte y conserva los abonos");
} finally {
  await browser.close();
}
