/**
 * 088 — Recorrido de Inventario por Playwright y comprobación de efectos por API.
 * BASE_URL=http://localhost:3104 E2E_EMAIL=... E2E_PASSWORD=... pnpm e2e inventario-reposicion
 * E2E_CAPTURA_REPONER=<ruta.png> guarda una captura opcional del diálogo.
 * Solo una instancia de pruebas local con PEDIDOS=on. Crea un artículo de prueba.
 */
import assert from "node:assert/strict";
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";
import { estadoDesdeCookie, obtenerSesion } from "./aux-sesion.mjs";
import { esperarSinCarga } from "./aux-pedidos-cajones.mjs";

const base = new URL(process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3104");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname), "Usa una instancia local de pruebas.");
assert.ok(process.env.E2E_EMAIL && process.env.E2E_PASSWORD, "Faltan las credenciales de la instancia de pruebas.");
const sesion = await obtenerSesion({
  base: base.origin,
  email: process.env.E2E_EMAIL,
  password: process.env.E2E_PASSWORD,
  crear: false,
});

const browser = await lanzarNavegador();
let fallo = true;
try {
  const ctx = await browser.newContext({
    baseURL: base.origin,
    viewport: { width: 1440, height: 920 },
    storageState: estadoDesdeCookie(base.origin, sesion.cookie),
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);

  const sku = `REP-QA-${Date.now()}`;
  const nombre = `Tubo QA ${sku}`;
  const descripcion = "Tubo de prueba para reposición.";

  await page.goto("/inventory");
  await page.getByRole("radio", { name: "Lista", exact: true }).click();
  await page.getByRole("button", { name: "Agregar artículo", exact: true }).first().click();
  const alta = page.getByRole("dialog", { name: "Agregar artículo" });
  await alta.getByLabel("SKU", { exact: true }).fill(sku);
  await alta.getByLabel("Nombre", { exact: true }).fill(nombre);
  await alta.getByLabel("Descripción (opcional)", { exact: true }).fill(descripcion);
  await alta.getByLabel(/^Precio/).fill("10");
  const iva = alta.getByRole("combobox", { name: "IVA (opcional)" });
  const desglose = alta.getByLabel("Desglose del precio");
  assert.equal(await iva.inputValue(), "", "IVA sin definir de inicio");
  await desglose.getByText("Sin definir", { exact: true }).waitFor();
  assert.equal(await alta.getByLabel("Tarifa personalizada (%)").count(), 0);
  await iva.selectOption("otro");
  await alta.getByLabel("Tarifa personalizada (%)").fill("100,5");
  await alta.getByRole("button", { name: "Guardar artículo" }).click();
  await alta.getByRole("alert").filter({ hasText: "Escribe una tarifa de 0 a 100" }).waitFor();
  await alta.getByLabel("Tarifa personalizada (%)").fill("12,5");
  await desglose.getByText("USD 11.25", { exact: true }).waitFor();
  await iva.selectOption("1500");
  await desglose.getByText("USD 11.50", { exact: true }).waitFor();
  await alta.getByLabel("Stock mínimo", { exact: true }).fill("2");
  const creado = page.waitForResponse((r) => r.url().endsWith("/api/inventory") && r.request().method() === "POST");
  await alta.getByRole("button", { name: "Guardar artículo" }).click();
  const res = await creado;
  assert.equal(res.status(), 201, await res.text());
  const { item } = await res.json();
  assert.equal(item.description, descripcion);

  const cargar = async () => (await (await ctx.request.get("/api/inventory")).json()).items.find((i) => i.id === item.id);
  const historial = async () => (await (await ctx.request.get(`/api/inventory/movements?itemId=${item.id}`)).json()).items;
  // Tarjetas: la tarjeta es `li[data-clave]` (su `data-detalle-id` lo lleva «⋮»). Lista: la fila-botón.
  const fila = page.locator(`li[data-clave="${item.id}"], button[data-detalle-id="${item.id}"]:not([data-puntos])`);
  const buscar = page.getByPlaceholder("Buscar por SKU o producto");
  await buscar.fill(sku);
  await esperarSinCarga(page);
  await fila.waitFor();

  await page.getByRole("radio", { name: "Tabla", exact: true }).click();
  await page.getByRole("button", { name: "Opciones de la tabla" }).click();
  await page.getByRole("menuitem", { name: "Columnas", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: "Precio sin IVA", exact: true }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("columnheader", { name: "Precio sin IVA", exact: true }).waitFor({ state: "hidden" });

  // 128 — Lista y Tarjetas destacan el precio final; base y tarifa van debajo.
  for (const vista of ["Tarjetas", "Lista"]) {
    await page.getByRole("radio", { name: vista, exact: true }).click();
    await fila.getByText("USD 11.50", { exact: true }).waitFor();
    await fila.getByText("Base USD 10.00 · IVA 15 %", { exact: true }).waitFor();
  }
  console.log("✓ Alta con descripción e IVA; Lista y Tarjetas destacan el precio final");

  const agotados = page.getByRole("button", { name: /^Agotados · / });
  await agotados.click();
  await esperarSinCarga(page);
  await fila.waitFor();
  await fila.click();
  const ficha = page.getByRole("dialog").filter({ has: page.getByRole("tab", { name: "Resumen" }) });
  await ficha.getByText(descripcion, { exact: true }).waitFor();
  await ficha.getByText("Agotado", { exact: true }).first().waitFor();
  await ficha.getByRole("tab", { name: "Editar" }).click();
  await ficha.getByLabel("Descripción (opcional)", { exact: true }).fill(`${descripcion} Editada.`);
  await ficha.getByRole("button", { name: "Guardar", exact: true }).click();
  await ficha.waitFor({ state: "hidden" });
  assert.equal((await cargar()).description, `${descripcion} Editada.`);
  console.log("✓ La ficha muestra el estado y permite editar la descripción");

  // 128 — Reabrir sin pérdida, 0 % distinto de sin definir, filtro y móvil.
  const patch = async (taxRateBps) => assert.equal((await ctx.request.patch(`/api/inventory/${item.id}`, { data: { taxRateBps }, headers: { origin: base.origin } })).status(), 200);
  const filtrados = async (valor) => (await (await ctx.request.get(`/api/inventory?q=${sku}&iva=${valor}`)).json()).items.length;
  for (const [taxRateBps, opcion, texto, clave] of [[1250, "otro", "12.5", "otro"], [0, "0", null, "0"], [null, "", null, "sin"]]) {
    await patch(taxRateBps);
    for (const otra of ["sin", "0", "1500", "otro"]) assert.equal(await filtrados(otra), otra === clave ? 1 : 0, `filtro ${otra} con ${taxRateBps}`);
    await page.reload();
    await buscar.fill(sku);
    await esperarSinCarga(page);
    await fila.click();
    await ficha.getByRole("tab", { name: "Editar" }).click();
    assert.equal(await ficha.getByRole("combobox", { name: "IVA (opcional)" }).inputValue(), opcion);
    if (texto) assert.equal(await ficha.getByLabel("Tarifa personalizada (%)").inputValue(), texto);
    else assert.equal(await ficha.getByLabel("Tarifa personalizada (%)").count(), 0);
    assert.equal(await ficha.getByRole("button", { name: "Guardar", exact: true }).isDisabled(), true, "reabrir no ensucia");
    await page.keyboard.press("Escape");
    await ficha.waitFor({ state: "hidden" });
  }
  await page.getByLabel("IVA sin definir").first().waitFor();
  await page.setViewportSize({ width: 375, height: 800 });
  await fila.click();
  await ficha.getByRole("tab", { name: "Editar" }).click();
  await ficha.getByLabel("Desglose del precio").waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "sin desplazamiento horizontal a 375 px");
  if (process.env.E2E_CAPTURA_IVA) await page.screenshot({ path: process.env.E2E_CAPTURA_IVA });
  await page.keyboard.press("Escape");
  await ficha.waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 1440, height: 920 });
  await patch(1500);
  console.log("✓ IVA personalizado, 0 % y sin definir se reabren y filtran por separado; móvil sin desborde");

  const opcionesFila = page.getByRole("button", { name: `Opciones de ${nombre}`, exact: true });
  async function reponer() {
    await opcionesFila.click();
    await page.getByRole("menuitem", { name: "Reponer", exact: true }).click();
    return page.getByRole("dialog", { name: "Reponer artículo" });
  }
  let dialogo = await reponer();
  await dialogo.getByLabel("Tipo de reposición").and(page.locator(":focus")).waitFor();
  await page.keyboard.press("Escape");
  await dialogo.waitFor({ state: "hidden" });
  await opcionesFila.and(page.locator(":focus")).waitFor();
  console.log("✓ Reponer recibe el foco inicial; Escape lo devuelve a Opciones de la fila");

  dialogo = await reponer();
  if (process.env.E2E_CAPTURA_REPONER) {
    await page.screenshot({ path: process.env.E2E_CAPTURA_REPONER, animations: "disabled" });
  }
  await dialogo.getByRole("button", { name: "Guardar fecha" }).click();
  await dialogo.getByRole("alert").getByText("Ingresa una fecha de reposición válida.").waitFor();
  const rechazada = await ctx.request.post(`/api/inventory/${item.id}/restock`, {
    data: { modo: "planificar", fecha: "2028-02-30" },
  });
  assert.equal(rechazada.status(), 422);
  assert.match((await rechazada.json()).error.message, /fecha de reposición válida/);
  assert.equal((await cargar()).restockDate, null);
  assert.equal((await historial()).length, 0);
  console.log("✓ Fecha inválida: error claro en UI y 422 en API, sin cambios");

  await dialogo.getByLabel("Fecha de reposición").fill("2028-02-29");
  await dialogo.getByRole("button", { name: "Guardar fecha" }).click();
  await fila.getByText("Reposición: 29 feb, 2028").waitFor();
  assert.equal((await cargar()).stock, 0);
  assert.equal((await historial()).length, 0);

  const filtroFecha = page.getByRole("complementary", { name: "Filtros" }).getByLabel("Fecha de reposición");
  await filtroFecha.fill("2028-03-01");
  await esperarSinCarga(page);
  await fila.waitFor({ state: "hidden" });
  await filtroFecha.fill("2028-02-29");
  await esperarSinCarga(page);
  await fila.waitFor();
  console.log("✓ Planificar guarda la fecha sin mover stock; el filtro compara el día exacto");

  dialogo = await reponer();
  await dialogo.getByLabel("Tipo de reposición").selectOption("llegada");
  await dialogo.getByLabel("Fecha de reposición").fill("2028-03-02");
  await dialogo.getByLabel("Cantidad recibida").fill("0");
  await dialogo.getByRole("button", { name: "Registrar llegada" }).click();
  await dialogo.getByRole("alert").getByText("La cantidad debe ser mayor que cero.").waitFor();
  await dialogo.getByLabel("Cantidad recibida").and(page.locator(":focus")).waitFor();
  assert.equal(await dialogo.getByLabel("Cantidad recibida").getAttribute("aria-invalid"), "true");
  assert.equal((await cargar()).stock, 0);
  assert.equal((await cargar()).restockDate, "2028-02-29");
  await dialogo.getByLabel("Cantidad recibida").fill("2");
  await dialogo.getByRole("button", { name: "Registrar llegada" }).click();
  await page.getByText("Llegada registrada. Se actualizó la existencia.").waitFor();
  await filtroFecha.fill("");
  await esperarSinCarga(page);
  await page.getByRole("button", { name: /^Bajo stock · / }).click();
  await esperarSinCarga(page);
  await fila.getByText("Reposición: 2 mar, 2028").waitFor();
  const actualizado = await cargar();
  assert.equal(actualizado.stock, 2);
  assert.equal(actualizado.restockDate, "2028-03-02");
  const movimientos = await historial();
  assert.equal(movimientos.length, 1);
  assert.equal(movimientos[0].kind, "ajuste");
  assert.equal(movimientos[0].quantityDelta, 2);
  assert.equal(movimientos[0].stockAfter, 2);
  await fila.click();
  const fechaFicha = ficha.locator('time[datetime="2028-03-02"]');
  await fechaFicha.waitFor();
  assert.equal(await fechaFicha.textContent(), "2 mar, 2028");
  await ficha.getByRole("tab", { name: "Historial" }).click();
  await ficha.getByRole("cell", { name: "Llegada por reposición (2028-03-02)", exact: true }).waitFor();
  console.log("✓ Llegada: cantidad inválida rechazada; después, stock +2, un movimiento y fecha visible en ficha");
  fallo = false;
} finally {
  await cerrarNavegador(browser, { fallo, nombre: "inventario-reposicion" });
}
