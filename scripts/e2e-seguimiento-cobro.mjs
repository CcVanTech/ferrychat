/**
 * 095 — Recordatorio interno de cobro: fecha de seguimiento y «Cobro por revisar».
 * Instancia desechable con PEDIDOS=on y WA_MOCK_ENABLED=true.
 * CAPTURAS_095 es opcional (directorio para capturas de evidencia).
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";
import { cerrarAvisoEsperando } from "./aux-pedidos-cajones.mjs";
import { estadoDesdeCookie, obtenerSesion } from "./aux-sesion.mjs";
import { fechaCivilDelNegocio, zonaNegocioDeContacto } from "./lib/fechas-negocio.mjs";

const base = (process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
// Misma dueña que cobro, entrega y envíos: un registro nuevo no es dueño si la
// instancia ya tiene organización (on-signup.ts), y el sign-up no bastaría.
const email = process.env.E2E_EMAIL ?? "e2e-pedidos@ferrychat.test";
const password = process.env.E2E_PASSWORD ?? "password-e2e-pedidos";
const run = Date.now().toString(36).toUpperCase();
const pn = `PN-SEG-${run}`;
const nombre = `Cliente Seguimiento ${run}`;
const capturas = process.env.CAPTURAS_095;
const browser = await lanzarNavegador();
let fallo = true;
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const sesion = await obtenerSesion({ base, email, password, nombre: "Dueña QA Seguimiento" });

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
  await respuesta("PUT", "/api/settings/whatsapp", { wabaId: `WABA-${run}`, phoneNumberId: pn, token: "tok-e2e-seguimiento" }, 200);
  const { item } = await respuesta("POST", "/api/inventory", {
    sku: `SEG-${run}`, name: "Artículo de seguimiento", unit: "pieza", priceMinor: 1000, taxRateBps: null, stock: 20,
  }, 201);
  const entrante = await ctx.request.post(`${base}/api/dev/wa-mock/inbound`, { data: {
    phoneNumberId: pn, from: `59397${String(Date.now()).slice(-7)}`, name: nombre,
    text: "Hola, quiero revisar mi saldo", waMessageId: `wamid.e2e.seguimiento.${run}.1`,
  } });
  assert.ok(entrante.ok(), await entrante.text());
  let chat;
  for (let i = 0; i < 30 && !chat; i++) {
    const { conversations } = await respuesta("GET", "/api/conversations", undefined, 200);
    chat = conversations.find((c) => c.contact.name === nombre);
    if (!chat) await new Promise((r) => setTimeout(r, 300));
  }
  assert.ok(chat, "la conversación simulada debe aparecer");
  const zona = await zonaNegocioDeContacto(sql, chat.contact.id);
  const ahora = new Date();
  const enDias = (dias) => {
    const fecha = fechaCivilDelNegocio(ahora, zona, dias);
    assert.ok(fecha, `fecha civil inválida para la zona ${zona}`);
    return fecha;
  };
  const AYER = enDias(-1);
  const HOY = enDias(0);
  const MANANA = enDias(1);

  async function crearPedido({ confirmar = true } = {}) {
    const { order } = await respuesta("POST", "/api/orders", {
      contactId: chat.contact.id, conversationId: chat.id,
      lines: [{ inventoryItemId: item.id, quantity: 1 }],
    }, 201);
    if (confirmar) await respuesta("POST", `/api/orders/${order.id}/confirm`, undefined, 200);
    return order.id;
  }
  const folio = (x) => `PED-${x.slice(x.indexOf("_") + 1).toUpperCase()}`;
  const detalleDe = (id) => respuesta("GET", `/api/orders/${id}`, undefined, 200);
  const fechaSeguimiento = (id, fecha) => respuesta("PATCH", `/api/orders/${id}/payment-follow-up`, { paymentFollowUpDate: fecha }, 200);

  const id = await crearPedido();
  const idCancelar = await crearPedido();
  const borrador = await crearPedido({ confirmar: false });

  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);

  async function abrirCobro(orderId) {
    await page.goto(`${base}/orders?pedido=${encodeURIComponent(orderId)}`);
    await cerrarAvisoEsperando(page);
    const cajon = page.getByRole("dialog", { name: "Pedido", exact: true });
    const tabs = cajon.getByRole("tablist", { name: "Detalle del pedido" });
    await tabs.getByRole("tab", { name: "Cobro", exact: true }).click();
    const panel = cajon.getByRole("tabpanel", { name: "Cobro", exact: true });
    await panel.getByRole("heading", { name: "Estado de pago", exact: true }).waitFor();
    return { cajon, panel, seguimiento: panel.getByRole("region", { name: "Seguimiento de cobro" }) };
  }

  async function guardarEnUi(orderId, fecha) {
    const { panel, seguimiento } = await abrirCobro(orderId);
    const input = seguimiento.getByLabel("Fecha de seguimiento", { exact: true });
    await input.fill(fecha);
    const [r] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith(`/orders/${orderId}/payment-follow-up`) && res.request().method() === "PATCH"),
      seguimiento.getByRole("button", { name: "Guardar fecha", exact: true }).click(),
    ]);
    assert.equal(r.status(), 200);
    await page.getByText("Seguimiento de cobro guardado.").waitFor();
  }

  async function irAListaConSaldo() {
    await page.goto(`${base}/orders`);
    await cerrarAvisoEsperando(page);
    const [r] = await Promise.all([
      page.waitForResponse((res) => res.url().includes("/api/orders?conSaldo=true")),
      page.getByRole("button", { name: "Con saldo", exact: true }).click(),
    ]);
    assert.ok(r.ok());
    return page.locator('button[data-detalle-id]');
  }
  const filaDe = (x) => page.locator(`button[data-detalle-id="${x}"]`).first();

  // 1) Fecha pasada elegible: se guarda, se ve en Cobro y marca «Cobro por revisar».
  let { seguimiento } = await abrirCobro(id);
  await seguimiento.getByText("Sin fecha de seguimiento.").waitFor();
  await guardarEnUi(id, AYER);
  let abierto = await abrirCobro(id);
  await abierto.seguimiento.locator(`time[datetime="${AYER}"]`).waitFor();
  await abierto.seguimiento.getByText("Cobro por revisar", { exact: true }).waitFor();
  assert.equal((await detalleDe(id)).order.paymentFollowUpDate, AYER);
  console.log("✓ Fecha pasada guardada y marcada en Cobro");

  // Lista Con saldo: folio, distintivo y acceso al cobro (abre detalle y su pestaña Cobro).
  let filas = await irAListaConSaldo();
  await filaDe(id).waitFor();
  const textoFila = await filaDe(id).textContent();
  assert.ok(textoFila.includes(folio(id)), "la fila conserva el folio");
  assert.ok(textoFila.includes("Saldo"), "la fila conserva el saldo");
  assert.ok(textoFila.includes("Cobro por revisar"), "la fila marca Cobro por revisar con fecha pasada");
  await filaDe(idCancelar).waitFor();
  assert.ok(!((await filaDe(idCancelar).textContent()) ?? "").includes("Cobro por revisar"), "sin fecha no marca");
  await filaDe(id).click();
  const cajon = page.getByRole("dialog", { name: "Pedido", exact: true });
  await cajon.getByRole("tab", { name: "Cobro", exact: true }).click();
  await cajon.getByRole("tabpanel", { name: "Cobro", exact: true })
    .getByRole("heading", { name: "Estado de pago", exact: true }).waitFor();
  await cajon.getByRole("button", { name: `Copiar folio ${folio(id)}` }).waitFor();
  console.log("✓ Pedidos → Con saldo: folio, «Cobro por revisar» y acceso a Cobro");

  // 2) Fecha futura: se reprograma y no marca; hoy inclusive sí marca.
  await guardarEnUi(id, MANANA);
  abierto = await abrirCobro(id);
  await abierto.seguimiento.locator(`time[datetime="${MANANA}"]`).waitFor();
  assert.equal(await abierto.seguimiento.getByText("Cobro por revisar", { exact: true }).count(), 0, "mañana no marca");
  await irAListaConSaldo();
  await filaDe(id).waitFor();
  assert.ok(!((await filaDe(id).textContent()) ?? "").includes("Cobro por revisar"), "futura no marca en la lista");

  await guardarEnUi(id, HOY);
  abierto = await abrirCobro(id);
  await abierto.seguimiento.locator(`time[datetime="${HOY}"]`).waitFor();
  await abierto.seguimiento.getByText("Cobro por revisar", { exact: true }).waitFor();
  await irAListaConSaldo();
  await filaDe(id).waitFor();
  assert.ok(((await filaDe(id).textContent()) ?? "").includes("Cobro por revisar"), "hoy inclusive marca en la lista");
  console.log("✓ Reprogramar: futura no marca, hoy inclusive sí");

  // 3) Abono parcial: sigue elegible y se puede cambiar la fecha.
  abierto = await abrirCobro(id);
  const botonAbono = abierto.cajon.getByRole("region", { name: "Total y acción del pedido" })
    .getByRole("button", { name: "Registrar abono" });
  await botonAbono.click();
  const formulario = page.getByRole("dialog", { name: "Registrar abono", exact: true });
  await formulario.getByRole("textbox", { name: /Importe/ }).fill("4");
  await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`/orders/${id}/payments`) && res.request().method() === "POST"),
    formulario.getByRole("button", { name: "Registrar abono", exact: true }).click(),
  ]);
  await formulario.waitFor({ state: "hidden" });
  await abierto.panel.getByText("Abonado", { exact: true }).first().waitFor();
  await guardarEnUi(id, MANANA);
  assert.equal((await detalleDe(id)).order.cobro.saldoMinor, 600);
  console.log("✓ Abono parcial conserva la elegibilidad y permite reprogramar");

  // 4) Quitar fecha: desaparece del detalle, la API y la lista.
  abierto = await abrirCobro(id);
  await abierto.seguimiento.locator(`time[datetime="${MANANA}"]`).waitFor();
  const [quitar] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`/orders/${id}/payment-follow-up`) && res.request().method() === "PATCH"),
    abierto.seguimiento.getByRole("button", { name: "Quitar fecha", exact: true }).click(),
  ]);
  assert.equal(quitar.status(), 200);
  await page.getByText("Fecha de seguimiento quitada.").waitFor();
  abierto = await abrirCobro(id);
  await abierto.seguimiento.getByText("Sin fecha de seguimiento.").waitFor();
  assert.equal((await detalleDe(id)).order.paymentFollowUpDate, null);
  await irAListaConSaldo();
  await filaDe(id).waitFor();
  assert.ok(!((await filaDe(id).textContent()) ?? "").includes("Cobro por revisar"));
  console.log("✓ Quitar fecha");

  // 5) Liquidar: desaparece el seguimiento visible; la fecha guardada se conserva
  //    y al anular un abono vuelve a estar elegible y a marcar.
  await fechaSeguimiento(id, AYER);
  const segundoPago = await respuesta("POST", `/api/orders/${id}/payments`, {
    amountMinor: 600, method: "efectivo", idempotencyKey: `e2e-seg-${run}-liquidar`,
  }, 201);
  assert.ok(segundoPago.payment.id);
  abierto = await abrirCobro(id);
  await abierto.panel.getByText("Pedido pagado: no admite nuevos abonos.").waitFor();
  assert.equal(await abierto.panel.getByRole("region", { name: "Seguimiento de cobro" }).count(), 0,
    "pagado no muestra el seguimiento");
  assert.equal((await detalleDe(id)).order.paymentFollowUpDate, AYER, "la fecha guardada se conserva");
  await irAListaConSaldo();
  await filaDe(id).waitFor({ state: "detached" });
  await respuesta("GET", `/api/orders?conSaldo=true`, undefined, 200);

  await respuesta("POST", `/api/orders/${id}/payments/${segundoPago.payment.id}/void`, { reason: "Prueba de conservación" }, 200);
  abierto = await abrirCobro(id);
  await abierto.seguimiento.locator(`time[datetime="${AYER}"]`).waitFor();
  await abierto.seguimiento.getByText("Cobro por revisar", { exact: true }).waitFor();
  await irAListaConSaldo();
  await filaDe(id).waitFor();
  assert.ok(((await filaDe(id).textContent()) ?? "").includes("Cobro por revisar"), "al anular el abono vuelve a marcar");
  // Quitar a mano otra vez.
  await abrirCobro(id);
  await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`/orders/${id}/payment-follow-up`) && res.request().method() === "PATCH"),
    page.getByRole("dialog", { name: "Pedido", exact: true }).getByRole("button", { name: "Quitar fecha", exact: true }).click(),
  ]);
  await abrirCobro(id);
  await page.getByRole("dialog", { name: "Pedido", exact: true }).getByText("Sin fecha de seguimiento.").waitFor();
  console.log("✓ Liquidar oculta y conserva; anular abono devuelve la fecha conservada");

  // 6) Cancelar: se oculta; no se puede volver a activar en estado inelegible (API).
  await fechaSeguimiento(idCancelar, AYER);
  await respuesta("PATCH", `/api/orders/${idCancelar}/status`, { status: "cancelado" }, 200);
  abierto = await abrirCobro(idCancelar);
  assert.equal(await abierto.panel.getByRole("region", { name: "Seguimiento de cobro" }).count(), 0,
    "cancelado no muestra el seguimiento");
  assert.equal((await detalleDe(idCancelar)).order.paymentFollowUpDate, AYER);
  const rechazoCancelado = await ctx.request.fetch(`${base}/api/orders/${idCancelar}/payment-follow-up`, {
    method: "PATCH", data: { paymentFollowUpDate: MANANA },
  });
  assert.equal(rechazoCancelado.status(), 409);
  assert.equal((await rechazoCancelado.json()).error.code, "no_elegible");
  const rechazoBorrador = await ctx.request.fetch(`${base}/api/orders/${borrador}/payment-follow-up`, {
    method: "PATCH", data: { paymentFollowUpDate: AYER },
  });
  assert.equal(rechazoBorrador.status(), 409);
  const rechazoFecha = await ctx.request.fetch(`${base}/api/orders/${id}/payment-follow-up`, {
    method: "PATCH", data: { paymentFollowUpDate: "2026-02-30" },
  });
  assert.equal(rechazoFecha.status(), 422);
  await irAListaConSaldo();
  await filaDe(idCancelar).waitFor({ state: "detached" });
  console.log("✓ Cancelar oculta el seguimiento y el servidor rechaza estados inelegibles");

  // 7) Botones nuevos de 44 px en móvil.
  await page.setViewportSize({ width: 390, height: 844 });
  abierto = await abrirCobro(id);
  await fechaSeguimiento(id, null);
  abierto = await abrirCobro(id);
  const alto = async (loc) => (await loc.boundingBox())?.height ?? 0;
  const guardar = abierto.seguimiento.getByRole("button", { name: "Guardar fecha", exact: true });
  assert.ok(await alto(guardar) >= 44, `«Guardar fecha» mide ${await alto(guardar)} px`);
  await abierto.seguimiento.getByLabel("Fecha de seguimiento", { exact: true }).fill(AYER);
  await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`/orders/${id}/payment-follow-up`) && res.request().method() === "PATCH"),
    guardar.click(),
  ]);
  const quitarBtn = abierto.seguimiento.getByRole("button", { name: "Quitar fecha", exact: true });
  await quitarBtn.waitFor();
  assert.ok(await alto(quitarBtn) >= 44, `«Quitar fecha» mide ${await alto(quitarBtn)} px`);
  await page.setViewportSize({ width: 1440, height: 900 });
  console.log("✓ Botones de seguimiento de 44 px en móvil");

  if (capturas) {
    await mkdir(capturas, { recursive: true });
    await irAListaConSaldo();
    await filaDe(id).waitFor();
    await page.screenshot({ path: join(capturas, "seguimiento-con-saldo.png"), animations: "disabled" });
    abierto = await abrirCobro(id);
    await abierto.seguimiento.locator(`time[datetime="${AYER}"]`).waitFor();
    await page.screenshot({ path: join(capturas, "seguimiento-cobro.png"), animations: "disabled" });
  }
  console.log("E2E 095 en verde");
  fallo = false;
} finally {
  await sql.end({ timeout: 2 }).catch(() => {});
  await cerrarNavegador(browser, { fallo, nombre: "seguimiento-cobro" });
}
