/**
 * Self-test E2E — 124: actividad del negocio. Guion: tests/e2e/us-actividad.md.
 * Contra una app viva con mocks, `PEDIDOS=on` y `API_V1=on`. Solo datos
 * ficticios. `--capturas=<carpeta>` guarda las pantallas.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";
import { primeraEntrada, temporalDe } from "./aux-primera-entrada.mjs";

const base = (process.env.APP_BASE_URL ?? "").replace(/\/$/, "");
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const carpeta = process.argv.find((a) => a.startsWith("--capturas="))?.slice("--capturas=".length);
if (carpeta) mkdirSync(carpeta, { recursive: true });

const sufijo = Date.now().toString(36);
const ARTICULO = `Cemento ficticio ${sufijo}`;
const SUPERVISORA = { name: `Prueba Supervisora ${sufijo}`, email: `super-${sufijo}@ejemplo.test`, password: "clave-ficticia-123" };
/** Centinelas: nada de esto puede salir en la respuesta ni en la pantalla. */
const SENSIBLE = [email, SUPERVISORA.email, "990001234", "DIRECCION_CENTINELA", "NOTA_CENTINELA", "CLAVE_CENTINELA", "vk_"];

let browser;
let fallo = true;
const paso = (t) => console.log(`✓ ${t}`);

async function sesion() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const api = async (metodo, ruta, data, headers = {}) => {
    const r = await ctx.request.fetch(base + ruta, { method: metodo, data, headers: { origin: base, ...headers } });
    return { estado: r.status(), texto: await r.text(), json: () => r.json() };
  };
  return { ctx, api };
}

const sinFugas = (texto, donde) => {
  for (const valor of SENSIBLE) assert.ok(!texto.includes(valor), `${donde}: aparece un dato sensible`);
};

try {
  browser = await lanzarNavegador();
  const dueno = await sesion();
  const alta = await dueno.api("POST", "/api/auth/sign-up/email", { name: "Dana Ficticia", email, password });
  if (alta.estado !== 200) {
    assert.equal((await dueno.api("POST", "/api/auth/sign-in/email", { email, password })).estado, 200, "no pude entrar");
  }

  // Cambios que deben quedar anotados.
  const articulo = await dueno.api("POST", "/api/inventory", {
    sku: `QA-${sufijo}`, name: ARTICULO, unit: "saco", priceMinor: 850, stock: 20, minimumStock: 2, taxRateBps: null,
    description: "NOTA_CENTINELA",
  });
  assert.equal(articulo.estado, 201, articulo.texto);
  const lista = await (await dueno.api("GET", `/api/inventory?q=${sufijo}`)).json();
  const id = (lista.items ?? lista.articulos)[0].id;
  assert.equal((await dueno.api("PATCH", `/api/inventory/${id}`, { priceMinor: 925 })).estado, 200);
  const contacto = await dueno.api("POST", "/api/contacts", { name: "+593 99 000 1234", phone: "593990001234" });
  assert.ok(contacto.estado < 300 || contacto.estado === 409, `contacto: ${contacto.estado} ${contacto.texto}`);

  // API con llave y MCP: el actor es «API».
  const llave = await dueno.api("POST", "/api/settings/api-keys", { name: "CLAVE_CENTINELA", scopes: ["read", "operate", "configure"] });
  assert.ok(llave.estado < 300, `crear llave: ${llave.estado}`);
  const cuerpo = await llave.json();
  const valor = cuerpo.value ?? cuerpo.valor ?? cuerpo.key?.value ?? Object.values(cuerpo).find((v) => typeof v === "string" && v.startsWith("vk_"));
  const auth = { authorization: `Bearer ${valor}` };
  const llaveMcp = await dueno.api("POST", "/api/settings/api-keys", { name: "CLAVE_CENTINELA_MCP", scopes: ["configure"], channel: "mcp" });
  assert.ok(llaveMcp.estado < 300, `crear llave MCP: ${llaveMcp.estado}`);
  const delMcp = (await llaveMcp.json()).secret;
  const porApi = await dueno.api("POST", "/api/v1/quick-replies", { atajo: `api${sufijo}`, texto: "NOTA_CENTINELA" }, auth);
  assert.ok(porApi.estado < 300, `v1: ${porApi.estado} ${porApi.texto}`);
  const porMcp = await dueno.api("POST", "/api/v1/mcp", {
    jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "create_pipeline_stage", arguments: { name: `Etapa MCP ${sufijo}` } },
  }, { authorization: `Bearer ${delMcp}`, accept: "application/json, text/event-stream" });
  assert.equal(porMcp.estado, 200, porMcp.texto);
  const deApi = await (await dueno.api("GET", `/api/settings/activity?limite=100&q=${sufijo}`)).json();
  for (const trozo of [`api${sufijo}`, `Etapa MCP ${sufijo}`]) {
    assert.equal(deApi.eventos.find((e) => e.frase.includes(trozo))?.quien, "API", `actor API en ${trozo}`);
  }
  paso("la API con llave y el MCP quedan anotados como «API»");

  // Admin con perfil: ni API ni página. Sus intentos quedan como rechazos.
  const creada = await dueno.api("POST", "/api/settings/team", { ...SUPERVISORA, password: temporalDe(SUPERVISORA.password), perfil: { tipo: "sistema", clave: "admin" } });
  assert.ok(creada.estado < 300, `alta del admin: ${creada.estado} ${creada.texto}`);
  const admin = await sesion();
  assert.equal(await primeraEntrada(async (ruta, cuerpo) => (await admin.api("POST", ruta, cuerpo)).estado, SUPERVISORA.email, SUPERVISORA.password), 200);
  for (let i = 0; i < 3; i++) assert.equal((await admin.api("GET", "/api/settings/activity")).estado, 403);
  assert.equal((await admin.api("POST", "/api/settings/team/permisos/perfiles", { nombre: "x", concesiones: [] })).estado, 403);
  const pa = await admin.ctx.newPage();
  const respuesta = await pa.goto(`${base}/settings/activity`);
  assert.equal(respuesta.status(), 404, `página para Admin: ${respuesta.status()} ${pa.url()}`);
  assert.equal(await pa.getByRole("searchbox").count(), 0);
  paso("Admin con perfil: 404 en la página y 403 en la API");

  const json = (await dueno.api("GET", "/api/settings/activity?limite=100")).texto;
  sinFugas(json, "JSON");

  const page = await dueno.ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  const foto = async (nombre) => carpeta && page.screenshot({ path: `${carpeta}/${nombre}.png`, animations: "disabled" });
  const abrir = async (ancho, tema = "light") => {
    await page.setViewportSize({ width: ancho, height: 900 });
    // El tema es una cookie de la app, no la preferencia del sistema.
    await dueno.ctx.addCookies([{ name: "ferrychat-theme", value: tema, url: base }]);
    await page.goto(`${base}/settings/activity`);
    assert.equal(await page.locator("html").getAttribute("data-theme"), tema);
    await page.getByRole("button", { name: /intentos rechazados de/ }).first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `desborde a ${ancho}`);
  };
  for (const [ancho, tema] of [[1440, "light"], [740, "light"], [375, "light"], [375, "dark"]]) {
    await abrir(ancho, tema);
    const altos = await Promise.all(
      ["Persona", "Área", "Filtrar por fecha"].map(async (n) => (await page.getByLabel(n, { exact: true }).boundingBox()).height)
    );
    assert.equal(new Set(altos.map(Math.round)).size, 1, `alturas de los filtros a ${ancho}: ${altos}`);
    if (ancho < 640) assert.ok(altos[0] >= 43.5, `filtros de ${altos[0]} px en el teléfono`);
    else assert.ok((await page.getByLabel("Persona", { exact: true }).boundingBox()).width <= 240, "Persona demasiado ancho");
    await foto(`actividad-${ancho}-${tema}`);
  }
  paso("1440, 740 y 375 sin desborde y con los filtros parejos");

  await abrir(1440);
  sinFugas(await page.locator("main").innerText(), "pantalla");
  const grupo = page.getByRole("button", { name: /4 intentos rechazados de Prueba Supervisora/ });
  await grupo.click();
  await page.getByRole("button", { name: /«Consultar auditoría» · 3 veces/ }).waitFor();
  await foto("actividad-grupo");
  paso("los rechazos de una persona van juntos y se despliegan por permiso");

  const fila = page.getByRole("button", { name: new RegExp(`precio o IVA de ${ARTICULO}`) });
  await fila.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("heading", { name: "Cambió el precio o IVA" }).waitFor();
  await page.getByRole("link", { name: "Abrir artículo" }).waitFor();
  await foto("actividad-cajon");
  // Solo lo que pinta esta función: el marco de la app lleva la cuenta propia.
  sinFugas((await page.locator("main").innerHTML()) + (await page.locator("[data-cajon]").innerHTML()), "HTML");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Abrir artículo" }).waitFor({ state: "detached" });
  assert.ok(await fila.evaluate((e) => e === document.activeElement), "el foco no vuelve a la fila");
  paso("Enter abre el detalle con la acción de título y Escape lo cierra");

  // El detalle en el teléfono (pantalla completa) y en escritorio con el tema oscuro.
  for (const [ancho, tema] of [[375, "light"], [1440, "dark"]]) {
    await abrir(ancho, tema);
    await fila.click();
    const cajon = page.getByRole("dialog", { name: "Cambió el precio o IVA" });
    await cajon.getByRole("link", { name: "Abrir artículo" }).waitFor();
    const cerrar = cajon.getByRole("button", { name: "Cerrar detalle" });
    if (ancho < 640) {
      await page.waitForFunction(() => document.querySelector("[data-cajon]").getBoundingClientRect().width === innerWidth);
      assert.ok((await cerrar.boundingBox()).height >= 43.5, "cerrar por debajo de 44 px");
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `desborde del cajón a ${ancho}`);
    await foto(`actividad-cajon-${ancho}-${tema}`);
    await cerrar.click();
    await cajon.waitFor({ state: "detached" });
  }
  paso("el detalle a 375 px y en oscuro, sin desborde");

  await page.getByRole("button", { name: "Solo importantes" }).click();
  await page.waitForURL(/importantes=1/);
  await page.getByRole("searchbox").fill("zzz-no-existe");
  await page.getByText("Sin resultados").waitFor();
  await page.reload();
  await page.getByText("Sin resultados").waitFor();
  await page.getByRole("button", { name: "Limpiar", exact: true }).click();
  await fila.waitFor();
  await page.route("**/api/settings/activity*", (r) => r.abort());
  await page.getByRole("button", { name: "Solo importantes" }).click();
  await page.getByRole("button", { name: "Reintentar" }).waitFor();
  await page.unroute("**/api/settings/activity*");
  await page.getByRole("button", { name: "Reintentar" }).click();
  await fila.waitFor();
  paso("filtros en la URL, sin resultados y Reintentar");

  await page.goto(`${base}/settings/team`);
  await page.getByRole("tab", { name: "Actividad" }).click();
  await page.getByRole("button", { name: /intentos rechazados de/ }).waitFor();
  await page.getByText("Actividad del equipo").waitFor();
  assert.equal(await page.getByLabel("Área", { exact: true }).count(), 0);
  await foto("actividad-equipo");
  paso("Equipo usa la misma línea de tiempo con su área fija");

  assert.deepEqual(errores, []);
  fallo = false;
} finally {
  await cerrarNavegador(browser, { fallo });
}
