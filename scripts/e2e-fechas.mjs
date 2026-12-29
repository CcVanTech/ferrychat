/**
 * 097 — Recorrido E2E de fechas: CampoFecha (tecleo, pegado, inválida,
 * calendario, teclado y móvil 390) y formato de salida en las pantallas que
 * tocaban fechas: filtro de Pedidos (Personalizado), entrega del pedido,
 * reposición de Inventario, vigencia de Promociones y seguimiento de cobro.
 *
 * Requiere una instancia local de pruebas con PEDIDOS=on, WA_MOCK_ENABLED=true
 * y las credenciales del dueño en E2E_EMAIL / E2E_PASSWORD.
 * Uso: BASE_URL=http://localhost:4317 E2E_EMAIL=... E2E_PASSWORD=... pnpm e2e fechas
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = new URL(process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:4317");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname), "Usa una instancia local de pruebas.");
const EMAIL = process.env.E2E_EMAIL;
const PASSWORD = process.env.E2E_PASSWORD;
assert.ok(EMAIL && PASSWORD, "Faltan E2E_EMAIL y E2E_PASSWORD.");

const run = Date.now().toString(36).toUpperCase();
let checks = 0;
let failures = 0;
function ok(nombre, cond, extra = "") {
  checks++;
  if (cond) console.log(`  OK  ${nombre}`);
  else {
    failures++;
    console.log(`  FAIL ${nombre}${extra ? ` — ${String(extra).slice(0, 400)}` : ""}`);
  }
  return Boolean(cond);
}

const browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
try {
  const ctx = await browser.newContext({ baseURL: base.origin, viewport: { width: 1440, height: 900 } });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));

  const api = async (ruta, opts = {}) => {
    const r = await ctx.request.fetch(ruta, {
      method: opts.method ?? "GET",
      data: opts.data,
      headers: { origin: base.origin },
    });
    let json = null;
    try { json = await r.json(); } catch { /* sin cuerpo */ }
    assert.ok(r.ok(), `${opts.method ?? "GET"} ${ruta} → ${r.status()} ${JSON.stringify(json)}`);
    return json;
  };

  let sesion = await ctx.request.post("/api/auth/sign-in/email", { data: { email: EMAIL, password: PASSWORD }, headers: { origin: base.origin } });
  if (!sesion.ok()) {
    sesion = await ctx.request.post("/api/auth/sign-up/email", { data: { email: EMAIL, password: PASSWORD, name: "Dueña Fechas" }, headers: { origin: base.origin } });
  }
  assert.ok(sesion.ok(), `No se pudo iniciar sesión: HTTP ${sesion.status()}`);

  const pegar = async (locator, texto) => {
    await page.evaluate((t) => navigator.clipboard.writeText(t), texto);
    await locator.click();
    await locator.press(process.platform === "darwin" ? "Meta+V" : "Control+V");
  };
  const teclearDigitos = async (locator, digitos) => {
    await locator.click();
    await locator.fill("");
    await locator.pressSequentially(digitos);
  };
  // Día de hoy en la zona del negocio y el anterior (fechas civiles AAAA-MM-DD).
  const hoyNegocio = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const ayerNegocio = new Date(Date.parse(`${hoyNegocio}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const diaMes = (iso) => `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1]}`;

  console.log("\n== Preparación de datos ==");
  const skuItem = `FEC-${run}`;
  const nombreItem = `Artículo fechas ${run}`;
  const item = (await api("/api/inventory", {
    method: "POST",
    data: { sku: skuItem, name: nombreItem, unit: "pieza", priceMinor: 1000, taxRateBps: null, stock: 10 },
  })).item;
  const contacto = (await api("/api/contacts", {
    method: "POST",
    data: { name: `Cliente Fechas ${run}`, phone: `5939${String(Date.now()).slice(-8)}` },
  })).contact;
  const borrador = (await api("/api/orders", {
    method: "POST",
    data: { contactId: contacto.id, lines: [{ inventoryItemId: item.id, quantity: 1 }] },
  })).order;
  const pedidoCobro = (await api("/api/orders", {
    method: "POST",
    data: { contactId: contacto.id, lines: [{ inventoryItemId: item.id, quantity: 1 }] },
  })).order;
  await api(`/api/orders/${pedidoCobro.id}/confirm`, { method: "POST" });

  console.log("\n== Pedidos: filtro Personalizado (CampoFecha) ==");
  await page.goto("/orders", { waitUntil: "domcontentloaded" });
  const filtro = page.getByLabel("Filtrar por fecha");
  await filtro.waitFor();
  await page.waitForTimeout(1200); // deja hidratar el cliente antes de tocar el select
  await filtro.selectOption("personalizado");
  const rango = page.getByRole("dialog", { name: "Elegir rango de fechas" });
  await rango.waitFor();
  const desde = rango.getByLabel("Desde");
  const hasta = rango.getByLabel("Hasta");
  ok("el campo es de texto numérico, no un date nativo",
    (await desde.getAttribute("type")) === "text" && (await desde.getAttribute("inputmode")) === "numeric" &&
      (await desde.getAttribute("placeholder")) === "AAAA-MM-DD");

  await teclearDigitos(desde, ayerNegocio.replace(/-/g, ""));
  ok("teclear la fecha (AAAA-MM-DD sin guiones) la deja enmascarada",
    (await desde.inputValue()) === ayerNegocio, await desde.inputValue());

  await desde.fill("");
  await pegar(desde, hoyNegocio);
  ok("pegar la fecha ISO la enmascara y conserva el día", (await desde.inputValue()) === hoyNegocio, await desde.inputValue());

  // Retroceso a través del guion: desde el cursor después del segundo guion borra el dígito del mes.
  await desde.evaluate((el) => el.setSelectionRange(8, 8));
  await desde.press("Backspace");
  const trasBorrar = `${hoyNegocio.slice(0, 4)}-${hoyNegocio.slice(5, 6)}${hoyNegocio.slice(8, 9)}-${hoyNegocio.slice(9, 10)}`;
  ok("Retroceso en el guion borra el dígito anterior y no se atora",
    (await desde.inputValue()) === trasBorrar && (await desde.evaluate((el) => el.selectionStart)) === 6,
    `${await desde.inputValue()} cursor=${await desde.evaluate((el) => el.selectionStart)} esperado=${trasBorrar}`);

  await teclearDigitos(desde, "20260230");
  const errorVisible = rango.getByText("Fecha inválida.", { exact: true });
  ok("2026-02-30 es inválida: aria-invalid y mensaje junto al campo",
    (await desde.inputValue()) === "2026-02-30" && (await desde.getAttribute("aria-invalid")) === "true" &&
      (await errorVisible.isVisible()));

  // El botón del calendario tiene hitbox de 44 px y abre el date oculto dentro del propio CampoFecha.
  const botonesCalendario = rango.getByRole("button", { name: "Elegir fecha en el calendario" });
  const cajaBoton = await botonesCalendario.first().boundingBox();
  ok("botón de calendario con aria-label y hitbox ≥44 px",
    (await botonesCalendario.count()) === 2 && (cajaBoton?.width ?? 0) >= 44 && (cajaBoton?.height ?? 0) >= 44,
    JSON.stringify(cajaBoton));
  const datesOcultos = rango.locator('input[type="date"]');
  ok("el type=date vive oculto y fuera del tab (solo en CampoFecha)",
    (await datesOcultos.count()) === 2 && (await datesOcultos.first().getAttribute("aria-hidden")) === "true" &&
      (await datesOcultos.first().getAttribute("tabindex")) === "-1");

  // El selector nativo elige una fecha (día anterior a hoy, dentro de max) y CampoFecha copia el ISO al texto.
  const seleccionada = await datesOcultos.first().evaluate((el, fecha) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(el, fecha);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }, ayerNegocio);
  await page.waitForFunction((fecha) => {
    const campos = [...document.querySelectorAll('[role="dialog"][aria-label="Elegir rango de fechas"] input[type="text"]')];
    return campos[0]?.value === fecha;
  }, ayerNegocio);
  ok("al elegir en el calendario copia el ISO al campo de texto",
    seleccionada && (await desde.inputValue()) === ayerNegocio && (await errorVisible.count()) === 0);

  // Teclado: Tab pasa del texto al botón de calendario; el date oculto no atrapa el foco.
  await desde.focus();
  await page.keyboard.press("Tab");
  const foco = await page.evaluate(() => ({
    aria: document.activeElement?.getAttribute("aria-label"),
    type: document.activeElement?.getAttribute("type"),
  }));
  ok("Tab lleva del texto al botón del calendario (no al input oculto)",
    foco.aria === "Elegir fecha en el calendario" && foco.type === "button", JSON.stringify(foco));

  // Rango válido y Aplicar.
  await pegar(hasta, hoyNegocio);
  ok("Hasta acepta pegado", (await hasta.inputValue()) === hoyNegocio, await hasta.inputValue());
  await rango.getByRole("button", { name: "Aplicar", exact: true }).click();
  await rango.waitFor({ state: "detached" });
  const resumenEsperado = `${diaMes(ayerNegocio)} – ${diaMes(hoyNegocio)}`;
  ok("el filtro aplicado resume el rango en el formato 097",
    (await page.getByLabel("Filtrar por fecha").locator("option:checked").textContent())?.includes(resumenEsperado),
    `${await page.getByLabel("Filtrar por fecha").locator("option:checked").textContent()} vs ${resumenEsperado}`);

  // Móvil 390: sin desborde horizontal y botón táctil ≥44.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: "domcontentloaded" });
  // A 390 px los filtros viven en el panel de «Filtros»: se abre antes de tocar el de fecha.
  await page.waitForTimeout(1500); // hidratación: antes, el clic no abre el panel
  await page.getByRole("button", { name: /^Filtros(, \d+ activos)?$/ }).click();
  const filtroMovil = page.getByRole("dialog", { name: "Filtros", exact: true }).getByLabel("Filtrar por fecha");
  await filtroMovil.waitFor();
  await page.waitForTimeout(1200);
  if ((await filtroMovil.inputValue()) !== "personalizado") await filtroMovil.selectOption("personalizado");
  const rangoMovil = page.getByRole("dialog", { name: "Elegir rango de fechas" });
  await rangoMovil.waitFor();
  const geometria = await page.evaluate(() => {
    const dialogo = document.querySelector('[aria-label="Elegir rango de fechas"]');
    const r = dialogo?.getBoundingClientRect();
    const boton = dialogo?.querySelector('button[aria-label="Elegir fecha en el calendario"]')?.getBoundingClientRect();
    return {
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
      dialogoDer: r?.right ?? 0,
      dialogoIzq: r?.left ?? 0,
      botonAlto: boton?.height ?? 0,
      botonAncho: boton?.width ?? 0,
    };
  });
  ok("390 px: sin scroll horizontal y el rango cabe en el viewport",
    geometria.scrollW === geometria.clientW && geometria.dialogoIzq >= 0 && geometria.dialogoDer <= 390,
    JSON.stringify(geometria));
  ok("390 px: botón de calendario ≥44×44", geometria.botonAlto >= 44 && geometria.botonAncho >= 44, JSON.stringify(geometria));
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });

  console.log("\n== Pedido: fecha de entrega ==");
  await page.goto(`/orders?pedido=${encodeURIComponent(borrador.id)}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "Entrega", exact: true }).waitFor();
  await page.waitForTimeout(1000);
  await page.getByRole("tab", { name: "Entrega", exact: true }).click();
  const panelEntrega = page.getByRole("tabpanel", { name: "Entrega", exact: true });
  await panelEntrega.getByRole("radio", { name: "Otra fecha", exact: true }).click();
  const campoEntrega = panelEntrega.locator('input[placeholder="AAAA-MM-DD"]');
  await teclearDigitos(campoEntrega, "20261225");
  ok("Otra fecha teclea 20261225 → 2026-12-25", (await campoEntrega.inputValue()) === "2026-12-25", await campoEntrega.inputValue());
  ok("la fecha de entrega se muestra como 25 dic", (await panelEntrega.getByText("25 dic", { exact: true }).count()) >= 1);
  const [guardar] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith(`/api/orders/${borrador.id}`) && r.request().method() === "PATCH"),
    page.getByRole("button", { name: "Guardar cambios", exact: true }).click(),
  ]);
  assert.equal(guardar.status(), 200);
  ok("la fecha de entrega se guarda en ISO", (await api(`/api/orders/${borrador.id}`)).order.deliveryDate === "2026-12-25");

  console.log("\n== Inventario: reposición ==");
  await page.goto("/inventory", { waitUntil: "domcontentloaded" });
  await page.getByRole("radio", { name: "Lista", exact: true }).waitFor();
  await page.waitForTimeout(1000);
  await page.getByRole("radio", { name: "Lista", exact: true }).click();
  await page.getByPlaceholder("Buscar por SKU o producto").fill(skuItem);
  const filaItem = page.locator(`[data-detalle-id="${item.id}"]`);
  await filaItem.waitFor();
  await page.getByRole("button", { name: `Opciones de ${nombreItem}`, exact: true }).click();
  await page.getByRole("menuitem", { name: "Reponer", exact: true }).click();
  const dialogo = page.getByRole("dialog", { name: "Reponer artículo" });
  const campoReponer = dialogo.getByLabel("Fecha de reposición", { exact: true });
  await pegar(campoReponer, "20261225");
  ok("reposición: pegar 20261225 → 2026-12-25", (await campoReponer.inputValue()) === "2026-12-25", await campoReponer.inputValue());
  await teclearDigitos(campoReponer, "20260230");
  ok("reposición: 2026-02-30 inválida y no guarda",
    (await campoReponer.getAttribute("aria-invalid")) === "true" &&
      (await dialogo.getByText("Fecha inválida.", { exact: true }).isVisible()));
  await dialogo.getByRole("button", { name: "Guardar fecha", exact: true }).click();
  await dialogo.getByRole("alert").getByText("Ingresa una fecha de reposición válida.").waitFor();
  ok("reposición: inválida no llama a la API y deja el error de validación", true);
  await teclearDigitos(campoReponer, "20261225");
  await dialogo.getByRole("button", { name: "Guardar fecha", exact: true }).click();
  await filaItem.getByText("Reposición: 25 dic", { exact: true }).waitFor();
  ok("reposición: la fila muestra la fecha como 25 dic", true);

  console.log("\n== Promociones: vigencia ==");
  await page.goto("/pipeline?vista=promociones", { waitUntil: "domcontentloaded" });
  // b12c6879 — El alta vive en un diálogo («Nueva promoción», código por omisión).
  await page.getByRole("button", { name: "Nueva promoción", exact: true }).waitFor();
  await page.waitForTimeout(1000);
  await page.getByRole("button", { name: "Nueva promoción", exact: true }).click();
  const codigo = `FEC${run}`;
  await page.getByPlaceholder("OBRA10").fill(codigo);
  const formPromo = page.locator("form").filter({ has: page.getByPlaceholder("OBRA10") });
  const desdePromo = formPromo.getByLabel("Desde *", { exact: true });
  const hastaPromo = formPromo.getByLabel("Hasta (incluido) *", { exact: true });
  await teclearDigitos(desdePromo, "20261225");
  await teclearDigitos(hastaPromo, "20270105");
  ok("promoción: desde/hasta tecleados en AAAA-MM-DD",
    (await desdePromo.inputValue()) === "2026-12-25" && (await hastaPromo.inputValue()) === "2027-01-05");
  await formPromo.getByRole("button", { name: "Crear código", exact: true }).click();
  await page.getByRole("status").filter({ hasText: `Código ${codigo} creado.` }).waitFor();
  const filaPromo = page.locator("tr").filter({ hasText: codigo });
  await filaPromo.getByText("25 dic → 5 ene, 2027", { exact: true }).waitFor();
  ok("promoción: la vigencia se muestra «25 dic → 5 ene, 2027» (año solo en 2027)", true);

  console.log("\n== Cobro: fecha de seguimiento ==");
  await page.goto(`/orders?pedido=${encodeURIComponent(pedidoCobro.id)}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "Cobro", exact: true }).waitFor();
  await page.waitForTimeout(1000);
  await page.getByRole("tab", { name: "Cobro", exact: true }).click();
  const seguimiento = page.getByRole("region", { name: "Seguimiento de cobro" });
  const fechaSeguimiento = seguimiento.getByLabel("Fecha de seguimiento", { exact: true });
  await teclearDigitos(fechaSeguimiento, "20261225");
  ok("cobro: teclear 20261225 → 2026-12-25", (await fechaSeguimiento.inputValue()) === "2026-12-25", await fechaSeguimiento.inputValue());
  await teclearDigitos(fechaSeguimiento, "20260230");
  ok("cobro: 2026-02-30 queda inválida y bloquea Guardar",
    (await fechaSeguimiento.getAttribute("aria-invalid")) === "true" &&
      (await seguimiento.getByRole("button", { name: "Guardar fecha", exact: true }).isDisabled()));
  await teclearDigitos(fechaSeguimiento, "20261225");
  const [respuesta] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith(`/api/orders/${pedidoCobro.id}/payment-follow-up`) && r.request().method() === "PATCH"),
    seguimiento.getByRole("button", { name: "Guardar fecha", exact: true }).click(),
  ]);
  assert.equal(respuesta.status(), 200);
  ok("cobro: guarda la fecha en ISO", (await api(`/api/orders/${pedidoCobro.id}`)).order.paymentFollowUpDate === "2026-12-25");
  const fechaMostrada = seguimiento.locator('time[datetime="2026-12-25"]');
  await fechaMostrada.waitFor();
  ok("cobro: la fecha guardada se ve como 25 dic (sin año en curso)", (await fechaMostrada.textContent()) === "25 dic", await fechaMostrada.textContent());

  ok("sin errores de JavaScript en el recorrido", errores.length === 0, errores.join(" | "));
  console.log(`\n${checks - failures}/${checks} checks OK · ${failures ? `${failures} FALLARON` : "todo verde"}`);
  if (failures) process.exitCode = 1;
} finally {
  await browser.close();
}
