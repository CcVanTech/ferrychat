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
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";
import { abrirCatalogo, cerrarAvisoEsperando, esperarSinCarga } from "./aux-pedidos-cajones.mjs";
import { estadoDesdeCookie, obtenerSesion } from "./aux-sesion.mjs";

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
  try {
    const sesion = await obtenerSesion({ base: BASE, email: EMAIL, password: PASSWORD, nombre: "Dueña Entrega" });
    cookie = sesion.cookie;
    return { ok: true, error: null };
  } catch (error) {
    return { ok: false, error };
  }
}

let vivaId = null;
let pedidoCopiaId = null;

async function main() {
  console.log(`\n== E2E entrega (087) contra ${BASE} ==`);
  const sesion = await entrar();
  if (!sesion.ok) morir(`No se pudo entrar: ${sesion.error.message}`);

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
  ok("identificadores inválidos: 422 con id sin codificar y 403 con alias codificado",
    (await api("/api/contacts/mal.id/addresses")).status === 422
    && (await patch(`${base}/mal.id`, { street: "x" })).status === 422
    && (await api(`${base}/mal.id`, { method: "DELETE" })).status === 422
    && (await api("/api/contacts/mal%20id/addresses")).status === 403
    && (await patch(`${base}/mal%20id`, { street: "x" })).status === 403
    && (await api(`${base}/mal%20id`, { method: "DELETE" })).status === 403);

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

  if (!SIN_UI && !process.argv.includes("--sin-ui")) {
    // Pedidos extra para el filtro por entrega y la combinación con estado (siempre con sufijo de la corrida).
    const domiBorrador = await post("/api/orders", {
      contactId, deliveryType: "domicilio", deliveryAddress: `Calle Domicilio ${RUN}\nCentro`, deliveryDate: fechaLocal(1), lines: lineas,
    });
    const retiroBorrador = await post("/api/orders", {
      contactId, deliveryType: "retiro", deliveryDate: fechaLocal(0), lines: lineas,
    });
    const domiConfirmado = await post("/api/orders", {
      contactId, deliveryType: "domicilio", deliveryAddress: `Av. Confirmada ${RUN}`, deliveryDate: fechaLocal(2), lines: lineas,
    });
    const retiroConfirmado = await post("/api/orders", {
      contactId, deliveryType: "retiro", deliveryDate: fechaLocal(1), lines: lineas,
    });
    if (domiConfirmado.json?.order?.id) await post(`/api/orders/${domiConfirmado.json.order.id}/confirm`, {});
    if (retiroConfirmado.json?.order?.id) await post(`/api/orders/${retiroConfirmado.json.order.id}/confirm`, {});
    // Segundo contacto SIN direcciones guardadas: al pasar un retiro a domicilio
    // no hay principal que preseleccionar y queda «Falta la dirección».
    const NOMBRE_SIN_DIR = `Cliente Sin Direcciones ${RUN}`;
    const TEL_SIN_DIR = `52155${String(Date.now() + 4321).slice(-8)}`;
    await post("/api/dev/wa-mock/inbound", {
      phoneNumberId: PN, from: TEL_SIN_DIR, name: NOMBRE_SIN_DIR, text: "Hola, quiero un pedido",
      waMessageId: `wamid.e2e.entrega.${RUN}.sindir`,
    });
    const convSinDir = await hasta(async () =>
      ((await api("/api/conversations")).json?.conversations ?? []).find((c) => c.contact.name === NOMBRE_SIN_DIR) ?? null);
    const retiroSinDir = convSinDir
      ? await post("/api/orders", { contactId: convSinDir.contact.id, deliveryType: "retiro", deliveryDate: fechaLocal(0), lines: lineas })
      : null;
    ok("disposición: pedidos de domicilio y retiro, en borrador y confirmados",
      [domiBorrador, retiroBorrador, domiConfirmado, retiroConfirmado].every((r) => r.status === 201)
      && domiConfirmado.json?.order?.id && retiroConfirmado.json?.order?.id
      && retiroSinDir?.status === 201 && retiroSinDir.json?.order?.id);
    await humoUi({
      vivaId, pedidoCopiaId, contactId, itemName: `Artículo entrega ${RUN}`, itemSku: `ENT-${RUN}`,
      direccionesPrevias: (await api(base)).json?.addresses ?? [],
      entregadoId: pedidoId,
      nuevos: {
        domiBorradorId: domiBorrador.json?.order?.id,
        retiroBorradorId: retiroBorrador.json?.order?.id,
        domiConfirmadoId: domiConfirmado.json?.order?.id,
        retiroConfirmadoId: retiroConfirmado.json?.order?.id,
        retiroSinDirId: retiroSinDir?.json?.order?.id,
      },
    });
  }
}

/** Smoke de navegador: «Modo de prueba», fecha Hoy/Mañana y el flujo de dirección en «Nuevo pedido». */
async function humoUi({ contactId, itemName, itemSku, vivaId, pedidoCopiaId, entregadoId, nuevos }) {
  console.log("\n== Smoke de UI ==");
  let browser;
  try {
    browser = await lanzarNavegador();
  } catch (error) {
    console.log(`  (se omite el smoke de UI: no hay navegador — ${String(error).slice(0, 120)})`);
    return;
  }
  let fallo = true;
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    storageState: estadoDesdeCookie(BASE, cookie),
  });
  try {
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

    await probarEntregaYFiltro(page, { contactId, entregadoId, nuevos });
    fallo = false;
  } catch (error) {
    ok("UI: el recorrido de entrega se completa", false, error instanceof Error ? error.message : error);
  } finally {
    await cerrarNavegador(browser, { fallo: fallo || failures > 0, nombre: "entrega" });
  }
}

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const folioDe = (id) => `PED-${id.slice(id.indexOf("_") + 1).toUpperCase()}`;

/** Misma etiqueta amigable que `etiquetaDeFecha` (Hoy / Mañana / «22 dic»). */
function etiquetaFechaLocal(fecha) {
  if (fecha === fechaLocal(0)) return "Hoy";
  if (fecha === fechaLocal(1)) return "Mañana";
  const [anio, mes, dia] = fecha.split("-").map(Number);
  const base = `${dia} ${MESES_CORTOS[mes - 1]}`;
  return anio === new Date().getFullYear() ? base : `${base} ${anio}`;
}

async function sinDesbordeHorizontal(page, etiqueta) {
  const r = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, vw: window.innerWidth,
  }));
  ok(`UI: sin desborde horizontal (${etiqueta})`, r.doc <= r.vw + 1 && r.body <= r.vw + 1, JSON.stringify(r));
}

/**
 * Filtro por entrega de la lista (Todas / A domicilio / Retiro, combinado con
 * búsqueda, estado y «Con saldo»), columna Entrega en Tabla, indicador en Lista,
 * y resumen de entrega en la pestaña Pedido (domicilio, domicilio sin dirección
 * en ámbar, retiro, cambios locales «Sin guardar» y botón «Editar en Entrega»).
 */
async function probarEntregaYFiltro(page, { contactId, entregadoId, nuevos }) {
  console.log("\n== UI: filtro por entrega, columna Entrega y resumen en la pestaña Pedido ==");
  const { domiBorradorId, retiroBorradorId, domiConfirmadoId, retiroConfirmadoId, retiroSinDirId } = nuevos;
  if (![domiBorradorId, retiroBorradorId, domiConfirmadoId, retiroConfirmadoId, retiroSinDirId].every(Boolean)) {
    ok("UI: hay pedidos de prueba para filtro y resumen", false, JSON.stringify(nuevos));
    return;
  }
  const todos = (await api("/api/orders")).json?.orders ?? [];
  const total = todos.length;
  const nuestros = todos.filter((o) => o.contactId === contactId);
  const tipoDe = (o) => (o.deliveryType === "domicilio" ? "domicilio" : "retiro");
  const cuenta = (estado, entrega) => nuestros.filter((o) =>
    (estado === "todos" || o.status === estado) && (entrega === "todos" || tipoDe(o) === entrega)).length;
  // 112 — Al cambiar filtro las filas anteriores siguen atenuadas con `aria-busy`
  // hasta que llega la respuesta: esperar a que se retire antes de medir.
  const esperarCuenta = async (visibles, total) => {
    await page.getByRole("status")
      .filter({ hasText: new RegExp(`^\\s*${visibles} de ${total}\\s*$`) })
      .waitFor({ timeout: 10000 });
    await esperarSinCarga(page);
  };

  await page.goto(`${BASE}/orders`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.removeItem("ferrychat.pedidos.vista"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("radio", { name: "Lista", exact: true }).waitFor({ timeout: 20000 });
  await esperarCuenta(total, total); // datos cargados e hidratación lista antes de buscar
  const buscador = page.getByRole("searchbox");
  await buscador.fill(NOMBRE);
  await esperarCuenta(nuestros.length, total);

  // Filtro por tipo de entrega en Lista.
  const selEntrega = page.getByLabel("Filtrar por entrega");
  const selEstado = page.getByLabel("Filtrar por estado");
  const opcionesEntrega = await selEntrega.locator("option").allTextContents();
  ok("UI: el selector de entrega ofrece Todas / A domicilio / Retiro",
    opcionesEntrega.join("|") === "Todas|A domicilio|Retiro", opcionesEntrega.join("|"));
  ok("UI: el selector de entrega tiene nombre accesible", (await selEntrega.getAttribute("aria-label")) === "Filtrar por entrega");

  const filas = page.locator("button[data-detalle-id]");
  await selEntrega.selectOption("domicilio");
  const esperadoDom = cuenta("todos", "domicilio");
  await esperarCuenta(esperadoDom, total);
  let n = await filas.count();
  ok("UI: filtro A domicilio reduce a los pedidos a domicilio y respeta el contador",
    n === esperadoDom && n > 0, `${n} vs ${esperadoDom}`);
  ok("UI: en Lista cada pedido a domicilio lleva el indicador Truck con aria-label",
    (await page.locator('button[data-detalle-id] [role="img"][aria-label="A domicilio"]').count()) === n
    && (await page.locator('button[data-detalle-id] [role="img"][aria-label="Retiro en tienda"]').count()) === 0);
  ok("UI: el filtro A domicilio excluye un pedido de retiro",
    (await page.getByText(folioDe(retiroBorradorId), { exact: true }).count()) === 0);

  await selEntrega.selectOption("retiro");
  const esperadoRet = cuenta("todos", "retiro");
  await esperarCuenta(esperadoRet, total);
  n = await filas.count();
  ok("UI: filtro Retiro deja los pedidos de retiro y respeta el contador",
    n === esperadoRet && n > 0, `${n} vs ${esperadoRet}`);
  ok("UI: en Lista cada retiro lleva el indicador Store con aria-label",
    (await page.locator('button[data-detalle-id] [role="img"][aria-label="Retiro en tienda"]').count()) === n
    && (await page.locator('button[data-detalle-id] [role="img"][aria-label="A domicilio"]').count()) === 0);
  ok("UI: el filtro Retiro excluye un pedido a domicilio",
    (await page.getByText(folioDe(domiBorradorId), { exact: true }).count()) === 0);

  // Combinación con estado y con «Con saldo».
  await selEntrega.selectOption("domicilio");
  await selEstado.selectOption("confirmado");
  const confDom = cuenta("confirmado", "domicilio");
  await esperarCuenta(confDom, total);
  ok("UI: entrega A domicilio + estado Confirmado se combinan y respetan el contador",
    (await filas.count()) === confDom && confDom >= 1, `${await filas.count()} vs ${confDom}`);
  ok("UI: en la combinación aparece el domicilio confirmado y no el retiro confirmado",
    (await page.getByText(folioDe(domiConfirmadoId), { exact: true }).count()) === 1
    && (await page.getByText(folioDe(retiroConfirmadoId), { exact: true }).count()) === 0);
  await selEntrega.selectOption("retiro");
  const confRet = cuenta("confirmado", "retiro");
  await esperarCuenta(confRet, total);
  ok("UI: entrega Retiro + estado Confirmado deja el retiro confirmado y no el domicilio confirmado",
    (await filas.count()) === confRet && confRet >= 1
    && (await page.getByText(folioDe(retiroConfirmadoId), { exact: true }).count()) === 1
    && (await page.getByText(folioDe(domiConfirmadoId), { exact: true }).count()) === 0);
  await selEntrega.selectOption("domicilio");
  const conSaldo = page.getByRole("button", { name: "Con saldo", exact: true });
  const conSaldoOrdenes = (await api("/api/orders?conSaldo=true")).json?.orders ?? [];
  const conSaldoConfDom = conSaldoOrdenes.filter((o) =>
    o.contactId === contactId && o.status === "confirmado" && tipoDe(o) === "domicilio").length;
  const esperarRespuestaPedidos = (conSaldoActivo) => page.waitForResponse((r) => {
    try {
      const u = new URL(r.url());
      if (u.pathname !== "/api/orders" || !r.ok()) return false;
      const activo = u.searchParams.get("conSaldo") === "true" || u.searchParams.get("conSaldo") === "1";
      return conSaldoActivo ? activo : !activo;
    } catch {
      return false;
    }
  }, { timeout: 10000 });
  await Promise.all([esperarRespuestaPedidos(true), conSaldo.click()]);
  // 102 — El denominador del contador es el total general de la pantalla (sin
  // filtros de la persona), no solo los pedidos con saldo de la consulta API.
  await esperarCuenta(conSaldoConfDom, total);
  ok("UI: entrega + estado + «Con saldo» siguen combinando",
    conSaldoConfDom >= 1 && (await filas.count()) === conSaldoConfDom
    && (await page.getByText(folioDe(domiConfirmadoId), { exact: true }).count()) === 1);
  await Promise.all([esperarRespuestaPedidos(false), conSaldo.click()]);
  await esperarCuenta(confDom, total);

  // Estado vacío y «Limpiar filtros» limpia búsqueda, estado y entrega.
  await selEstado.selectOption("cancelado");
  await esperarCuenta(0, total);
  await page.getByText("Sin resultados").waitFor({ timeout: 5000 });
  // Con filtros activos el enlace de la barra también se llama «Limpiar filtros»: el del estado vacío es el último del DOM.
  const limpiar = page.getByRole("button", { name: "Limpiar filtros", exact: true }).last();
  ok("UI: el estado vacío ofrece «Limpiar filtros»", (await page.getByRole("button", { name: "Limpiar filtros", exact: true }).count()) >= 1);
  await limpiar.click();
  await esperarSinCarga(page);
  await page.getByRole("status").filter({ hasText: new RegExp(`^\\s*${todos.length} de ${todos.length}\\s*$`) }).waitFor({ timeout: 10000 });
  ok("UI: «Limpiar filtros» limpia la búsqueda, el estado y el tipo de entrega",
    (await buscador.inputValue()) === "" && (await selEstado.inputValue()) === "todos" && (await selEntrega.inputValue()) === "todos");

  // Vista Tabla: columna Entrega (icono + texto).
  await buscador.fill(NOMBRE);
  await esperarCuenta(nuestros.length, total);
  await page.getByRole("radio", { name: "Tabla", exact: true }).click();
  await page.locator("table").waitFor({ timeout: 10000 });
  const cabeceras = (await page.locator("th[scope=col]").allTextContents()).map((t) => t.trim());
  ok("UI: la tabla de Pedidos añade la columna Entrega",
    ["Pedido", "Cliente", "Fecha y hora", "Estado", "Entrega", "Pago y saldo", "Total"].every((c, i) => cabeceras[i] === c),
    cabeceras.join(","));
  ok("UI: la columna Entrega muestra icono + texto",
    (await page.locator("table tbody").getByText("A domicilio", { exact: true }).count()) >= 1
    && (await page.locator("table tbody").getByText("Retiro", { exact: true }).count()) >= 1
    && (await page.locator("table tbody tr td svg").count()) >= 2);
  await page.getByRole("radio", { name: "Lista", exact: true }).click();
  await filas.first().waitFor({ timeout: 10000 });

  // Sin overflow horizontal de la lista a 1440/390/360 y selector táctil de 44 px en móvil.
  for (const [w, h] of [[1440, 900], [390, 844], [360, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    await sinDesbordeHorizontal(page, `lista ${w}px`);
  }
  // En un contenido estrecho los filtros viven tras «Filtros (n)»: se abre y se mide el selector visible del panel.
  const abrirFiltros = page.getByRole("button", { name: /^Filtros(, \d+ activos)?$/ });
  await abrirFiltros.click();
  const selVisible = page.getByRole("dialog", { name: "Filtros" }).getByLabel("Filtrar por entrega");
  const altoSelector = (await selVisible.boundingBox())?.height ?? 0;
  ok("UI: el selector de entrega mide al menos 44px de alto en móvil", altoSelector >= 44, String(altoSelector));
  await page.setViewportSize({ width: 1440, height: 900 });

  await detalleResumenEntrega(page, { retiroBorradorId, domiBorradorId, entregadoId, retiroSinDirId });
}

async function detalleResumenEntrega(page, { retiroBorradorId, domiBorradorId, entregadoId, retiroSinDirId }) {
  const abrirCajon = async (id) => {
    await page.goto(`${BASE}/orders?e2e=${Date.now()}#pedido=${encodeURIComponent(id)}`, { waitUntil: "domcontentloaded" });
    const cajon = page.getByRole("dialog", { name: "Pedido", exact: true });
    await cajon.waitFor({ timeout: 20000 });
    const panelPedido = cajon.getByRole("tabpanel", { name: "Pedido", exact: true });
    const card = panelPedido.locator('section[aria-label="Resumen de entrega"]');
    await card.waitFor({ timeout: 15000 });
    return { cajon, panelPedido, card };
  };

  // Retiro: tipo + fecha + botón; sin dirección.
  let { cajon, card } = await abrirCajon(retiroBorradorId);
  let texto = await card.innerText();
  ok("UI: el resumen de un retiro muestra «Retiro en tienda» y la fecha amigable",
    texto.includes("Retiro en tienda") && texto.includes(etiquetaFechaLocal(fechaLocal(0))) && texto.includes("Editar en Entrega"), texto);
  ok("UI: el resumen de un retiro no muestra dirección ni falta de dirección",
    !texto.includes("Falta la dirección") && !texto.includes("Calle Domicilio"));
  const boton = card.getByRole("button", { name: "Editar en Entrega", exact: true });
  const cajaBoton = await boton.boundingBox();
  ok("UI: «Editar en Entrega» es un botón con hitbox de al menos 44px",
    !!cajaBoton && cajaBoton.height >= 44 && cajaBoton.width >= 44, JSON.stringify(cajaBoton));
  await boton.click();
  const pestanaEntrega = page.getByRole("tab", { name: "Entrega", exact: true });
  await page.waitForFunction((nombre) =>
    Array.from(document.querySelectorAll('[role="tab"]')).some((el) => el.textContent?.trim() === nombre && el.getAttribute("aria-selected") === "true"),
  "Entrega", { timeout: 5000 });
  ok("UI: «Editar en Entrega» cambia a la pestaña Entrega", (await pestanaEntrega.getAttribute("aria-selected")) === "true");
  // El botón mueve el foco a la pestaña activa en el siguiente cuadro
  // (requestAnimationFrame); se espera ese frame antes de leer el foco.
  const focoEnPestana = await page.waitForFunction(() => {
    const activa = Array.from(document.querySelectorAll('[role="tab"]'))
      .find((el) => el.textContent?.trim() === "Entrega" && el.getAttribute("aria-selected") === "true");
    return activa === document.activeElement;
  }, null, { timeout: 2000 }).then(() => true, () => false);
  ok("UI: al cambiar de pestaña el foco queda en la pestaña activa", focoEnPestana);

  // Domicilio con dirección guardada: tipo + fecha + dirección en una línea, sin duplicarla.
  ({ cajon, card } = await abrirCajon(domiBorradorId));
  const panelPedido = cajon.getByRole("tabpanel", { name: "Pedido", exact: true });
  texto = await card.innerText();
  ok("UI: el resumen de domicilio muestra tipo, fecha y dirección",
    texto.includes("A domicilio") && texto.includes(etiquetaFechaLocal(fechaLocal(1)))
    && texto.includes(`Calle Domicilio ${RUN}, Centro`) && !texto.includes("Falta la dirección") && !texto.includes("Sin guardar"), texto);
  ok("UI: la dirección no se duplica en la pestaña Pedido",
    (await panelPedido.getByText(`Calle Domicilio ${RUN}`, { exact: false }).count()) === 1);
  const direccion = card.locator("p.line-clamp-2");
  ok("UI: la dirección del resumen está limitada a dos líneas (line-clamp-2)",
    (await direccion.count()) === 1 && (await direccion.evaluate((el) => getComputedStyle(el).webkitLineClamp)) === "2");

  // Entregado: solo lectura como hoy (sin editores en Entrega).
  ({ cajon, card } = await abrirCajon(entregadoId));
  texto = await card.innerText();
  ok("UI: un entregado conserva el resumen de entrega sin cambios pendientes",
    texto.includes("A domicilio") && !texto.includes("Sin guardar"), texto);
  await card.getByRole("button", { name: "Editar en Entrega", exact: true }).click();
  const panelEntregaEntregado = cajon.getByRole("tabpanel", { name: "Entrega", exact: true });
  await panelEntregaEntregado.waitFor({ timeout: 10000 });
  ok("UI: un entregado sigue en solo lectura en Entrega (sin radios ni Guardar cambios)",
    (await panelEntregaEntregado.getByRole("radio").count()) === 0
    && (await panelEntregaEntregado.getByRole("button", { name: "Guardar cambios", exact: true }).count()) === 0);

  // Cambio local en Entrega (retiro → domicilio sin dirección): la tarjeta lo refleja en ámbar.
  ({ cajon, card } = await abrirCajon(retiroSinDirId));
  await cajon.getByRole("tab", { name: "Entrega", exact: true }).click();
  const panelEntrega = cajon.getByRole("tabpanel", { name: "Entrega", exact: true });
  await panelEntrega.getByRole("radio", { name: "Entrega a domicilio", exact: true }).click();
  await cajon.getByText("Cambios sin guardar", { exact: true }).waitFor({ timeout: 10000 });
  await cajon.getByRole("tab", { name: "Pedido", exact: true }).click();
  await card.waitFor({ timeout: 10000 });
  texto = await card.innerText();
  ok("UI: un cambio local a domicilio sin dirección muestra «Falta la dirección» y «Sin guardar»",
    texto.includes("A domicilio") && texto.includes("Falta la dirección") && texto.includes("Sin guardar")
    && texto.includes(etiquetaFechaLocal(fechaLocal(0))), texto);
  const clases = (await card.getAttribute("class")) ?? "";
  ok("UI: el aviso de dirección faltante usa los tokens de warning (ámbar)",
    clases.includes("bg-warning-tint") && clases.includes("border-warning-soft"), clases);
  await card.getByRole("button", { name: "Editar en Entrega", exact: true }).click();
  ok("UI: desde el aviso, «Editar en Entrega» también lleva a Entrega",
    (await pestanaEntrega.getAttribute("aria-selected")) === "true");
  await cajon.getByRole("tab", { name: "Pedido", exact: true }).click();
  await card.waitFor({ timeout: 10000 });

  // Móvil: la tarjeta y el botón caben sin desborde a 390 y 360.
  for (const [w, h] of [[390, 844], [360, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    await sinDesbordeHorizontal(page, `detalle Pedido ${w}px`);
    const caja = await card.boundingBox();
    const b = await card.getByRole("button", { name: "Editar en Entrega", exact: true }).boundingBox();
    ok(`UI: la tarjeta de entrega cabe y el botón sigue siendo táctil a ${w}px`,
      !!caja && !!b && caja.x >= -1 && caja.x + caja.width <= w + 1 && b.height >= 44, JSON.stringify({ caja, b }));
    ok(`UI: el cajón del pedido no desborda horizontalmente a ${w}px`,
      await cajon.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

await main();
console.log(failures ? `\n✗ ${failures} check(s) fallaron` : "\n✓ E2E entrega: todo en orden");
process.exit(failures ? 1 : 0);
