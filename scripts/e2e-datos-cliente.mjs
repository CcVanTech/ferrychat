/**
 * 133 — Datos del cliente, exportar/importar contactos y nota de cobro.
 * Instancia desechable con PEDIDOS=on y WA_MOCK_ENABLED=true; entra como la
 * persona dueña. CAPTURAS_133 es opcional (directorio de capturas).
 * Guion: tests/e2e/us-datos-cliente.md.
 */
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";
import { cerrarAvisoEsperando } from "./aux-pedidos-cajones.mjs";
import { estadoDesdeCookie, obtenerSesion } from "./aux-sesion.mjs";

const base = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const email = process.env.E2E_EMAIL ?? "e2e@ferrychat.test";
const password = process.env.E2E_PASSWORD ?? "password-e2e-123";
const capturas = process.env.CAPTURAS_133;
const run = Date.now().toString(36);
const cola = String(Date.now()).slice(-7);
const CEDULA = "0102030400";
const ANA = `Ana Datos ${run}`;
const LUIS = `Luis Datos ${run}`;

const sesion = await obtenerSesion({ base, email, password, nombre: "Dueña QA Datos" });
const browser = await lanzarNavegador();
let fallo = true;
try {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 }, acceptDownloads: true,
    extraHTTPHeaders: { origin: base }, storageState: estadoDesdeCookie(base, sesion.cookie),
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(45_000);
  const urls = [];
  page.on("request", (r) => urls.push(r.url()));
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));

  async function api(metodo, ruta, data, esperado = 200) {
    const r = await ctx.request.fetch(`${base}${ruta}`, { method: metodo, data });
    assert.equal(r.status(), esperado, `${metodo} ${ruta}: ${r.status()} ${await r.text()}`);
    return r.json();
  }
  async function foto(nombre) {
    if (!capturas) return;
    await mkdir(capturas, { recursive: true });
    for (const [ancho, alto] of [[1440, 900], [375, 812]]) {
      await page.setViewportSize({ width: ancho, height: alto });
      await page.waitForTimeout(350);
      await page.screenshot({ path: join(capturas, `${nombre}-${ancho}.png`) });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  }
  const buscar = async (q) => (await api("POST", "/api/contacts/search", { q, page: "1" })).contacts;

  // 1) Alta con cédula, correo y ciudad; la segunda con la misma cédula avisa.
  async function alta(nombre, telefono) {
    await page.getByRole("button", { name: "Nuevo contacto" }).click();
    const d = page.getByRole("dialog", { name: "Nuevo contacto" });
    await d.getByLabel("Nombre", { exact: true }).fill(nombre);
    await d.getByLabel("Teléfono con código de país").fill(telefono);
    await d.getByLabel("Cédula o RUC (opcional)").fill("010203040-0");
    await d.getByLabel("Correo (opcional)").fill("ana@example.com");
    await d.getByLabel("Ciudad (opcional)").fill("Cuenca");
    return d;
  }
  await page.goto(`${base}/contacts`);
  let d = await alta(ANA, `593981${cola.slice(1)}`);
  await foto("01-nuevo-contacto");
  await d.getByRole("button", { name: /^(Crear|Guardar)/ }).click();
  await d.waitFor({ state: "hidden" });
  d = await alta(LUIS, `593982${cola.slice(1)}`);
  await d.getByRole("button", { name: /^(Crear|Guardar)/ }).click();
  await d.getByText("Esta cédula también está en").waitFor();
  await d.getByRole("link", { name: ANA }).first().waitFor();
  await foto("02-cedula-repetida");
  await d.getByRole("button", { name: "Listo" }).click();
  console.log("✓ Alta con los tres campos y aviso de cédula repetida");

  // 2) Buscar por cédula sin que viaje en ninguna URL.
  urls.length = 0;
  await page.getByRole("searchbox").or(page.getByLabel("Buscar contacto")).first().fill(CEDULA);
  await page.getByRole("button", { name: ANA, exact: true }).first().waitFor();
  await page.waitForTimeout(600);
  assert.ok(!page.url().includes(CEDULA.slice(0, 6)), page.url());
  assert.deepEqual(urls.filter((u) => u.includes(CEDULA.slice(0, 6))), []);
  console.log("✓ Búsqueda por cédula, fuera de la URL");

  // 3) Ficha y edición (correo inválido no guarda).
  await page.getByRole("button", { name: ANA, exact: true }).first().click();
  await page.getByText("Cédula o RUC", { exact: true }).waitFor();
  await foto("03-ficha");
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await page.getByLabel("Correo (opcional)").fill("malo@");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await page.getByText(/El correo no es válido/).waitFor();
  await foto("04-editar-error");
  await page.getByRole("button", { name: "Cancelar" }).click();
  console.log("✓ Ficha y edición con error visible");

  // 4) Exportar lo filtrado.
  const [descarga] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Exportar", exact: true }).click(),
  ]);
  const csv = await readFile(await descarga.path(), "utf8");
  assert.ok(csv.startsWith("\uFEFFid;nombre;telefono;cedula;correo;ciudad\r\n"), csv);
  assert.ok(csv.includes("010203040-0;ana@example.com;Cuenca"), csv);
  assert.ok(csv.includes(`593 98 1${cola.slice(1, 3)} `), csv);
  assert.equal(csv.trim().split("\r\n").length, 3, "solo las dos que coinciden");
  await foto("05-exportar");
  console.log("✓ Exportación filtrada");

  // 5) Reimportar sin cambios, y luego editado; una celda mala avisa.
  async function importar(texto, { actualizar = true, captura } = {}) {
    await page.getByRole("button", { name: "Importar", exact: true }).first().click();
    const dialogo = page.getByRole("dialog", { name: "Importar contactos" });
    await dialogo.locator('input[type="file"]').setInputFiles({
      name: "contactos.csv", mimeType: "text/csv", buffer: Buffer.from(texto, "utf8"),
    });
    await dialogo.getByText("se pueden importar").waitFor();
    if (actualizar) await dialogo.getByLabel(/Actualizar también/).check();
    if (captura) await foto(captura);
    const [r] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith("/api/contacts/import")),
      dialogo.getByRole("button", { name: /^Importar \d/ }).click(),
    ]);
    const json = await r.json();
    assert.equal(r.status(), 200, JSON.stringify(json));
    if (captura) await foto(`${captura}-resultado`);
    await page.reload();
    return json;
  }
  const antes = await buscar(CEDULA);
  let res = await importar(csv);
  assert.deepEqual([res.created, res.existing, res.updated, res.skipped], [0, 2, 0, []]);
  assert.deepEqual(await buscar(CEDULA), antes);
  const editado = csv.replace("ana@example.com;Cuenca", ";Loja").replace("010203040-0;ana@", "1,79E+12;ana@");
  res = await importar(editado, { captura: "06-importar" });
  assert.equal(res.created, 0);
  assert.ok(res.updated >= 1, JSON.stringify(res));
  const despues = await buscar(CEDULA);
  assert.equal(despues.length, 2, "una celda vacía o mala no borra la cédula");
  assert.ok(despues.some((c) => c.city === "Loja" && c.email === "ana@example.com"), "la celda vacía no borra el correo");
  console.log("✓ Exportar → importar conserva; vacío no borra");

  // 6) Panel de la Bandeja.
  const pn = `PN-DC-${run}`;
  await api("PUT", "/api/settings/whatsapp", { wabaId: `WABA-${run}`, phoneNumberId: pn, token: "tok-e2e-datos" });
  await api("POST", "/api/dev/wa-mock/inbound", {
    phoneNumberId: pn, from: `593981${cola.slice(1)}`, name: ANA, text: "Hola", waMessageId: `wamid.dc.${run}`,
  });
  const contacto = despues.find((c) => c.name === ANA);
  await page.goto(`${base}/inbox?contact=${contacto.id}`);
  await cerrarAvisoEsperando(page);
  const seccion = page.getByRole("button", { name: /Datos del cliente/ });
  await seccion.click();
  await page.getByLabel("Ciudad (opcional)").fill("Quito");
  await page.getByRole("button", { name: "Guardar datos" }).click();
  await page.getByRole("button", { name: "Guardar datos" }).and(page.locator(":disabled")).waitFor();
  assert.equal((await api("GET", `/api/contacts/${contacto.id}`)).contact.city, "Quito");
  await foto("07-bandeja");
  console.log("✓ Datos del cliente en la Bandeja");

  // 7) Nota del seguimiento de cobro.
  const { item } = await api("POST", "/api/inventory", {
    sku: `DC-${run}`, name: "Artículo de datos", unit: "pieza", priceMinor: 1000, taxRateBps: null, stock: 5,
  }, 201);
  const { order } = await api("POST", "/api/orders", { contactId: contacto.id, lines: [{ inventoryItemId: item.id, quantity: 1 }] }, 201);
  await api("POST", `/api/orders/${order.id}/confirm`);
  async function abrirCobro() {
    await page.goto(`${base}/orders?pedido=${order.id}`);
    await cerrarAvisoEsperando(page);
    const cajon = page.getByRole("dialog", { name: "Pedido", exact: true });
    await cajon.getByRole("tablist", { name: "Detalle del pedido" }).getByRole("tab", { name: "Cobro", exact: true }).click();
    return cajon.getByRole("region", { name: "Seguimiento de cobro" });
  }
  let s = await abrirCobro();
  await s.getByText("no se envía ningún mensaje al cliente").waitFor();
  await s.getByLabel("Fecha de seguimiento", { exact: true }).fill("2030-01-15");
  await s.getByLabel("Nota (opcional)").fill("Paga el viernes");
  await s.getByRole("button", { name: "Guardar fecha" }).click();
  await page.getByText("Seguimiento de cobro guardado.").waitFor();
  s = await abrirCobro();
  assert.equal(await s.getByLabel("Nota (opcional)").inputValue(), "Paga el viernes");
  await s.scrollIntoViewIfNeeded();
  await foto("08-nota-cobro");
  await s.getByLabel("Nota (opcional)").fill("Paga el lunes");
  await s.getByRole("button", { name: "Guardar nota" }).click();
  await s.getByRole("button", { name: "Quitar fecha" }).click();
  await s.getByText("Sin fecha de seguimiento.").waitFor();
  assert.equal((await api("GET", `/api/orders/${order.id}`)).order.paymentFollowUpNote, null);
  console.log("✓ Nota de cobro: guardar, editar y borrar con la fecha");

  assert.deepEqual(errores, []);
  fallo = false;
} finally {
  await cerrarNavegador(browser, fallo);
}
console.log("OK e2e-datos-cliente");
