/**
 * Self-test E2E — 091: directorio ampliado (ciudad, origen, pedidos) y ficha del
 * contacto con direcciones. Guion: tests/e2e/us-contactos.md.
 *
 * Contra una instancia viva con `PEDIDOS=on`, `WA_MOCK_ENABLED=true` y
 * `META_GRAPH_BASE_URL` apuntando al wa-mock de la propia app:
 *
 *   BASE_URL=http://localhost:3109 pnpm e2e contactos
 *
 * `E2E_SIN_UI=1` (o `--sin-ui`) salta el smoke de navegador. Sale con código 1
 * si algún check falla. Todo lo que crea lleva el sufijo de la corrida y nada
 * llega a WhatsApp real (el wa-mock intercepta la Graph API).
 */
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const EMAIL = process.env.E2E_EMAIL ?? "e2e-contactos@ferrychat.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "password-e2e-contactos";
const SIN_UI = /^(1|true|si|sí|yes)$/i.test((process.env.E2E_SIN_UI ?? "").trim());

const RUN = Date.now().toString(36).toUpperCase();
const PN = `PN-CON-${RUN}`;
const TEL = `52155${String(Date.now()).slice(-8)}`;
const NOMBRE = `Cliente Directorio ${RUN}`;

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

async function entrar() {
  // Entra primero: contra una instancia ya sembrada evita sumar intentos de alta
  // fallidos (el alta de un email existente cuenta contra el rate-limit de auth).
  let r = await post("/api/auth/sign-in/email", { email: EMAIL, password: PASSWORD });
  if (!r.res.ok) r = await post("/api/auth/sign-up/email", { email: EMAIL, password: PASSWORD, name: "Dueña Contactos" });
  return r;
}

async function main() {
  console.log(`\n== E2E contactos (091) contra ${BASE} ==`);
  const sesion = await entrar();
  if (!sesion.res.ok) morir(`No se pudo entrar (${sesion.status}): ${sesion.texto.slice(0, 200)}`);

  console.log("\n== Preparación ==");
  const conexion = await api("/api/settings/whatsapp", {
    method: "PUT", body: JSON.stringify({ wabaId: `WABA-${RUN}`, phoneNumberId: PN, token: "tok-e2e-contactos" }),
  });
  if (!conexion.res.ok) morir(`WhatsApp de prueba: ${conexion.status}. Hace falta WA_MOCK_ENABLED=true. ${conexion.texto.slice(0, 200)}`);
  const alta = await post("/api/inventory", {
    sku: `CON-${RUN}`, name: `Artículo contactos ${RUN}`, unit: "pieza", priceMinor: 1000, taxRateBps: null, stock: 20, minimumStock: 1,
  });
  const itemId = alta.json?.item?.id;
  if (!itemId) morir(`Sin artículo no se sigue: ${alta.texto.slice(0, 200)}`);
  const lineas = [{ inventoryItemId: itemId, quantity: 1 }];

  // Un entrante por el wa-mock crea el contacto: su origen sale del canal.
  await post("/api/dev/wa-mock/inbound", {
    phoneNumberId: PN, from: TEL, name: NOMBRE, text: "Hola", waMessageId: `wamid.e2e.contactos.${RUN}.1`,
  });
  const conv = await hasta(async () =>
    ((await api("/api/conversations")).json?.conversations ?? []).find((c) => c.contact.name === NOMBRE) ?? null);
  if (!conv) morir("No apareció la conversación del wa-mock.");
  const contactId = conv.contact.id;

  console.log("\n== Origen ==");
  ok("un contacto nuevo por WhatsApp nace con origen «whatsapp»", (await api(`/api/contacts/${contactId}`)).json?.contact?.origin === "whatsapp");
  ok("se fija a mano con la lista cerrada", (await patch(`/api/contacts/${contactId}`, { origin: "instagram" })).json?.contact?.origin === "instagram");
  ok("un origen fuera de la lista da 422 y no cambia", (await patch(`/api/contacts/${contactId}`, { origin: "myspace" })).status === 422
    && (await api(`/api/contacts/${contactId}`)).json?.contact?.origin === "instagram");

  console.log("\n== Direcciones ==");
  const base = `/api/contacts/${contactId}/addresses`;
  const a1 = await post(base, { label: "Casa", street: `Av. 9 de Octubre ${RUN}`, city: "Guayaquil" });
  ok("la primera dirección es la principal", a1.status === 201 && a1.json?.address?.isPrimary === true);
  const a2 = await post(base, { label: "Oficina", street: "Calle 10" });
  ok("la segunda no es principal", a2.status === 201 && a2.json?.address?.isPrimary === false);
  ok("sin calle: 422 y no guarda", (await post(base, { label: "Rota" })).status === 422);
  ok("marcar la segunda deja una sola principal", (await patch(`${base}/${a2.json.address.id}`, { isPrimary: true })).status === 200
    && ((await api(base)).json?.addresses ?? []).filter((d) => d.isPrimary).length === 1);
  // Devolver la principal a la que tiene ciudad, para comprobar la columna «ciudad».
  await patch(`${base}/${a1.json.address.id}`, { isPrimary: true });

  console.log("\n== Pedidos (conteo) ==");
  const borrador = await post("/api/orders", { contactId, conversationId: conv.id, deliveryType: "retiro", lines: lineas });
  const pedidoId = borrador.json?.order?.id;
  ok("crea un borrador", borrador.status === 201 && !!pedidoId);
  const confirmado = await post("/api/orders", { contactId, conversationId: conv.id, deliveryType: "retiro", lines: lineas });
  await post(`/api/orders/${confirmado.json?.order?.id}/confirm`, {});

  console.log("\n== Directorio ampliado ==");
  const resp = await api(`/api/contacts?q=${encodeURIComponent(NOMBRE)}`);
  const dir = resp.json?.contacts ?? [];
  const fila = dir.find((c) => c.id === contactId);
  ok("la búsqueda encuentra al contacto", !!fila, JSON.stringify(dir.map((c) => c.name)));
  ok("ciudad = la de la dirección principal", fila?.ciudad === "Guayaquil", JSON.stringify(fila?.ciudad));
  ok("pedidos = 1 (el borrador no cuenta)", fila?.pedidos === 1, JSON.stringify(fila?.pedidos));
  ok("el origen viaja en el DTO", fila?.origin === "instagram");
  ok("el teléfono sigue presente", typeof fila?.phone === "string" && fila.phone.length > 0);
  ok("el saldo del confirmado aparece (el borrador no cuenta)", fila?.saldoMinor === 1000, JSON.stringify(fila?.saldoMinor));
  ok("la moneda de la organización viaja en la respuesta", resp.json?.currency === "USD", JSON.stringify(resp.json?.currency));

  if (!SIN_UI && !process.argv.includes("--sin-ui")) await humoUi({ contactId, nombre: NOMBRE });
}

/** Smoke de navegador: columnas del directorio y ficha con direcciones. */
async function humoUi({ contactId, nombre }) {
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
    await page.goto(`${BASE}/contacts`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: nombre, exact: true }).first().waitFor({ timeout: 20000 });

    // Columnas del directorio en la fila del contacto (tabla en escritorio).
    const fila = page.locator("main tr[data-contacto-id]").filter({ hasText: nombre }).first();
    ok("UI: la fila muestra el origen «Instagram»", (await fila.getByText("Instagram", { exact: true }).count()) === 1);
    ok("UI: la fila muestra la ciudad «Guayaquil»", (await fila.getByText("Guayaquil", { exact: true }).count()) === 1);
    ok("UI: la tabla tiene la columna «Saldo»", (await page.getByRole("columnheader", { name: "Saldo", exact: true }).count()) === 1);

    // Ficha del contacto → pestaña Detalles → Direcciones.
    await page.getByRole("button", { name: nombre, exact: true }).first().click();
    await page.getByText("Direcciones", { exact: true }).first().waitFor({ timeout: 8000 });
    ok("UI: la ficha muestra la sección «Direcciones»", true);
    ok("UI: la principal está marcada", (await page.getByText("Principal", { exact: true }).count()) >= 1);
    ok("UI: la ficha muestra el «Saldo pendiente»", (await page.getByText("Saldo pendiente", { exact: true }).count()) === 1);

    // P1 — un error del servidor al guardar se ve DENTRO del diálogo, sin cerrarlo.
    const rutaDirecciones = new RegExp(`${BASE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/api/contacts/[^/]+/addresses$`);
    await page.route(rutaDirecciones, (route) => {
      if (route.request().method() === "POST") {
        void route.fulfill({ status: 422, contentType: "application/json", body: JSON.stringify({ error: { code: "invalid_body", message: "La calle y número son obligatorios" } }) });
      } else void route.continue();
    });
    await page.getByRole("button", { name: "Agregar", exact: true }).first().click();
    let dialogo = page.getByRole("dialog", { name: "Nueva dirección" });
    await dialogo.getByLabel("Calle y número").fill("Calle con error");
    await dialogo.getByRole("button", { name: "Guardar", exact: true }).click();
    const errorVisible = await dialogo.getByText("La calle y número son obligatorios", { exact: true })
      .waitFor({ timeout: 5000 }).then(() => true, () => false);
    const sigueAbierto = await dialogo.isVisible().catch(() => false);
    ok("UI: un 422 al guardar se ve dentro del diálogo y no lo cierra", errorVisible && sigueAbierto);
    await page.unroute(rutaDirecciones);
    await dialogo.getByRole("button", { name: "Cancelar", exact: true }).click();

    // Crear una dirección desde la ficha.
    await page.getByRole("button", { name: "Agregar", exact: true }).first().click();
    dialogo = page.getByRole("dialog", { name: "Nueva dirección" });
    await dialogo.getByLabel("Calle y número").fill(`Calle nueva ${RUN}`);
    await dialogo.getByRole("button", { name: "Guardar", exact: true }).click();
    await dialogo.waitFor({ state: "hidden" }).catch(() => {});
    const aparece = await page.getByText(`Calle nueva ${RUN}`, { exact: false }).first()
      .waitFor({ timeout: 5000 }).then(() => true, () => false);
    ok("UI: la dirección recién creada aparece en la ficha", aparece);

    // P2 — eliminar la principal pide elegir otra antes (y no borra si la marca falla).
    await page.getByRole("button", { name: "Eliminar Casa", exact: true }).click();
    const dialogoBorrar = page.getByRole("alertdialog", { name: "Eliminar dirección" });
    const pideElegir = await dialogoBorrar.getByText("Nueva dirección principal", { exact: true })
      .waitFor({ timeout: 5000 }).then(() => true, () => false);
    const botonDeshabilitado = await dialogoBorrar.getByRole("button", { name: "Marcar y eliminar", exact: true }).isDisabled();
    ok("UI: borrar la principal pide elegir la nueva y no borra sin elegir", pideElegir && botonDeshabilitado);
    await dialogoBorrar.getByRole("radio", { name: "Oficina" }).check();
    await dialogoBorrar.getByRole("button", { name: "Marcar y eliminar", exact: true }).click();
    await dialogoBorrar.waitFor({ state: "hidden" }).catch(() => {});
    // Esperar al estado final de la lista sin depender de que el refresco llegue
    // antes o después de cerrarse el diálogo: «Casa» fuera y «Oficina» principal
    // (sin su botón «Marcar como principal», con su chip). El paso anterior se
    // caía cuando el conteo se tomaba antes de que la lista se actualizara.
    const fin = Date.now() + 6000;
    let estadoFinal = false;
    while (!estadoFinal && Date.now() <= fin) {
      const casa = await page.getByText("Casa", { exact: true }).count();
      const li = page.locator("li").filter({ hasText: "Oficina" }).first();
      const botonMarcar = await li.getByTitle("Marcar como principal").count();
      const chip = await li.getByText("Principal", { exact: true }).count();
      if (casa === 0 && botonMarcar === 0 && chip >= 1) { estadoFinal = true; break; }
      await sleep(250);
    }
    ok("UI: la principal se eliminó y «Oficina» queda marcada", estadoFinal);
  } catch (error) {
    ok("UI: el recorrido del directorio y la ficha se completa", false, error instanceof Error ? error.message : error);
  } finally {
    await browser.close();
  }
}

await main();
console.log(failures ? `\n✗ ${failures} check(s) fallaron` : "\n✓ E2E contactos: todo en orden");
process.exit(failures ? 1 : 0);
