/**
 * D14: cobrar, corregir y elegir un folio pendiente desde Bandeja.
 * Instancia de prueba con PEDIDOS y WA_MOCK_ENABLED. CAPTURAS_T2 es opcional.
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";
import { cerrarAvisoEsperando } from "./aux-pedidos-cajones.mjs";
import { estadoDesdeCookie, obtenerSesion } from "./aux-sesion.mjs";

const base = (process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const email = process.env.E2E_EMAIL ?? "e2e-pedidos@ferrychat.test";
const password = process.env.E2E_PASSWORD ?? "password-e2e-pedidos";
const run = Date.now().toString(36).toUpperCase();
const pn = `PN-COB-${run}`;
const nombre = `Cliente Cobro ${run}`;
const capturas = process.env.CAPTURAS_T2;
const browser = await lanzarNavegador();
let fallo = true;
const sesion = await obtenerSesion({ base, email, password, nombre: "Dueña QA Cobro" });

try {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { origin: base },
    storageState: estadoDesdeCookie(base, sesion.cookie),
  });
  async function respuesta(metodo, ruta, datos, esperado) {
    const r = await ctx.request.fetch(`${base}${ruta}`, { method: metodo, data: datos });
    assert.equal(r.status(), esperado, `${metodo} ${ruta}: ${r.status()} ${r.ok() ? "" : await r.text()}`);
    return r.json();
  }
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
  async function crearPedido(entrega = {}, { confirmar = true, contacto = chat } = {}) {
    const { order } = await respuesta("POST", "/api/orders", {
      contactId: contacto.contact.id, conversationId: contacto.id, lines: [{ inventoryItemId: item.id, quantity: 1 }], ...entrega,
    }, 201);
    if (confirmar) await respuesta("POST", `/api/orders/${order.id}/confirm`, undefined, 200);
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
  // P2-4: pagado no deja un botón gris mudo: dice la causa y el pie conserva la acción del estado.
  const pie = cajon.getByRole("region", { name: "Total y acción del pedido" });
  await boton.waitFor({ state: "detached" });
  await cajon.getByRole("tabpanel", { name: "Cobro", exact: true }).getByText("Pedido pagado: no admite nuevos abonos.").waitFor();
  await pie.getByRole("button", { name: "Preparar pedido" }).waitFor();
  // P3-5: con abonos activos «Volver a borrador» se ve deshabilitado y explica por qué.
  const volver = pie.getByRole("button", { name: "Volver a borrador" });
  assert.equal(await volver.getAttribute("aria-disabled"), "true");
  const pista = await volver.getAttribute("aria-describedby");
  assert.equal(await page.locator(`[id="${pista}"]`).textContent(), "Anula los abonos para volver a borrador");
  await volver.click({ force: true });
  assert.equal((await respuesta("GET", `/api/orders/${id}`, undefined, 200)).order.status, "confirmado", "el clic no cambia el pedido");
  assert.equal(await page.getByRole("dialog", { name: "¿Volver el pedido a borrador?" }).count(), 0, "no debe abrir el diálogo");
  await cajon.getByRole("button", { name: "Anular", exact: true }).first().click();
  const anular = page.getByRole("dialog", { name: "Anular abono", exact: true });
  await anular.getByRole("textbox", { name: "Motivo de anulación" }).fill("Registro duplicado");
  await anular.getByRole("button", { name: "Anular abono" }).click();
  await cajon.getByText("Registro duplicado", { exact: false }).waitFor();
  assert.equal((await respuesta("PATCH", `/api/orders/${id}/status`, { status: "borrador" }, 409)).error.code, "abonos_activos");
  console.log("✓ Teclado, foco, error de importe, cobro exacto y anulación");

  // P2-3: botones táctiles de 44 px en móvil (Anular y los del diálogo).
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await cerrarAvisoEsperando(page);
  await tab("Cobro").click();
  const alto = async (locator) => (await locator.boundingBox())?.height ?? 0;
  const anularBtn = cajon.getByRole("button", { name: "Anular", exact: true }).first();
  assert.ok(await alto(anularBtn) >= 44, `«Anular» mide ${await alto(anularBtn)} px`);
  await boton.click();
  for (const nombreBoton of ["Volver", "Registrar abono"]) {
    const b = formulario.getByRole("button", { name: nombreBoton, exact: true });
    assert.ok(await alto(b) >= 44, `«${nombreBoton}» del diálogo mide ${await alto(b)} px`);
  }
  await formulario.getByRole("button", { name: "Volver", exact: true }).click();
  await anularBtn.click();
  const anularDlg = page.getByRole("dialog", { name: "Anular abono", exact: true });
  for (const nombreBoton of ["Volver", "Anular abono"]) {
    const b = anularDlg.getByRole("button", { name: nombreBoton, exact: true });
    assert.ok(await alto(b) >= 44, `«${nombreBoton}» del diálogo de anulación mide ${await alto(b)} px`);
  }
  await anularDlg.getByRole("button", { name: "Volver", exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  console.log("✓ Botones de Cobro de 44 px en móvil");

  // P2-4: un borrador no abona, pero desde Cobro se puede confirmar.
  const borrador = await crearPedido({}, { confirmar: false });
  await page.goto(`${base}/orders?pedido=${encodeURIComponent(borrador)}`);
  await cerrarAvisoEsperando(page);
  await tab("Cobro").click();
  await cajon.getByRole("tabpanel", { name: "Cobro", exact: true }).getByText("Confirma el pedido para registrar abonos.").waitFor();
  assert.equal(await pie.getByRole("button", { name: "Registrar abono" }).count(), 0);
  await pie.getByRole("button", { name: "Confirmar pedido" }).waitFor();
  console.log("✓ Cobro de un borrador explica la causa y permite confirmar");

  await page.goto(`${base}/inbox?conversation=${encodeURIComponent(chat.id)}`);
  const mostrar = page.getByRole("button", { name: "Mostrar detalles" });
  await Promise.race([mostrar.waitFor(), page.getByRole("tab", { name: "Detalles", exact: true }).waitFor()]).catch(() => {});
  if (await mostrar.isVisible()) await mostrar.click();
  await page.getByRole("tab", { name: "Detalles", exact: true }).click();
  const alerta = page.getByRole("region", { name: "Saldos pendientes" });
  await alerta.getByText("2 pedidos con saldo pendiente").waitFor();
  await page.getByRole("tab", { name: /^Pedidos\b/ }).click();
  await alerta.getByText("2 pedidos con saldo pendiente").waitFor();
  await alerta.getByRole("button", { name: `Registrar abono en ${folio(segundo)}` }).click();
  await page.getByRole("tab", { name: "Cobro", exact: true, selected: true }).waitFor();
  await page.getByRole("button", { name: `Copiar folio ${folio(segundo)}` }).waitFor();
  const eventos = (await respuesta("GET", `/api/conversations/${chat.id}/eventos`, undefined, 200)).eventos;
  assert.ok(eventos.some((e) => e.texto === `Abono registrado en el pedido ${folio(id)}`));
  assert.ok(eventos.some((e) => e.texto === `Abono anulado en el pedido ${folio(id)}`));
  assert.ok(!JSON.stringify(eventos).includes("Recibo de prueba"));
  // P2-2: la lista usa el folio PED-… y «Pago y saldo» solo donde se cobra.
  await page.goto(`${base}/orders`);
  await cerrarAvisoEsperando(page);
  const filaDe = (x) => page.locator(`button[data-detalle-id="${x}"]`).first();
  await filaDe(borrador).waitFor();
  assert.ok((await filaDe(borrador).textContent()).includes(folio(borrador)), "la lista muestra el folio PED-…");
  assert.ok(!(await filaDe(borrador).textContent()).includes("ord_"), "la lista no muestra el id interno");
  assert.ok(!/Saldo|Pendiente|Abonado|Pagado/.test(await filaDe(borrador).textContent()), "un borrador no muestra pago ni saldo");
  assert.ok(/Saldo/.test(await filaDe(segundo).textContent()), "un confirmado sí muestra saldo");
  console.log("✓ Lista de Pedidos: folio y pago solo donde se cobra");
  await page.goto(`${base}/orders`);
  const [filtrado] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/orders?conSaldo=true")),
    page.getByRole("button", { name: "Con saldo", exact: true }).click(),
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

        // Cobro de un borrador: causa en texto y «Confirmar pedido» en el pie.
        await page.goto(`${base}/orders?pedido=${encodeURIComponent(borrador)}`);
        await tab("Cobro").click();
        const panelBorrador = cajon.getByRole("tabpanel", { name: "Cobro", exact: true });
        await panelBorrador.getByText("Confirma el pedido para registrar abonos.").waitFor();
        await capturar("cobro-borrador", tema, ancho, panelBorrador);

        await page.goto(`${base}/orders`);
        await cerrarAvisoEsperando(page);
        const [r] = await Promise.all([
          page.waitForResponse((res) => res.url().includes("/api/orders?conSaldo=true")),
          page.getByRole("button", { name: "Con saldo", exact: true }).click(),
        ]);
        assert.ok(r.ok());
        await page.getByText(folio(segundo), { exact: true }).first().waitFor();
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
  assert.equal(await page.getByRole("button", { name: "Deshacer" }).count(), 0, "cancelar con abonos no ofrece «Deshacer»");
  await page.goto(`${base}/orders`);
  await cerrarAvisoEsperando(page);
  await filaDe(id).waitFor();
  assert.ok(/Cancelado · .*4[.,]00 registrados/.test(await filaDe(id).textContent()), await filaDe(id).textContent());
  console.log("✓ Lista: cancelado con abonos dice cuánto quedó registrado");

  // P3-9: con un pedido en curso sin saldo y otro entregado con saldo, la lista no se abre sola
  // y la alerta se ve igual en la Bandeja y en Contactos › Pedidos.
  const nombre2 = `Cliente Saldo ${run}`;
  const entrante2 = await ctx.request.post(`${base}/api/dev/wa-mock/inbound`, { data: {
    phoneNumberId: pn, from: `59398${String(Date.now()).slice(-7)}`, name: nombre2,
    text: "Hola, tengo un pedido entregado", waMessageId: `wamid.e2e.cobro.${run}.2`,
  } });
  assert.ok(entrante2.ok(), await entrante2.text());
  let chat2;
  for (let i = 0; i < 30 && !chat2; i++) {
    chat2 = (await respuesta("GET", "/api/conversations", undefined, 200)).conversations.find((c) => c.contact.name === nombre2);
    if (!chat2) await new Promise((r) => setTimeout(r, 300));
  }
  assert.ok(chat2, "la segunda conversación debe aparecer");
  const entregado = await crearPedido({}, { contacto: chat2 });
  await respuesta("PATCH", `/api/orders/${entregado}/status`, { status: "preparando" }, 200);
  await respuesta("PATCH", `/api/orders/${entregado}/status`, { status: "entregado" }, 200);
  const enCurso = await crearPedido({}, { confirmar: false, contacto: chat2 });
  await page.goto(`${base}/inbox?conversation=${encodeURIComponent(chat2.id)}`);
  await Promise.race([mostrar.waitFor(), page.getByRole("tab", { name: /^Pedidos\b/ }).waitFor()]).catch(() => {});
  if (await mostrar.isVisible()) await mostrar.click();
  await page.getByRole("tab", { name: /^Pedidos\b/ }).click();
  await alerta.getByText(folio(entregado)).waitFor();
  assert.equal(await page.getByRole("button", { name: `Copiar folio ${folio(enCurso)}` }).count(), 0, "la Bandeja no abre sola el pedido en curso");
  console.log("✓ Bandeja › Pedidos: la alerta se ve y no se abre sola el pedido en curso");
  await page.goto(`${base}/contacts`);
  await page.getByText(nombre2, { exact: true }).first().click();
  await page.getByRole("tab", { name: /^Pedidos\b/ }).click();
  await alerta.getByText(folio(entregado)).waitFor();
  assert.equal(await page.getByRole("button", { name: `Copiar folio ${folio(enCurso)}` }).count(), 0, "Contactos no abre sola el pedido en curso");
  await alerta.getByRole("button", { name: `Registrar abono en ${folio(entregado)}` }).click();
  await page.getByRole("tab", { name: "Cobro", exact: true, selected: true }).waitFor();
  console.log("✓ Contactos › Pedidos: misma alerta que la Bandeja y abre Cobro del folio");
  fallo = false;
} finally {
  await cerrarNavegador(browser, { fallo, nombre: "cobro" });
}
