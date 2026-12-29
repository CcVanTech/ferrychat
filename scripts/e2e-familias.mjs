/**
 * 093 — Organización y familias, en la UI real sobre una instancia local descartable.
 * Deja datos QA. Receta y pasos: tests/e2e/us-familias.md.
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";
import { estadoDesdeCookie, obtenerSesion } from "./aux-sesion.mjs";

const base = process.env.APP_BASE_URL;
if (!base || !["127.0.0.1", "localhost", "[::1]"].includes(new URL(base).hostname) ||
    process.env.E2E_FAMILIAS_SOLO_PRUEBA !== "1") {
  throw new Error("Usa una instancia local descartable y fija E2E_FAMILIAS_SOLO_PRUEBA=1.");
}
const email = process.env.E2E_EMAIL ?? "familias-qa@ferrychat.test";
const password = process.env.E2E_PASSWORD ?? "familias-qa-local-093";
const capturas = process.env.CAPTURAS_DIR;
if (capturas) await mkdir(capturas, { recursive: true });
const browser = await lanzarNavegador();
let fallo = true;
const sufijo = Date.now().toString(36);
const nombres = ["Herramientas", "Eléctricas", "Taladros", "Percusión", "Accesorios"].map((n) => `${n} ${sufijo}`);
const destino = `Destino ${sufijo}`;
const articulo = `Bosque ${sufijo}`;
const sku = `QA-${sufijo}`;
const ruta = nombres.join(" › ");
const sesion = await obtenerSesion({ base, email, password, nombre: "Dueña QA Familias" });

try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    storageState: estadoDesdeCookie(base, sesion.cookie),
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15_000);
  const errores = [];
  p.on("pageerror", (e) => errores.push(e.message));
  const api = (camino) => `${base}/api/inventory${camino}`;
  const boton = (nombre, raiz = p) => raiz.getByRole("button", { name: nombre, exact: true });
  const tab = (name) => p.getByRole("tab", { name, exact: true });
  async function familias() {
    const r = await ctx.request.get(api("/families"));
    assert(r.ok(), `${r.status()} listando familias`);
    return (await r.json()).families;
  }
  async function crear(n, padre) {
    await boton(padre ? `Agregar subfamilia a ${padre}` : "Nueva familia").click();
    const modal = p.getByRole("dialog", { name: "Nueva familia" });
    await modal.getByLabel("Nombre").fill(n);
    if (padre) assert.match(await modal.locator("select option:checked").textContent(), new RegExp(padre));
    await boton("Guardar familia", modal).click();
    await modal.waitFor({ state: "hidden" });
    await p.getByText(n, { exact: true }).waitFor();
  }

  await p.goto(`${base}/inventory?vista=categorias`);
  await p.getByRole("heading", { name: "Inventario", exact: true }).waitFor();
  await tab("Categorías").and(p.locator('[aria-selected="true"]')).waitFor();
  await tab("Categorías").focus();
  await p.keyboard.press("ArrowLeft");
  await tab("Familias").and(p.locator('[aria-selected="true"]:focus')).waitFor();
  for (const [i, n] of nombres.entries()) await crear(n, nombres[i - 1]);
  await crear(destino);
  await boton(`Plegar ${nombres[0]}`).focus();
  await p.keyboard.press("Enter");
  await boton(`Ver artículos de ${ruta}`).waitFor({ state: "hidden" });
  await p.keyboard.press("Enter");
  await boton(`Ver artículos de ${ruta}`).waitFor();
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "Sin desborde horizontal");
  if (capturas) await p.screenshot({ path: join(capturas, "093-arbol-movil.png") });
  console.log("✓ URL anterior, pestañas por teclado y expansión de cinco niveles en móvil");

  await tab("Artículos").click();
  await p.getByRole("button", { name: "Agregar artículo", exact: true }).first().click();
  const alta = p.getByRole("dialog", { name: "Agregar artículo" });
  await alta.getByLabel("SKU", { exact: true }).fill(sku);
  await alta.getByLabel("Nombre", { exact: true }).fill(articulo);
  await alta.getByLabel(/^Precio/).fill("10");
  await alta.getByRole("spinbutton", { name: "Existencia inicial", exact: true }).fill("3");
  await alta.getByRole("combobox", { name: "Familia (opcional)", exact: true }).selectOption({ label: ruta });
  await alta.locator("p").filter({ hasText: ruta }).waitFor();
  await boton("Guardar artículo", alta).click();
  await alta.waitFor({ state: "hidden" });
  const inventario = await ctx.request.get(api(""));
  const item = (await inventario.json()).items.find((i) => i.sku === sku);
  assert(item, "Alta persistida");
  const fs = await familias();
  assert.equal(item.familyId, fs.find((f) => f.name === nombres.at(-1)).id);
  const otra = await ctx.request.post(api(""), { data: { sku: `${sku}-OTRO`, name: `Fuera ${sufijo}`, unit: "pieza", priceMinor: 100 } });
  assert(otra.ok());

  await tab("Organización").click();
  const botonRama = boton(`Ver artículos de ${nombres[0]}`);
  const filaRama = p.getByRole("listitem").filter({ has: botonRama });
  await filaRama.getByText("0 en esta familia · 1 en la rama").waitFor();
  await botonRama.click();
  const abrirArticulo = p.locator(`button[data-detalle-id="${item.id}"]`);
  await abrirArticulo.waitFor();
  await p.locator(`button[data-detalle-id="${(await otra.json()).item.id}"]`).waitFor({ state: "hidden" });
  // En Tarjetas, quien administra abre el detalle desde «⋮» (tocar la tarjeta selecciona).
  const verDetalle = async () => {
    await abrirArticulo.click();
    await p.getByRole("menuitem", { name: "Ver detalle", exact: true }).click();
  };
  await verDetalle();
  const detalle = p.getByRole("button", { name: "Cerrar detalle" });
  await p.locator("dd").filter({ hasText: ruta }).waitFor();
  await tab("Editar").click();
  const selector = p.getByLabel("Familia", { exact: true });
  await selector.selectOption({ label: nombres.slice(0, 2).join(" › ") });
  await detalle.click();
  const cambios = p.getByRole("alertdialog", { name: "Hay cambios sin guardar" });
  await cambios.waitFor();
  await boton("Seguir editando", cambios).click();
  await boton("Guardar").click();
  await detalle.waitFor({ state: "hidden" });
  console.log("✓ Alta con ruta completa, filtro de rama y asignación intermedia que protege el borrador");

  await tab("Organización").click();
  await boton(`Editar ${nombres[0]}`).click();
  const edicion = p.getByRole("dialog", { name: "Editar familia" });
  assert.equal(await edicion.getByLabel("Familia superior").locator("option").filter({ hasText: nombres.at(-1) }).count(), 0);
  await boton("Cancelar", edicion).click();
  await boton(`Eliminar ${nombres[0]}`).click();
  const eliminar = p.getByRole("alertdialog", { name: `Eliminar «${nombres[0]}»` });
  await eliminar.getByText("5 familias").waitFor();
  await eliminar.getByText("1 artículo", { exact: true }).waitFor();
  assert(await boton("Eliminar rama", eliminar).isDisabled(), "Es obligatorio elegir destino");
  assert.equal(await eliminar.getByLabel("Destino de los artículos").locator("option").filter({ hasText: nombres.at(-1) }).count(), 0);
  await eliminar.getByLabel("Destino de los artículos").selectOption({ label: destino });
  const incorporado = await ctx.request.post(api(""), { data: {
    sku: `${sku}-ENTRA`, name: "Asignado durante la confirmación", unit: "pieza", priceMinor: 100, familyId: item.familyId,
  } });
  assert(incorporado.ok());
  await boton("Eliminar rama", eliminar).click();
  await eliminar.getByRole("alert").getByText(/La rama cambió/).waitFor();
  await eliminar.getByText("2 artículos", { exact: true }).waitFor();
  assert(await boton("Eliminar rama", eliminar).isDisabled(), "Al cambiar los conteos hay que elegir el destino otra vez");
  await eliminar.getByLabel("Destino de los artículos").selectOption({ label: destino });
  if (capturas) await p.screenshot({ path: join(capturas, "093-confirmar-movil.png") });
  await boton("Eliminar rama", eliminar).click();
  await eliminar.waitFor({ state: "hidden" });
  await p.getByText("Rama eliminada. No se borró ningún artículo.").waitFor();
  // La lista filtrada se vuelve a cargar al llegar y un menú «⋮» abierto antes se cierra con ella:
  // se espera a que estén sus dos artículos y el recuento.
  const cargada = p.waitForResponse((r) => r.url().includes("/api/inventory?") && r.url().includes("familia="));
  await boton(`Ver artículos de ${destino}`).click();
  await cargada;
  await p.getByText("Asignado durante la confirmación").waitFor();
  await p.getByText("2 de 3").first().waitFor();
  await verDetalle();
  await p.locator("dd").filter({ hasText: destino }).waitFor();
  const fin = (await (await ctx.request.get(api(""))).json()).items.find((i) => i.id === item.id);
  assert.equal(fin.stock, 3);
  assert.equal(fin.familyId, fs.find((f) => f.name === destino).id);
  assert.deepEqual(errores, []);
  console.log("✓ Destino obligatorio fuera de rama, reasignación visible, stock íntegro y sin errores JS");
  fallo = false;
} finally {
  await cerrarNavegador(browser, { fallo, nombre: "familias" });
}
