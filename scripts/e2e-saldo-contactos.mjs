/**
 * Regresión de T6. Usar una instancia de prueba con PEDIDOS=on y una cuenta
 * dueña de prueba (E2E_EMAIL, E2E_PASSWORD). No cambia ajustes ni envía mensajes.
 */
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { chromium } from "playwright";
import { cerrarAvisoEsperando } from "./aux-pedidos-cajones.mjs";

const base = (process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const { E2E_EMAIL: email, E2E_PASSWORD: password } = process.env;
assert.ok(email && password, "Indica E2E_EMAIL y E2E_PASSWORD de la instancia de prueba.");

const browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const api = ctx.request;
  const post = async (ruta, data, estado) => {
    const res = await api.post(`${base}${ruta}`, { data, headers: { origin: base } });
    assert.equal(res.status(), estado, `${ruta}: HTTP ${res.status()}`);
    return res.json();
  };
  await post("/api/auth/sign-in/email", { email, password }, 200);
  const marca = Date.now().toString(36).toUpperCase();
  const nombre = `QA Saldo ${marca}`;
  const { contact } = await post("/api/contacts", {
    name: nombre, phone: `120255501${String(randomInt(100)).padStart(2, "0")}`,
  }, 201);
  const { item } = await post("/api/inventory", {
    sku: `SALDO-${marca}`, name: `Artículo saldo ${marca}`, unit: "pieza",
    priceMinor: 1000, stock: 2, minimumStock: 0,
  }, 201);
  const { order } = await post("/api/orders", {
    contactId: contact.id, deliveryType: "retiro", lines: [{ inventoryItemId: item.id, quantity: 1 }],
  }, 201);
  const rutaPedido = `/api/orders/${order.id}`;
  await post(`${rutaPedido}/confirm`, {}, 200);
  const page = await ctx.newPage();
  page.setDefaultTimeout(12_000);
  await page.goto(`${base}/contacts`);
  await cerrarAvisoEsperando(page);
  const buscar = page.getByRole("textbox", { name: "Buscar contacto" });
  const esDirectorioFiltrado = (url) => {
    const { pathname, searchParams } = new URL(url);
    return pathname === "/api/contacts" && searchParams.get("q") === nombre;
  };
  const [directorio] = await Promise.all([
    page.waitForResponse((r) => esDirectorioFiltrado(r.url()) && r.ok()),
    buscar.fill(nombre),
  ]);
  const { currency } = await directorio.json();
  const dinero = new Intl.NumberFormat("es-MX", {
    style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  const fila = page.locator("main li").filter({ hasText: nombre });
  const saldoFila = fila.getByText(dinero.format(10), { exact: true });
  await saldoFila.waitFor();
  await fila.getByRole("button", { name: nombre, exact: true }).click();
  const ficha = page.getByRole("dialog", { name: nombre });
  const saldoFicha = ficha.getByRole("tabpanel", { name: "Detalles" }).getByText("Saldo pendiente", { exact: true });
  await saldoFicha.waitFor();
  await ficha.getByRole("tab", { name: "Pedidos", exact: true }).click();
  await ficha.getByRole("button", { name: /Registrar abono en PED-/ }).click();
  const resumen = ficha.getByRole("region", { name: "Resumen del cobro" });
  const pedidoOriginal = await resumen.elementHandle();
  const sigueAbierto = async () => {
    assert.equal(await pedidoOriginal.evaluate((el) => el.isConnected), true, "el detalle original sigue montado");
    assert.equal(await resumen.isVisible(), true, "Cobro sigue visible");
    assert.equal(await buscar.inputValue(), nombre, "la búsqueda sigue aplicada");
  };

  await ficha.getByRole("button", { name: "Registrar abono", exact: true }).click();
  const formulario = page.getByRole("dialog", { name: "Registrar abono" });
  const guardar = formulario.getByRole("button", { name: "Registrar abono" });
  let lecturas = 0;
  page.on("request", (r) => { if (esDirectorioFiltrado(r.url())) lecturas++; });
  const rutaAbono = `${base}${rutaPedido}/payments`;
  await page.route(rutaAbono, (route) => route.fulfill({
    status: 409, json: { error: { message: "Abono rechazado en la prueba" } },
  }), { times: 1 });
  await guardar.click();
  await formulario.getByRole("alert").getByText("Abono rechazado en la prueba").waitFor();
  assert.equal(lecturas, 0, "un cobro fallido no emite un cambio");
  assert.equal(await saldoFila.isVisible(), true, "el error conserva el saldo");

  await Promise.all([page.waitForResponse((r) => esDirectorioFiltrado(r.url()) && r.ok()), guardar.click()]);
  await formulario.waitFor({ state: "hidden" });
  await resumen.getByText("Pedido pagado: no admite nuevos abonos.").waitFor();
  await fila.getByText("Saldo", { exact: true }).waitFor({ state: "detached" });
  await sigueAbierto();
  assert.equal(lecturas, 1, "una lectura del directorio al registrar");
  await ficha.getByRole("tab", { name: "Detalles", exact: true }).click();
  assert.equal(await saldoFicha.count(), 0, "la misma ficha ya no muestra deuda");

  await ficha.getByRole("tab", { name: "Pedidos", exact: true }).click();
  await sigueAbierto();
  await ficha.getByRole("button", { name: "Anular", exact: true }).click();
  const anular = page.getByRole("dialog", { name: "Anular abono" });
  await anular.getByRole("textbox", { name: "Motivo de anulación" }).fill("Regresión de saldo del directorio");
  await Promise.all([
    page.waitForResponse((r) => esDirectorioFiltrado(r.url()) && r.ok()),
    anular.getByRole("button", { name: "Anular abono" }).click(),
  ]);
  await anular.waitFor({ state: "hidden" });
  await saldoFila.waitFor();
  await sigueAbierto();
  assert.equal(lecturas, 2, "una lectura más al anular");
  await ficha.getByRole("tab", { name: "Detalles", exact: true }).click();
  await saldoFicha.waitFor();
  await ficha.getByRole("tabpanel", { name: "Detalles" }).getByText(dinero.format(10), { exact: true }).waitFor();
  console.log("✓ Registrar y anular actualizan fila y ficha una sola vez, sin recarga ni desmontaje; un rechazo conserva el saldo.");
} finally {
  await browser.close();
}
