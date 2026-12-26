/**
 * Self-test E2E — 103: la Bandeja refleja en la dirección la conversación y el
 * pedido abiertos. Guion: tests/e2e/us-url-bandeja.md.
 *
 * Contra una instancia viva con `PEDIDOS=on`, `WA_MOCK_ENABLED=true` y
 * `META_GRAPH_BASE_URL` apuntando al wa-mock de la propia app:
 *
 *   APP_BASE_URL=http://localhost:3000 pnpm e2e url-bandeja
 *
 * `E2E_PEDIDOS_APAGADO=1` comprueba solo que, sin `PEDIDOS`, el hash se ignora
 * (contra una instancia arrancada sin la bandera, sobre la misma base).
 */
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";
import { estadoDesdeCookie, obtenerSesion } from "./aux-sesion.mjs";

const BASE = (process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const EMAIL = process.env.E2E_EMAIL ?? "e2e-pedidos@ferrychat.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "password-e2e-pedidos";
const APAGADO = process.env.E2E_PEDIDOS_APAGADO === "1";
const RUN = Date.now().toString(36).toUpperCase();
const PN = `PN-URL-${RUN}`;
const NOMBRES = { a: `Url Alfa ${RUN}`, b: `Url Beta ${RUN}`, c: `Url Gama ${RUN}` };

let failures = 0;
let checks = 0;
function ok(nombre, cond, extra = "") {
  checks++;
  if (cond) console.log(`  OK  ${nombre}`);
  else {
    failures++;
    console.log(`  FAIL ${nombre}${extra ? ` — ${String(extra).slice(0, 300)}` : ""}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function hasta(cond, ms = 15000) {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await cond().catch(() => null);
    if (v) return v;
    if (Date.now() > fin) return null;
    await sleep(200);
  }
}

const browser = await lanzarNavegador();
const headers = { origin: BASE };
let cookieSesion;
try {
  ({ cookie: cookieSesion } = await obtenerSesion({ base: BASE, email: EMAIL, password: PASSWORD, nombre: "Dueña" }));
} catch (error) {
  throw new Error(`Sin sesión: ${error.message}`);
}
const estado = estadoDesdeCookie(BASE, cookieSesion);
const sesion = await browser.newContext({ storageState: estado });
const req = sesion.request;

async function api(path, method = "GET", data) {
  const r = await req.fetch(`${BASE}${path}`, { method, headers, data });
  return { status: r.status(), json: await r.json().catch(() => null) };
}
async function entrante(from, name, n) {
  const r = await api("/api/dev/wa-mock/inbound", "POST", {
    phoneNumberId: PN, from, name, text: `Hola ${n}`, waMessageId: `wamid.url.${RUN}.${from}.${n}`,
  });
  if (r.status >= 300) throw new Error(`Entrante: ${r.status}`);
}

const conexion = await api("/api/settings/whatsapp", "PUT", { wabaId: `WABA-${RUN}`, phoneNumberId: PN, token: "tok-e2e-url" });
if (conexion.status >= 300) throw new Error(`WhatsApp de prueba: ${conexion.status} ${JSON.stringify(conexion.json)}`);
const cola = String(Date.now()).slice(-7);
const tel = { a: `521551${cola}`, b: `521552${cola}`, c: `521553${cola}` };
for (const k of ["a", "b", "c"]) await entrante(tel[k], NOMBRES[k], 1);
const conv = await hasta(async () => {
  const lista = (await api("/api/conversations")).json.conversations;
  const salida = {};
  for (const k of ["a", "b", "c"]) salida[k] = lista.find((c) => c.contact.name === NOMBRES[k]);
  return salida.a && salida.b && salida.c ? salida : null;
});
if (!conv) throw new Error("No aparecieron las conversaciones");
const folio = (id) => `PED-${id.replace(/^ord_/, "").toUpperCase()}`;

/** A tiene dos pedidos (no hay apertura directa); B, uno solo. */
const pedidos = {};
if (!APAGADO) {
  const alta = await api("/api/inventory", "POST", {
    sku: `URL-${RUN}`, name: `Artículo URL ${RUN}`, unit: "pieza", priceMinor: 1000, taxRateBps: null, stock: 50, minimumStock: 0,
  });
  for (const [clave, k] of [["a1", "a"], ["a2", "a"], ["b1", "b"]]) {
    const r = await api("/api/orders", "POST", {
      contactId: conv[k].contact.id, conversationId: conv[k].id, lines: [{ inventoryItemId: alta.json.item.id, quantity: 1 }],
    });
    if (r.status !== 201) throw new Error(`Pedido: ${r.status} ${JSON.stringify(r.json)}`);
    pedidos[clave] = r.json.order.id;
  }
}

const url = (page) => new URL(page.url());
const conversacionEnUrl = (page) => url(page).searchParams.get("conversation");
const enUrl = (page, conversacion, pedido = "") =>
  hasta(async () => conversacionEnUrl(page) === conversacion && url(page).hash === (pedido ? `#pedido=${pedido}` : ""), 8000);
async function esperar(nombre, page, conversacion, pedido) {
  const bien = await enUrl(page, conversacion, pedido);
  ok(nombre, bien, page.url());
}

async function abrirPagina(ancho, ruta, preferencias) {
  const ctx = await browser.newContext({ storageState: estado, viewport: { width: ancho, height: 860 } });
  if (preferencias) {
    await ctx.addInitScript((p) => {
      if (window.location.protocol === "about:") return;
      for (const [k, v] of Object.entries(p)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
    }, preferencias);
  }
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.goto(`${BASE}${ruta}`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-lista-chats]").waitFor({ state: "attached", timeout: 30000 });
  return { ctx, page, errores };
}
const fila = (page, nombre) => page.locator("[data-lista-chats] button").filter({ hasText: nombre }).first();
const tab = (page, nombre) => page.getByRole("tab", { name: new RegExp(`^${nombre}`) });
const volverALista = (page) => page.getByRole("button", { name: "Volver a la lista de pedidos" });
const detalleDe = (page, id) => page.getByRole("tabpanel").getByText(folio(id), { exact: false }).first();
const detalleVisible = (page, id) =>
  hasta(async () => (await volverALista(page).isVisible()) && (await detalleDe(page, id).isVisible()), 10000);
const titulo = (page, nombre) => page.locator("header").filter({ hasText: nombre }).first();
const panelAbierto = (page) =>
  hasta(async () => {
    const caja = await page.getByRole("button", { name: "Ocultar panel" }).boundingBox();
    return caja && caja.x + caja.width <= page.viewportSize().width + 1;
  }, 8000);
/** En estrecho el cajón tapa el hilo: se cierra antes de tocar la lista. */
async function cerrarPanel(page) {
  await page.getByRole("button", { name: "Ocultar panel" }).click();
}

async function recorrido(ancho) {
  console.log(`\n== ${ancho} px ==`);
  const estrecho = ancho < 768;
  const { ctx, page, errores } = await abrirPagina(ancho, "/inbox?vista=todas");

  await fila(page, NOMBRES.a).click();
  await esperar("elegir escribe conversation", page, conv.a.id);
  ok("conserva otros parámetros", url(page).searchParams.get("vista") === "todas", page.url());
  if (estrecho) {
    await page.getByRole("button", { name: "Volver a las conversaciones" }).click();
    await esperar("volver a la lista lo quita", page, null);
    await fila(page, NOMBRES.a).click();
    await page.getByRole("button", { name: "Mostrar detalles" }).click();
  } else if (await page.getByRole("button", { name: "Mostrar detalles" }).isVisible()) {
    await page.getByRole("button", { name: "Mostrar detalles" }).click();
  }
  await tab(page, "Pedidos").click();
  await esperar("la lista de pedidos no escribe hash", page, conv.a.id);
  const abrirA1 = () => page.getByRole("tabpanel").getByRole("button", { name: new RegExp(folio(pedidos.a1)) }).first().click();
  await abrirA1();
  await esperar("abrir un detalle escribe el pedido", page, conv.a.id, pedidos.a1);
  await volverALista(page).click();
  await esperar("volver a la lista de pedidos lo quita", page, conv.a.id);
  await abrirA1();
  await tab(page, "Detalles").click();
  await esperar("la pestaña Detalles lo quita", page, conv.a.id);
  await tab(page, "Pedidos").click();
  await esperar("volver a Pedidos lo repone", page, conv.a.id, pedidos.a1);
  await cerrarPanel(page);
  await esperar("cerrar el panel lo quita", page, conv.a.id);
  await page.getByRole("button", { name: "Mostrar detalles" }).click();
  await esperar("reabrir el panel lo repone", page, conv.a.id, pedidos.a1);
  await page.getByRole("button", { name: "Nuevo pedido" }).first().click();
  await esperar("«Nuevo pedido» lo quita", page, conv.a.id);

  // Cambio de conversación: B tiene un solo pedido y se abre directo.
  if (ancho < 1280) await cerrarPanel(page);
  if (estrecho) await page.getByRole("button", { name: "Volver a las conversaciones" }).click();
  await fila(page, NOMBRES.b).click();
  if (ancho < 1280) {
    await esperar("con el panel cerrado no se refleja la apertura automática", page, conv.b.id);
    await page.getByRole("button", { name: "Mostrar detalles" }).click();
    await tab(page, "Pedidos").click();
  }
  await esperar("la apertura automática del único pedido se refleja", page, conv.b.id, pedidos.b1);

  // Un entrante de otra conversación refresca la lista: no salta.
  await entrante(tel.c, NOMBRES.c, `sse-${ancho}`);
  await sleep(2000);
  await esperar("el refresco por SSE no cambia la dirección", page, conv.b.id, pedidos.b1);

  // Recarga con ambos.
  await page.reload({ waitUntil: "domcontentloaded" });
  ok("recargar restaura el detalle", await detalleVisible(page, pedidos.b1), page.url());
  await esperar("recargar conserva la dirección", page, conv.b.id, pedidos.b1);
  ok("sin errores de página", errores.length === 0, errores.join(" | "));
  await ctx.close();

  // Enlace abierto de cero, con preferencias en contra.
  const prefs = { "ferrychat.panelOpen": "false", "panel-contacto-pestana": "detalles" };
  const e = await abrirPagina(ancho, `/inbox?conversation=${conv.a.id}#pedido=${pedidos.a2}`, prefs);
  ok("el enlace abre conversación, panel, pestaña y pedido",
    (await detalleVisible(e.page, pedidos.a2)) && (await panelAbierto(e.page)) && (await titulo(e.page, NOMBRES.a).isVisible()));
  await esperar("el enlace conserva la dirección", e.page, conv.a.id, pedidos.a2);
  const guardado = await e.page.evaluate(() => [localStorage.getItem("ferrychat.panelOpen"), localStorage.getItem("panel-contacto-pestana")]);
  ok("no reescribe la preferencia", guardado[0] === "false" && guardado[1] === "detalles", guardado);

  await e.page.evaluate((id) => { window.location.hash = `pedido=${id}`; }, pedidos.a1);
  ok("editar el hash abre el otro pedido", await detalleVisible(e.page, pedidos.a1), e.page.url());
  await esperar("y la dirección queda con él", e.page, conv.a.id, pedidos.a1);
  await e.page.evaluate(() => { window.location.hash = ""; });
  ok("vaciar el hash vuelve a la lista", await hasta(async () => !(await volverALista(e.page).isVisible()), 8000));

  for (const [caso, hash, aviso] of [
    ["pedido inexistente", "ord_00000000", true],
    ["pedido de otro contacto", pedidos.b1, true],
    ["hash malformado", "%E0%A4%A", false],
  ]) {
    await e.page.goto("about:blank");
    await e.page.goto(`${BASE}/inbox?conversation=${conv.a.id}#pedido=${hash}`);
    await esperar(`${caso}: limpia el hash`, e.page, conv.a.id);
    if (aviso) {
      ok(`${caso}: aviso y lista`,
        (await hasta(async () => e.page.getByText("El pedido del enlace no existe o no es de este contacto.").isVisible(), 8000)) &&
          !(await volverALista(e.page).isVisible()));
      ok(`${caso}: no muestra el ajeno`, !(await e.page.getByText(folio(pedidos.b1)).first().isVisible().catch(() => false)));
    }
  }

  // Una comprobación lenta no salta después de que la persona navegó.
  await e.page.goto("about:blank");
  let soltar;
  const retenida = new Promise((r) => { soltar = r; });
  await e.page.route(`**/api/orders/${pedidos.a2}`, async (route) => { await retenida; await route.continue().catch(() => {}); });
  await e.page.goto(`${BASE}/inbox?conversation=${conv.a.id}#pedido=${pedidos.a2}`);
  await tab(e.page, "Pedidos").waitFor({ timeout: 20000 });
  await panelAbierto(e.page);
  await tab(e.page, "Detalles").click();
  soltar();
  await sleep(1500);
  ok("la petición pendiente no salta", (await tab(e.page, "Detalles").getAttribute("aria-selected")) === "true");
  await esperar("y el hash se limpia", e.page, conv.a.id);
  await e.page.unroute(`**/api/orders/${pedidos.a2}`);

  // Solo conversation: nada extra.
  await e.page.goto(`${BASE}/inbox?conversation=${conv.a.id}`);
  await titulo(e.page, NOMBRES.a).waitFor({ timeout: 20000 });
  await sleep(1000);
  ok("solo conversation no abre el panel",
    await e.page.getByRole("button", { name: "Mostrar detalles" }).isVisible());
  await esperar("solo conversation no añade hash", e.page, conv.a.id);

  await e.page.goto(`${BASE}/inbox?conversation=cv_NOEXISTE#pedido=${pedidos.a1}`);
  await esperar("conversación inexistente: dirección limpia", e.page, null);
  ok("conversación inexistente: queda la lista, sin hilo",
    (await fila(e.page, NOMBRES.a).isVisible()) &&
      (await e.page.getByRole("button", { name: "Volver a las conversaciones" }).count()) === 0);

  await e.page.goto(`${BASE}/inbox?contact=${conv.b.contact.id}`);
  await esperar("?contact= se convierte en conversation", e.page, conv.b.id);
  ok("y contact desaparece", !url(e.page).searchParams.has("contact"), e.page.url());

  // El mismo evento que emiten los avisos del sistema.
  await e.page.evaluate((id) => window.dispatchEvent(new CustomEvent("ferrychat:abrir-conversacion", { detail: id })), conv.c.id);
  const llego = await enUrl(e.page, conv.c.id);
  ok("el aviso del sistema abre la conversación", llego, `${e.page.url()} b=${conv.b.id} c=${conv.c.id}`);
  ok("sin errores de página (enlaces)", e.errores.length === 0, e.errores.join(" | "));
  await e.ctx.close();
}

/** Eliminar (desde otra sesión) la conversación abierta la quita de la dirección. */
async function eliminada() {
  console.log("\n== Eliminar ==");
  const { ctx, page } = await abrirPagina(1440, `/inbox?conversation=${conv.c.id}`);
  await titulo(page, NOMBRES.c).waitFor({ timeout: 20000 });
  await sleep(1000);
  await api(`/api/conversations/${conv.c.id}`, "DELETE");
  await esperar("eliminada: se quita", page, null);
  await page.goto(`${BASE}/inbox?conversation=${conv.c.id}`);
  await esperar("abrir el enlace de una eliminada: se limpia", page, null);
  await ctx.close();
}

async function apagado() {
  console.log("\n== Sin PEDIDOS ==");
  const hash = "#pedido=ord_00000000";
  for (const ancho of [1440, 390]) {
    const { ctx, page, errores } = await abrirPagina(ancho, `/inbox?conversation=${conv.a.id}${hash}`);
    const pedidas = [];
    page.on("request", (r) => { if (r.url().includes("/api/orders")) pedidas.push(r.url()); });
    await titulo(page, NOMBRES.a).waitFor({ timeout: 20000 });
    await sleep(2000);
    ok(`${ancho}: el hash se ignora`, url(page).hash === hash && conversacionEnUrl(page) === conv.a.id, page.url());
    ok(`${ancho}: sin pestañas ni peticiones de pedidos`, (await tab(page, "Pedidos").count()) === 0 && pedidas.length === 0, pedidas.join(" "));
    ok(`${ancho}: sin errores de página`, errores.length === 0, errores.join(" | "));
    await ctx.close();
  }
}

try {
  if (APAGADO) await apagado();
  else {
    for (const ancho of [1440, 390]) await recorrido(ancho);
    await eliminada();
  }
} catch (error) {
  failures++;
  console.error(error);
} finally {
  await cerrarNavegador(browser, { fallo: failures > 0, nombre: "url-bandeja" });
}
console.log(`\n${checks - failures}/${checks} comprobaciones`);
process.exit(failures ? 1 : 0);
