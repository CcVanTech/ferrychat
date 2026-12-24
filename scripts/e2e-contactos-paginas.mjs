/**
 * E2E 118 — Contactos paginados: páginas, filtros, URL, vista recordada,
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

const BASE = (process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const EMAIL = process.env.E2E_EMAIL ?? "e2e@ferrychat.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "password-e2e-123";
const SALIDA = process.env.CAPTURAS_DIR ?? "docs/evidencia/contactos-paginas";
const RUN = Date.now().toString(36).toUpperCase();
const POR_PAGINA = 25;

await mkdir(SALIDA, { recursive: true });
let browser;
let fallo = true;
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
  ok("Con saldo deja solo los contactos con deuda", await hasta(async () => (await page.locator("main tbody tr").count()) === 5));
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
  ok("Fin va al último (Archivar)", (await page.evaluate(() => document.activeElement?.textContent?.trim())) === "Archivar");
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
        await captura(page, `contactos-1440-${tema}-tabla.png`);
        await page.getByRole("radio", { name: "Tarjetas" }).click();
        await page.locator("main li.contactos-tarjeta").first().waitFor();
      } else {
        const tarjetas = page.getByRole("radio", { name: "Tarjetas" });
        if (await tarjetas.count()) await tarjetas.click();
        await page.locator("main li.contactos-tarjeta").first().waitFor();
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
      ok(`${ancho} ${tema}: ${medidas.n} tarjetas con el mismo alto (≤150 px)`, medidas.n > 0 && Math.abs(medidas.max - medidas.min) < 1 && medidas.max <= 150, JSON.stringify(medidas));
      ok(`${ancho} ${tema}: columnas llenan el ancho sin desbordar`, !medidas.desborda && Math.abs(medidas.suma - medidas.anchoRejilla) <= 1.5, JSON.stringify(medidas));
      await captura(page, `contactos-${ancho}-${tema}-tarjetas.png`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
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
