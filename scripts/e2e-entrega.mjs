/**
 * Self-test E2E — 087: direcciones del cliente, fecha de entrega, origen y
 * aviso de «Modo de prueba». Guion: tests/e2e/us-pedidos.md (sección D13).
 *
 * Contra una instancia viva con `PEDIDOS=on`, `WA_MOCK_ENABLED=true` y
 * `META_GRAPH_BASE_URL` apuntando al wa-mock de la propia app:
 *
 *   BASE_URL=http://localhost:3101 pnpm e2e entrega
 *
 * `E2E_SIN_UI=1` (o `--sin-ui`) salta el smoke de navegador. Sale con código 1
 * si algún check falla. Todo lo que crea lleva el sufijo de la corrida y nada
 * llega a WhatsApp real (el wa-mock intercepta la Graph API).
 */
import { chromium } from "playwright";
import { abrirCatalogo, cerrarAvisoEsperando } from "./aux-pedidos-cajones.mjs";

const BASE = (process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const EMAIL = process.env.E2E_EMAIL ?? "e2e-pedidos@ferrychat.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "password-e2e-pedidos";
const SIN_UI = /^(1|true|si|sí|yes)$/i.test((process.env.E2E_SIN_UI ?? "").trim());

const RUN = Date.now().toString(36).toUpperCase();
const PN = `PN-ENT-${RUN}`;
const TEL = `52155${String(Date.now()).slice(-8)}`;
const NOMBRE = `Cliente Entrega ${RUN}`;

let cookie = "";
let failures = 0;

function ok(nombre, cond, extra = "") {
  if (cond) console.log(`  OK  ${nombre}`);
  else {
    failures++;
    console.log(`  FAIL ${nombre}${extra ? ` — ${String(extra).slice(0, 400)}` : ""}`);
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
    headers: { "content-type": "application/json", origin: BASE, ...(cookie ? { cookie } : {}), ...(opts.headers ?? {}) },
  });
  const nuevas = res.headers.getSetCookie?.() ?? [];
  if (nuevas.length) cookie = nuevas.map((c) => c.split(";")[0]).join("; ");
  const texto = await res.text();
  let json = null;
  try { json = texto ? JSON.parse(texto) : null; } catch { /* no es JSON */ }
  return { res, json, texto, status: res.status };
}
const post = (path, body) => api(path, { method: "POST", body: JSON.stringify(body) });
const patch = (path, body) => api(path, { method: "PATCH", body: JSON.stringify(body) });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function hasta(cond, ms = 20000) {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await cond().catch(() => null);
    if (v) return v;
    if (Date.now() > fin) return null;
    await sleep(300);
  }
}

/** YYYY-MM-DD local de la máquina que corre el arnés (la misma que el navegador del smoke). */
function fechaLocal(desplazar = 0) {
  const f = new Date();
  f.setDate(f.getDate() + desplazar);
  const dos = (n) => String(n).padStart(2, "0");
  return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`;
}

async function entrar() {
  let r = await post("/api/auth/sign-up/email", { email: EMAIL, password: PASSWORD, name: "Dueña Entrega" });
  if (!r.res.ok) r = await post("/api/auth/sign-in/email", { email: EMAIL, password: PASSWORD });
  return r;
}

let vivaId = null;
let pedidoCopiaId = null;

async function main() {
  console.log(`\n== E2E entrega (087) contra ${BASE} ==`);
  const sesion = await entrar();
  if (!sesion.res.ok) morir(`No se pudo entrar (${sesion.status}): ${sesion.texto.slice(0, 200)}`);

  console.log("\n== Preparación ==");
  const conexion = await api("/api/settings/whatsapp", {
    method: "PUT", body: JSON.stringify({ wabaId: `WABA-${RUN}`, phoneNumberId: PN, token: "tok-e2e-entrega" }),
  });
  if (!conexion.res.ok) morir(`WhatsApp de prueba: ${conexion.status}. Hace falta WA_MOCK_ENABLED=true. ${conexion.texto.slice(0, 200)}`);
  const alta = await post("/api/inventory", {
    sku: `ENT-${RUN}`, name: `Artículo entrega ${RUN}`, unit: "pieza", priceMinor: 1000, taxRateBps: null, stock: 20, minimumStock: 1,
  });
  const itemId = alta.json?.item?.id;
  if (!itemId) morir(`Sin artículo no se sigue: ${alta.texto.slice(0, 200)}`);
  const lineas = [{ inventoryItemId: itemId, quantity: 1 }];

  // Un entrante por el wa-mock crea el contacto: su origen debe salir del canal.
  await post("/api/dev/wa-mock/inbound", {
    phoneNumberId: PN, from: TEL, name: NOMBRE, text: "Hola, quiero un pedido", waMessageId: `wamid.e2e.entrega.${RUN}.1`,
  });
  const conv = await hasta(async () =>
    ((await api("/api/conversations")).json?.conversations ?? []).find((c) => c.contact.name === NOMBRE) ?? null);
  if (!conv) morir("No apareció la conversación del wa-mock.");
  const contactId = conv.contact.id;

  console.log("\n== Origen del cliente (PROV-04) ==");
  let ficha = (await api(`/api/contacts/${contactId}`)).json?.contact;
  ok("un contacto nuevo por WhatsApp nace con origen «whatsapp»", ficha?.origin === "whatsapp", JSON.stringify(ficha?.origin));
  ok("se corrige a mano con la lista cerrada", (await patch(`/api/contacts/${contactId}`, { origin: "instagram" })).json?.contact?.origin === "instagram");
  ok("un origen fuera de la lista se rechaza (422) y no cambia", (await patch(`/api/contacts/${contactId}`, { origin: "myspace" })).status === 422
    && (await api(`/api/contacts/${contactId}`)).json?.contact?.origin === "instagram");
  await post("/api/dev/wa-mock/inbound", {
    phoneNumberId: PN, from: TEL, name: NOMBRE, text: "otro mensaje", waMessageId: `wamid.e2e.entrega.${RUN}.2`,
  });
  await sleep(1500);
  ok("otro entrante no pisa el origen fijado a mano", (await api(`/api/contacts/${contactId}`)).json?.contact?.origin === "instagram");

  console.log("\n== Direcciones del cliente ==");
  const base = `/api/contacts/${contactId}/addresses`;
  const a1 = await post(base, { label: "Casa", street: `Av. 9 de Octubre ${RUN}`, sector: "Centro", city: "Guayaquil", reference: "Portón azul" });
  ok("la primera dirección se crea y es la principal", a1.status === 201 && a1.json?.address?.isPrimary === true, a1.texto);
  const a2 = await post(base, { label: "Oficina", street: "Calle 10 y la 5ta" });
  ok("la segunda no es principal", a2.status === 201 && a2.json?.address?.isPrimary === false);
  ok("calle vacía: 422 y no se guarda una dirección parcial",
    (await post(base, { label: "Sin calle" })).status === 422 && (await post(base, { street: "   " })).status === 422);
  ok("llaves extra y textos largos: 422", (await post(base, { street: "x", organization_id: "otra" })).status === 422
    && (await post(base, { street: "x".repeat(201) })).status === 422);
  const marcada = await patch(`${base}/${a2.json.address.id}`, { isPrimary: true });
  const lista = (await api(base)).json?.addresses ?? [];
  ok("marcar otra principal deja una sola", marcada.status === 200 && lista.filter((d) => d.isPrimary).length === 1 && lista[0].id === a2.json.address.id);
  ok("un contacto inexistente: 404", (await api("/api/contacts/ct_no_existe/addresses")).status === 404);
  const repetida = await post(base, { label: "Otro alias", street: `  av. 9 DE octubre ${RUN} `, sector: "centro", city: "GUAYAQUIL", reference: "portón  azul" });
  ok("reintentar el alta con los mismos datos devuelve la existente (200), no una copia",
    repetida.status === 200 && repetida.json?.address?.id === a1.json.address.id && repetida.json?.created === false
    && ((await api(base)).json?.addresses ?? []).length === 2, repetida.texto);
  ok("identificadores inválidos en la ruta: 422 estable",
    (await api("/api/contacts/mal%20id/addresses")).status === 422
    && (await patch(`${base}/mal%20id`, { street: "x" })).status === 422
    && (await api(`${base}/mal%20id`, { method: "DELETE" })).status === 422);

  console.log("\n== Pedido con entrega ==");
  const manana = fechaLocal(1);
  const domicilio = await post("/api/orders", {
    contactId, conversationId: conv.id, deliveryType: "domicilio", deliveryAddressId: a1.json.address.id, deliveryDate: manana, lines: lineas,
  });
  const pedidoId = domicilio.json?.order?.id;
  ok("crea un pedido a domicilio con dirección guardada y fecha", domicilio.status === 201 && !!pedidoId, domicilio.texto);
  let det = (await api(`/api/orders/${pedidoId}`)).json;
  const textoEsperado = `Av. 9 de Octubre ${RUN}\nCentro\nGuayaquil\nPortón azul`;
  ok("el pedido copia el texto en orden fijo (calle, sector, ciudad, referencia)", det?.order?.deliveryAddress === textoEsperado, det?.order?.deliveryAddress);
  ok("conserva la fecha y el id de origen", det?.order?.deliveryDate === manana && det.order.deliveryAddressId === a1.json.address.id);

  await patch(`${base}/${a1.json.address.id}`, { street: "Calle cambiada 1", sector: null });
  ok("editar la dirección guardada NO cambia el pedido", (await api(`/api/orders/${pedidoId}`)).json?.order?.deliveryAddress === textoEsperado);
  ok("eliminar una dirección: 200 y desaparece de la lista", (await api(`${base}/${a1.json.address.id}`, { method: "DELETE" })).status === 200
    && !((await api(base)).json?.addresses ?? []).some((d) => d.id === a1.json.address.id));
  det = (await api(`/api/orders/${pedidoId}`)).json;
  ok("eliminarla tampoco: el pedido conserva su copia (y suelta el vínculo)", det?.order?.deliveryAddress === textoEsperado && det.order.deliveryAddressId === null);
  ok("eliminar una dirección que no es la principal no cambia la principal", ((await api(base)).json?.addresses ?? []).filter((d) => d.isPrimary).length === 1);

  // P1-02: el detalle muestra la copia del pedido, no la dirección viva del cliente.
  const viva = await post(base, { label: "Viva", street: `Calle original ${RUN}`, sector: "Sur" });
  const copiaPedido = await post("/api/orders", { contactId, deliveryType: "domicilio", deliveryAddressId: viva.json.address.id, lines: lineas });
  await patch(`${base}/${viva.json.address.id}`, { street: `Calle renovada ${RUN}` });
  const reabierto = (await api(`/api/orders/${copiaPedido.json.order.id}`)).json?.order;
  ok("tras editar la dirección guardada, el pedido reabierto sigue con la dirección original",
    reabierto?.deliveryAddress === `Calle original ${RUN}\nSur`, reabierto?.deliveryAddress);
  vivaId = viva.json.address.id; pedidoCopiaId = copiaPedido.json.order.id;

  console.log("\n== Camino infeliz ==");
  const sinDireccion = await post("/api/orders", { contactId, deliveryType: "domicilio", lines: lineas });
  ok("domicilio sin dirección: 422 address_required", sinDireccion.status === 422 && sinDireccion.json?.error?.code === "address_required");
  for (const mala of ["2026-02-30", "24/12/2026", "mañana", "2026-13-01"]) {
    const r = await post("/api/orders", { contactId, deliveryType: "retiro", deliveryDate: mala, lines: lineas });
    ok(`fecha inválida «${mala}»: 422 y no se crea pedido`, r.status === 422, r.texto);
  }
  const ajena = await post("/api/orders", { contactId, deliveryType: "domicilio", deliveryAddressId: "cad_no_existe", lines: lineas });
  ok("una dirección que no es del cliente: 422 invalid_address", ajena.status === 422 && ajena.json?.error?.code === "invalid_address");
  const retiro = await post("/api/orders", { contactId, deliveryType: "retiro", deliveryDate: fechaLocal(0), deliveryAddressId: a2.json.address.id, lines: lineas });
  det = (await api(`/api/orders/${retiro.json?.order?.id}`)).json;
  ok("retiro: sin dirección, conserva la fecha de retiro", retiro.status === 201 && det?.order?.deliveryAddress === null && det.order.deliveryAddressId === null && det.order.deliveryDate === fechaLocal(0));

  console.log("\n== Edición por estado ==");
  const confirmado = await post(`/api/orders/${pedidoId}/confirm`, {});
  ok("el pedido se confirma", confirmado.res.ok, confirmado.texto);
  const nuevaFecha = fechaLocal(3);
  const editado = await patch(`/api/orders/${pedidoId}`, { deliveryDate: nuevaFecha });
  ok("confirmado: la fecha se puede cambiar", editado.status === 200 && editado.json?.order?.deliveryDate === nuevaFecha, editado.texto);
  ok("el cambio deja su evento «fecha» sin la fecha ni la dirección",
    (editado.json?.changes ?? []).some((c) => c.kind === "fecha") && !JSON.stringify(editado.json?.changes ?? []).includes(nuevaFecha));
  const conMismaDireccionB = await patch(`/api/orders/${pedidoId}`, { deliveryAddressId: a2.json.address.id });
  ok("confirmado: elegir otra dirección guardada copia su texto", conMismaDireccionB.status === 200
    && conMismaDireccionB.json?.order?.deliveryAddress === "Calle 10 y la 5ta" && conMismaDireccionB.json.order.deliveryAddressId === a2.json.address.id, conMismaDireccionB.texto);
  ok("fecha inválida al editar: 422", (await patch(`/api/orders/${pedidoId}`, { deliveryDate: "2026-02-30" })).status === 422);
  ok("confirmado: el tipo no se edita (409 field_locked)", (await patch(`/api/orders/${pedidoId}`, { deliveryType: "retiro" })).json?.error?.code === "field_locked");
  await patch(`/api/orders/${pedidoId}/status`, { status: "preparando" });
  await patch(`/api/orders/${pedidoId}/status`, { status: "entregado" });
  ok("entregado: solo lectura (409 invalid_state)", (await patch(`/api/orders/${pedidoId}`, { deliveryDate: fechaLocal(5) })).json?.error?.code === "invalid_state");

  console.log("\n== Aislamiento ==");
  ok("sin sesión no se leen direcciones (401)", (await fetch(`${BASE}${base}`)).status === 401);

  if (!SIN_UI && !process.argv.includes("--sin-ui")) await humoUi({ vivaId, pedidoCopiaId, contactId, itemName: `Artículo entrega ${RUN}`, itemSku: `ENT-${RUN}`, direccionesPrevias: (await api(base)).json?.addresses ?? [] });
}

/** Smoke de navegador: «Modo de prueba», fecha Hoy/Mañana y el flujo de dirección en «Nuevo pedido». */
async function humoUi({ contactId, itemName, itemSku, vivaId, pedidoCopiaId }) {
  console.log("\n== Smoke de UI ==");
  let browser;
  try {
    try { browser = await chromium.launch(); } catch { browser = await chromium.launch({ channel: "chrome" }); }
  } catch (error) {
    console.log(`  (se omite el smoke de UI: no hay navegador — ${String(error).slice(0, 120)})`);
    return;
  }
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const entrada = await ctx.request.post(`${BASE}/api/auth/sign-in/email`, { data: { email: EMAIL, password: PASSWORD }, headers: { origin: BASE } });
    if (!entrada.ok()) throw new Error(`Entrar en el navegador: HTTP ${entrada.status()}`);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/orders`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Nuevo pedido", exact: true }).first().waitFor({ timeout: 20000 });
    ok("UI: el aviso «Modo de prueba» está visible con los mocks activos", (await page.getByText("Modo de prueba", { exact: true }).count()) === 1);

    await page.getByRole("button", { name: "Nuevo pedido", exact: true }).first().click();
    const nuevo = page.getByRole("dialog", { name: "Nuevo pedido" });
    const cliente = await api(`/api/contacts/${contactId}`);
    await nuevo.getByRole("searchbox", { name: "Buscar cliente" }).fill(cliente.json.contact.name);
    await nuevo.getByRole("button", { name: cliente.json.contact.name }).first().click();
    const catalogo = await abrirCatalogo(page, nuevo);
    await catalogo.getByRole("searchbox", { name: "Buscar artículo" }).fill(itemSku);
    await catalogo.getByRole("button", { name: `Agregar ${itemName}`, exact: true }).click();
    await catalogo.getByRole("button", { name: "Listo", exact: true }).click();

    await nuevo.getByRole("radio", { name: "Entrega a domicilio" }).click();
    // La principal viene preseleccionada y muestra su etiqueta.
    const principalMarcada = await nuevo.getByRole("radio", { checked: true }).filter({ hasText: "Principal" })
      .waitFor({ timeout: 8000 }).then(() => true, () => false);
    ok("UI: la dirección principal del cliente viene preseleccionada", principalMarcada);
    // Teclado: Hoy/Mañana/Otra y Retiro/Domicilio son radios con foco itinerante (flechas).
    await nuevo.getByRole("radio", { name: "Hoy" }).focus();
    await page.keyboard.press("ArrowRight");
    const mananaTeclado = nuevo.getByRole("radio", { name: "Mañana" });
    ok("UI: la flecha derecha pasa de Hoy a Mañana, lo marca y deja el foco ahí",
      (await mananaTeclado.getAttribute("aria-checked")) === "true" && (await mananaTeclado.evaluate((el) => el === document.activeElement)));
    await nuevo.getByRole("radio", { name: "Entrega a domicilio" }).focus();
    await page.keyboard.press("ArrowLeft");
    ok("UI: la flecha izquierda pasa de A domicilio a Retiro",
      (await nuevo.getByRole("radio", { name: "Retiro en tienda" }).getAttribute("aria-checked")) === "true");
    await page.keyboard.press("ArrowRight");
    await nuevo.getByRole("radio", { name: "Mañana" }).click();
    // Foco: «Nueva dirección» lleva a «Calle y número»; Cancelar devuelve el foco al botón que la abrió.
    const botonNueva = nuevo.getByRole("button", { name: "Nueva dirección", exact: true });
    await botonNueva.click();
    const calle = nuevo.getByRole("textbox", { name: "Calle y número" });
    ok("UI: al abrir «Nueva dirección» el foco pasa a «Calle y número»", await calle.evaluate((el) => el === document.activeElement));
    await nuevo.getByRole("button", { name: "Cancelar", exact: true }).click();
    ok("UI: al cancelar, el foco vuelve a «Nueva dirección»",
      await nuevo.getByRole("button", { name: "Nueva dirección", exact: true }).evaluate((el) => el === document.activeElement));
    await nuevo.getByRole("button", { name: "Nueva dirección", exact: true }).click();
    await calle.fill(`Solo este pedido ${RUN}`);
    await cerrarAvisoEsperando(page);
    const [respuesta] = await Promise.all([
      page.waitForResponse((r) => r.url() === `${BASE}/api/orders` && r.request().method() === "POST"),
      nuevo.getByRole("button", { name: "Crear borrador", exact: true }).click(),
    ]);
    const pedido = (await respuesta.json()).order;
    const det = (await api(`/api/orders/${pedido?.id}`)).json?.order;
    ok("UI: sin marcar «Guardar para próximos pedidos», la dirección va solo al pedido",
      respuesta.status() === 201 && det?.deliveryAddress === `Solo este pedido ${RUN}` && det.deliveryAddressId === null
      && !((await api(`/api/contacts/${contactId}/addresses`)).json?.addresses ?? []).some((d) => d.street.includes("Solo este pedido")));
    ok("UI: «Mañana» guarda la fecha de mañana del navegador", det?.deliveryDate === fechaLocal(1), det?.deliveryDate);
    await page.getByRole("tab", { name: "Entrega", exact: true }).click();
    await page.getByRole("tabpanel", { name: "Entrega", exact: true }).getByRole("radio", { name: "Mañana", checked: true }).waitFor();
    ok("UI: el detalle conserva la fecha en la pestaña Entrega", true);

    // P1-02 en el navegador: el detalle muestra la copia del pedido, aparte de la lista viva.
    await page.goto(`${BASE}/orders`, { waitUntil: "domcontentloaded" });
    await page.getByText(`PED-${pedidoCopiaId.slice(pedidoCopiaId.indexOf("_") + 1).toUpperCase()}`, { exact: true }).first().click(); // la fila de la lista muestra el folio PED-…
    await page.getByRole("tab", { name: "Entrega", exact: true }).click();
    const copiaMarcada = page.getByRole("radio", { name: /Dirección del pedido/, checked: true });
    await copiaMarcada.waitFor({ timeout: 15000 });
    ok("UI: reabrir el pedido marca «Dirección del pedido» con el texto original (no el de la lista viva)",
      (await copiaMarcada.innerText()).includes(`Calle original ${RUN}`) && !(await copiaMarcada.innerText()).includes("renovada"));
    const vivaSinMarcar = page.getByRole("radio", { name: new RegExp(`Viva.*Calle renovada ${RUN}`), checked: false });
    await vivaSinMarcar.first().waitFor({ timeout: 8000 }).catch(() => {}); // la lista del cliente carga aparte
    ok("UI: la dirección viva (ya editada) aparece aparte y sin marcar", (await vivaSinMarcar.count()) === 1,
      (await page.getByRole("radio").evaluateAll((els) => els.map((e) => `${e.getAttribute("aria-checked")}:${e.textContent}`))).join(" | "));
    ok("UI: reabrir no genera «Cambios sin guardar»", (await page.getByText("Cambios sin guardar").count()) === 0);
    // Volver a elegir el MISMO id aplica el texto actual de esa dirección (cambio explícito).
    await page.getByRole("radio", { name: new RegExp(`Viva.*Calle renovada ${RUN}`) }).click();
    await cerrarAvisoEsperando(page);
    await page.getByRole("button", { name: "Guardar cambios", exact: true }).click();
    const aplicado = await hasta(async () => {
      const o = (await api(`/api/orders/${pedidoCopiaId}`)).json?.order;
      return o?.deliveryAddress?.includes("renovada") ? o : null;
    }, 10000);
    ok("UI: elegir de nuevo el mismo id con otro texto cambia el pedido y conserva el vínculo",
      !!aplicado && aplicado.deliveryAddressId === vivaId, JSON.stringify(aplicado));
  } catch (error) {
    ok("UI: el recorrido de entrega se completa", false, error instanceof Error ? error.message : error);
  } finally {
    await browser.close();
  }
}

await main();
console.log(failures ? `\n✗ ${failures} check(s) fallaron` : "\n✓ E2E entrega: todo en orden");
process.exit(failures ? 1 : 0);
