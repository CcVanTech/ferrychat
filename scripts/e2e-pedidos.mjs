/**
 * Self-test E2E — 080/082: inventario, pedidos manuales y vistas del cajón.
 * Guion y criterios de aceptación: tests/e2e/us-pedidos.md.
 *
 * Contra una instancia viva con `PEDIDOS=on`, `WA_MOCK_ENABLED=true` y
 * `META_GRAPH_BASE_URL` apuntando al wa-mock de la propia app:
 *
 *   1. Crea un artículo con stock 3 y mínimo 2.
 *   2. Abre una conversación (por el wa-mock) y crea un borrador de 2 unidades
 *      con dirección. El borrador NO descuenta.
 *   3. Confirma: stock 1 y un movimiento de confirmación ligado al pedido.
 *   4. Prepara, entrega y comprueba que un pedido entregado no se cancela.
 *   5. Segundo pedido de 1 unidad: confirmar (1 → 0) y cancelar (0 → 1) deja
 *      UN solo movimiento compensatorio.
 *   6. El mismo ID aparece en la lista de Pedidos y en la consulta que usa el
 *      detalle del trato.
 *   7. Camino infeliz: vender más que la existencia falla sin dejar pedido
 *      parcial ni movimiento.
 *   8. Smoke de UI (Playwright): catálogo de la Bandeja, pedido manual para
 *      un contacto de Instagram sin teléfono y fallo/reintento de guardado.
 *      Para sembrar ese contacto, sigue la receta de Instagram simulado del guion.
 *   9. Cajones 082: cantidades, selección, quitar/deshacer, avisos, móvil
 *      y solo lectura.
 *
 * Uso:
 *   BASE_URL=http://localhost:3000 \
 *   E2E_EMAIL=duena@negocio.test E2E_PASSWORD=... \
 *   pnpm e2e pedidos
 *
 * `BASE_URL` también acepta el nombre histórico `APP_BASE_URL`. Para saltar el
 * smoke de UI (por ejemplo en un CI sin navegador): `E2E_SIN_UI=1`.
 * Escenarios parciales (no sustituyen la corrida completa; no admiten `--sin-ui`):
 *   pnpm e2e pedidos --solo=cajones    # UI 082 (alias: `--solo-cajones`)
 *   pnpm e2e pedidos --solo=seleccion  # Inventario: selección en tarjetas
 *   pnpm e2e pedidos --solo=barra      # barras de Pedidos (y fila R2-b) e Inventario
 *
 * Sale con código 1 si algún check falla. No toca datos reales: todo lo que
 * crea lleva el sufijo de la corrida, y el guion no envía nada a WhatsApp real
 * (el wa-mock intercepta la Graph API).
 */
import { createHmac } from "node:crypto";
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";
import {
  abrirCatalogo, aLaVista, areaEfectiva, cajasDe, cerrarAvisoEsperando, enReposo, esperarSinCarga, estadoDeCasillas, recorridoCajones,
} from "./aux-pedidos-cajones.mjs";
import { estadoDesdeCookie, obtenerSesion } from "./aux-sesion.mjs";
import { asignarPerfilSiAplica } from "./aux-permisos.mjs";
import { analizarEscenario } from "./lib/e2e-escenarios.mjs";
import { cookieDePrimeraEntrada, temporalDe } from "./aux-primera-entrada.mjs";

const BASE = (
  process.env.BASE_URL ??
  process.env.APP_BASE_URL ??
  "http://localhost:3000"
).replace(/\/+$/, "");
const EMAIL = process.env.E2E_EMAIL ?? "e2e-pedidos@ferrychat.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "password-e2e-pedidos";
const SIN_UI = /^(1|true|si|sí|yes)$/i.test((process.env.E2E_SIN_UI ?? "").trim());
const { solo: SOLO, error: ERROR_ARGS } = analizarEscenario("pedidos", process.argv.slice(2), {
  sinUi: process.env.E2E_SIN_UI,
});
if (ERROR_ARGS) {
  console.error(ERROR_ARGS);
  process.exit(2);
}

const RUN = Date.now().toString(36).toUpperCase();
const PN = `PN-PED-${RUN}`;
const SKU = `PED-${RUN}`;
const UI_SKU = `PED-UI-${RUN}`;
const CONTACT_NAME = `Cliente Pedidos ${RUN}`;
const TEL = `52155${String(Date.now()).slice(-8)}`;

let cookie = "";
let failures = 0;
let checks = 0;

function ok(name, cond, extra = "") {
  checks++;
  if (cond) console.log(`  OK  ${name}`);
  else {
    failures++;
    console.log(`  FAIL ${name}${extra ? ` — ${String(extra).slice(0, 500)}` : ""}`);
  }
  return Boolean(cond);
}

function morir(mensaje) {
  console.error(`\n✗ ${mensaje}`);
  process.exit(1);
}

async function api(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "content-type": "application/json",
      // Better Auth valida Origin (CSRF) en los endpoints de auth.
      origin: BASE,
      ...(cookie ? { cookie } : {}),
      ...(opts.headers ?? {}),
    },
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  if (setCookie.length) {
    cookie = setCookie.map((c) => c.split(";")[0]).join("; ");
  }
  const texto = await res.text();
  let json = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {}
  return { res, json, texto };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Espera a que algo ocurra en vez de dormir un rato y confiar. */
async function hasta(cond, ms = 20000, paso = 300) {
  const fin = Date.now() + ms;
  for (;;) {
    const valor = await cond().catch(() => null);
    if (valor) return valor;
    if (Date.now() > fin) return null;
    await sleep(paso);
  }
}

async function entrar() {
  try {
    const sesion = await obtenerSesion({ base: BASE, email: EMAIL, password: PASSWORD, nombre: "Dueña Pedidos" });
    cookie = sesion.cookie;
    return { ok: true, error: null };
  } catch (error) {
    return { ok: false, error };
  }
}

async function articulo(id) {
  const r = await api("/api/inventory");
  return (r.json?.items ?? []).find((item) => item.id === id) ?? null;
}

/** Una página de movimientos: `{ items, total, pagina, paginas }` (20 por página por defecto). */
async function paginaMovimientos(itemId, pagina = 1, extra = "") {
  return api(`/api/inventory/movements?itemId=${encodeURIComponent(itemId)}&pagina=${pagina}${extra}`);
}

/** Todos los movimientos de un artículo (limit máximo 100), sin depender de la página. */
async function movimientos(itemId) {
  const r = await paginaMovimientos(itemId, 1, "&limit=100");
  return r.json?.items ?? [];
}

async function detalle(orderId) {
  return (await api(`/api/orders/${orderId}`)).json;
}

async function crearBorrador({ contactId, conversationId, itemId, quantity, address }) {
  return api("/api/orders", {
    method: "POST",
    body: JSON.stringify({
      contactId,
      conversationId,
      deliveryAddress: address,
      lines: [{ inventoryItemId: itemId, quantity }],
    }),
  });
}

let browser = null;

/**
 * Playwright fija una revisión de Chromium que puede no estar descargada en
 * una máquina donde ya hay Chrome. Se intenta la de Playwright y, si falta,
 * el Chrome del sistema; el error original se conserva para que diga qué
 * instalar si tampoco hay Chrome.
 */
async function abrirNavegador() {
  return await lanzarNavegador();
}

async function crearBorradorDesdeCatalogo(page, formulario, nombre, direccion) {
  const catalogo = await abrirCatalogo(page, formulario);
  await catalogo.getByRole("searchbox", { name: "Buscar artículo" }).fill(UI_SKU);
  await catalogo.getByRole("button", { name: `Agregar ${nombre}`, exact: true }).click();
  await catalogo.getByRole("button", { name: "Listo", exact: true }).click();
  await formulario.getByRole("radio", { name: "Entrega a domicilio" }).click();
  // 087 — Un cliente sin direcciones guardadas abre «Nueva dirección» solo: la calle y número es el campo.
  await formulario.getByRole("textbox", { name: "Calle y número" }).fill(direccion);
  await cerrarAvisoEsperando(page);
  const crear = formulario.getByRole("button", { name: "Crear borrador", exact: true });
  const [respuesta] = await Promise.all([
    page.waitForResponse((r) => r.url() === `${BASE}/api/orders` && r.request().method() === "POST"),
    crear.press("Enter"),
  ]).catch(async (error) => {
    const invalidos = await formulario.locator(":invalid").evaluateAll((nodos) => nodos
      .map((n) => ({ campo: n.id || n.name, mensaje: n.validationMessage })).filter((n) => n.mensaje));
    const aviso = (await formulario.getByRole("status").allTextContents()).filter(Boolean);
    throw new Error(`No salió la creación: ${JSON.stringify({ invalidos, aviso })}`, { cause: error });
  });
  const pedido = (await respuesta.json()).order;
  if (respuesta.status() !== 201 || !pedido?.id?.startsWith("ord_")) {
    throw new Error(`Crear borrador por catálogo: HTTP ${respuesta.status()}, ${await respuesta.text()}`);
  }
  return pedido.id;
}

/** El alta manual exige teléfono: sembrar un contacto real sin él por Instagram simulado. */
async function contactoSinWhatsapp() {
  const secreto = process.env.META_APP_SECRET;
  const token = process.env.META_WEBHOOK_VERIFY_TOKEN;
  if (!secreto || !token || process.env.IG_GRAPH_BASE_URL !== `${BASE}/api/dev/wa-mock/graph`) {
    throw new Error("El smoke sin WhatsApp necesita Instagram simulado (véase tests/e2e/us-pedidos.md).");
  }
  const igUserId = `1784${RUN}`;
  const texto = `Entrada Instagram Pedidos ${RUN}`;
  const conexion = await api("/api/settings/instagram", {
    method: "PUT",
    body: JSON.stringify({ source: "meta", igUserId, token: `token-ig-${igUserId}` }),
  });
  if (!conexion.res.ok) {
    throw new Error(`Configurar Instagram simulado (requiere CHANNELS=whatsapp,instagram): ${conexion.texto}`);
  }
  const body = JSON.stringify({
    object: "instagram",
    entry: [{
      id: igUserId,
      messaging: [{
        sender: { id: `igsid-pedidos-${RUN}` }, recipient: { id: igUserId },
        timestamp: Date.now(), message: { mid: `mid-pedidos-${RUN}`, text: texto },
      }],
    }],
  });
  const entrega = await api(`/api/webhooks/ig/${encodeURIComponent(token)}`, {
    method: "POST",
    headers: { "x-hub-signature-256": `sha256=${createHmac("sha256", secreto).update(body).digest("hex")}` },
    body,
  });
  if (!entrega.res.ok) throw new Error(`Entregar el entrante de Instagram simulado: HTTP ${entrega.res.status}`);

  const conversacion = await hasta(async () => {
    const { json } = await api("/api/conversations");
    return json?.conversations?.find((c) => c.channel === "instagram" && c.preview === texto);
  });
  const id = conversacion?.contact?.id;
  if (!id) throw new Error("No apareció el contacto nuevo de Instagram.");
  const nombre = `Cliente sin WhatsApp ${RUN}`;
  const contacto = await api(`/api/contacts/${encodeURIComponent(id)}`, {
    method: "PATCH", body: JSON.stringify({ name: nombre }),
  });
  if (!contacto.res.ok || contacto.json?.contact?.phone !== null) {
    throw new Error(`El contacto de Instagram debe existir y no tener teléfono: ${contacto.texto}`);
  }
  return { id, nombre };
}

async function recorridoPedidoManual(page, nombreArticulo) {
  console.log("\n== UI: Pedido manual sin WhatsApp y Guardar y preparar ==");
  const contacto = await contactoSinWhatsapp();
  const direccionInicial = "Av. Manual 123";
  const direccionNueva = "Av. Preparación 987";
  const notaNueva = "Llamar al llegar al local";
  await page.goto(`${BASE}/orders`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Nuevo pedido", exact: true }).click();
  const nuevo = page.getByRole("dialog", { name: "Nuevo pedido" });
  await nuevo.getByRole("searchbox", { name: "Buscar cliente" }).fill(contacto.nombre);
  await nuevo.getByRole("button", { name: contacto.nombre, exact: true }).click();
  const id = await crearBorradorDesdeCatalogo(page, nuevo, nombreArticulo, direccionInicial);
  const borrador = (await detalle(id))?.order;
  ok("UI: crea un pedido manual para el contacto sin teléfono ni conversación ligada",
    borrador?.contactId === contacto.id && borrador.conversationId === null &&
    borrador.status === "borrador" && borrador.deliveryAddress === direccionInicial);

  const cajon = page.getByRole("dialog");
  await cerrarAvisoEsperando(page);
  await cajon.getByRole("button", { name: "Confirmar pedido", exact: true }).click();
  await page.getByText("Pedido confirmado y stock descontado.").waitFor();
  const antes = (await detalle(id))?.order;
  if (antes?.status !== "confirmado") throw new Error("El pedido manual no quedó confirmado.");
  await cajon.getByRole("tab", { name: "Entrega", exact: true }).click();
  // 087 — Escribir otra dirección: «+ Nueva dirección» (sin guardarla, va solo a este pedido).
  await cajon.getByRole("button", { name: "Nueva dirección", exact: true }).click();
  const direccion = cajon.getByRole("textbox", { name: "Calle y número", exact: true });
  const nota = cajon.getByRole("textbox", { name: "Nota del pedido", exact: true });
  await direccion.fill(direccionNueva);
  await nota.fill(notaNueva);
  const guardar = cajon.getByRole("button", { name: "Guardar y preparar", exact: true });

  const urlPedido = `${BASE}/api/orders/${encodeURIComponent(id)}`;
  const urlEstado = `${urlPedido}/status`;
  let intentosGuardar = 0;
  let intentosTransicion = 0;
  const fallaEdicion = (route) => {
    const req = route.request();
    if (req.method() !== "PATCH") return route.fallback();
    const body = req.postDataJSON();
    if (Object.keys(body ?? {}).length !== 2 || body.deliveryAddress !== direccionNueva || body.note !== notaNueva) {
      return route.fallback();
    }
    intentosGuardar++;
    return route.fulfill({ status: 500, json: { error: { code: "fallo_simulado" } } });
  };
  const protegeEstado = (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    // Si la UI intenta tocar el estado pese al fallo, no dejar que llegue a la BD.
    intentosTransicion++;
    return route.abort();
  };
  await page.route(urlPedido, fallaEdicion);
  await page.route(urlEstado, protegeEstado);
  try {
    await guardar.click();
    await cajon.getByRole("alert").filter({ hasText: "No se pudo guardar el cambio" }).waitFor();
    await guardar.and(cajon.locator("button:enabled")).waitFor();
    const despues = (await detalle(id))?.order;
    ok("UI: el PATCH de dirección/nota falla y no se intenta la transición",
      intentosGuardar === 1 && intentosTransicion === 0, `ediciones=${intentosGuardar}, transiciones=${intentosTransicion}`);
    ok("UI: ante el fallo, la dirección y la nota siguen escritas",
      (await direccion.inputValue()) === direccionNueva && (await nota.inputValue()) === notaNueva);
    ok("UI: ante el fallo, el progreso sigue en Confirmado",
      (await cajon.locator('[aria-current="step"]').getByText("Confirmado", { exact: true }).count()) === 1);
    ok("UI: tras el fallo, la lectura de la API conserva el estado, dirección y nota previos",
      despues?.status === "confirmado" && despues.deliveryAddress === antes.deliveryAddress && despues.note === antes.note);
  } finally {
    await page.unroute(urlPedido, fallaEdicion);
    await page.unroute(urlEstado, protegeEstado);
  }

  await cerrarAvisoEsperando(page);
  await guardar.click();
  await page.getByText("Pedido en preparación.").waitFor();
  const preparado = (await detalle(id))?.order;
  ok("UI: el reintento guarda los mismos datos y prepara el pedido",
    preparado?.status === "preparando" && preparado.deliveryAddress === direccionNueva && preparado.note === notaNueva);
  return id;
}

async function iniciarContextoUi(opciones = {}) {
  browser ??= await abrirNavegador();
  let sesion;
  try {
    sesion = await obtenerSesion({ base: BASE, email: EMAIL, password: PASSWORD, nombre: "Dueña Pedidos" });
  } catch (error) {
    ok("UI: sesión iniciada", false, error.message);
    return null;
  }
  ok("UI: sesión iniciada", true);
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ...opciones,
    storageState: estadoDesdeCookie(BASE, sesion.cookie),
  });
  return ctx;
}

async function smokeDeUi({ uiItemId, uiItemName, itemId, entregadoId, canceladoId, deshacerId, contactId }) {
  console.log("\n== Smoke de UI: el panel Pedidos crea un borrador y el detalle lo confirma ==");
  const ctx = await iniciarContextoUi();
  if (!ctx) return;
  const page = await ctx.newPage();
  const erroresDePagina = [];
  page.on("pageerror", (error) => erroresDePagina.push(String(error)));
  page.on("dialog", (dialog) => void dialog.accept());

  await page.goto(`${BASE}/inbox`, { waitUntil: "domcontentloaded" });
  const lista = page.locator("[data-lista-chats]");
  await lista.waitFor({ timeout: 20000 });
  const conversacion = lista
    .locator("button")
    .filter({ hasText: CONTACT_NAME })
    .first();
  await conversacion.click();

  // La sección Pedidos vive en el panel de detalles de la conversación.
  const panel = page
    .locator("section")
    .filter({ has: page.getByText("Pedidos", { exact: true }) })
    .first();
  await panel.waitFor({ timeout: 15000 });
  await panel.getByRole("button", { name: "Nuevo" }).click();

  const direccion = "Av. de la UI 456";
  const uiOrderId = await crearBorradorDesdeCatalogo(page, panel, uiItemName, direccion);
  await panel.getByText(/Borrador creado: PED-/).waitFor({ timeout: 20000 });
  const borrador = await detalle(uiOrderId);
  ok("UI: la Bandeja crea un borrador desde el catálogo con un artículo y dirección",
    borrador?.order?.status === "borrador" && borrador.order.deliveryAddress === direccion &&
    borrador.lines.length === 1 && borrador.lines[0]?.inventoryItemId === uiItemId && borrador.lines[0].quantity === 1);

  await page.goto(`${BASE}/orders?pedido=${encodeURIComponent(uiOrderId)}`, {
    waitUntil: "domcontentloaded",
  });
  const cajon = page.getByRole("dialog");
  await cajon.waitFor({ timeout: 20000 });
  // 121 — A 1440 px el panel es un diálogo no modal: sin `aria-modal`.
  ok("UI: ?pedido= abre el pedido en el cajón",
    (await cajon.getAttribute("data-cajon")) !== null && (await cajon.getAttribute("aria-modal")) === null);
  const filaEstimada = cajon.getByText("Total estimado", { exact: true });
  await filaEstimada.waitFor({ timeout: 20000 });
  const textoEstimado = (await filaEstimada.locator("xpath=..").textContent()) ?? "";
  ok(
    "UI: el borrador enseña el total estimado, no USD 0.00",
    /25[.,]00/.test(textoEstimado) && !/0[.,]00/.test(textoEstimado.replace(/25[.,]00/, "")),
    textoEstimado
  );
  ok(
    "UI: el renglón también trae importe (no cero)",
    (await page.locator("li", { hasText: uiItemName }).getByText(/25[.,]00/).count()) > 0,
    await page.locator("li", { hasText: uiItemName }).first().textContent()
  );

  const botonConfirmar = cajon.getByRole("button", { name: "Confirmar pedido", exact: true });
  ok("UI: el detalle ofrece Confirmar", (await botonConfirmar.count()) > 0);
  await botonConfirmar.click();
  await page.getByText("Pedido confirmado y stock descontado.").waitFor({ timeout: 20000 });
  await cajon.getByText("Total", { exact: true }).waitFor({ timeout: 20000 });
  ok(
    "UI: tras confirmar, el total deja de ser estimado",
    (await cajon.getByText("Total", { exact: true }).count()) > 0 &&
      (await cajon.getByText("Total estimado", { exact: true }).count()) === 0
  );
  const filaConfirmada = page.locator(`button[data-detalle-id="${uiOrderId}"]`).getByText("Confirmado", { exact: true });
  await filaConfirmada.waitFor({ state: "attached" });
  ok("UI: confirmar refresca la lista sin cerrar el cajón", (await cajon.count()) === 1);
  ok("UI: sin errores de JavaScript en el recorrido", erroresDePagina.length === 0, erroresDePagina.join(" | "));

  await recorridoListadoPedidos(page, uiOrderId);
  await recorridoBarraYFilaPedidos(page);

  // 080 — El aviso de stock bajo es del Inventario, no un color suelto.
  await page.goto(`${BASE}/inventory`, { waitUntil: "domcontentloaded" });
  await page.getByText(`Artículo ${RUN}`).first().waitFor({ timeout: 20000 });
  ok(
    "UI: Inventario avisa «Stock bajo» al llegar al mínimo",
    (await page.locator(`li[data-clave="${uiItemId}"]`).getByText("Stock bajo", { exact: true }).count()) > 0
  );
  await recorridoListadoInventario(page, uiItemName);
  await recorridoSeleccionInventario(page);
  await recorridoBarraInventario(page);
  const preparandoId = await recorridoPedidoManual(page, uiItemName);
  await recorridoMovimientos(page);
  const ctxCajones = await browser.newContext({
    viewport: { width: 1440, height: 900 }, storageState: await ctx.storageState(),
    serviceWorkers: "block",
  });
  try {
    const paginaCajones = await ctxCajones.newPage();
    paginaCajones.on("pageerror", (error) => erroresDePagina.push(String(error)));
    await recorridoCajones({
      page: paginaCajones, base: BASE, run: RUN, api, detalle, ok, contacto: CONTACT_NAME, contactId,
      soloLectura: { confirmado: uiOrderId, preparando: preparandoId, entregado: entregadoId, cancelado: canceladoId },
    });
  } finally {
    await ctxCajones.close();
  }
  await recorridoRecuperacion(page, { itemId, entregadoId, canceladoId, deshacerId });
  ok("UI: sin errores de JavaScript en todo el smoke", erroresDePagina.length === 0, erroresDePagina.join(" | "));
}

/** Pestaña «Movimientos» (`?vista=movimientos`): pie «N movimientos · Página X de Y» y paginación. */
async function recorridoMovimientos(page) {
  console.log("\n== UI: Inventario — pestaña Movimientos y paginación ==");
  await page.goto(`${BASE}/inventory?vista=movimientos`, { waitUntil: "domcontentloaded" });
  const pie = page.getByRole("status").filter({ hasText: /movimientos? · Página \d+ de \d+/ });
  await pie.waitFor({ timeout: 20000 });
  ok("UI: ?vista=movimientos abre la pestaña Movimientos",
    (await page.getByRole("tab", { name: "Movimientos" }).getAttribute("aria-selected")) === "true");
  const apiTotal = (await api("/api/inventory/movements?pagina=1")).json;
  await page.getByRole("status").filter({ hasText: new RegExp(`${apiTotal.total} movimientos · Página 1 de ${apiTotal.paginas}`) }).waitFor({ timeout: 20000 });
  const textoPie = ((await pie.textContent()) ?? "").trim();
  ok("UI: el pie dice «N movimientos · Página 1 de Y» con los números de la API",
    textoPie === `${apiTotal.total} movimientos · Página 1 de ${apiTotal.paginas}` && apiTotal.paginas >= 2, `${textoPie} vs ${JSON.stringify({ t: apiTotal.total, p: apiTotal.paginas })}`);
  await page.locator("ul > li time").first().waitFor({ timeout: 20000 });
  ok("UI: la primera página lista 20 filas", (await page.locator("ul > li time").count()) === 20, String(await page.locator("ul > li time").count()));
  const nav = page.getByRole("navigation", { name: "Paginación de movimientos" });
  ok("UI: hay navegación por páginas", (await nav.count()) === 1);
  ok("UI: «Página anterior» está deshabilitado en la primera", await nav.getByRole("button", { name: "Página anterior" }).isDisabled());
  await nav.getByRole("button", { name: "Página 2", exact: true }).click();
  await page.getByRole("status").filter({ hasText: new RegExp(`Página 2 de ${apiTotal.paginas}`) }).waitFor({ timeout: 10000 });
  ok("UI: ir a la página 2 actualiza el pie", true);
  ok("UI: la página 2 marca aria-current", (await nav.getByRole("button", { name: "Página 2", exact: true }).getAttribute("aria-current")) === "page");
  await page.getByLabel("Filtrar por tipo de movimiento").selectOption("ajuste");
  await esperarSinCarga(page);
  const apiAjustes = (await api("/api/inventory/movements?pagina=1&tipo=ajuste")).json;
  await page.getByRole("status").filter({ hasText: new RegExp(`${apiAjustes.total} movimientos · Página 1 de ${apiAjustes.paginas}`) }).waitFor({ timeout: 10000 });
  ok("UI: cambiar el filtro vuelve a la página 1 con el total filtrado", true);

  // Búsqueda por SKU del primer movimiento de la API (misma barra que Pedidos).
  await page.getByLabel("Filtrar por tipo de movimiento").selectOption("");
  await esperarSinCarga(page);
  const buscador = page.getByRole("searchbox");
  const sku = apiTotal.items?.[0]?.itemSku;
  const apiBusqueda = (await api(`/api/inventory/movements?pagina=1&q=${encodeURIComponent(sku)}`)).json;
  await buscador.fill(sku);
  await esperarSinCarga(page);
  await page.getByRole("status").filter({ hasText: new RegExp(`${apiBusqueda.total} movimientos · Página 1 de ${apiBusqueda.paginas}`) }).waitFor({ timeout: 10000 });
  ok("UI: la búsqueda de movimientos por SKU filtra y vuelve a la página 1", true, `${apiBusqueda.total} movimientos`);
  await buscador.press("Escape");
  await esperarSinCarga(page);
  await pie.filter({ hasText: new RegExp(`${apiTotal.total} movimientos · Página 1 de ${apiTotal.paginas}`) }).waitFor({ timeout: 10000 });
  const textoPieEsc = ((await pie.textContent()) ?? "").trim();
  ok("UI: Esc limpia la búsqueda y vuelve a la página 1 sin filtros",
    (await buscador.inputValue()) === "" && textoPieEsc === `${apiTotal.total} movimientos · Página 1 de ${apiTotal.paginas}`,
    textoPieEsc);

  // Filtro de fecha (días locales): «Hoy» no rompe el pie.
  ok("UI: Movimientos ofrece el filtro por fecha", (await page.getByLabel("Filtrar por fecha").count()) === 1);
  await page.getByLabel("Filtrar por fecha").selectOption("hoy");
  await esperarSinCarga(page);
  await pie.waitFor({ timeout: 10000 });
  ok("UI: cambiar la fecha deja el pie «N movimientos · Página 1 de Y»", /movimientos? · Página 1 de \d+/.test(((await pie.textContent()) ?? "").trim()));
  await page.getByLabel("Filtrar por fecha").selectOption("todas");
  await esperarSinCarga(page);
  await page.getByRole("status").filter({ hasText: new RegExp(`${apiTotal.total} movimientos · Página 1 de ${apiTotal.paginas}`) }).waitFor({ timeout: 10000 });

  // «Personalizado» abre su popover; ningún campo admite fechas futuras.
  const filtroFecha = page.getByLabel("Filtrar por fecha");
  const hoyISO = await page.evaluate(() => {
    const d = new Date();
    const dos = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
  });
  await filtroFecha.selectOption("personalizado");
  const elegirRango = page.getByRole("dialog", { name: "Elegir rango de fechas" });
  await elegirRango.waitFor({ timeout: 5000 });
  ok("UI: «Personalizado» abre el popover de rango", true);
  ok("UI: los dos días tienen como máximo hoy",
    (await elegirRango.getByLabel("Desde").getAttribute("max")) === hoyISO &&
      (await elegirRango.getByLabel("Hasta").getAttribute("max")) === hoyISO);
  await page.keyboard.press("Escape");
  await elegirRango.waitFor({ state: "detached", timeout: 5000 });
  ok("UI: Escape cierra el popover sin aplicar", true);
  await filtroFecha.selectOption("todas");
}

/** Cancelar → «Deshacer», reabrir a mano y que un entregado no ofrezca reabrir. */
async function recorridoRecuperacion(page, { itemId, entregadoId, canceladoId, deshacerId }) {
  console.log("\n== UI: Pedidos — cancelar, Deshacer y Reabrir como borrador ==");
  const stockAntes = (await articulo(itemId))?.stock;
  const movsAntes = (await movimientos(itemId)).length;

  await page.goto(`${BASE}/inbox`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-lista-chats]").getByRole("button", { name: new RegExp(CONTACT_NAME) }).click();
  await page.getByRole("tab", { name: "Pedidos", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "Pedidos" });
  const folio = `PED-${deshacerId.slice(4).toUpperCase()}`;
  await panel.getByRole("button", { name: new RegExp(`${folio}.*Abrir el pedido`) }).click();
  // El menú cambia de ámbito al cargar el detalle y se cierra si ya estaba abierto.
  await panel.getByRole("button", { name: "Preparar pedido", exact: true }).waitFor();
  await page.getByRole("button", { name: "Más acciones", exact: true }).click();
  await page.getByRole("menu", { name: "Más acciones" }).getByRole("menuitem", { name: "Cancelar pedido…" }).click();
  const confirmacion = page.getByRole("dialog", { name: "¿Cancelar el pedido?" });
  await confirmacion.waitFor({ timeout: 5000 });
  await confirmacion.getByRole("button", { name: "Cancelar pedido" }).click();
  const aviso = page.getByRole("status").filter({ hasText: `Pedido ${folio} cancelado.` });
  await aviso.waitFor({ timeout: 15000 });
  ok("UI: cancelar muestra el aviso con «Deshacer»", (await aviso.getByRole("button", { name: "Deshacer" }).count()) === 1);
  ok("UI: cancelar repuso el stock", (await articulo(itemId))?.stock === stockAntes + 1, `stock=${(await articulo(itemId))?.stock}`);
  const stockCancelado = (await articulo(itemId))?.stock;
  const movsCancelado = (await movimientos(itemId)).length;
  await aviso.getByRole("button", { name: "Deshacer" }).click();
  await hasta(async () => (await detalle(deshacerId))?.order?.status === "borrador");
  ok("UI: «Deshacer» deja el pedido en borrador", (await detalle(deshacerId))?.order?.status === "borrador");
  ok("UI: «Deshacer» no toca el stock", (await articulo(itemId))?.stock === stockCancelado);
  ok("UI: «Deshacer» no crea movimientos", (await movimientos(itemId)).length === movsCancelado && movsCancelado === movsAntes + 1);
  ok("UI: el aviso desaparece tras deshacer", (await aviso.count()) === 0);

  // Reabrir a mano un cancelado.
  await page.goto(`${BASE}/orders?pedido=${encodeURIComponent(canceladoId)}`, { waitUntil: "domcontentloaded" });
  const cajon2 = page.getByRole("dialog").first();
  await cajon2.waitFor({ timeout: 20000 });
  const reabrir = cajon2.getByRole("button", { name: "Reabrir como borrador" });
  await reabrir.waitFor({ timeout: 10000 });
  ok("UI: un cancelado ofrece «Reabrir como borrador»", (await reabrir.count()) === 1);
  const stockAntesManual = (await articulo(itemId))?.stock;
  await reabrir.click();
  const dialogoReabrir = page.getByRole("dialog", { name: "¿Reabrir como borrador?" });
  await dialogoReabrir.waitFor({ timeout: 5000 });
  await dialogoReabrir.getByRole("button", { name: "Reabrir como borrador" }).click();
  await page.getByText("Pedido reabierto como borrador.").waitFor({ timeout: 15000 });
  ok("UI: reabrir deja el pedido en borrador", (await detalle(canceladoId))?.order?.status === "borrador");
  ok("UI: reabrir no toca el stock", (await articulo(itemId))?.stock === stockAntesManual);

  // Un entregado no se reabre ni se cancela.
  await page.goto(`${BASE}/orders?pedido=${encodeURIComponent(entregadoId)}`, { waitUntil: "domcontentloaded" });
  const cajon3 = page.getByRole("dialog").first();
  await cajon3.waitFor({ timeout: 20000 });
  await cajon3.locator('[aria-current="step"]').getByText("Entregado", { exact: true }).waitFor({ timeout: 10000 });
  ok("UI: un entregado NO ofrece «Reabrir como borrador»", (await page.getByRole("button", { name: "Reabrir como borrador" }).count()) === 0);
  ok("UI: un entregado tampoco ofrece «Cancelar pedido»", (await page.getByRole("button", { name: "Cancelar pedido" }).count()) === 0);
}

/** Búsqueda, conmutador Lista|Tabla y cajón de Pedidos (patrón de la maqueta). */
async function recorridoListadoPedidos(page, orderId) {
  console.log("\n== UI: Pedidos — búsqueda, conmutador y cajón ==");
  await page.evaluate(() => localStorage.removeItem("ferrychat.pedidos.vista"));
  await page.goto(`${BASE}/orders`, { waitUntil: "domcontentloaded" });
  const buscador = page.getByRole("searchbox");
  await buscador.waitFor({ timeout: 20000 });
  // El pie de paginación también es un `status` («N pedidos · Página 1 de 2»):
  // el contador de la barra es el único que empieza por «n de total».
  const contador = page.getByRole("status").filter({ hasText: /^\s*\d+ de \d+\s*$/ });
  await page.getByRole("status").filter({ hasText: /^\s*\d+ de [1-9]\d*\s*$/ }).waitFor({ timeout: 20000 });
  const total = Number(((await contador.textContent()) ?? "").match(/de (\d+)/)?.[1] ?? "0");
  ok("UI: el contador muestra «n de total»", total >= 1, await contador.textContent());
  ok("UI: sin cajón al cargar", (await page.getByRole("dialog").count()) === 0);

  // Atajo «/» enfoca la búsqueda; el debounce filtra por el ID.
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("/");
  ok("UI: «/» enfoca la búsqueda", await buscador.evaluate((el) => el === document.activeElement));
  await buscador.fill(orderId);
  await esperarSinCarga(page);
  await page.getByRole("status").filter({ hasText: new RegExp(`^\\s*1 de ${total}\\s*$`) }).waitFor({ timeout: 5000 });
  ok("UI: la búsqueda por ID deja un resultado", (await page.locator("[data-detalle-id]").count()) === 1);
  await buscador.fill("zzz-no-existe");
  await esperarSinCarga(page);
  await page.getByText("Sin resultados").waitFor({ timeout: 5000 });
  ok("UI: sin coincidencias, estado vacío con acción", (await page.getByRole("button", { name: "Limpiar búsqueda" }).count()) > 0);
  await buscador.press("Escape");
  await esperarSinCarga(page);
  await page.getByRole("status").filter({ hasText: new RegExp(`^\\s*${total} de ${total}\\s*$`) }).waitFor({ timeout: 5000 });
  ok("UI: Esc limpia la búsqueda", (await buscador.inputValue()) === "");

  // Filtro por estado: la lista se resuelve en el servidor; se espera su
  // respuesta y el contador ya cargado (no un tiempo fijo) antes de leerlo.
  const [respuestaEstado] = await Promise.all([
    page.waitForResponse((r) => {
      try {
        const u = new URL(r.url());
        return u.pathname === "/api/orders" && u.searchParams.get("estado") === "confirmado" && r.ok();
      } catch {
        return false;
      }
    }),
    page.getByLabel("Filtrar por estado").selectOption("confirmado"),
  ]);
  await esperarSinCarga(page);
  const cuerpoEstado = await respuestaEstado.json().catch(() => null);
  if (Number.isInteger(cuerpoEstado?.total) && Number.isInteger(cuerpoEstado?.totalGeneral)) {
    await page.getByRole("status")
      .filter({ hasText: new RegExp(`^\\s*${cuerpoEstado.total} de ${cuerpoEstado.totalGeneral}\\s*$`) })
      .first().waitFor({ timeout: 5000 });
  } else {
    await page.getByRole("status").filter({ hasText: /^\s*[1-9]\d* de \d+\s*$/ }).first().waitFor({ timeout: 5000 });
  }
  const confirmados = Number(((await contador.textContent()) ?? "").match(/^\s*(\d+)/)?.[1] ?? "-1");
  ok("UI: el filtro por estado reduce el contador", confirmados >= 1 && confirmados <= total, await contador.textContent());
  await page.getByLabel("Filtrar por estado").selectOption("todos");
  await esperarSinCarga(page);

  // Conmutador Lista | Tabla con persistencia.
  const botonTabla = page.getByRole("radio", { name: "Tabla", exact: true });
  const botonLista = page.getByRole("radio", { name: "Lista", exact: true });
  ok("UI: Pedidos no ofrece la vista Tarjetas", (await page.getByRole("radio", { name: "Tarjetas", exact: true }).count()) === 0);
  ok("UI: por defecto la vista es Lista", (await botonLista.getAttribute("aria-checked")) === "true");
  await botonTabla.click();
  ok("UI: Tabla queda aria-checked", (await botonTabla.getAttribute("aria-checked")) === "true");
  // La tabla se pinta en el siguiente render: se espera antes de leer sus cabeceras.
  await page.locator("th[scope=col]").first().waitFor({ timeout: 5000 });
  const cabeceras = (await page.locator("th[scope=col]").allTextContents()).map((t) => t.trim());
  ok("UI: columnas de la tabla de Pedidos", ["Pedido", "Cliente", "Fecha y hora", "Estado", "Entrega", "Pago y saldo", "Total"].every((c, i) => cabeceras[i] === c), cabeceras.join(","));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("table").waitFor({ timeout: 20000 });
  ok("UI: la vista Tabla persiste tras recargar", true);

  // Cajón: abre con el ID, Esc cierra y devuelve el foco, hash compartible.
  const disparador = page.locator(`button[data-detalle-id="${orderId}"]`);
  await disparador.click();
  const cajon = page.getByRole("dialog");
  await cajon.waitFor({ timeout: 10000 });
  ok("UI: el hash refleja #pedido=", page.url().includes(`#pedido=${orderId}`), page.url());
  ok("UI: el foco entra al cajón", await cajon.evaluate((el) => el.contains(document.activeElement)));
  await cajon.getByRole("button", { name: /Cambios del pedido/ }).waitFor({ timeout: 10000 });
  await page.keyboard.press("Escape");
  await cajon.waitFor({ state: "detached", timeout: 5000 });
  ok("UI: Esc cierra el cajón", (await page.getByRole("dialog").count()) === 0);
  ok("UI: el foco vuelve al disparador", await disparador.evaluate((el) => el === document.activeElement));
  ok("UI: al cerrar se limpia el hash", !page.url().includes("#pedido="), page.url());
  await page.goto(`${BASE}/orders#pedido=${encodeURIComponent(orderId)}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("dialog").waitFor({ timeout: 20000 });
  ok("UI: el enlace #pedido= abre el cajón al cargar", true);
  await page.getByRole("button", { name: "Volver a la lista de pedidos" }).click();
  // 121 — En escritorio el panel sigue montado mientras dura la animación de salida.
  await page.getByRole("dialog").waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  ok("UI: «Volver a la lista» cierra el cajón", (await page.getByRole("dialog").count()) === 0);
  await page.evaluate(() => localStorage.removeItem("ferrychat.pedidos.vista"));
}

/** Tanda 1: la barra decide por el ANCHO DEL CONTENIDO (1100 px) y la fila R2-b mide 72 px con columna derecha fija. */
async function recorridoBarraYFilaPedidos(page) {
  console.log("\n== UI: Pedidos — barra por ancho del contenido y fila R2-b ==");
  const original = page.viewportSize();
  try {
    for (const [ancho, esperaCompacta] of [[1920, false], [800, true]]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await page.goto(`${BASE}/orders`, { waitUntil: "domcontentloaded" });
      await page.locator(".barra-pedidos").waitFor({ timeout: 20000 });
      await page.waitForTimeout(300);
      const caja = await page.locator(".barra-pedidos").evaluate((el) => el.clientWidth);
      const filtros = page.getByRole("button", { name: /^Filtros(, \d+ activos)?$/ });
      const compacta = (await filtros.count()) === 1;
      ok(`UI: a ${ancho} px de ventana (contenido ${caja} px) la barra es ${esperaCompacta ? "compacta" : "de una fila"}`,
        compacta === esperaCompacta && compacta === (caja < 1100), `compacta=${compacta}`);
      ok("UI: «Con saldo» es un botón-chip con aria-pressed",
        (await page.getByRole("button", { name: "Con saldo", exact: true }).getAttribute("aria-pressed")) === "false");
      ok("UI: sin filtros activos no hay «Limpiar»", (await page.getByRole("button", { name: "Limpiar filtros", exact: true }).count()) === 0);
      if (compacta) {
        const r = await page.evaluate(() => {
          const caja = document.querySelector(".barra-pedidos");
          const buscador = caja.querySelector('input[type="search"]').parentElement.getBoundingClientRect();
          const boton = [...caja.querySelectorAll("button")].find((b) => /^Filtros/.test(b.getAttribute("aria-label") ?? "")).getBoundingClientRect();
          return { hueco: boton.left - buscador.right, derecha: caja.getBoundingClientRect().right - boton.right, ancho: buscador.width };
        });
        ok("UI: «Filtros» queda a 12 px del buscador y al borde derecho", Math.abs(r.hueco - 12) <= 1.5 && r.derecha <= 1.5, JSON.stringify(r));
        await filtros.click();
        const panel = page.getByRole("dialog", { name: "Filtros" });
        await panel.waitFor();
        await panel.getByLabel("Filtrar por estado").selectOption("confirmado");
  await esperarSinCarga(page);
        await page.keyboard.press("Escape");
        ok("UI: Escape cierra los filtros y devuelve el foco al botón", await filtros.evaluate((el) => el === document.activeElement));
        ok("UI: con un filtro activo, «Filtros, 1 activos» con insignia «1» y aparece «Limpiar»",
          (await filtros.getAttribute("aria-label")) === "Filtros, 1 activos"
          && (await filtros.locator("[data-forma]").textContent()) === "1"
          && (await page.getByRole("button", { name: "Limpiar filtros", exact: true }).count()) === 1);
        await page.getByRole("button", { name: "Limpiar filtros", exact: true }).click();
  await esperarSinCarga(page);
        ok("UI: «Limpiar» deja los filtros en cero (sin insignia)",
          (await filtros.getAttribute("aria-label")) === "Filtros" && (await filtros.locator("[data-forma]").count()) === 0);
      }
    }
    // Fila R2-b (a 1920 px la caja supera los 640 px).
    await page.setViewportSize({ width: 1920, height: 900 });
    await page.goto(`${BASE}/orders`, { waitUntil: "domcontentloaded" });
    await page.locator("button[data-detalle-id]").first().waitFor({ timeout: 20000 });
    const filas = await page.locator("button[data-detalle-id]").evaluateAll((bs) => bs.slice(0, 6).map((b) => {
      const r = (el) => el.getBoundingClientRect();
      const lado = b.querySelector(".r2-lado");
      const total = b.querySelector(".r2-total");
      const saldo = b.querySelector(".r2-saldo");
      const cuerpo = lado.previousElementSibling;
      return {
        alto: Math.round(r(b).height), ancho: Math.round(r(lado).width),
        total_saldo: Math.round(r(saldo).top - r(total).bottom),
        hastaTexto: Math.round(r(lado).left - Math.max(...[...cuerpo.querySelectorAll("*")].map((e) => r(e).right).filter((x) => x <= r(lado).left + 1))),
        saldoReservado: r(saldo).height >= 15,
      };
    }));
    ok("UI: todas las filas miden 72 px", filas.length > 0 && filas.every((f) => f.alto === 72), JSON.stringify(filas));
    ok("UI: la columna derecha mide 96 px y el saldo reserva su hueco", filas.every((f) => f.ancho === 96 && f.saldoReservado), JSON.stringify(filas));
    ok("UI: 7 px entre total y saldo", filas.every((f) => Math.abs(f.total_saldo - 7) <= 1), JSON.stringify(filas));
    ok("UI: ≥ 16 px entre el texto y la columna derecha", filas.every((f) => f.hastaTexto >= 16 - 1), JSON.stringify(filas));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const movil = await page.locator("button[data-detalle-id]").first().evaluate((b) => ({
      alto: Math.round(b.getBoundingClientRect().height), lado: Math.round(b.querySelector(".r2-lado").getBoundingClientRect().width),
      desborda: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }));
    ok("UI: a 390 px la fila sigue en 72 px, columna de 80 px y sin desbordar", movil.alto === 72 && movil.lado === 80 && !movil.desborda, JSON.stringify(movil));
  } finally {
    await page.setViewportSize(original ?? { width: 1440, height: 900 });
  }
}

/** Filas de trazabilidad visibles en la tabla del cajón del artículo. */
async function movimientosDelUi(cajon) {
  return cajon.locator("tbody tr").count();
}

/**
 * Issue #14 — Inventario en Tarjetas: tocar selecciona (solo quien administra), el detalle va en «⋮», seleccionar no
 * mueve nada, y las áreas de cámara y «⋮» miden ≥ 44 px sin solaparse, también en tamaño «chico».
 */
async function recorridoSeleccionInventario(page) {
  console.log("\n== UI: Inventario — selección en tarjetas ==");
  await page.evaluate(() => localStorage.removeItem("ferrychat.inventario.vista"));
  await page.goto(`${BASE}/inventory`, { waitUntil: "domcontentloaded" });
  const tarjetas = page.locator("li[data-clave]");
  const casillas = tarjetas.locator('input[type="checkbox"]');
  await casillas.nth(2).waitFor({ state: "attached", timeout: 20000 });
  const nombre = (i) => tarjetas.nth(i).locator("span.line-clamp-2");
  const marcadas = () => casillas.evaluateAll((cs) => cs.filter((c) => c.checked).length);
  const barra = page.getByRole("toolbar", { name: "Acciones de la selección" });
  const controles = tarjetas.getByRole("button", { name: /^(Opciones de|Agregar foto de) / });
  const fotos = () => page.locator("li[data-clave] > div > div > div.relative").evaluateAll((els) => els.map((el) => el.outerHTML));

  const reposo = await estadoDeCasillas(casillas);
  ok("UI: en reposo ninguna casilla de tarjeta se ve ni recibe el puntero", reposo.every(enReposo), JSON.stringify(reposo[0]));
  const [cajas, miniaturas, visibles] = [await cajasDe(tarjetas), await fotos(), await controles.count()];
  await nombre(0).click();
  await barra.waitFor();
  ok("UI: tocar la tarjeta selecciona, un clic un cambio, sin abrir el detalle",
    (await marcadas()) === 1 && (await page.getByRole("dialog").count()) === 0);
  ok("UI: con una seleccionada todas enseñan su casilla", (await estadoDeCasillas(casillas)).every(aLaVista));
  ok("UI: con selección se ocultan «⋮» y la cámara", visibles > 0 && (await controles.count()) === 0, String(await controles.count()));
  ok("UI: seleccionar no mueve ni redimensiona ninguna tarjeta", JSON.stringify(await cajasDe(tarjetas)) === JSON.stringify(cajas),
    JSON.stringify([cajas[0], (await cajasDe(tarjetas))[0]]));
  const aire = await tarjetas.evaluateAll((lis) => lis.map((li) => {
    const linea = li.querySelector(".border-t");
    const anterior = linea.parentElement.previousElementSibling;
    return linea.getBoundingClientRect().top - anterior.getBoundingClientRect().bottom;
  }));
  ok("UI: al menos 8 px entre la última línea de texto y el separador de cifras", aire.every((v) => v >= 7.9), String(Math.min(...aire)));
  ok("UI: la miniatura no cambia al seleccionar", miniaturas.length > 0 && JSON.stringify(await fotos()) === JSON.stringify(miniaturas));
  await nombre(1).click();
  ok("UI: la segunda tarjeta suma una", (await marcadas()) === 2);
  await casillas.nth(1).click();
  ok("UI: la casilla alterna una sola vez", (await marcadas()) === 1);
  await barra.getByRole("button", { name: "Cancelar", exact: true }).click();
  await barra.waitFor({ state: "detached" });
  ok("UI: «Cancelar» limpia y deja el foco en la casilla",
    (await marcadas()) === 0 && (await casillas.nth(0).evaluate((el) => el === document.activeElement)));
  ok("UI: al soltar la última vuelven «⋮» y la cámara", (await controles.count()) === visibles);
  await nombre(0).click();
  await barra.waitFor();
  await page.keyboard.press("Escape");
  await barra.waitFor({ state: "detached" });
  ok("UI: Escape limpia la selección", (await marcadas()) === 0);
  await casillas.nth(0).focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  ok("UI: la casilla en reposo se ve con el foco de teclado", aLaVista((await estadoDeCasillas(casillas.nth(0)))[0]));
  // Con el foco, la casilla ocupa la esquina en lugar de «⋮»; Tab sigue a «⋮».
  await page.keyboard.press("Tab");
  ok("UI: Tab pasa de la casilla a «⋮», que vuelve a verse",
    await tarjetas.nth(0).getByRole("button", { name: /^(Opciones de|Agregar foto de) / }).first().evaluate((el) => el === document.activeElement));
  await page.evaluate(() => document.activeElement?.blur());

  const puntos = tarjetas.nth(0).getByRole("button", { name: /^Opciones de / });
  await puntos.click();
  const opciones = await page.getByRole("menuitem").allInnerTexts();
  ok("UI: «Ver detalle» es la primera opción de «⋮»", opciones[0]?.trim() === "Ver detalle", opciones.join("|"));
  await page.getByRole("menuitem", { name: "Ver detalle", exact: true }).click();
  const cajon = page.getByRole("dialog");
  await cajon.waitFor({ timeout: 10000 });
  ok("UI: «Ver detalle» no selecciona", (await marcadas()) === 0);
  await page.keyboard.press("Escape");
  await cajon.waitFor({ state: "detached", timeout: 5000 });
  ok("UI: al cerrar el detalle el foco vuelve a «⋮»", await puntos.evaluate((el) => el === document.activeElement));

  const sinFoto = tarjetas.filter({ has: page.getByRole("button", { name: /^Agregar foto de / }) }).first();
  for (const [tamano, ancho] of [["normal", 1440], ["chico", 1440], ["chico", 390], ["normal", 390]]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.locator("html").evaluate((el, t) => { el.dataset.tamano = t; }, tamano);
    await sinFoto.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const camara = await areaEfectiva(sinFoto.getByRole("button", { name: /^Agregar foto de / }));
    const menu = await areaEfectiva(sinFoto.getByRole("button", { name: /^Opciones de / }));
    ok(`UI: cámara y «⋮» con área ≥ 44 px y sin solaparse (${tamano}, ${ancho}px)`,
      [camara.ancho, camara.alto, menu.ancho, menu.alto].every((v) => v >= 43) && camara.derecha <= menu.izquierda + 0.5,
      JSON.stringify({ camara, menu }));
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator("html").evaluate((el) => { el.dataset.tamano = "normal"; });

  // Una vista sin selección no conserva una selección invisible.
  await page.getByRole("radio", { name: "Tabla", exact: true }).click();
  await page.locator("tbody").getByRole("checkbox").first().click();
  await barra.waitFor();
  await page.getByRole("radio", { name: "Lista", exact: true }).click();
  await barra.waitFor({ state: "detached" });
  await page.getByRole("radio", { name: "Tarjetas", exact: true }).click();
  await casillas.nth(2).waitFor({ state: "attached" });
  ok("UI: cambiar de vista descarta la selección", (await marcadas()) === 0 && (await barra.count()) === 0);

  await probarInterruptorDeSeleccion(page);

  // Un miembro sin permisos de configuración: tocar abre el detalle y no hay casillas.
  const correo = `miembro-${RUN}@ferrychat.test`;
  const clave = "password-e2e-miembro";
  const alta = await page.request.post(`${BASE}/api/settings/team`, { data: { name: "Miembro QA", email: correo, password: temporalDe(clave), perfil: { tipo: "sistema", clave: "vendedor" } }, headers: { origin: BASE } });
  ok("se crea un miembro de prueba", alta.ok(), await alta.text());
  await asignarPerfilSiAplica(async (method, ruta, data) => {
    const x = await page.request.fetch(`${BASE}${ruta}`, { method, data, headers: { origin: BASE } });
    return { status: x.status(), json: await x.json().catch(() => null) };
  }, correo);
  let sesionMiembro = null;
  let errorMiembro = null;
  try {
    sesionMiembro = { cookie: await cookieDePrimeraEntrada(BASE, correo, clave) };
  } catch (error) {
    errorMiembro = error;
  }
  const ctxMiembro = await page.context().browser().newContext({
    viewport: { width: 1440, height: 900 },
    ...(sesionMiembro ? { storageState: estadoDesdeCookie(BASE, sesionMiembro.cookie) } : {}),
  });
  try {
    ok("el miembro inicia sesión", Boolean(sesionMiembro), errorMiembro?.message);
    const miembro = await ctxMiembro.newPage();
    await miembro.goto(`${BASE}/inventory`, { waitUntil: "domcontentloaded" });
    const suyas = miembro.locator("li[data-clave]");
    await suyas.nth(2).waitFor({ timeout: 20000 });
    ok("UI: el miembro no tiene casillas en Inventario", (await suyas.locator('input[type="checkbox"]').count()) === 0);
    await cerrarAvisoEsperando(miembro);
    await suyas.first().locator("span.line-clamp-2").click();
    await miembro.getByRole("dialog").waitFor({ timeout: 10000 });
    ok("UI: al miembro tocar la tarjeta le abre el detalle", miembro.url().includes("#articulo="), miembro.url());
    await miembro.keyboard.press("Escape");
    await miembro.getByRole("dialog").waitFor({ state: "detached" });
    await miembro.getByRole("button", { name: "Opciones de la tabla" }).click();
    ok("UI: el miembro no tiene el interruptor «Selección múltiple»",
      (await miembro.getByRole("menuitemcheckbox", { name: "Selección múltiple" }).count()) === 0);
  } finally {
    await ctxMiembro.close();
  }
}

/**
 * Espera a que el control no se mueva ni se desplace ninguno de sus contenedores (incluido el horizontal de la
 * tabla) durante 5 fotogramas seguidos; falla si en 120 no lo consigue.
 */
async function esperarQuieto(control) {
  const quieto = await control.evaluate((el) => new Promise((resolver) => {
    let previa = "";
    let iguales = 0;
    let fotogramas = 0;
    const medir = () => {
      const r = el.getBoundingClientRect();
      const desplazamientos = [];
      for (let n = el.parentElement; n; n = n.parentElement) desplazamientos.push(n.scrollLeft, n.scrollTop);
      const actual = JSON.stringify([r.x, r.y, desplazamientos]);
      iguales = actual === previa ? iguales + 1 : 0;
      previa = actual;
      if (iguales >= 5) resolver(true);
      else if (++fotogramas >= 120) resolver(false);
      else requestAnimationFrame(medir);
    };
    requestAnimationFrame(medir);
  }));
  if (!quieto) throw new Error("El control no dejó de moverse en 120 fotogramas.");
}

/** Issue #14 — «Selección múltiple»: encendida por defecto, un solo interruptor para Tarjetas y Tabla, y recordada. */
async function probarInterruptorDeSeleccion(page) {
  const tarjetas = page.locator("li[data-clave]");
  const casillas = tarjetas.locator('input[type="checkbox"]');
  const barra = page.getByRole("toolbar", { name: "Acciones de la selección" });
  const interruptor = page.getByRole("menuitemcheckbox", { name: "Selección múltiple" });
  const abrirMenu = () => page.getByRole("button", { name: "Opciones de la tabla" }).click();
  const conmutar = async () => { await abrirMenu(); await interruptor.click(); };
  await page.evaluate(() => localStorage.removeItem("ferrychat-inventario-seleccion-multiple"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await casillas.nth(2).waitFor({ state: "attached", timeout: 20000 });
  await abrirMenu();
  ok("UI: «Selección múltiple» viene encendida", (await interruptor.getAttribute("aria-checked")) === "true");
  await page.keyboard.press("Escape");
  await tarjetas.nth(0).locator("span.line-clamp-2").click();
  await barra.waitFor();
  await conmutar();
  await barra.waitFor({ state: "detached" });
  ok("UI: apagarla limpia la selección y quita las casillas de Tarjetas", (await casillas.count()) === 0);
  await page.reload({ waitUntil: "domcontentloaded" });
  await tarjetas.nth(2).waitFor({ timeout: 20000 });
  await abrirMenu();
  ok("UI: apagada se recuerda al recargar", (await interruptor.getAttribute("aria-checked")) === "false" && (await casillas.count()) === 0);
  await page.keyboard.press("Escape");
  await tarjetas.nth(0).locator("span.line-clamp-2").click();
  await page.getByRole("dialog").waitFor({ timeout: 10000 });
  ok("UI: apagada, tocar la tarjeta abre el detalle", page.url().includes("#articulo="), page.url());
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.getByRole("radio", { name: "Tabla", exact: true }).click();
  await page.locator("tbody tr").first().waitFor();
  ok("UI: apagada, la Tabla no tiene columna de casillas", (await page.getByRole("table").getByRole("checkbox").count()) === 0);
  await page.getByRole("radio", { name: "Lista", exact: true }).click();
  await abrirMenu();
  ok("UI: en Lista el interruptor está deshabilitado y refleja lo guardado",
    (await interruptor.getAttribute("aria-disabled")) === "true" && (await interruptor.getAttribute("aria-checked")) === "false");
  await page.keyboard.press("Escape");
  // La tabla y su engranaje llegan juntos: nunca hay filas con el engranaje todavía fuera de la cabecera.
  await page.evaluate(() => {
    window.__engranajeSuelto = false;
    window.__vigiaEngranaje = new MutationObserver(() => {
      const boton = document.querySelector('button[aria-label="Opciones de la tabla"]');
      if (document.querySelector("tbody tr") && boton && !boton.closest("th")) window.__engranajeSuelto = true;
    });
    window.__vigiaEngranaje.observe(document.body, { subtree: true, childList: true });
  });
  await page.getByRole("radio", { name: "Tabla", exact: true }).click();
  // El menú se cierra con cualquier scroll: se abre una sola vez, con la tabla ya quieta.
  await page.locator("tbody tr [data-detalle-id]").first().waitFor();
  ok("UI: al pasar a Tabla el engranaje aparece ya en la cabecera", await page.evaluate(() => {
    window.__vigiaEngranaje.disconnect();
    return !window.__engranajeSuelto;
  }));
  const engranaje = page.getByRole("button", { name: "Opciones de la tabla" });
  await engranaje.scrollIntoViewIfNeeded();
  await esperarQuieto(engranaje);
  await engranaje.click();
  await interruptor.waitFor({ state: "visible" });
  await interruptor.click();
  await page.locator("tbody").getByRole("checkbox").first().waitFor();
  ok("UI: encendida, la Tabla recupera las casillas", (await page.locator("tbody").getByRole("checkbox").count()) > 0);
  await page.getByRole("radio", { name: "Tarjetas", exact: true }).click();
  await casillas.nth(2).waitFor({ state: "attached" });
  ok("UI: y Tarjetas también", (await casillas.count()) === (await tarjetas.count()));
}

/**
 * Issue #14 — Barra de Artículos: píldoras de 38 px con área ≥ 44 sin solapes, bordes alineados con la lista, Tab en el
 * orden que se ve, filas según el ancho del contenido y chips solo con filtros activos.
 */
async function recorridoBarraInventario(page) {
  console.log("\n== UI: Inventario — barra de herramientas ==");
  await page.evaluate(() => localStorage.removeItem("ferrychat.inventario.vista"));
  await page.goto(`${BASE}/inventory`, { waitUntil: "domcontentloaded" });
  const barra = page.locator(".inv-barra");
  await page.locator("li[data-clave]").nth(2).waitFor({ timeout: 20000 });
  const medir = () => barra.evaluate((raiz) => {
    const visibles = [...raiz.querySelectorAll('input[type="search"], select, button:not([tabindex="-1"])')]
      .filter((el) => el.getClientRects().length > 0 && !el.closest("ul"));
    const caja = (el) => {
      // Lo que se ve: la píldora del buscador, del orden y del conmutador, o el propio botón.
      const visible = el.matches("input") ? el.parentElement : el.matches("select") ? el.parentElement
        : el.closest('[role="radiogroup"]') ?? el;
      return visible.getBoundingClientRect();
    };
    const filas = [...raiz.querySelectorAll(":scope > .inv-fila")].map((f) => f.getBoundingClientRect());
    const orden = visibles.map((el, i) => ({ i, r: el.getBoundingClientRect() }))
      .sort((a, b) => (Math.abs((a.r.top + a.r.bottom) - (b.r.top + b.r.bottom)) > 20 ? a.r.top - b.r.top : a.r.left - b.r.left))
      .map((x) => x.i);
    // Con scroll horizontal, los filtros rápidos pueden quedar fuera: no cuentan para el borde derecho.
    const rb = raiz.getBoundingClientRect();
    const derechas = visibles.filter((el) => !el.closest(".inv-rapidos")).map((el) => caja(el).right);
    const tarjetas = [...document.querySelectorAll("li[data-clave]")].map((li) => li.getBoundingClientRect());
    // El borde de la lista es el de su rejilla (`ul`), no el de la última tarjeta:
    // con menos tarjetas que columnas, la última no llega al borde derecho.
    const rejilla = document.querySelector("li[data-clave]")?.closest("ul")?.getBoundingClientRect();
    const izquierdaLista = rejilla ? rejilla.left : Math.min(...tarjetas.map((r) => r.left));
    const derechaLista = rejilla ? rejilla.right : Math.max(...tarjetas.map((r) => r.right));
    return {
      altos: [...new Set(visibles.map((el) => Math.round(caja(el).height)))],
      nombres: visibles.map((el) => el.getAttribute("aria-label") ?? el.textContent.trim()),
      orden, filas: filas.length,
      separacion: filas.slice(1).map((f, i) => Math.round(f.top - filas[i].bottom)),
      izquierda: Math.round(rb.left), derecha: Math.round(Math.max(...derechas)),
      listaIzquierda: Math.round(izquierdaLista), listaDerecha: Math.round(derechaLista),
      hastaLista: tarjetas.length ? Math.round(Math.min(...tarjetas.map((r) => r.top)) - filas.at(-1).bottom) : null,
      desborde: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      contador: raiz.querySelector(".inv-contador").getClientRects().length,
    };
  });
  for (const [ancho, filtrosActivos] of [[1440, false], [830, false], [390, false], [320, false], [1440, true], [390, true]]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.waitForTimeout(400);
    if (filtrosActivos) await barra.getByRole("button", { name: /^Agotados/ }).click();
    else if (await barra.getByRole("button", { name: "Limpiar filtros" }).count()) await barra.getByRole("button", { name: "Limpiar filtros" }).click();
    await page.waitForTimeout(400);
    const m = await medir();
    const caso = `${ancho}px${filtrosActivos ? " con filtros" : ""}`;
    ok(`UI: barra (${caso}): todos los controles miden 38 px`, m.altos.length === 1 && m.altos[0] === 38, JSON.stringify(m));
    ok(`UI: barra (${caso}): Tab sigue el orden que se ve`, m.orden.every((v, i) => v === i), JSON.stringify([m.orden, m.nombres]));
    const filas = (ancho < 600 ? 3 : 2) + (filtrosActivos ? 1 : 0);
    ok(`UI: barra (${caso}): ${filas} filas separadas 12 px y sin desborde`,
      m.filas === filas && m.separacion.every((v) => v === 12) && m.desborde === 0 && m.contador === 1, JSON.stringify(m));
    if (!filtrosActivos) {
      ok(`UI: barra (${caso}): bordes alineados con la lista y ~14 px hasta ella`,
        Math.abs(m.izquierda - m.listaIzquierda) <= 1 && Math.abs(m.derecha - m.listaDerecha) <= 1 && m.hastaLista >= 13 && m.hastaLista <= 15, JSON.stringify(m));
      const controles = barra.locator('input[type="search"], select, button:not([tabindex="-1"])').filter({ visible: true });
      const areas = [];
      for (let i = 0; i < await controles.count(); i++) {
        const control = controles.nth(i);
        await control.scrollIntoViewIfNeeded();
        areas.push({ n: await control.getAttribute("aria-label") ?? await control.textContent(), ...await areaEfectiva(control) });
        await barra.locator(".inv-rapidos").evaluate((el) => { el.scrollLeft = 0; });
      }
      // Los filtros rápidos parcialmente fuera del desplazamiento horizontal solo enseñan una parte.
      const cortos = areas.filter((a) => a.alto < 43 || (ancho >= 390 && a.ancho < 36));
      ok(`UI: barra (${caso}): áreas táctiles de 44 px de alto`, areas.every((a) => a.alto >= 43 || a.ancho === 0), JSON.stringify(cortos));
    }
  }
  await barra.getByRole("button", { name: "Limpiar filtros" }).click();
  await esperarSinCarga(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(400);
  await page.getByRole("radio", { name: "Tabla", exact: true }).click();
  await page.locator("tbody tr").first().waitFor();
  const t = await medir();
  ok("UI: barra en Tabla: sin orden ni engranaje, mismas medidas y dos filas",
    t.filas === 2 && t.altos.join() === "38" && !t.nombres.includes("Ordenar") && !t.nombres.includes("Opciones de la tabla"), JSON.stringify(t));
  await page.getByRole("radio", { name: "Tarjetas", exact: true }).click();
}

/** Búsqueda, tabla y trazabilidad del cajón de Inventario. */
async function recorridoListadoInventario(page, nombre) {
  console.log("\n== UI: Inventario — búsqueda, tabla, cajón y trazabilidad ==");
  await page.evaluate(() => localStorage.removeItem("ferrychat.inventario.vista"));
  await page.goto(`${BASE}/inventory`, { waitUntil: "domcontentloaded" });
  const buscador = page.getByRole("searchbox");
  await buscador.waitFor({ timeout: 20000 });
  const filas = page.locator("[data-detalle-id]");
  const unArticulo = page.getByRole("status").filter({ hasText: /^1 de \d+ artículos?$/ });
  await filas.first().waitFor({ timeout: 20000 });
  await buscador.fill(UI_SKU.toLowerCase());
  await esperarSinCarga(page);
  await unArticulo.waitFor({ timeout: 5000 });
  ok("UI: la búsqueda por SKU encuentra el artículo", (await filas.count()) === 1, String(await filas.count()));
  await buscador.fill("");
  await esperarSinCarga(page);
  await filas.nth(2).waitFor({ timeout: 10000 });
  const nombreNormalizado = nombre.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  await buscador.fill(nombreNormalizado);
  await esperarSinCarga(page);
  await unArticulo.waitFor({ timeout: 5000 });
  ok("UI: la búsqueda por nombre (sin acentos ni mayúsculas) también", (await filas.count()) === 1);

  // Tercera vista: Tarjetas (solo Inventario).
  await buscador.fill("");
  await esperarSinCarga(page);
  await filas.nth(2).waitFor({ timeout: 10000 });
  const botonTarjetas = page.getByRole("radio", { name: "Tarjetas", exact: true });
  ok("UI: Inventario ofrece la vista Tarjetas", (await botonTarjetas.count()) === 1);
  await botonTarjetas.click();
  await filas.nth(2).waitFor({ timeout: 10000 });
  ok("UI: la vista Tarjetas muestra varias tarjetas", (await filas.count()) >= 3, String(await filas.count()));
  // Para quien administra, tocar la tarjeta selecciona: el detalle se abre desde «⋮».
  const puntos = page.getByRole("button", { name: /^Opciones de (?!la tabla)/ }).first();
  await puntos.click();
  await page.getByRole("menuitem", { name: "Ver detalle", exact: true }).click();
  const cajonTarjeta = page.getByRole("dialog");
  await cajonTarjeta.waitFor({ timeout: 10000 });
  ok("UI: «⋮ → Ver detalle» abre el cajón del artículo", true);
  await page.keyboard.press("Escape");
  await cajonTarjeta.waitFor({ state: "detached", timeout: 5000 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("radio", { name: "Tarjetas", exact: true, checked: true }).waitFor({ timeout: 20000 });
  ok("UI: la vista Tarjetas persiste tras recargar", true);
  // Inventario abre en Tarjetas por defecto: tras recargar, «Tarjetas pulsado» ya es cierto en el HTML
  // del servidor, antes de hidratar. Un clic o un `fill` previos a la hidratación se pierden, así que se
  // repite hasta que la vista Lista queda activa y el filtro aplicado; la aserción final no cambia.
  const botonLista = page.getByRole("radio", { name: "Lista", exact: true });
  for (let intento = 0; intento < 6; intento += 1) {
    await botonLista.click();
    await buscador.fill(nombre.toLowerCase());
    if (await unArticulo.waitFor({ timeout: 2500 }).then(() => true, () => false)) break;
  }
  await unArticulo.waitFor({ timeout: 5000 });

  await page.getByRole("radio", { name: "Tabla", exact: true }).click();
  // La columna de casillas llega un instante después que la tabla (la pantalla se entera de la vista al pintarse).
  await page.locator("thead").getByRole("checkbox", { name: "Seleccionar todos" }).waitFor();
  const cabeceras = (await page.locator("th[scope=col]").allTextContents()).map((t) => t.trim());
  ok("UI: columnas de la tabla de Inventario",
    ["", "Vista previa", "SKU", "Producto", "Categoría", "Promo", "Existencia", "Mínimo", "Estado", "Precio sin IVA", "Actualizado"].every((c, i) => cabeceras[i] === c),
    cabeceras.join(","));
  await page.getByRole("radio", { name: "Lista", exact: true }).click();

  const disparador = filas.first();
  await disparador.click();
  const cajon = page.getByRole("dialog");
  await cajon.waitFor({ timeout: 10000 });
  ok("UI: el hash refleja #articulo=", page.url().includes("#articulo="), page.url());
  const resumen = cajon.getByRole("tab", { name: "Resumen", exact: true });
  const historial = cajon.getByRole("tab", { name: "Historial", exact: true });
  const existenciaAntes = await cajon.locator("dt:has-text('Existencia') + dd").textContent();
  const stockInicial = Number(existenciaAntes?.match(/\d+/)?.[0] ?? "NaN");
  // Línea base: el alta con existencia inicial deja un «ajuste» y el pedido
  // confirmado del smoke de arriba, una «confirmación» (2 filas).
  await historial.click();
  await cajon.locator("tbody tr").first().waitFor({ timeout: 10000 });
  const filasAntes = await movimientosDelUi(cajon);
  ok("UI: la trazabilidad arranca con alta + confirmación del pedido de UI", filasAntes === 2, String(filasAntes));
  await resumen.click();

  // Formulario rediseñado: segmentado Agregar / Quitar / Fijar existencia.
  const modos = cajon.getByRole("radiogroup", { name: "Tipo de ajuste" }).getByRole("radio");
  ok("UI: el ajuste ofrece los tres modos Agregar, Quitar y Fijar existencia",
    (await modos.allTextContents()).map((t) => t.trim()).join("|") === "Agregar|Quitar|Fijar existencia",
    (await modos.allTextContents()).join("|"));
  ok("UI: por defecto el modo es Agregar",
    (await cajon.getByRole("radio", { name: "Agregar" }).getAttribute("aria-checked")) === "true");
  const cantidad = cajon.locator("#ajuste-cantidad");
  const enviar = cajon.locator("form button[type=submit]");
  ok("UI: sin cantidad el botón está deshabilitado y dice solo «Agregar»",
    (await enviar.isDisabled()) && ((await enviar.textContent()) ?? "").trim() === "Agregar");

  // Quitar más que la existencia: bloqueado, con el motivo a la vista.
  await cajon.getByRole("radio", { name: "Quitar" }).click();
  await cantidad.fill(String(stockInicial + 50));
  await cajon.getByText(`No puedes quitar más de la existencia actual (${stockInicial}).`).waitFor({ timeout: 5000 });
  ok("UI: quitar más que la existencia muestra el error", true);
  ok("UI: …y bloquea el botón", await enviar.isDisabled());
  // Quitar dentro del límite: vista previa y botón reflejan la cantidad.
  await cantidad.fill("1");
  await cajon.getByText(`Existencia ${stockInicial} → ${stockInicial - 1}`, { exact: true }).waitFor({ timeout: 5000 });
  ok("UI: la vista previa de quitar calcula la existencia resultante", true);
  ok("UI: el botón refleja la cantidad («Quitar 1»)", ((await enviar.textContent()) ?? "").trim() === "Quitar 1" && !(await enviar.isDisabled()));
  // Fijar: vista previa con el ajuste con signo, sin aplicarlo.
  await cajon.getByRole("radio", { name: "Fijar existencia" }).click();
  await cantidad.fill(String(stockInicial + 3));
  await cajon.getByText(`Existencia ${stockInicial} → ${stockInicial + 3} (ajuste +3)`, { exact: true }).waitFor({ timeout: 5000 });
  ok("UI: la vista previa de fijar enseña el ajuste con signo", true);
  ok("UI: el botón de fijar dice «Fijar en N»", ((await enviar.textContent()) ?? "").trim() === `Fijar en ${stockInicial + 3}`);
  await cantidad.fill(String(stockInicial));
  await cajon.getByText(`La existencia ya es ${stockInicial}: no hay nada que ajustar.`).waitFor({ timeout: 5000 });
  ok("UI: fijar la misma existencia no permite aplicar", await enviar.isDisabled());
  await historial.click();
  await cajon.locator("tbody tr").first().waitFor({ timeout: 10000 });
  ok("UI: nada se aplicó con solo previsualizar", (await movimientosDelUi(cajon)) === filasAntes);
  await resumen.click();

  // Aplicar de verdad: Agregar 2 con el motivo por defecto y una nota.
  await cajon.getByRole("radio", { name: "Agregar" }).click();
  await cantidad.fill("2");
  await cajon.getByLabel(/^Nota/).fill("Reconteo E2E");
  ok("UI: el botón de agregar dice «Agregar 2»", ((await enviar.textContent()) ?? "").trim() === "Agregar 2");
  await enviar.click();
  await cajon.getByText(`Ajuste registrado: existencia ${stockInicial} → ${stockInicial + 2}.`).waitFor({ timeout: 15000 });
  const existenciaDespues = cajon.locator("dt:has-text('Existencia') + dd").filter({ hasText: new RegExp(`^${stockInicial + 2}\\s`) });
  await existenciaDespues.waitFor({ timeout: 15000 });
  ok("UI: el ajuste actualiza la existencia con el cajón abierto", true);
  ok("UI: tras aplicar el formulario se limpia la cantidad", (await cantidad.inputValue()) === "");
  await historial.click();
  const tabla = cajon.getByRole("table");
  await tabla.getByText("Compra: Reconteo E2E", { exact: true }).waitFor({ timeout: 15000 });
  const movimiento = tabla.getByRole("row").filter({ hasText: "Reconteo E2E" });
  const textoMov = (await movimiento.textContent()) ?? "";
  // La tabla del cajón separa el saldo en su columna: Fecha / Tipo / Movimiento / Saldo / Motivo.
  const saldoCelda = ((await movimiento.locator("td").nth(3).textContent()) ?? "").trim();
  ok("UI: la trazabilidad muestra tipo, delta con signo, saldo y motivo", /Ajuste/.test(textoMov) && /\+2/.test(textoMov) && saldoCelda === String(stockInicial + 2), `${textoMov} · saldo=${saldoCelda}`);
  const pieCajon = cajon.getByRole("status").filter({ hasText: /movimientos? · Página 1 de 1/ });
  ok("UI: el cajón trae el pie de paginación del artículo", (await pieCajon.count()) === 1);
  await page.keyboard.press("Escape");
  await cajon.waitFor({ state: "detached", timeout: 5000 });
  ok("UI: Esc cierra el cajón del artículo", true);
  await page.evaluate(() => localStorage.removeItem("ferrychat.inventario.vista"));
}

/** Lo mínimo que piden selección y barra: tres artículos sin foto (con stock, bajo mínimo y agotado). */
async function prepararArticulos() {
  for (const [n, stock] of [[1, 5], [2, 1], [3, 0]]) {
    const alta = await api("/api/inventory", {
      method: "POST",
      body: JSON.stringify({
        sku: `PED-SOLO-${RUN}-${n}`, name: `Artículo ${RUN} ${n}`, unit: "pieza", priceMinor: 1000,
        taxRateBps: null, stock, minimumStock: 2,
      }),
    });
    if (!ok(`artículo ${n} preparado con stock ${stock}`, alta.res.status === 201, alta.texto)) {
      morir("Sin los artículos no se puede correr el escenario.");
    }
  }
}

/** Abre la sesión de UI y corre un recorrido vigilando los errores de JavaScript. */
async function escenarioDeInventario(recorrido) {
  const ctx = await iniciarContextoUi();
  if (!ctx) return;
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (error) => errores.push(String(error)));
  page.on("dialog", (dialog) => void dialog.accept());
  // Los recorridos tocan `localStorage` antes de navegar: en `about:blank` no existe.
  await page.goto(`${BASE}/inventory`, { waitUntil: "domcontentloaded" });
  await recorrido(page);
  ok("UI: sin errores de JavaScript en el escenario", errores.length === 0, errores.join(" | "));
}

async function main() {
  console.log(`== ${SOLO ? `Solo el escenario «${SOLO}»` : "080/082 · Pedidos e inventario"} — ${BASE} ==`);

  const sesion = await entrar();
  if (!sesion.ok) {
    morir(`No se pudo registrar ni iniciar sesión con ${EMAIL}: ${sesion.error.message}`);
  }
  ok("sesión del operador", true);

  // Si la bandera está apagada, toda la superficie responde 404. Mejor decirlo
  // que fallar veinte checks con un mensaje que no explica nada.
  const inventarioInicial = await api("/api/inventory");
  if (inventarioInicial.res.status === 404) {
    morir(
      "PEDIDOS está apagado en esta instancia (GET /api/inventory → 404). " +
        "Arráncala con PEDIDOS=on para correr este arnés."
    );
  }
  if (!inventarioInicial.res.ok) {
    morir(
      `GET /api/inventory respondió ${inventarioInicial.res.status}: ` +
        `${inventarioInicial.texto.slice(0, 300)}`
    );
  }

  if (SOLO === "seleccion") {
    await prepararArticulos();
    await escenarioDeInventario(recorridoSeleccionInventario);
    return;
  }

  console.log("\n== Preparación: WhatsApp de prueba + artículo ==");
  const conexion = await api("/api/settings/whatsapp", {
    method: "PUT",
    body: JSON.stringify({ wabaId: `WABA-${RUN}`, phoneNumberId: PN, token: "tok-e2e-pedidos" }),
  });
  if (!conexion.res.ok) {
    morir(
      `No se pudo conectar el WhatsApp de prueba (${conexion.res.status}). ` +
        "Hace falta WA_MOCK_ENABLED=true y META_GRAPH_BASE_URL apuntando al wa-mock. " +
        conexion.texto.slice(0, 300)
    );
  }
  ok("WhatsApp de prueba conectado por el wa-mock", true);

  const alta = await api("/api/inventory", {
    method: "POST",
    body: JSON.stringify({
      sku: SKU,
      name: `Artículo ${RUN}`,
      unit: "pieza",
      priceMinor: 1000,
      taxRateBps: null,
      stock: 3,
      minimumStock: 2,
    }),
  });
  const itemId = alta.json?.item?.id;
  ok("artículo creado con stock 3 y mínimo 2", alta.res.status === 201 && !!itemId, alta.texto);
  if (!itemId) morir("Sin artículo no se puede seguir: revisa el error de alta de arriba.");

  const entrada = await api("/api/dev/wa-mock/inbound", {
    method: "POST",
    body: JSON.stringify({
      phoneNumberId: PN,
      from: TEL,
      name: CONTACT_NAME,
      text: "Quiero hacer un pedido",
      waMessageId: `wamid.e2e.pedidos.${RUN}.1`,
    }),
  });
  if (!entrada.res.ok) {
    morir(
      `El wa-mock no entregó el entrante (${entrada.res.status}). ` +
        "Hace falta WA_MOCK_ENABLED=true. " + entrada.texto.slice(0, 300)
    );
  }
  let conv = null;
  await hasta(async () => {
    const lista = (await api("/api/conversations")).json?.conversations ?? [];
    conv = lista.find((c) => c.contact.name === CONTACT_NAME) ?? null;
    return conv;
  });
  ok("conversación creada desde el wa-mock", !!conv);
  if (!conv) morir("No apareció la conversación: el webhook del wa-mock no la procesó.");
  if (SOLO === "barra") {
    // Una fila confirmada y otra en borrador bastan para medir la fila R2-b y filtrar por estado.
    await prepararArticulos();
    for (const confirmar of [true, false]) {
      const borrador = await crearBorrador({
        contactId: conv.contact.id, conversationId: conv.id, itemId, quantity: 1, address: "Calle Falsa 123, Toluca",
      });
      const id = borrador.json?.order?.id;
      if (!id) morir(`Preparar pedido para la barra: ${borrador.texto}`);
      if (confirmar) {
        const r = await api(`/api/orders/${id}/confirm`, { method: "POST" });
        if (!r.res.ok) morir(`Confirmar pedido para la barra: ${r.texto}`);
      }
    }
    await escenarioDeInventario(async (page) => {
      await recorridoBarraYFilaPedidos(page);
      await recorridoBarraInventario(page);
    });
    return;
  }
  if (SOLO === "cajones") {
    // El cancelado devuelve la unidad. Después se reservan las otras tres.
    const soloLectura = {};
    for (const estado of ["cancelado", "entregado", "preparando", "confirmado"]) {
      const borrador = await crearBorrador({ contactId: conv.contact.id, conversationId: conv.id, itemId, quantity: 1 });
      const id = borrador.json?.order?.id;
      if (!borrador.res.ok || !id) throw new Error(`Preparar ${estado}: ${borrador.texto}`);
      const confirmacion = await api(`/api/orders/${id}/confirm`, { method: "POST" });
      if (!confirmacion.res.ok) throw new Error(`Confirmar fixture ${estado}: ${confirmacion.texto}`);
      const pasos = { cancelado: ["cancelado"], entregado: ["preparando", "entregado"], preparando: ["preparando"], confirmado: [] };
      for (const status of pasos[estado]) {
        const cambio = await api(`/api/orders/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
        if (!cambio.res.ok) throw new Error(`Preparar ${estado}: ${cambio.texto}`);
      }
      soloLectura[estado] = id;
    }
    const ctx = await iniciarContextoUi({ serviceWorkers: "block" });
    if (!ctx) return;
    const page = await ctx.newPage();
    const errores = [];
    page.on("pageerror", (error) => errores.push(String(error)));
    await recorridoCajones({ page, base: BASE, run: RUN, api, detalle, ok, contacto: CONTACT_NAME, contactId: conv.contact.id, soloLectura });
    ok("082: sin errores de JavaScript", errores.length === 0, errores.join(" | "));
    return;
  }

  console.log("\n== Pedido 1: borrador, confirmación, preparación y entrega ==");
  const borrador = await crearBorrador({
    contactId: conv.contact.id,
    conversationId: conv.id,
    itemId,
    quantity: 2,
    address: "Calle Falsa 123, Toluca",
  });
  const orderId = borrador.json?.order?.id;
  ok("borrador creado desde la conversación", borrador.res.status === 201 && !!orderId, borrador.texto);
  ok("el ID usa el prefijo ord_ (la longitud no es contrato)", String(orderId).startsWith("ord_"), orderId);
  if (!orderId) morir("Sin pedido no se puede seguir: revisa el error de creación.");

  const enBorrador = await detalle(orderId);
  ok(
    "el borrador queda en estado borrador y sin total congelado",
    enBorrador?.order?.status === "borrador" &&
      enBorrador.order.totalMinor === 0 &&
      enBorrador.lines?.[0]?.lineSubtotalMinor === 0,
    JSON.stringify(enBorrador?.order)
  );
  const stockTrasBorrador = await articulo(itemId);
  ok("el borrador NO descuenta existencias", stockTrasBorrador?.stock === 3, `stock=${stockTrasBorrador?.stock}`);
  const movsTrasBorrador = await movimientos(itemId);
  ok(
    "el borrador no deja movimiento de confirmación",
    movsTrasBorrador.filter((m) => m.orderId === orderId).length === 0
  );

  const confirmar = await api(`/api/orders/${orderId}/confirm`, { method: "POST" });
  ok("confirmar responde ok y changed", confirmar.res.ok && confirmar.json?.changed === true, confirmar.texto);
  const stockConfirmado = await articulo(itemId);
  ok("confirmar descuenta 2: stock 1", stockConfirmado?.stock === 1, `stock=${stockConfirmado?.stock}`);
  const confirmado = await detalle(orderId);
  ok(
    "el total confirmado es el snapshot (2 × 10.00)",
    confirmado?.order?.status === "confirmado" &&
      confirmado.order.subtotalMinor === 2000 &&
      confirmado.order.totalMinor === 2000,
    JSON.stringify(confirmado?.order)
  );
  const movsConfirmados = (await movimientos(itemId)).filter((m) => m.orderId === orderId);
  ok(
    "un movimiento de confirmación ligado al pedido (-2, saldo 1)",
    movsConfirmados.length === 1 &&
      movsConfirmados[0].kind === "confirmacion" &&
      movsConfirmados[0].quantityDelta === -2 &&
      movsConfirmados[0].stockAfter === 1,
    JSON.stringify(movsConfirmados)
  );

  const preparando = await api(`/api/orders/${orderId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status: "preparando" }),
  });
  ok("pasa a preparando", preparando.res.ok, preparando.texto);
  const entregado = await api(`/api/orders/${orderId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status: "entregado" }),
  });
  ok("pasa a entregado", entregado.res.ok, entregado.texto);
  ok("el detalle refleja entregado", (await detalle(orderId))?.order?.status === "entregado");

  const cancelarEntregado = await api(`/api/orders/${orderId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status: "cancelado" }),
  });
  ok(
    "un pedido entregado NO se puede cancelar (409 invalid_state)",
    cancelarEntregado.res.status === 409 &&
      cancelarEntregado.json?.error?.code === "invalid_state",
    `status=${cancelarEntregado.res.status} ${cancelarEntregado.texto}`
  );
  ok(
    "…y no aparece un movimiento de cancelación",
    (await movimientos(itemId)).filter((m) => m.orderId === orderId && m.kind === "cancelacion").length === 0
  );

  console.log("\n== Pedido 2: confirmar 1 → 0 y cancelar 0 → 1 ==");
  const segundo = await crearBorrador({
    contactId: conv.contact.id,
    conversationId: conv.id,
    itemId,
    quantity: 1,
    address: "Calle Falsa 123, Toluca",
  });
  const segundoId = segundo.json?.order?.id;
  ok("segundo borrador creado", segundo.res.status === 201 && !!segundoId, segundo.texto);
  const confirmarSegundo = await api(`/api/orders/${segundoId}/confirm`, { method: "POST" });
  ok("segundo pedido confirmado", confirmarSegundo.res.ok, confirmarSegundo.texto);
  ok("stock 0 tras confirmar el segundo", (await articulo(itemId))?.stock === 0);

  const cancelarSegundo = await api(`/api/orders/${segundoId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status: "cancelado" }),
  });
  ok("segundo pedido cancelado", cancelarSegundo.res.ok, cancelarSegundo.texto);
  ok("stock 1 tras cancelar (repuesto)", (await articulo(itemId))?.stock === 1);

  const repetirCancelacion = await api(`/api/orders/${segundoId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status: "cancelado" }),
  });
  ok(
    "cancelar de nuevo es idempotente (changed false)",
    repetirCancelacion.res.ok && repetirCancelacion.json?.changed === false,
    repetirCancelacion.texto
  );
  const compensatorios = (await movimientos(itemId)).filter(
    (m) => m.orderId === segundoId && m.kind === "cancelacion"
  );
  ok(
    "UN solo movimiento compensatorio (+1, saldo 1)",
    compensatorios.length === 1 &&
      compensatorios[0].quantityDelta === 1 &&
      compensatorios[0].stockAfter === 1,
    JSON.stringify(compensatorios)
  );

  console.log("\n== El mismo pedido en la lista y en el detalle del trato ==");
  const listaPedidos = (await api("/api/orders")).json?.orders ?? [];
  const idsDeLaLista = new Set(listaPedidos.map((order) => order.id));
  ok(
    "la lista de Pedidos trae ambos pedidos",
    idsDeLaLista.has(orderId) && idsDeLaLista.has(segundoId),
    JSON.stringify([...idsDeLaLista])
  );
  // El cajón del trato en Pipeline consulta exactamente esta ruta.
  const porContacto = (await api(`/api/orders?contactId=${encodeURIComponent(conv.contact.id)}`)).json?.orders ?? [];
  const idsDelTrato = new Set(porContacto.map((order) => order.id));
  ok(
    "el detalle del trato consulta los mismos IDs",
    idsDelTrato.has(orderId) && idsDelTrato.has(segundoId),
    JSON.stringify([...idsDelTrato])
  );

  console.log("\n== Camino infeliz: vender más que la existencia ==");
  const stockAntesDelFallo = (await articulo(itemId))?.stock;
  const excedido = await crearBorrador({
    contactId: conv.contact.id,
    conversationId: conv.id,
    itemId,
    quantity: 5, // solo queda 1
    address: "Calle Falsa 123, Toluca",
  });
  const excedidoId = excedido.json?.order?.id;
  ok("el borrador con cantidad excedida se crea (no descuenta)", excedido.res.status === 201 && !!excedidoId, excedido.texto);
  const confirmarExcedido = await api(`/api/orders/${excedidoId}/confirm`, { method: "POST" });
  ok(
    "confirmarlo falla con 409 insufficient_stock",
    confirmarExcedido.res.status === 409 &&
      confirmarExcedido.json?.error?.code === "insufficient_stock",
    `status=${confirmarExcedido.res.status} ${confirmarExcedido.texto}`
  );
  const excedidoDetalle = await detalle(excedidoId);
  ok(
    "no queda pedido parcial: sigue en borrador y sin totales",
    excedidoDetalle?.order?.status === "borrador" && excedidoDetalle.order.totalMinor === 0,
    JSON.stringify(excedidoDetalle?.order)
  );
  ok(
    "…sin movimiento y sin tocar el stock",
    (await movimientos(itemId)).filter((m) => m.orderId === excedidoId).length === 0 &&
      (await articulo(itemId))?.stock === stockAntesDelFallo,
    `stock=${(await articulo(itemId))?.stock}`
  );

  // Deja el borrador fallido cancelado para que una re-corrida no acumule
  // pedidos abiertos (cancelar un borrador no mueve stock).
  await api(`/api/orders/${excedidoId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status: "cancelado" }),
  });

  console.log("\n== Recuperación: cancelar → reabrir deja borrador y no toca el stock ==");
  const stockAntesRecuperar = (await articulo(itemId))?.stock;
  const tercero = await crearBorrador({
    contactId: conv.contact.id, conversationId: conv.id, itemId, quantity: 1, address: "Calle Falsa 123, Toluca",
  });
  const terceroId = tercero.json?.order?.id;
  ok("tercer borrador creado", tercero.res.status === 201 && !!terceroId, tercero.texto);
  await api(`/api/orders/${terceroId}/confirm`, { method: "POST" });
  ok("confirmado: stock baja 1", (await articulo(itemId))?.stock === stockAntesRecuperar - 1);
  await api(`/api/orders/${terceroId}/status`, { method: "PATCH", body: JSON.stringify({ status: "cancelado" }) });
  ok("cancelado: el stock se repone", (await articulo(itemId))?.stock === stockAntesRecuperar);
  const movsAntesReabrir = (await movimientos(itemId)).length;
  const reabrir = await api(`/api/orders/${terceroId}/status`, { method: "PATCH", body: JSON.stringify({ status: "borrador" }) });
  ok("reabrir un cancelado responde ok", reabrir.res.ok, reabrir.texto);
  ok("el pedido reabierto queda en borrador", (await detalle(terceroId))?.order?.status === "borrador");
  ok("reabrir no toca el stock", (await articulo(itemId))?.stock === stockAntesRecuperar);
  ok("reabrir no crea movimientos", (await movimientos(itemId)).length === movsAntesReabrir);
  const reabrirEntregado = await api(`/api/orders/${orderId}/status`, { method: "PATCH", body: JSON.stringify({ status: "borrador" }) });
  ok("un entregado NO se puede reabrir (409)", reabrirEntregado.res.status === 409, `status=${reabrirEntregado.res.status} ${reabrirEntregado.texto}`);
  await api(`/api/orders/${terceroId}/status`, { method: "PATCH", body: JSON.stringify({ status: "cancelado" }) });

  console.log("\n== Movimientos: paginación por página (20 por página) ==");
  const altaPag = await api("/api/inventory", {
    method: "POST",
    body: JSON.stringify({
      sku: `PED-PAG-${RUN}`, name: `Artículo Paginación ${RUN}`, unit: "pieza", priceMinor: 100,
      taxRateBps: null, stock: 0, minimumStock: 0,
    }),
  });
  const pagId = altaPag.json?.item?.id;
  ok("artículo de paginación creado", altaPag.res.status === 201 && !!pagId, altaPag.texto);
  if (pagId) {
    let ajustesOk = 0;
    for (let n = 1; n <= 25; n++) {
      const a = await api(`/api/inventory/${pagId}/adjust`, {
        method: "POST",
        body: JSON.stringify({ delta: 1, reason: `Paginación e2e ${n}`, idempotencyKey: `e2e-pag-${RUN}-${n}` }),
      });
      if (a.res.ok) ajustesOk++;
    }
    ok("25 ajustes aplicados", ajustesOk === 25, String(ajustesOk));
    const p1 = await paginaMovimientos(pagId, 1);
    ok("página 1: forma {items,total,pagina,paginas}, 20 items, total 25, 2 páginas",
      p1.res.ok && p1.json?.items?.length === 20 && p1.json.total === 25 && p1.json.pagina === 1 && p1.json.paginas === 2,
      p1.texto.slice(0, 300));
    const p2 = await paginaMovimientos(pagId, 2);
    ok("página 2: 5 items", p2.json?.items?.length === 5 && p2.json.pagina === 2 && p2.json.paginas === 2, p2.texto.slice(0, 300));
    const idsP1 = new Set((p1.json?.items ?? []).map((m) => m.id));
    ok("las páginas 1 y 2 no se solapan", (p2.json?.items ?? []).every((m) => !idsP1.has(m.id)));
    const fuera = await paginaMovimientos(pagId, 99);
    ok("página fuera de rango sirve la última (pagina=2, 5 items)",
      fuera.res.ok && fuera.json?.pagina === 2 && fuera.json?.items?.length === 5, fuera.texto.slice(0, 300));
    const cero = await paginaMovimientos(pagId, 0);
    ok("pagina=0 es 400", cero.res.status === 400, `status=${cero.res.status}`);
    const ilegible = await paginaMovimientos(pagId, "abc");
    ok("pagina ilegible es 400", ilegible.res.status === 400, `status=${ilegible.res.status}`);
    const global = await api("/api/inventory/movements?pagina=1");
    ok("la consulta global (sin itemId) trae el total de la organización",
      global.res.ok && global.json?.total >= 25 && global.json?.items?.length === 20, global.texto.slice(0, 200));
  }

  // Pedido confirmado para que la UI lo cancele y lo recupere con «Deshacer».
  const cuarto = await crearBorrador({
    contactId: conv.contact.id, conversationId: conv.id, itemId, quantity: 1, address: "Calle Falsa 123, Toluca",
  });
  const cuartoId = cuarto.json?.order?.id;
  const confCuarto = cuartoId ? await api(`/api/orders/${cuartoId}/confirm`, { method: "POST" }) : null;
  ok("pedido confirmado listo para el recorrido de Deshacer", !!confCuarto?.res.ok, confCuarto?.texto);

  // Un artículo aparte para el smoke de UI: no altera las cifras de arriba.
  const altaUi = await api("/api/inventory", {
    method: "POST",
    body: JSON.stringify({
      sku: UI_SKU,
      name: `Artículo UI ${RUN}`,
      unit: "pieza",
      priceMinor: 2500,
      taxRateBps: null,
      stock: 3,
      minimumStock: 2,
    }),
  });
  const uiItemId = altaUi.json?.item?.id;
  ok("artículo del smoke de UI creado", altaUi.res.status === 201 && !!uiItemId, altaUi.texto);

  if (!SIN_UI && uiItemId) {
    await smokeDeUi({
      uiItemId, uiItemName: `Artículo UI ${RUN}`, itemId,
      entregadoId: orderId, canceladoId: terceroId, deshacerId: cuartoId, contactId: conv.contact.id,
    });
  } else {
    console.log("\n== Smoke de UI omitido (E2E_SIN_UI=1 o sin artículo) ==");
  }
}

try {
  await main();
} catch (error) {
  checks++;
  failures++;
  console.error("\n✗ El arnés se detuvo:", error);
} finally {
  await cerrarNavegador(browser, { fallo: failures > 0, nombre: "pedidos" });
}

if (SOLO) {
  console.log(`\n${failures ? "✗" : "✓"} pedidos · escenario «${SOLO}» (parcial: no sustituye la corrida completa)`);
}
console.log(`\n${checks - failures}/${checks} checks OK${failures ? ` · ${failures} FALLARON` : ""}`);
process.exit(failures ? 1 : 0);
