/**
 * 096 — Íconos opcionales en familias y subfamilias, en la UI real sobre una
 * instancia local descartable con datos sintéticos. Deja datos QA.
 * Receta y pasos: tests/e2e/us-familias-iconos.md.
 *
 * Uso:
 *   APP_BASE_URL=http://127.0.0.1:3097 E2E_FAMILIAS_ICONOS_SOLO_PRUEBA=1 \
 *     CAPTURAS_DIR=docs/evidencia/096 node scripts/e2e-familias-iconos.mjs
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";
import { estadoDesdeCookie, obtenerSesion } from "./aux-sesion.mjs";

const base = process.env.APP_BASE_URL;
if (!base || !["127.0.0.1", "localhost", "[::1]"].includes(new URL(base).hostname) ||
    process.env.E2E_FAMILIAS_ICONOS_SOLO_PRUEBA !== "1") {
  throw new Error("Usa una instancia local descartable y fija E2E_FAMILIAS_ICONOS_SOLO_PRUEBA=1.");
}
const email = process.env.E2E_EMAIL ?? "familias-iconos-qa@ferrychat.test";
const password = process.env.E2E_PASSWORD ?? "familias-iconos-qa-local-096";
const capturas = process.env.CAPTURAS_DIR;
if (capturas) await mkdir(capturas, { recursive: true });
const browser = await lanzarNavegador();
let fallo = true;
const sufijo = Date.now().toString(36);
const nombres = ["Herramientas", "Eléctricas", "Taladros", "Percusión", "Accesorios"].map((n) => `${n} ${sufijo}`);
const ruta = nombres.join(" › ");
const rutaProfunda = ruta;
const rutaParcial = (hasta) => nombres.slice(0, hasta).join(" › ");
const sesion = await obtenerSesion({ base, email, password, nombre: "Dueña QA Familias Iconos" });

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

  const api = (camino = "") => `${base}/api/inventory${camino}`;
  const boton = (nombre, raiz = p) => raiz.getByRole("button", { name: nombre, exact: true });
  const radio = (nombre, raiz = p) => raiz.getByRole("radio", { name: nombre, exact: true });
  const tab = (name) => p.getByRole("tab", { name, exact: true });
  const familias = async () => {
    const r = await ctx.request.get(api("/families"));
    assert(r.ok(), `${r.status()} listando familias`);
    return (await r.json()).families;
  };
  const familiaPorNombre = async (nombre) => {
    const f = (await familias()).find((x) => x.name === nombre);
    assert(f, `La familia ${nombre} existe en la API`);
    return f;
  };
  async function abrirTabFamilias() {
    await p.goto(`${base}/inventory?vista=organizacion`);
    await p.getByRole("heading", { name: "Inventario", exact: true }).waitFor();
    await p.getByRole("heading", { name: "Familias y subfamilias" }).waitFor();
  }
  async function esperarFila(nombre, rutaEsperada) {
    const botonFila = boton(`Ver artículos de ${rutaEsperada}`);
    await botonFila.waitFor();
    return p.getByRole("listitem").filter({ has: botonFila });
  }

  await abrirTabFamilias();

  // 1. Crear una cadena de cinco niveles. La raíz lleva ícono de la lista
  // (elegido también con flechas de teclado); las intermedias, sin ícono.
  for (const [i, nombre] of nombres.entries()) {
    const padre = i > 0 ? nombres[i - 1] : null;
    await boton(padre ? `Agregar subfamilia a ${padre}` : "Nueva familia").click();
    const modal = p.getByRole("dialog", { name: "Nueva familia" });
    await modal.getByLabel("Nombre").fill(nombre);
    if (padre) assert.match(await modal.getByLabel("Familia superior").locator("option:checked").textContent(), new RegExp(padre));
    if (i === 0) {
      await radio("Ícono de lista", modal).click();
      await radio("Martillo", modal).focus();
      await p.keyboard.press("ArrowRight");
      await radio("Llave", modal).waitFor();
      assert.equal(await radio("Llave", modal).getAttribute("aria-checked"), "true", "la flecha derecha elige el siguiente ícono");
      await p.keyboard.press("ArrowLeft");
      assert.equal(await radio("Martillo", modal).getAttribute("aria-checked"), "true", "la flecha izquierda vuelve al ícono");
      await radio("Martillo", modal).click();
    } else {
      await radio("Sin ícono", modal).click();
    }
    await boton("Guardar familia", modal).click();
    await modal.waitFor({ state: "hidden" });
    const fila = await esperarFila(nombre, rutaParcial(i + 1));
    if (i === 0) {
      await fila.locator('[data-icono-familia="icono"]').waitFor();
      const raiz = await familiaPorNombre(nombre);
      assert.equal(raiz.icon, "hammer");
    } else {
      await fila.locator('[data-icono-familia="ninguno"]').waitFor();
      assert.equal((await familiaPorNombre(nombre)).icon, null);
    }
  }
  const profunda = await familiaPorNombre(nombres.at(-1));
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "Sin desborde horizontal");
  if (capturas) await p.screenshot({ path: join(capturas, "096-arbol-movil.png") });
  console.log("✓ Cinco niveles creados; raíz con ícono de lista (teclado) y fallback neutro en el resto");

  // 2. Editar la familia profunda: escoger ícono de lista, recargar y comprobar
  // árbol + API + selector de familia de artículos.
  await boton(`Editar ${nombres.at(-1)}`).scrollIntoViewIfNeeded();
  await boton(`Editar ${nombres.at(-1)}`).click();
  let edicion = p.getByRole("dialog", { name: "Editar familia" });
  await radio("Ícono de lista", edicion).click();
  await radio("Taladro", edicion).click();
  await boton("Guardar familia", edicion).click();
  await edicion.waitFor({ state: "hidden" });
  await esperarFila(nombres.at(-1), rutaProfunda);
  const filaProfunda = p.getByRole("listitem").filter({ has: boton(`Ver artículos de ${rutaProfunda}`) });
  await filaProfunda.locator('[data-icono-familia="icono"]').waitFor();
  assert.equal((await familiaPorNombre(nombres.at(-1))).icon, "drill");

  await p.reload();
  await p.getByRole("heading", { name: "Familias y subfamilias" }).waitFor();
  await esperarFila(nombres.at(-1), rutaProfunda);
  await p.getByRole("listitem").filter({ has: boton(`Ver artículos de ${rutaProfunda}`) })
    .locator('[data-icono-familia="icono"]').waitFor();
  assert.equal((await familiaPorNombre(nombres.at(-1))).icon, "drill", "persiste tras recargar");

  async function abrirSelectorArticulo() {
    await tab("Artículos").click();
    await p.getByRole("heading", { name: "Inventario", exact: true }).waitFor();
    await boton("Agregar artículo").first().click();
    const alta = p.getByRole("dialog", { name: "Agregar artículo" });
    await alta.waitFor();
    // El botón «Más información sobre Familia (opcional)» contiene la etiqueta.
    return { alta, selector: alta.getByLabel("Familia (opcional)", { exact: true }) };
  }

  {
    const { alta, selector } = await abrirSelectorArticulo();
    assert.equal(await selector.locator(`option[value="${profunda.id}"]`).textContent(), rutaProfunda);
    await selector.selectOption(profunda.id);
    await alta.locator('[data-icono-familia="icono"]').waitFor();
    await alta.locator("p").filter({ hasText: rutaProfunda }).waitFor();
    await boton("Cancelar", alta).click();
    await alta.waitFor({ state: "hidden" });
  }
  console.log("✓ Ícono de lista en la familia profunda: persiste y se ve en la opción/control del selector");

  // 3. Cambiar la familia profunda a emoji (búsqueda y teclado), recargar y
  // comprobar árbol, API y etiqueta de la opción del selector.
  await tab("Organización").click();
  await p.getByRole("heading", { name: "Familias y subfamilias" }).waitFor();
  await boton(`Editar ${nombres.at(-1)}`).click();
  edicion = p.getByRole("dialog", { name: "Editar familia" });
  await radio("Emoji", edicion).click();
  const buscar = edicion.getByLabel("Buscar emojis");
  await buscar.fill("pulgar");
  await buscar.press("Enter");
  await edicion.waitFor({ state: "visible" });
  await radio("Emoji: Pulgar arriba", edicion).click();
  await boton("Guardar familia", edicion).click();
  await edicion.waitFor({ state: "hidden" });
  const filaEmoji = p.getByRole("listitem").filter({ has: boton(`Ver artículos de ${rutaProfunda}`) });
  await filaEmoji.locator('[data-icono-familia="emoji"]').filter({ hasText: "👍" }).waitFor();
  assert.equal((await familiaPorNombre(nombres.at(-1))).icon, "👍");

  await p.reload();
  await p.getByRole("heading", { name: "Familias y subfamilias" }).waitFor();
  await p.getByRole("listitem").filter({ has: boton(`Ver artículos de ${rutaProfunda}`) })
    .locator('[data-icono-familia="emoji"]').filter({ hasText: "👍" }).waitFor();
  assert.equal((await familiaPorNombre(nombres.at(-1))).icon, "👍", "el emoji persiste tras recargar");
  if (capturas) await p.screenshot({ path: join(capturas, "096-arbol-emoji-movil.png") });

  {
    const { alta, selector } = await abrirSelectorArticulo();
    assert.equal(await selector.locator(`option[value="${profunda.id}"]`).textContent(), `👍 ${rutaProfunda}`);
    await selector.selectOption(profunda.id);
    await alta.locator("p").filter({ hasText: rutaProfunda }).waitFor();
    assert.equal(await alta.locator('[data-icono-familia="emoji"]').count(), 0, "el emoji va en la etiqueta de la opción, no duplicado");
    await boton("Cancelar", alta).click();
    await alta.waitFor({ state: "hidden" });
  }
  console.log("✓ Emoji en la familia profunda: búsqueda, recarga y opción del selector con emoji + ruta");

  // 4. Quitar el ícono: null en API, fallback neutro en árbol y selector.
  await tab("Organización").click();
  await p.getByRole("heading", { name: "Familias y subfamilias" }).waitFor();
  await boton(`Editar ${nombres.at(-1)}`).click();
  edicion = p.getByRole("dialog", { name: "Editar familia" });
  await radio("Sin ícono", edicion).click();
  await boton("Guardar familia", edicion).click();
  await edicion.waitFor({ state: "hidden" });
  await p.getByRole("listitem").filter({ has: boton(`Ver artículos de ${rutaProfunda}`) })
    .locator('[data-icono-familia="ninguno"]').waitFor();
  assert.equal((await familiaPorNombre(nombres.at(-1))).icon, null);

  await p.reload();
  await p.getByRole("heading", { name: "Familias y subfamilias" }).waitFor();
  await p.getByRole("listitem").filter({ has: boton(`Ver artículos de ${rutaProfunda}`) })
    .locator('[data-icono-familia="ninguno"]').waitFor();
  assert.equal((await familiaPorNombre(nombres.at(-1))).icon, null, "quitar el ícono persiste tras recargar");

  {
    const { alta, selector } = await abrirSelectorArticulo();
    assert.equal(await selector.locator(`option[value="${profunda.id}"]`).textContent(), rutaProfunda);
    await selector.selectOption(profunda.id);
    await alta.locator('[data-icono-familia="ninguno"]').waitFor();
    await alta.locator("p").filter({ hasText: rutaProfunda }).waitFor();
    await boton("Cancelar", alta).click();
    await alta.waitFor({ state: "hidden" });
  }
  await tab("Organización").click();
  await p.getByRole("heading", { name: "Familias y subfamilias" }).waitFor();

  // El nombre sigue siendo el texto accesible de la acción, sin el ícono.
  assert.equal(await p.getByRole("button", { name: `Ver artículos de ${rutaProfunda}`, exact: true }).count(), 1);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "Sin desborde al final");
  assert.deepEqual(errores, []);
  console.log("✓ Quitar ícono: null tras recargar, fallback en árbol y selector, nombre accesible intacto y sin errores JS");
  fallo = false;
} finally {
  await cerrarNavegador(browser, { fallo, nombre: "familias-iconos" });
}
