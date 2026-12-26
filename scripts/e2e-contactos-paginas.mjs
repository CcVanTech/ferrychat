/**
 * E2E 119 — Contactos paginados: páginas, filtros, URL, vista recordada,
 * tooltip, menú con teclado y altos iguales de tarjetas a 390/820/1440.
 *
 * Usa una instancia aislada (`pnpm e2e contactos-paginas --aislado`) con
 * E2E_EMAIL / E2E_PASSWORD; nunca la demo. Capturas en
 * `docs/evidencia/contactos-paginas` (o `CAPTURAS_DIR`).
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";
import { verificarRecortes } from "./aux-recortes.mjs";
import { fijarMenuEscritorio, esperarPanelDerecho, esperarPanelCerrado, verificarPanelDerecho } from "./aux-panel-derecho.mjs";
import postgres from "postgres";

const BASE = (process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const EMAIL = process.env.E2E_EMAIL ?? "e2e@ferrychat.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "password-e2e-123";
const SALIDA = process.env.CAPTURAS_DIR ?? "docs/evidencia/contactos-paginas";
const RUN = Date.now().toString(36).toUpperCase();
const POR_PAGINA = 25;

await mkdir(SALIDA, { recursive: true });
let browser;
let fallo = true;
let itemCostoId = "";
let checks = 0;

function ok(nombre, cond, extra = "") {
  checks++;
  if (cond) console.log(`  OK  ${nombre}`);
  else {
    fallo = true;
    throw new Error(`FALLA ${nombre}${extra ? ` — ${String(extra).slice(0, 500)}` : ""}`);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(ctx, ruta, metodo = "GET", data) {
  const r = await ctx.request.fetch(`${BASE}${ruta}`, {
    method: metodo,
    ...(data !== undefined ? { data } : {}),
    headers: { origin: BASE },
  });
  const cuerpo = await r.json().catch(() => null);
  return { status: r.status(), ok: r.ok(), json: cuerpo };
}
async function hasta(cond, ms = 12000) {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(cond).catch(() => null);
    if (v) return v;
    if (Date.now() > fin) return null;
    await sleep(150);
  }
}
async function captura(page, archivo) {
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" }).catch(() => {});
  await page.screenshot({ path: path.join(SALIDA, archivo) });
}
async function fijarTema(ctx, tema) {
  await ctx.addCookies([{ name: "ferrychat-theme", value: tema, url: BASE }]);
}

const NOMBRES = [
  "Ana Torres", "Ferretería El Martillo", "Juan Pérez", "María Fernanda Castillo",
  "Distribuidora Andina del Sur S.A.", "Carlos Mendoza", "Taller Mecánico Los Pinos",
  "Sofía Ramírez", "Luis Alberto Gómez", "Panadería La Espiga", "Gabriela Flores",
  "Constructora Río Verde", "Pedro Salazar", "Valentina Ortiz", "Farmacia San José",
  "Andrés Vinueza", "Cafetería La Esquina", "Daniela Álvarez", "Jorge Villacís",
  "Textiles Cotopaxi", "Camila Paredes", "Hotel Miramar", "Roberto Aguirre",
  "Lucía Benítez", "Servicios Eléctricos del Pacífico", "Mateo Cevallos", "Elena Suárez",
];
const CIUDADES = {
  0: "Guayaquil", 2: "Quito", 3: "Cuenca", 5: "Manta", 6: "Ambato", 10: "Loja",
  12: "Guayaquil", 16: "Quito", 20: "Cuenca",
};
const NOTAS = {
  0: "Prefiere entregas por la tarde; edificio con portería.",
  3: "Cliente mayorista: factura mensual y pedidos grandes.",
  4: "Pide catálogo actualizado y seguimiento por WhatsApp.",
  7: "Dirección nueva pendiente de confirmar con bodega.",
  12: "Tiene dos locales; confirmar cuál recibe el pedido.",
  18: "Referido por Ferretería El Martillo.",
};
const PRIORIDADES = { 0: "alta", 3: "media", 4: "baja", 6: "media", 9: "baja" };
const SALDOS = [
  { contacto: 0, precio: 1234567890, nombre: "Equipo industrial de precisión" },
  { contacto: 2, precio: 12500, nombre: "Taladro percutor 650W" },
  { contacto: 3, precio: 3900, nombre: "Cinta métrica 5m" },
  { contacto: 4, precio: 8800, nombre: "Juego de destornilladores" },
  { contacto: 5, precio: 1500, nombre: "Broca para concreto 1/2" },
  { contacto: 6, precio: 26500, nombre: "Compresor portátil 24L" },
];

async function prepararDatos(ctx) {
  const contactos = [];
  for (let i = 0; i < 27; i++) {
    const nombre = NOMBRES[i];
    const alta = await api(ctx, "/api/contacts", "POST", {
      name: nombre,
      phone: `521555${String(100000 + i)}`,
      ...(NOTAS[i] ? { notes: NOTAS[i] } : {}),
    });
    assert.equal(alta.status, 201, `alta ${i}: ${JSON.stringify(alta.json)}`);
    contactos.push({ id: alta.json.contact.id, leadId: alta.json.lead.id, nombre });
    if (CIUDADES[i]) {
      const dir = await api(ctx, `/api/contacts/${alta.json.contact.id}/addresses`, "POST", {
        label: "Casa", street: `Av. Principal ${100 + i}`, city: CIUDADES[i],
      });
      assert.equal(dir.status, 201, JSON.stringify(dir.json));
    }
    if (PRIORIDADES[i]) {
      const pr = await api(ctx, `/api/pipeline/leads/${alta.json.lead.id}`, "PATCH", { priority: PRIORIDADES[i] });
      assert.equal(pr.status, 200, JSON.stringify(pr.json));
    }
  }
  const archivo = await api(ctx, `/api/contacts/${contactos[1].id}`, "PATCH", { archived: true });
  assert.equal(archivo.status, 200, JSON.stringify(archivo.json));
  const costo = await api(ctx, "/api/inventory", "POST", {
    sku: `CP-COST-${RUN}`, name: "Compresor con autorización de precio", unit: "pieza",
    priceMinor: 8000, taxRateBps: 1600, stock: 5, minimumStock: 0, costMinor: 9000,
  });
  assert.equal(costo.status, 201, JSON.stringify(costo.json));
  itemCostoId = costo.json.item.id;
  for (const { contacto, precio, nombre } of SALDOS) {
    const articulo = await api(ctx, "/api/inventory", "POST", {
      sku: `CP-${RUN}-${contacto}`, name: nombre, unit: "pieza", priceMinor: precio,
      taxRateBps: null, stock: 5, minimumStock: 0,
    });
    assert.equal(articulo.status, 201, JSON.stringify(articulo.json));
    const pedido = await api(ctx, "/api/orders", "POST", {
      contactId: contactos[contacto].id, deliveryType: "retiro",
      lines: [{ inventoryItemId: articulo.json.item.id, quantity: 1 }],
    });
    assert.equal(pedido.status, 201, JSON.stringify(pedido.json));
    const confirmado = await api(ctx, `/api/orders/${pedido.json.order.id}/confirm`, "POST", {});
    assert.equal(confirmado.status, 200, JSON.stringify(confirmado.json));
  }
  return contactos;
}

async function main() {
  browser = await lanzarNavegador();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const entrada = await ctx.request.post(`${BASE}/api/auth/sign-in/email`, {
    data: { email: EMAIL, password: PASSWORD }, headers: { origin: BASE },
  });
  if (!entrada.ok()) {
    const alta = await ctx.request.post(`${BASE}/api/auth/sign-up/email`, {
      data: { email: EMAIL, password: PASSWORD, name: "Dueña Contactos" }, headers: { origin: BASE },
    });
    assert.ok(alta.ok(), `entrar: ${entrada.status()} / ${alta.status()}`);
  }
  const contactos = await prepararDatos(ctx);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 200)));

  const esDirectorio = (url, extra = "") => {
    const u = new URL(url);
    return u.pathname === "/api/contacts" && u.searchParams.has("page") && (!extra || u.search.includes(extra));
  };
  const esperarDirectorio = (extra) => page.waitForResponse((r) => esDirectorio(r.url(), extra) && r.ok());

  console.log("\n== Página, totales y orden ==");
  const [inicial] = await Promise.all([
    page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()),
    page.goto(`${BASE}/contacts`, { waitUntil: "domcontentloaded" }),
  ]);
  assert.ok(inicial.ok());
  await page.locator("main tbody tr").first().waitFor();
  ok("página 1 muestra 25 filas", (await page.locator("main tbody tr").count()) === POR_PAGINA);
  const primeraFila = await page.locator("main tbody tr").first().innerText();
  ok("la prioridad Alta abre la página 1", primeraFila.includes(contactos[0].nombre), primeraFila);
  ok("el contador muestra filtrados y total general", (await page.locator("main").innerText()).includes("26 de 26"));
  ok("el pie anuncia página 1 de 2 y el rango", (await page.locator("main").innerText()).includes("Mostrando 1–25 de 26 · 26 en total · Página 1 de 2"));

  // Afirmación automática temprana (390, tarjetas): debe fallar si algo se recorta.
  {
    await page.setViewportSize({ width: 390, height: 900 });
    await Promise.all([
      page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()),
      page.goto(`${BASE}/contacts`, { waitUntil: "domcontentloaded" }),
    ]);
    await page.locator("main li.contactos-tarjeta").first().waitFor();
    await verificarRecortes(page, "390 tarjetas", ok);
    await page.setViewportSize({ width: 1440, height: 900 });
    await Promise.all([
      page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()),
      page.goto(`${BASE}/contacts`, { waitUntil: "domcontentloaded" }),
    ]);
    await page.locator("main tbody tr").first().waitFor();
  }

  console.log("\n== Paginación y URL ==");
  const [resp2] = await Promise.all([
    esperarDirectorio("page=2"),
    page.getByRole("button", { name: "Página 2", exact: true }).click(),
  ]);
  ok("ir a la página 2 pide page=2", resp2.url().includes("page=2"));
  await page.waitForFunction(() => new URL(location.href).searchParams.get("page") === "2");
  ok("la página 2 tiene 1 fila", (await page.locator("main tbody tr").count()) === 1);
  await Promise.all([
    esperarDirectorio("page=2"),
    page.reload({ waitUntil: "domcontentloaded" }),
  ]);
  ok("recargar conserva la página 2", (await page.locator("main tbody tr").count()) === 1);
  await Promise.all([
    esperarDirectorio(),
    page.getByRole("button", { name: "Página 1", exact: true }).click(),
  ]);

  // Página fuera de rango: el servidor devuelve la última y la URL se corrige.
  await Promise.all([
    page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()),
    page.goto(`${BASE}/contacts?page=999`, { waitUntil: "domcontentloaded" }),
  ]);
  ok("una página inexistente cae a la última", await hasta(() => new URL(page.url()).searchParams.get("page") === "2"));

  console.log("\n== Búsqueda y filtros en la URL ==");
  await Promise.all([esperarDirectorio(), page.goto(`${BASE}/contacts`, { waitUntil: "domcontentloaded" })]);
  await page.locator("main tbody tr").first().waitFor();
  const buscar = page.getByRole("searchbox", { name: "Buscar contacto" });
  const [respQ] = await Promise.all([
    esperarDirectorio("q="),
    buscar.fill(contactos[0].nombre),
  ]);
  ok("buscar lleva q a la URL y a la API", respQ.url().includes("q="));
  await page.waitForFunction(() => new URL(location.href).searchParams.get("q")?.length > 0);
  ok("la búsqueda filtra a una fila", await hasta(async () => (await page.locator("main tbody tr").count()) === 1));
  await Promise.all([esperarDirectorio("q="), page.reload({ waitUntil: "domcontentloaded" })]);
  ok("recargar conserva la búsqueda", (await buscar.inputValue()) === contactos[0].nombre);
  await Promise.all([esperarDirectorio(), buscar.fill("")]);
  await page.waitForFunction(() => !new URL(location.href).searchParams.has("q"));

  // Filtro por prioridad desde el popover compartido.
  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Filtros" });
  await panel.getByRole("button", { name: "Alta", exact: true }).click();
  ok("el popover marca Alta y filtra por priority=alta", await hasta(async () => {
    const u = new URL(page.url());
    return u.searchParams.get("priority") === "alta" && (await page.locator("main tbody tr").count()) === 1;
  }));
  ok("se ve el chip removible de prioridad", await page.getByText("Prioridad: Alta", { exact: true }).isVisible());
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Quitar filtro Prioridad: Alta/ }).click();
  ok("quitar el chip limpia el filtro", await hasta(async () => !new URL(page.url()).searchParams.has("priority") && (await page.locator("main tbody tr").count()) === POR_PAGINA));

  // «Con saldo» en la barra (misma regla que Pedidos) y recordado en la URL.
  const [respSaldo] = await Promise.all([
    esperarDirectorio("conSaldo=true"),
    page.getByRole("button", { name: "Con saldo", exact: true }).click(),
  ]);
  ok("Con saldo pide conSaldo=true", respSaldo.url().includes("conSaldo=true"));
  ok("Con saldo deja solo los contactos con deuda", await hasta(async () => (await page.locator("main tbody tr").count()) === 6));
  ok("el contacto con saldo es el esperado", (await page.locator("main tbody").innerText()).includes(contactos[2].nombre));
  await Promise.all([esperarDirectorio("conSaldo=true"), page.reload({ waitUntil: "domcontentloaded" })]);
  ok("recargar conserva Con saldo", await page.getByRole("button", { name: "Con saldo", exact: true }).getAttribute("aria-pressed") === "true");
  await Promise.all([esperarDirectorio(), page.getByRole("button", { name: "Con saldo", exact: true }).click()]);

  // Incluir archivados desde el popover.
  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  const panel2 = page.getByRole("dialog", { name: "Filtros" });
  await panel2.getByRole("button", { name: "Incluir archivados", exact: true }).click();
  ok("Incluir archivados pide archived=true y suma el archivado", await hasta(async () => {
    const u = new URL(page.url());
    return u.searchParams.get("archived") === "true" && (await page.locator("main").innerText()).includes("27 de 27");
  }));
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Limpiar", exact: true }).click();
  ok("Limpiar deja la URL sin filtros", await hasta(() => new URL(page.url()).search === ""));

  console.log("\n== Vista recordada, tooltip y menú con teclado ==");
  await Promise.all([
    page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()),
    page.goto(`${BASE}/contacts`, { waitUntil: "domcontentloaded" }),
  ]);
  await page.locator("main tbody tr").first().waitFor();
  await page.getByRole("radio", { name: "Tarjetas" }).click();
  ok("la vista Tarjetas muestra tarjetas visibles", await page.locator("main li.contactos-tarjeta").first().isVisible());
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("main li.contactos-tarjeta").first().waitFor();
  ok("recargar recuerda Tarjetas", await page.locator("main li.contactos-tarjeta").first().isVisible());
  await page.getByRole("radio", { name: "Tabla" }).click();
  await page.locator("main tbody tr").first().waitFor();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("main tbody tr").first().waitFor();
  ok("recargar recuerda Tabla", await page.locator("main tbody tr").first().isVisible());

  // Tooltip con puntero en «Abrir conversación» (link solo icono).
  const primera = page.locator("main tbody tr").filter({ hasText: contactos[0].nombre }).first();
  const abrir = primera.getByRole("link", { name: `Abrir conversación con ${contactos[0].nombre}` });
  ok("el enlace de conversación tiene aria-label", await abrir.count() === 1);
  const tooltipVisible = (texto) => page.locator('[role="tooltip"]').evaluateAll(
    (els, t) => els.some((el) => el.textContent?.trim() === t && getComputedStyle(el).opacity === "1"), texto
  );
  await abrir.hover();
  ok("el tooltip aparece al pasar el puntero", await hasta(() => tooltipVisible("Abrir conversación"), 3000));
  // Tooltip con teclado: modalidad de teclado + foco (focus-visible).
  await page.keyboard.press("Tab");
  const menuBtn = primera.getByRole("button", { name: `Más acciones de ${contactos[0].nombre}` });
  await menuBtn.focus();
  ok("el tooltip del menú aparece al enfocar con teclado", await hasta(() => tooltipVisible("Más acciones"), 3000));

  // Menú ⋮ con teclado: ↓ abre en el primer ítem, ↑/↓/Inicio/Fin y Escape devuelve el foco.
  await menuBtn.focus();
  await page.keyboard.press("ArrowDown");
  const menu = page.getByRole("menu", { name: `Acciones de ${contactos[0].nombre}` });
  await menu.waitFor();
  const items = await menu.getByRole("menuitem").allInnerTexts();
  ok("el menú muestra las acciones del dueño", ["Ver detalle", "Editar", "Pedidos del cliente", "Enviar plantilla", "Archivar"].every((x) => items.some((t) => t.trim() === x)), items.join("|"));
  ok("el primer ítem recibe el foco", (await page.evaluate(() => document.activeElement?.textContent?.trim())) === "Ver detalle");
  await page.keyboard.press("ArrowDown");
  ok("↓ pasa a Editar", (await page.evaluate(() => document.activeElement?.textContent?.trim())) === "Editar");
  await page.keyboard.press("End");
  ok("Fin va al último (Privacidad y datos)", (await page.evaluate(() => document.activeElement?.textContent?.trim())) === "Privacidad y datos");
  await page.keyboard.press("Home");
  ok("Inicio vuelve al primero", (await page.evaluate(() => document.activeElement?.textContent?.trim())) === "Ver detalle");
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "detached" }).catch(() => {});
  ok("Escape cierra y devuelve el foco al botón", await hasta(() => page.evaluate((nombre) => document.activeElement?.getAttribute("aria-label") === `Más acciones de ${nombre}`, contactos[0].nombre)));

  // Ver detalle abre el cajón existente (no ficha fija).
  await menuBtn.click();
  await page.getByRole("menuitem", { name: "Ver detalle", exact: true }).click();
  const cajon = page.getByRole("dialog", { name: contactos[0].nombre });
  await cajon.waitFor();
  ok("Ver detalle abre el cajón lateral", await cajon.isVisible());
  await page.keyboard.press("Escape");
  await cajon.waitFor({ state: "detached" }).catch(() => {});


  console.log("\n== Cajón ajustable ==");
  await page.setViewportSize({ width: 1440, height: 900 });
  const anchoCajon = () => page.locator("[data-cajon]").evaluate((el) => Math.round(el.getBoundingClientRect().width));
  const medirDrawer = () => page.evaluate(() => {
    const panel = document.querySelector("[data-cajon]");
    const pr = panel.getBoundingClientRect();
    const vis = [...document.querySelectorAll("main [data-detalle-id], main [data-contacto-id]")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
      });
    const maxRight = vis.length ? Math.max(...vis.map((el) => el.getBoundingClientRect().right)) : 0;
    const desborde = panel.scrollWidth > panel.clientWidth + 1 ||
      [...panel.querySelectorAll("*")].some((el) => {
        const st = getComputedStyle(el);
        return el.clientWidth > 0 && st.overflowX === "visible" && el.scrollWidth > el.clientWidth + 1;
      });
    return { ancho: Math.round(pr.width), left: Math.round(pr.left), maxRight: Math.round(maxRight), desborde };
  });
  const abrirContacto = async () => {
    await page.locator("main tbody tr").filter({ hasText: contactos[0].nombre }).getByRole("button", { name: contactos[0].nombre, exact: true }).click();
    await esperarPanelDerecho(page);
  };
  const divisor = page.locator("[data-divisor-cajon]");
  await page.evaluate(() => localStorage.removeItem("ferrychat.cajon.ancho"));
  await abrirContacto();
  ok("el cajón abre a 480 px con el foco en Cerrar", await anchoCajon() === 480 && await page.evaluate(() => document.activeElement?.getAttribute("aria-label") === "Cerrar detalle"));
  ok("el divisor es accesible e indica su rango", await divisor.getAttribute("role") === "separator" &&
    await divisor.getAttribute("aria-orientation") === "vertical" &&
    await divisor.getAttribute("aria-label") === "Ancho del panel" &&
    await divisor.getAttribute("aria-valuenow") === "480" &&
    await divisor.getAttribute("aria-valuemin") === "400" &&
    await divisor.getAttribute("aria-valuemax") === "760");
  await divisor.hover();
  ok("el divisor muestra su tooltip al pasar el puntero", await hasta(() => tooltipVisible("Arrastra para ajustar · doble clic para restablecer"), 3000));
  await divisor.focus();
  ok("y también al enfocarlo con teclado", await hasta(() => tooltipVisible("Arrastra para ajustar · doble clic para restablecer"), 3000));
  await page.keyboard.press("ArrowLeft");
  ok("← ensancha 16 px", await anchoCajon() === 496);
  await page.keyboard.press("ArrowRight");
  ok("→ estrecha 16 px", await anchoCajon() === 480);
  await page.keyboard.press("Home");
  ok("Inicio va al mínimo (400)", await anchoCajon() === 400);
  await page.keyboard.press("End");
  ok("Fin va al máximo (760)", await anchoCajon() === 760);
  await divisor.dblclick();
  ok("doble clic restablece a 480", await anchoCajon() === 480);
  const cajaDivisor = await divisor.boundingBox();
  await page.mouse.move(cajaDivisor.x + cajaDivisor.width / 2, cajaDivisor.y + 200);
  await page.mouse.down();
  await page.mouse.move(cajaDivisor.x + cajaDivisor.width / 2 - 80, cajaDivisor.y + 200, { steps: 4 });
  await page.mouse.up();
  ok("arrastrar 80 px a la izquierda ensancha a 560", await anchoCajon() === 560 && await divisor.getAttribute("aria-valuenow") === "560");
  const canal = await page.evaluate(() => ({
    variable: getComputedStyle(document.documentElement).getPropertyValue("--cajon-ancho").trim(),
    relleno: getComputedStyle(document.querySelector(".contactos-raiz")).paddingRight,
    hueco: Math.round(document.querySelector("[data-cajon]").getBoundingClientRect().left - document.querySelector("main").getBoundingClientRect().right),
  }));
  ok("la variable CSS sigue el ancho real y el contenido ya no lleva relleno", canal.variable === "560px" && canal.relleno === "0px" && canal.hueco === 12, JSON.stringify(canal));
  const con560 = await medirDrawer();
  ok("el contenido no queda tapado a 560", con560.maxRight <= con560.left - 1 && !con560.desborde, JSON.stringify(con560));
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" }).catch(() => {});
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("main tbody tr").first().waitFor();
  await abrirContacto();
  ok("el ancho 560 se recuerda tras recargar", await anchoCajon() === 560);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.waitForTimeout(150);
  const en1024 = await medirDrawer();
  ok("a 1024 se ajusta al máximo real que deja 480 de contenido (≈420)", Math.abs(en1024.ancho - 420) <= 2 && en1024.maxRight <= en1024.left - 1, JSON.stringify(en1024));
  await page.setViewportSize({ width: 1023, height: 900 });
  await page.waitForTimeout(150);
  const divisorVisible1023 = await divisor.isVisible().catch(() => false);
  ok("a 1023 no hay divisor y el cajón vuelve a 420", !divisorVisible1023 && (await anchoCajon()) <= 420);
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" }).catch(() => {});
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => localStorage.removeItem("ferrychat.cajon.ancho"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("main tbody tr").first().waitFor();

  console.log("\n== El recorte por ventana no pisa el ancho guardado ==");
  await page.evaluate(() => localStorage.removeItem("ferrychat.cajon.ancho"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("main tbody tr").first().waitFor();
  await abrirContacto();
  const caja700 = await divisor.boundingBox();
  await page.mouse.move(caja700.x + caja700.width / 2, caja700.y + 200);
  await page.mouse.down();
  await page.mouse.move(caja700.x + caja700.width / 2 - 220, caja700.y + 200, { steps: 4 });
  await page.mouse.up();
  ok("se guarda el ancho elegido 700", await anchoCajon() === 700 && await page.evaluate(() => localStorage.getItem("ferrychat.cajon.ancho")) === "700");
  await page.setViewportSize({ width: 900, height: 900 });
  await page.waitForTimeout(180);
  ok("ventana 900: efectivo recortado y guardado sigue 700", await page.evaluate(() => localStorage.getItem("ferrychat.cajon.ancho")) === "700" && (await anchoCajon()) <= 420);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(180);
  ok("vuelve a 1440: el cajón recupera 700", await anchoCajon() === 700 && await page.evaluate(() => localStorage.getItem("ferrychat.cajon.ancho")) === "700");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" }).catch(() => {});
  await page.evaluate(() => localStorage.removeItem("ferrychat.cajon.ancho"));
  await page.setViewportSize({ width: 447, height: 900 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(220);
  ok("sin valor guardado, ventana 447 no escribe nada", await page.evaluate(() => localStorage.getItem("ferrychat.cajon.ancho")) === null);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("main tbody tr").first().waitFor();
  await abrirContacto();
  ok("a 1440 sin valor guardado abre a 480", await anchoCajon() === 480);
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" }).catch(() => {});

  async function probarDrawer(ruta, etiqueta) {
    await page.goto(`${BASE}/${ruta}`, { waitUntil: "domcontentloaded" });
    await page.locator("[data-detalle-id]").first().waitFor({ timeout: 20000 });
    if (ruta === "inventory") {
      const lista = page.getByRole("radio", { name: "Lista", exact: true });
      if (await lista.count()) await lista.click().catch(() => {});
      await page.waitForTimeout(250);
      await page.locator("[data-detalle-id]").first().waitFor({ timeout: 20000 });
    }
    await page.locator("[data-detalle-id]").first().click();
    const dialogo = page.getByRole("dialog");
    await dialogo.waitFor({ timeout: 10000 });
    await esperarPanelDerecho(page);
    const div = page.locator("[data-divisor-cajon]");
    await div.focus();
    await page.keyboard.press("Home");
    await page.waitForTimeout(280);
    const a400 = await medirDrawer();
    ok(`${etiqueta} a 400: sin cortes ni solape con la lista`, a400.ancho === 400 && !a400.desborde && (a400.maxRight === 0 || a400.maxRight <= a400.left), JSON.stringify(a400));
    await div.focus();
    await page.keyboard.press("End");
    await page.waitForTimeout(280);
    const a760 = await medirDrawer();
    ok(`${etiqueta} a 760: sin cortes ni solape con la lista`, a760.ancho === 760 && !a760.desborde && (a760.maxRight === 0 || a760.maxRight <= a760.left), JSON.stringify(a760));
    await page.keyboard.press("Escape");
    await dialogo.waitFor({ state: "detached" }).catch(() => {});
  }
  await probarDrawer("orders", "Detalle de pedido");
  await probarDrawer("inventory", "Detalle de artículo");

  console.log("\n== Sin recortes: 1440/1024/820 tabla y 390 tarjetas ==");
  for (const ancho of [1440, 1024, 820]) {
    await page.evaluate(() => localStorage.setItem("ferrychat.contactos.vista", "tabla"));
    await page.setViewportSize({ width: ancho, height: 900 });
    await Promise.all([
      page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()),
      page.goto(`${BASE}/contacts`, { waitUntil: "domcontentloaded" }),
    ]);
    await page.locator("main tbody tr").first().waitFor();
    await verificarRecortes(page, `${ancho} tabla`, ok);
  }
  await page.setViewportSize({ width: 390, height: 900 });
  await Promise.all([
    page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()),
    page.goto(`${BASE}/contacts`, { waitUntil: "domcontentloaded" }),
  ]);
  await page.locator("main li.contactos-tarjeta").first().waitFor();
  await verificarRecortes(page, "390 tarjetas", ok);

  console.log("\n== Tarjetas: altos iguales y columnas que llenan ==");
  for (const tema of ["light", "dark"]) {
    await fijarTema(ctx, tema);
    for (const ancho of [1440, 820, 390]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await Promise.all([
        page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()),
        page.goto(`${BASE}/contacts`, { waitUntil: "domcontentloaded" }),
      ]);
      if (ancho === 390) {
        ok(`390 ${tema}: sin conmutador y solo tarjetas`, !(await page.locator(".contactos-conmutador").isVisible()) && !(await page.locator(".contactos-tabla").isVisible().catch(() => false)));
        await page.locator("main li.contactos-tarjeta").first().waitFor();
      } else if (tema === "light" && ancho === 1440) {
        const radioTabla = page.getByRole("radio", { name: "Tabla" });
        ok("1440 light tabla: Tabla marcada antes de capturar", await radioTabla.getAttribute("aria-checked") === "true");
        await page.waitForTimeout(250);
        await captura(page, `contactos-1440-${tema}-tabla.png`);
        await page.getByRole("radio", { name: "Tarjetas" }).click();
        await page.locator("main li.contactos-tarjeta").first().waitFor();
      } else {
        const tarjetas = page.getByRole("radio", { name: "Tarjetas" });
        if (await tarjetas.count() && await tarjetas.isVisible()) {
          if (await tarjetas.getAttribute("aria-checked") !== "true") await tarjetas.click();
        }
        await page.locator("main li.contactos-tarjeta").first().waitFor();
      }
      if (ancho !== 390) {
        const rTarjetas = page.getByRole("radio", { name: "Tarjetas" });
        const rTabla = page.getByRole("radio", { name: "Tabla" });
        ok(`${ancho} ${tema}: Tarjetas queda marcada (aria-checked)`, await rTarjetas.getAttribute("aria-checked") === "true" && await rTabla.getAttribute("aria-checked") === "false");
        // Espera a que termine la transición de color del conmutador (150 ms) antes de medir/capturar.
        await page.waitForTimeout(300);
      }
      const medidas = await page.evaluate(() => {
        const cards = [...document.querySelectorAll("main li.contactos-tarjeta")].filter((el) => el.getBoundingClientRect().width > 0);
        const altos = cards.map((el) => el.getBoundingClientRect().height);
        const rejilla = cards[0]?.parentElement;
        const r = rejilla?.getBoundingClientRect();
        const cols = rejilla ? getComputedStyle(rejilla).gridTemplateColumns.split(" ").map(Number.parseFloat) : [];
        const gap = rejilla ? Number.parseFloat(getComputedStyle(rejilla).gap) : 0;
        return {
          n: cards.length,
          min: Math.min(...altos), max: Math.max(...altos),
          cols, gap, anchoRejilla: r?.width ?? 0,
          suma: cols.reduce((a, b) => a + b, 0) + gap * Math.max(0, cols.length - 1),
          desborda: document.documentElement.scrollWidth > window.innerWidth + 1,
        };
      });
      ok(`${ancho} ${tema}: ${medidas.n} tarjetas con el mismo alto (≤164 px)`, medidas.n > 0 && Math.abs(medidas.max - medidas.min) < 1 && medidas.max <= 164, JSON.stringify(medidas));
      ok(`${ancho} ${tema}: columnas llenan el ancho sin desbordar`, !medidas.desborda && Math.abs(medidas.suma - medidas.anchoRejilla) <= 1.5, JSON.stringify(medidas));
      await verificarRecortes(page, `${ancho} ${tema} tarjetas`, ok);
      await captura(page, `contactos-${ancho}-${tema}-tarjetas.png`);
    }
  }
  // Cajón de Inventario con autorización de precio y costo a 400, 480 y 760 px.
  console.log("\n== Cajón de Inventario con autorización de precio y costo ==");
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const tema of ["light", "dark"]) {
    await fijarTema(ctx, tema);
    await page.goto(`${BASE}/inventory`, { waitUntil: "domcontentloaded" });
    await page.locator("[data-detalle-id]").first().waitFor({ timeout: 20000 });
    const lista = page.getByRole("radio", { name: "Lista", exact: true });
    if (await lista.count() && await lista.isVisible()) {
      if (await lista.getAttribute("aria-checked") !== "true") await lista.click();
      await page.waitForTimeout(200);
    }
    const buscador = page.getByRole("searchbox").first();
    await buscador.fill(`CP-COST-${RUN}`.toLowerCase());
    await page.locator(`[data-detalle-id="${itemCostoId}"]`).first().waitFor({ timeout: 12000 });
    await page.locator(`[data-detalle-id="${itemCostoId}"]`).first().click();
    const dialogo = page.getByRole("dialog");
    await dialogo.waitFor();
    await esperarPanelDerecho(page);
    ok(`${tema}: el cajón muestra Costo y margen`, await dialogo.getByText("Costo y margen", { exact: true }).isVisible());
    ok(`${tema}: el cajón muestra Autorización de precio`, await dialogo.getByText("Autorización de precio", { exact: true }).isVisible());
    const divisor = page.locator("[data-divisor-cajon]");
    await divisor.focus();
    const anchos = [
      { ancho: 400, aplicar: async () => { await page.keyboard.press("Home"); } },
      { ancho: 480, aplicar: async () => { await divisor.dblclick(); } },
      { ancho: 760, aplicar: async () => { await page.keyboard.press("End"); } },
    ];
    for (const { ancho, aplicar } of anchos) {
      await aplicar();
      await page.waitForTimeout(280);
      const m = await medirDrawer();
      ok(`Inventario ${ancho} ${tema}: ancho, sin cortes ni solape con la lista`, m.ancho === ancho && !m.desborde && (m.maxRight === 0 || m.maxRight <= m.left), JSON.stringify(m));
      await verificarRecortes(page, `Inventario ${ancho} ${tema}`, ok);
      await captura(page, `cajon-inventario-${ancho}-${tema}.png`);
    }
    await page.keyboard.press("Escape");
    await dialogo.waitFor({ state: "detached" }).catch(() => {});
  }

  // Capturas del cajón: 1440 a 400/480/760 y 1024, claro y oscuro.
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const tema of ["light", "dark"]) {
    await fijarTema(ctx, tema);
    await page.evaluate(() => localStorage.setItem("ferrychat.contactos.vista", "tabla"));
    await Promise.all([page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()), page.goto(`${BASE}/contacts`, { waitUntil: "domcontentloaded" })]);
    await page.locator("main tbody tr").first().waitFor();
    await abrirContacto();
    if (tema === "light") {
      const filaSinPrio = page.locator("main tbody tr").filter({ hasText: contactos[8].nombre }).first();
      ok("sin prioridad no pinta guion suelto en la segunda línea", (await filaSinPrio.locator(".repliegue-prioridad").count()) === 0);
      ok("la columna Prioridad conserva su guion", ((await filaSinPrio.locator(".col-prioridad").textContent()) ?? "").includes("—"));
    }
    for (const ancho of [400, 480, 760]) {
      await page.evaluate((w) => document.documentElement.style.setProperty("--cajon-ancho", `${w}px`), ancho);
      await page.waitForTimeout(280);
      ok(`captura cajón 1440 ${ancho} ${tema}`, await anchoCajon() === ancho);
      await verificarRecortes(page, `1440 cajón ${ancho} ${tema}`, ok);
      await captura(page, `cajon-1440-${ancho}-${tema}.png`);
    }
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" }).catch(() => {});
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.evaluate(() => localStorage.setItem("ferrychat.contactos.vista", "tabla"));
    await Promise.all([page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()), page.goto(`${BASE}/contacts`, { waitUntil: "domcontentloaded" })]);
    await page.locator("main tbody tr").first().waitFor();
    await abrirContacto();
    await page.evaluate(() => document.documentElement.style.setProperty("--cajon-ancho", "480px"));
    await page.waitForTimeout(280);
    await verificarRecortes(page, `1024 cajón 480 ${tema}`, ok);
    await captura(page, `cajon-1024-${tema}.png`);
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" }).catch(() => {});
    await page.setViewportSize({ width: 1440, height: 900 });
  }
  console.log("\n== Panel derecho: animación y movimiento reducido, 1023 ==");
  const tiemposRanura = () => page.evaluate(() => {
    const slot = document.querySelector("[data-cajon-ranura]");
    const st = slot ? getComputedStyle(slot) : null;
    return st ? { duracion: st.transitionDuration, propiedades: st.transitionProperty } : null;
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const tNormal = await tiemposRanura();
  ok("la ranura del panel tiene animación de apertura/cierre (200 ms)", Boolean(tNormal) && /0\.2s/.test(tNormal.duracion) && /width/.test(tNormal.propiedades), JSON.stringify(tNormal));
  await page.emulateMedia({ reducedMotion: "reduce" });
  const tReducido = await tiemposRanura();
  ok("con movimiento reducido no hay animación", Boolean(tReducido) && /^0s/.test(tReducido.duracion.trim()), JSON.stringify(tReducido));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1023, height: 900 });
  await Promise.all([page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()), page.goto(`${BASE}/contacts?q=${encodeURIComponent(contactos[0].nombre)}`, { waitUntil: "domcontentloaded" })]);
  await page.locator("main tbody tr").first().waitFor();
  await page.locator("main tbody tr").first().getByRole("button", { name: contactos[0].nombre, exact: true }).click();
  await page.getByRole("dialog", { name: contactos[0].nombre }).waitFor();
  const movil1023 = await page.evaluate(() => {
    const panel = document.querySelector("[data-cajon]")?.getBoundingClientRect();
    const slot = document.querySelector("[data-cajon-ranura]");
    const divisor = document.querySelector("[data-divisor-cajon]");
    const fondo = document.querySelector("[data-cajon-fondo]");
    return {
      ancho: panel ? Math.round(panel.width) : 0,
      derecha: panel ? Math.round(panel.right) : 0,
      divisorVisible: divisor ? (() => { const r = divisor.getBoundingClientRect(); return r.width > 0 && r.height > 0; })() : false,
      fondo: Boolean(fondo && getComputedStyle(fondo).display !== "none"),
      slotFijo: slot ? getComputedStyle(slot).position : "",
      modal: document.querySelector("[data-cajon]")?.getAttribute("aria-modal") === "true",
    };
  });
  ok("1023 px sigue como hoy: cajón fijo de hasta 420 con velo, sin divisor y modal", movil1023.ancho <= 420 && movil1023.derecha === 1023 && movil1023.fondo && !movil1023.divisorVisible && movil1023.slotFijo === "fixed" && movil1023.modal, JSON.stringify(movil1023));
  await page.keyboard.press("Escape");
  await esperarPanelCerrado(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  console.log("\n== Panel: cabecera estable al salir, ficha a dos columnas y salida inmediata ==");
  await fijarTema(ctx, "light");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${BASE}/inventory`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-detalle-id]").first().waitFor({ timeout: 20000 });
  const listaLt = page.getByRole("radio", { name: "Lista", exact: true });
  if (await listaLt.count() && await listaLt.isVisible()) {
    if (await listaLt.getAttribute("aria-checked") !== "true") await listaLt.click();
    await page.waitForTimeout(200);
  }
  await page.getByRole("searchbox").first().fill(`CP-COST-${RUN}`.toLowerCase());
  await page.locator(`[data-detalle-id="${itemCostoId}"]`).first().waitFor({ timeout: 12000 });
  await page.locator(`[data-detalle-id="${itemCostoId}"]`).first().click();
  await page.getByRole("dialog").waitFor();
  await esperarPanelDerecho(page);
  const cabeceraAntes = await page.evaluate(() => {
    const p = document.querySelector("[data-cajon]");
    return p ? { titulo: p.querySelector("h2")?.textContent?.trim() ?? "", aria: p.getAttribute("aria-label") } : null;
  });
  ok("Inventario: la cabecera abierta lleva el nombre del artículo", Boolean(cabeceraAntes) && cabeceraAntes.titulo.includes("Compresor con autorización de precio"), JSON.stringify(cabeceraAntes));
  await page.keyboard.press("Escape");
  const cabeceraDurante = await page.evaluate(() => {
    const p = document.querySelector("[data-cajon]");
    return p ? { titulo: p.querySelector("h2")?.textContent?.trim() ?? "", aria: p.getAttribute("aria-label") } : null;
  });
  ok("Inventario: durante la salida se conservan título, kicker y aria-label",
    Boolean(cabeceraDurante) && cabeceraDurante.titulo === cabeceraAntes.titulo && cabeceraDurante.aria === cabeceraAntes.aria,
    JSON.stringify({ cabeceraAntes, cabeceraDurante }));
  await esperarPanelCerrado(page);

  await Promise.all([
    page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()),
    page.goto(`${BASE}/contacts?q=${encodeURIComponent(contactos[0].nombre)}`, { waitUntil: "domcontentloaded" }),
  ]);
  await page.locator("main tbody tr").first().waitFor();
  await page.locator("main tbody tr").first().getByRole("button", { name: contactos[0].nombre, exact: true }).click();
  await page.getByRole("dialog", { name: contactos[0].nombre }).waitFor();
  await esperarPanelDerecho(page);
  const columnasFicha = () => page.evaluate(() => {
    const dl = document.querySelector(".cajon-panel .contacto-datos");
    if (!dl) return null;
    const st = getComputedStyle(dl);
    const hijos = [...dl.children].map((el) => el.getBoundingClientRect());
    const xs = [...new Set(hijos.map((r) => Math.round(r.left)))];
    return { display: st.display, columnas: xs.length, n: hijos.length };
  });
  for (const ancho of [760, 480]) {
    await page.evaluate((w) => document.documentElement.style.setProperty("--cajon-ancho", `${w}px`), ancho);
    await page.waitForTimeout(280);
    const ficha = await columnasFicha();
    ok(`Contactos: la ficha ${ancho === 760 ? "pasa a dos columnas" : "vuelve a una columna"} a ${ancho} px`,
      Boolean(ficha) && ficha.n >= 2 && (ancho === 760 ? ficha.columnas === 2 && ficha.display === "grid" : ficha.columnas === 1 && ficha.display === "flex"),
      JSON.stringify(ficha));
  }
  await page.keyboard.press("Escape");
  await esperarPanelCerrado(page);
  await page.evaluate(() => document.documentElement.style.setProperty("--cajon-ancho", "480px"));

  const cerrarInmediato = async (etiqueta) => {
    const t0 = Date.now();
    await page.keyboard.press("Escape");
    let ausente = false;
    while (Date.now() - t0 < 130) {
      if ((await page.locator("[data-cajon]").count()) === 0) { ausente = true; break; }
      await sleep(10);
    }
    ok(`${etiqueta}: el panel se desmonta al instante (no espera 200 ms)`, ausente && Date.now() - t0 < 180, `ms=${Date.now() - t0}`);
  };
  // 390 px: sin animación, salida inmediata.
  await page.setViewportSize({ width: 390, height: 900 });
  await page.evaluate(() => localStorage.setItem("ferrychat.contactos.vista", "tarjetas"));
  await Promise.all([
    page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()),
    page.goto(`${BASE}/contacts?q=${encodeURIComponent(contactos[0].nombre)}`, { waitUntil: "domcontentloaded" }),
  ]);
  await page.locator("main li.contactos-tarjeta").first().waitFor();
  await page.locator("main li.contactos-tarjeta").first().getByRole("button", { name: contactos[0].nombre, exact: true }).click();
  await page.getByRole("dialog", { name: contactos[0].nombre }).waitFor();
  await cerrarInmediato("a 390 px");
  await esperarPanelCerrado(page);
  // Escritorio con movimiento reducido: tampoco anima, salida inmediata.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => localStorage.setItem("ferrychat.contactos.vista", "tabla"));
  await Promise.all([
    page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()),
    page.goto(`${BASE}/contacts?q=${encodeURIComponent(contactos[0].nombre)}`, { waitUntil: "domcontentloaded" }),
  ]);
  await page.locator("main tbody tr").first().waitFor();
  await page.locator("main tbody tr").first().getByRole("button", { name: contactos[0].nombre, exact: true }).click();
  await page.getByRole("dialog", { name: contactos[0].nombre }).waitFor();
  await esperarPanelDerecho(page);
  await cerrarInmediato("con movimiento reducido");
  await esperarPanelCerrado(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });

  console.log("\n== Privacidad y datos desde el panel y desde el menú ⋮ ==");
  await fijarTema(ctx, "light");
  await fijarMenuEscritorio(ctx, BASE, "lateral");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => localStorage.setItem("ferrychat.contactos.vista", "tabla"));
  await Promise.all([page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()), page.goto(`${BASE}/contacts`, { waitUntil: "domcontentloaded" })]);
  await page.locator("main tbody tr").first().waitFor();
  await abrirContacto();
  const panelContacto = page.locator("[data-cajon]");
  const botonPrivPanel = panelContacto.getByRole("button", { name: "Privacidad y datos", exact: true });
  await botonPrivPanel.click();
  const dialogoPriv = page.getByRole("dialog", { name: "Privacidad y datos" });
  await dialogoPriv.waitFor();
  const privEncima = await page.evaluate(() => {
    const dlg = [...document.querySelectorAll('[role="dialog"]')].find((el) => el.getAttribute("aria-labelledby"));
    const panel = document.querySelector("[data-cajon]");
    if (!dlg || !panel) return false;
    const r = panel.getBoundingClientRect();
    const d = dlg.getBoundingClientRect();
    const solapa = d.left < r.right && d.right > r.left && d.top < r.bottom && d.bottom > r.top;
    const z = Number(getComputedStyle(dlg.parentElement).zIndex) || 0;
    return solapa && z >= 80;
  });
  ok("«Privacidad y datos» se abre desde el panel y queda por encima de todo", privEncima && await dialogoPriv.isVisible());
  await dialogoPriv.getByRole("button", { name: "Cerrar", exact: true }).last().click();
  await dialogoPriv.waitFor({ state: "detached" }).catch(() => {});
  ok("al cerrar devuelve el foco al botón del panel sin cerrarlo",
    await hasta(async () => (await page.evaluate(() => document.activeElement?.textContent?.includes("Privacidad y datos"))) === true) &&
    (await panelContacto.isVisible()));
  await page.waitForTimeout(280);
  ok("el panel sigue abierto tras cerrar Privacidad", (await page.locator("[data-cajon]").count()) === 1 && (await page.locator("[data-cajon]").isVisible()));

  const menuFila = page.locator("main li.contactos-tarjeta").filter({ hasText: contactos[0].nombre }).first()
    .getByRole("button", { name: `Más acciones de ${contactos[0].nombre}` });
  await menuFila.click();
  await page.getByRole("menu", { name: `Acciones de ${contactos[0].nombre}` }).getByRole("menuitem", { name: "Privacidad y datos", exact: true }).click();
  await dialogoPriv.waitFor();
  ok("«Privacidad y datos» también se abre desde el menú ⋮", await dialogoPriv.isVisible() && (await page.locator("[data-cajon]").count()) === 1);
  await page.keyboard.press("Escape");
  await dialogoPriv.waitFor({ state: "detached" }).catch(() => {});
  const focoTrasPriv = await page.evaluate(() => {
    const ae = document.activeElement;
    const panel = document.querySelector("[data-cajon]");
    const dlg = document.querySelector('[role="dialog"][aria-modal="true"]:not([data-cajon])');
    return {
      label: ae?.getAttribute("aria-label") ?? null,
      tag: ae?.tagName ?? null,
      texto: (ae?.textContent ?? "").trim().slice(0, 40),
      panel: Boolean(panel),
      panelVisible: panel ? panel.getBoundingClientRect().width > 0 : false,
      dialogoAbierto: Boolean(dlg),
    };
  });
  ok("cerrar Privacidad desde el menú devuelve el foco y no cierra el panel",
    focoTrasPriv.label === `Más acciones de ${contactos[0].nombre}` && focoTrasPriv.panelVisible && !focoTrasPriv.dialogoAbierto,
    JSON.stringify(focoTrasPriv));
  await page.keyboard.press("Escape");
  await esperarPanelCerrado(page);

  console.log("\n== Panel derecho: menú superior y lateral, 1024/1280/1440/1920, cuatro pantallas ==");
  const sqlPanel = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {}, connection: { TimeZone: "UTC" } });
  await page.evaluate(() => localStorage.removeItem("ferrychat.cajon.ancho"));
  async function abrirYVerificar(pantalla, etiqueta) {
    const visibles = (pestana) => {
      if (pantalla === "contactos") {
        return page.locator("main tbody tr").filter({ hasText: contactos[0].nombre }).first().getByRole("button", { name: contactos[0].nombre, exact: true }).click();
      }
      if (pantalla === "pedidos-detalle") {
        return page.locator("[data-detalle-id]").first().click();
      }
      if (pantalla === "pedidos-nuevo") {
        return page.getByRole("button", { name: "Nuevo pedido", exact: true }).first().click();
      }
      return page.locator("[data-detalle-id]").first().click();
    };
    if (pantalla === "contactos") {
      await Promise.all([page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()), page.goto(`${BASE}/contacts`, { waitUntil: "domcontentloaded" })]);
      await page.locator("main tbody tr").first().waitFor();
    } else if (pantalla === "inventario") {
      await page.goto(`${BASE}/inventory`, { waitUntil: "domcontentloaded" });
      await page.locator("[data-detalle-id], main table, main ul").first().waitFor({ timeout: 20000 });
      const lista = page.getByRole("radio", { name: "Lista", exact: true });
      if (await lista.count() && await lista.isVisible() && await lista.getAttribute("aria-checked") !== "true") await lista.click();
      await page.waitForTimeout(150);
    } else {
      await page.goto(`${BASE}/orders`, { waitUntil: "domcontentloaded" });
      await page.locator("[data-detalle-id], main").first().waitFor({ timeout: 20000 });
      await page.waitForTimeout(150);
    }
    await visibles();
    await esperarPanelDerecho(page);
    await verificarPanelDerecho(page, etiqueta, ok, {});
    await page.keyboard.press("Escape");
    await esperarPanelCerrado(page);
  }
  for (const modo of ["lateral", "superior"]) {
    await fijarMenuEscritorio(ctx, BASE, modo);
    for (const ancho of [1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      for (const pantalla of ["contactos", "pedidos-detalle", "pedidos-nuevo", "inventario"]) {
        await abrirYVerificar(pantalla, `${pantalla} ${ancho} ${modo}`);
      }
    }
  }
  // Borrador del pedido nuevo sobrevive a cruzar 1024 px (mismo árbol por portal).
  await fijarMenuEscritorio(ctx, BASE, "lateral");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/orders`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Nuevo pedido", exact: true }).first().click();
  await esperarPanelDerecho(page);
  const nuevoPanel = page.getByRole("dialog", { name: "Nuevo pedido" });
  const buscadorCliente = nuevoPanel.getByRole("searchbox").first();
  await buscadorCliente.fill("borrador que no se pierde");
  await page.setViewportSize({ width: 1023, height: 900 });
  await page.waitForTimeout(260);
  ok("el borrador del pedido nuevo sobrevive a cruzar 1024 px", (await nuevoPanel.getByRole("searchbox").first().inputValue()) === "borrador que no se pierde");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(260);
  ok("y sigue allí al volver a escritorio", (await nuevoPanel.getByRole("searchbox").first().inputValue()) === "borrador que no se pierde");
  await page.keyboard.press("Escape");
  await esperarPanelCerrado(page);

  // Cintillo «clientes esperan» visible: el panel queda por debajo y no lo cruza.
  await api(ctx, "/api/settings/whatsapp", "PUT", { wabaId: `WABA-PANEL-${RUN}`, phoneNumberId: `PN-PANEL-${RUN}`, token: "tok-panel" });
  await api(ctx, "/api/dev/wa-mock/inbound", "POST", { phoneNumberId: `PN-PANEL-${RUN}`, from: "521555100000", name: contactos[0].nombre, text: "hola, espero" });
  await hasta(async () => {
    const r = await sqlPanel`select id from conversation where contact_id = ${contactos[0].id} limit 1`;
    return r.length === 1;
  }, 12000);
  await sqlPanel`update conversation set handoff_at = now(), ai_enabled = false, last_team_out_at = null where contact_id = ${contactos[0].id}`;
  await sqlPanel.end();
  await page.setViewportSize({ width: 1440, height: 900 });
  await Promise.all([page.waitForResponse((r) => esDirectorio(r.url()) && r.ok()), page.goto(`${BASE}/contacts`, { waitUntil: "domcontentloaded" })]);
  await page.locator("main tbody tr").first().waitFor();
  await esperarPanelCerrado(page);
  await page.locator("main tbody tr").filter({ hasText: contactos[0].nombre }).first().getByRole("button", { name: contactos[0].nombre, exact: true }).click();
  await esperarPanelDerecho(page);
  ok("el cintillo «clientes esperan» está visible", await page.locator("[data-esperando-cintillo]").isVisible());
  await verificarPanelDerecho(page, "contactos con cintillo 1440", ok, {});
  await page.keyboard.press("Escape");
  await esperarPanelCerrado(page);

  await page.evaluate(() => {
    localStorage.removeItem("ferrychat.cajon.ancho");
    document.documentElement.style.setProperty("--cajon-ancho", "480px");
  });
  await fijarTema(ctx, "light");
  await ctx.close();
  fallo = false;
  console.log(`\n✓ E2E contactos-paginas: ${checks} comprobaciones`);
}

try {
  await main();
} finally {
  await cerrarNavegador(browser, { fallo, nombre: "contactos-paginas" });
}
process.exit(fallo ? 1 : 0);
