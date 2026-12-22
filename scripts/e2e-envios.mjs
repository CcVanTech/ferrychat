/**
 * 092: Envíos (pestaña de Pedidos), etiquetas de envío y Ajustes › Empresa e Impresión.
 * Instancia de prueba con PEDIDOS y WA_MOCK_ENABLED (`pnpm dev`, no `next start`).
 * Variables opcionales: CAPTURAS_T3 (carpeta de capturas), E2E_EMAIL / E2E_PASSWORD.
 * Guion: tests/e2e/us-envios.md.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import postgres from "postgres";
import { cerrarAvisoEsperando } from "./aux-pedidos-cajones.mjs";

const base = (process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const email = process.env.E2E_EMAIL ?? "e2e-pedidos@ferrychat.test";
const password = process.env.E2E_PASSWORD ?? "password-e2e-pedidos";
const run = Date.now().toString(36).toUpperCase();
const pn = `PN-ENV-${run}`;
const capturas = process.env.CAPTURAS_T3;
if (capturas) await mkdir(capturas, { recursive: true });
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
const folio = (x) => `PED-${x.slice(x.indexOf("_") + 1).toUpperCase()}`;
const iso = (dias) => {
  const d = new Date(); d.setDate(d.getDate() + dias);
  const dos = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
};
const contarPaginas = (pdf) => (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
const datosPrivados = /INTERNA-QA|cobrar al entregar|USD\s*23[.,]45/i;
const avisoImpreso = "No se pudieron imprimir las etiquetas.";
const tienePdftotext = spawnSync("pdftotext", ["-v"]).status === 0;
if (!tienePdftotext) console.log("(aviso) Sin pdftotext: se comprueba el DOM de impresión y el paginado, no el texto extraído del PDF.");

async function imprimir(page, nombre, { paginas, incluye = [], excluye = [] }) {
  await page.emulateMedia({ media: "print" });
  try {
    const textoImpreso = await page.locator("body").innerText();
    const verificarTexto = (texto) => {
      const normalizado = texto.replace(/\s+/g, " ");
      for (const fragmento of incluye) assert.ok(normalizado.includes(fragmento), `${nombre}: falta «${fragmento}»`);
      for (const patron of excluye) assert.doesNotMatch(normalizado, patron, nombre);
    };
    verificarTexto(textoImpreso);
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    assert.equal(contarPaginas(pdf), paginas, `${nombre}: páginas`);
    if (tienePdftotext) {
      const extraccion = spawnSync("pdftotext", ["-layout", "-", "-"], { input: pdf, encoding: "utf8" });
      assert.equal(extraccion.status, 0, extraccion.stderr);
      verificarTexto(extraccion.stdout);
    }
    if (capturas) await writeFile(join(capturas, `${nombre}.pdf`), pdf);
  } finally {
    await page.emulateMedia({ media: "screen" });
  }
}

/** Caja de un elemento llevándolo antes a la vista: la lista acumula pedidos de corridas previas. */
const aVista = async (loc) => {
  await loc.scrollIntoViewIfNeeded();
  return loc.boundingBox();
};

/** Huecos de una tarjeta: nombre → rótulos de estado, y chips de estado → dirección (texto). Se mide en el navegador. */
const huecosDe = (li) => {
  const rango = (el) => {
    const r = document.createRange(); r.selectNodeContents(el);
    const rs = [...r.getClientRects()].filter((x) => x.width > 0);
    return { top: Math.min(...rs.map((x) => x.top)), bottom: Math.max(...rs.map((x) => x.bottom)) };
  };
  const nombre = rango(li.querySelector("span.truncate"));
  const rotulo = rango(li.querySelector('[data-campo="pedido"] dt'));
  // Borde inferior de los chips: el más bajo de los tres (Pedido, Cobro, Envío; «—» también cuenta).
  const chipsAbajo = Math.max(...[...li.querySelectorAll("dl dd > span")].map((s) => s.getBoundingClientRect().bottom));
  const direccion = rango(li.querySelector(".lucide-map-pin").nextElementSibling);
  return { nombreRotulo: rotulo.top - nombre.bottom, estadosDireccion: direccion.top - chipsAbajo };
};

async function visitarFocoMovil(ctx, ids) {
  for (const [ancho, alto] of [[390, 844], [360, 800], [320, 800]]) {
    const movil = await ctx.newPage();
    await movil.setViewportSize({ width: ancho, height: alto });
    try {
      await movil.goto(`${base}/orders?vista=envios`);
      await cerrarAvisoEsperando(movil);
      const panel = movil.getByRole("tabpanel", { name: "Envíos" });
      const casillas = panel.getByRole("checkbox", { name: /^Elegir PED-/ });
      const primera = ids[0];
      await panel.getByRole("checkbox", { name: `Elegir ${folio(primera)}` }).check();
      await panel.getByText("1 pedido elegido", { exact: true }).waitFor();
      assert.equal(await movil.evaluate(() => innerWidth), ancho);
      const botonMas = panel.getByRole("button", { name: "Más acciones", exact: true });
      await botonMas.click();
      await panel.getByRole("button", { name: "Marcar En camino", exact: true }).waitFor();
      const geometria = await panel.evaluate((el) => {
        const [barra, lista] = [...el.children];
        const rb = barra.getBoundingClientRect();
        const rl = lista.getBoundingClientRect();
        return {
          barraBottom: rb.bottom, listaTop: rl.top,
          docScrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth,
          listaScrollW: lista.scrollWidth, listaClientW: lista.clientWidth,
        };
      });
      assert.ok(geometria.barraBottom <= geometria.listaTop + 1, `${ancho}: la barra no invade la lista`);
      const huecosMovil = await panel.getByRole("listitem").filter({ hasText: folio(primera) }).evaluate(huecosDe);
      assert.ok(Math.abs(huecosMovil.nombreRotulo - 8) <= 2, `${ancho}: nombre → estados ≈8 px (${huecosMovil.nombreRotulo})`);
      assert.ok(Math.abs(huecosMovil.estadosDireccion - 12) <= 2, `${ancho}: estados → dirección ≈12 px (${huecosMovil.estadosDireccion})`);
      assert.equal(geometria.docScrollW, geometria.clientW, `${ancho}: sin scroll horizontal`);
      assert.ok(geometria.listaScrollW <= geometria.listaClientW + 1, `${ancho}: la lista no desborda en horizontal`);
      // Deseleccionar el último con el foco en los controles cierra «Más acciones» y devuelve el foco a la casilla.
      await botonMas.focus();
      await panel.getByRole("checkbox", { name: `Elegir ${folio(primera)}` }).evaluate((el) => el.click());
      await panel.getByText("Ningún pedido elegido", { exact: true }).waitFor();
      assert.equal(await botonMas.getAttribute("aria-expanded"), "false", `${ancho}: Más acciones se cierra`);
      assert.equal(await movil.evaluate(() => document.activeElement?.getAttribute("aria-label")),
        "Seleccionar todos los envíos", `${ancho}: el foco vuelve a la casilla`);
      await panel.getByRole("checkbox", { name: `Elegir ${folio(primera)}` }).check();
      await panel.getByText("1 pedido elegido", { exact: true }).waitFor();
      // Presupuesto: todos los controles del panel (barra, casillas, «Ver detalle», enlaces de dirección) + margen.
      const pasos = (await panel.locator('button, input[type="checkbox"]').count()) + 4;
      const ultimaAccion = panel.getByRole("listitem").last().locator('button, input[type="checkbox"]').last();
      for (const [tecla, origen] of [["Tab", botonMas], ["Shift+Tab", ultimaAccion]]) {
        await origen.focus();
        const visitadas = new Set();
        const leerFoco = () => movil.evaluate(() => {
          const el = document.activeElement;
          if (!el?.closest("li")) return null;
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return { accion: el.getAttribute("aria-label"), visible: el.contains(hit), anillo: el.matches(":focus-visible") };
        });
        const comprobar = (foco) => {
          assert.ok(foco.visible, `${ancho} ${tecla}: control cubierto (${foco.accion})`);
          if (foco.accion?.startsWith("Ver detalle de ")) {
            assert.ok(foco.anillo, `${ancho} ${tecla}: ${foco.accion} sin indicador de foco`);
            visitadas.add(foco.accion.slice("Ver detalle de ".length).split(",")[0]);
          }
          if (foco.accion?.startsWith("Ver dirección completa y referencia")) {
            assert.ok(foco.anillo, `${ancho} ${tecla}: ${foco.accion} sin indicador de foco`);
          }
        };
        // El punto de partida también cuenta: Mayús+Tab empieza en la última tarjeta y no la «pulsa».
        const inicial = await leerFoco();
        if (inicial) comprobar(inicial);
        for (let i = 0; i < pasos; i++) {
          await movil.keyboard.press(tecla);
          const foco = await leerFoco();
          if (!foco) break;
          comprobar(foco);
        }
        for (const id of ids) {
          assert.ok(visitadas.has(folio(id)), `${ancho} ${tecla}: pasó por ${folio(id)}; vio ${[...visitadas]}`);
        }
      }
      if (capturas) await movil.screenshot({ path: join(capturas, `envios-foco-${ancho}.png`) });
    } finally {
      await movil.close();
    }
  }
}

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { origin: base } });
  async function api(metodo, ruta, datos, esperado) {
    const r = await ctx.request.fetch(`${base}${ruta}`, { method: metodo, data: datos });
    assert.equal(r.status(), esperado, `${metodo} ${ruta}: ${r.status()} ${r.ok() ? "" : await r.text()}`);
    return r.json();
  }
  const sesion = await ctx.request.post(`${base}/api/auth/sign-in/email`, { data: { email, password } });
  if (!sesion.ok()) await api("POST", "/api/auth/sign-up/email", { email, password, name: "Dueña QA Envíos" }, 200);
  await api("PUT", "/api/settings/whatsapp", { wabaId: `WABA-${run}`, phoneNumberId: pn, token: "tok-e2e-envios" }, 200);
  const { item } = await api("POST", "/api/inventory", {
    sku: `ENV-${run}`, name: "Artículo de envío", unit: "pieza", priceMinor: 1000, taxRateBps: null, stock: 100,
  }, 201);

  async function crearContacto(nombre, n) {
    const entrante = await ctx.request.post(`${base}/api/dev/wa-mock/inbound`, { data: {
      phoneNumberId: pn, from: `59398${String(Date.now()).slice(-6)}${n}`, name: nombre, text: "Hola", waMessageId: `wamid.e2e.env.${run}.${n}`,
    } });
    assert.ok(entrante.ok(), await entrante.text());
    const inicio = Date.now();
    for (let i = 0; i < 100; i++) {
      const { conversations } = await api("GET", "/api/conversations", undefined, 200);
      const chat = conversations.find((c) => c.contact.name === nombre);
      if (chat) { if (Date.now() - inicio > 5000) console.log(`(aviso) ${nombre} tardó ${Date.now() - inicio} ms en aparecer`); return chat; }
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error(`La conversación de ${nombre} debe aparecer`);
  }
  const ana = await crearContacto(`Ana Envíos ${run}`, 1);
  const beto = await crearContacto(`Beto Envíos ${run}`, 2);
  async function crear(cliente, extra = {}, { confirmar = true } = {}) {
    const { order } = await api("POST", "/api/orders", {
      contactId: cliente.contact.id, lines: [{ inventoryItemId: item.id, quantity: 1 }], ...extra,
    }, 201);
    if (confirmar) await api("POST", `/api/orders/${order.id}/confirm`, undefined, 200);
    return order.id;
  }
  const manana = iso(1);
  const pasado = iso(2);
  const dirA = `Av. 9 de Octubre 123\nGuayaquil ${run}`;
  // Dos pedidos de Ana (varios por cliente) y uno de Beto, a domicilio; uno de retiro; un borrador a domicilio.
  const notaPrivada = "INTERNA-QA: revisión financiera; cobrar al entregar USD 23.45.";
  const dirLargaTarjeta = `Conjunto Mirador del Estero, avenida del Puerto 245, torre norte, piso 12, departamento 1204, Guayaquil ${run}. Ingresar por la puerta de visitas frente al parque; dejar el paquete en recepción del bloque B y avisar al conserje.`;
  const a1 = await crear(ana, { deliveryType: "domicilio", deliveryAddress: dirA, deliveryDate: manana, note: notaPrivada });
  const a3 = await crear(ana, { deliveryType: "domicilio", deliveryAddress: dirLargaTarjeta, deliveryDate: manana });
  const a2 = await crear(ana, { deliveryType: "domicilio", deliveryAddress: `Calle 10 y la 5ta ${run}`, deliveryDate: pasado });
  const b1 = await crear(beto, { deliveryType: "domicilio", deliveryAddress: `Km 4 vía a la costa ${run}` });
  const retiro = await crear(beto, { deliveryType: "retiro" });
  const borrador = await crear(beto, { deliveryType: "domicilio", deliveryAddress: `Borrador ${run}` }, { confirmar: false });
  // Tres envíos de un día propio de esta corrida (dirección corta, larga y ausente) para medir una misma fila.
  const diaTrio = iso(9);
  const corta = await crear(beto, { deliveryType: "domicilio", deliveryAddress: `Km 2 ${run}`, deliveryDate: diaTrio });
  const larga = await crear(beto, { deliveryType: "domicilio", deliveryAddress: dirLargaTarjeta, deliveryDate: diaTrio });
  const sinDireccion = await crear(ana, { deliveryType: "domicilio", deliveryAddress: `Provisional ${run}`, deliveryDate: diaTrio });
  await sql`update customer_order set delivery_address = null where id = ${sinDireccion}`;
  const estadoDe = async (id) => (await api("GET", `/api/orders/${id}`, undefined, 200)).order.status;

  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(`${base}/orders`);
  await cerrarAvisoEsperando(page);

  // ── Pestañas con teclado; no hay entrada nueva en el menú lateral ──
  const pestanas = page.getByRole("tablist", { name: "Vistas de pedidos" });
  assert.equal(await pestanas.getByRole("tab").count(), 2);
  assert.equal(await page.getByRole("navigation").getByRole("link", { name: /Env[ií]os/ }).count(), 0, "Envíos no es una entrada del menú");
  await pestanas.getByRole("tab", { name: "Pedidos", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await pestanas.getByRole("tab", { name: "Envíos", exact: true }).getAttribute("aria-selected"), "true");
  assert.ok(await pestanas.getByRole("tab", { name: "Envíos", exact: true }).evaluate((el) => el === document.activeElement));
  await page.keyboard.press("ArrowLeft");
  assert.equal(await pestanas.getByRole("tab", { name: "Pedidos", exact: true }).getAttribute("aria-selected"), "true");
  await page.keyboard.press("ArrowRight");

  // ── Envíos: solo domicilio confirmado, agrupado por día ──
  const panel = page.getByRole("tabpanel", { name: "Envíos" });
  await panel.getByRole("list").first().waitFor();
  const fila = (id) => panel.getByRole("listitem").filter({ hasText: folio(id) });
  for (const id of [a1, a2, a3, b1]) await fila(id).waitFor();
  assert.equal(await fila(retiro).count(), 0, "un pedido de retiro no aparece en Envíos");
  assert.equal(await fila(borrador).count(), 0, "un borrador no aparece en Envíos");
  const titulos = await panel.getByRole("heading", { level: 2 }).allInnerTexts();
  assert.ok(titulos.some((t) => /^Mañana/i.test(t)), `grupo Mañana en ${titulos}`);
  assert.ok(titulos.some((t) => /^Sin fecha/i.test(t)), `grupo Sin fecha en ${titulos}`);
  assert.ok(/^Sin fecha/i.test(titulos.at(-1)), "«Sin fecha» va al final");
  assert.match(await fila(a1).innerText(), new RegExp(`Ana Envíos ${run}[\\s\\S]*Guayaquil ${run}`));
  // Estados rotulados: «Pedido / Cobro / Envío» (ya no hay dos «Pendiente» sueltos).
  assert.match(await fila(a1).innerText(), /Pedido\s+Confirmado\s+Cobro\s+Pendiente\s+Envío\s+Pendiente/, "estados rotulados");
  assert.match(await fila(a1).innerText(), /Saldo\s+USD\s+10\.00/);
  assert.match(await fila(a1).innerText(), /Despacho: .*toma la fecha de entrega/);
  assert.equal(await fila(a1).locator('input[type="date"], input[placeholder="AAAA-MM-DD"]').count(), 0, "la tarjeta ya no edita el día inline");
  assert.doesNotMatch(await panel.innerText(), /cobrar/i, "Envíos no dice «cobrar»");

  // ── Tarjeta: casilla arriba a la derecha, pegada al borde derecho de los estados; área táctil ≥44 px ──
  // La medida es proporcional al zoom de la app (data-tamano): 44 px a escala 1, 40.9 px a «chico».
  // elementFromPoint solo ve lo que está en pantalla: la tarjeta se lleva a la vista antes de medir.
  await fila(a1).scrollIntoViewIfNeeded();
  const geomCabecera = await fila(a1).evaluate((li) => {
    const folioEl = li.querySelector("strong");
    const label = li.querySelector('input[type="checkbox"]').closest("label");
    const caja = label.querySelector("span[aria-hidden]").getBoundingClientRect();
    const rl = li.getBoundingClientRect(); const rf = folioEl.getBoundingClientRect();
    const cx = caja.left + caja.width / 2; const cy = caja.top + caja.height / 2;
    const dentro = (x, y) => { const el = document.elementFromPoint(x, y); return Boolean(el && label.contains(el)); };
    const extension = (dx, dy) => { let d = 0; while (d < 60 && dentro(cx + dx * d, cy + dy * d)) d += 0.5; return d - 0.5; };
    const chipEnvio = li.querySelector('[data-campo="envio"] dd > span').getBoundingClientRect();
    const saldoDd = [...li.querySelectorAll("dt")].find((d) => d.textContent.trim() === "Saldo")?.nextElementSibling;
    return {
      izquierda: Math.round(rf.left - rl.left), arriba: Math.round(caja.top - rl.top),
      alineadaConEnvio: Math.round((caja.right - chipEnvio.right) * 10) / 10,
      hitAncho: extension(-1, 0) + extension(1, 0), hitAlto: extension(0, -1) + extension(0, 1),
      escala: caja.width / 18,
      saldoACasilla: saldoDd ? Math.round((caja.left - saldoDd.getBoundingClientRect().right) * 10) / 10 : null,
    };
  });
  assert.ok(geomCabecera.izquierda <= 20, `sin columna vacía a la izquierda (${geomCabecera.izquierda}px)`);
  assert.ok(geomCabecera.arriba <= 20, `casilla arriba: ${JSON.stringify(geomCabecera)}`);
  assert.ok(Math.abs(geomCabecera.alineadaConEnvio) <= 1, `casilla alineada con el borde derecho de Envío: ${JSON.stringify(geomCabecera)}`);
  assert.ok(geomCabecera.hitAncho >= 44 * geomCabecera.escala - 1 && geomCabecera.hitAlto >= 44 * geomCabecera.escala - 1,
    `área táctil de la casilla ≥44×44 (medida por elementFromPoint): ${JSON.stringify(geomCabecera)}`);
  assert.ok(geomCabecera.saldoACasilla === null || (geomCabecera.saldoACasilla >= 3 && geomCabecera.saldoACasilla <= 8),
    `saldo pegado a la casilla (${geomCabecera.saldoACasilla}px)`);

  // ── Huecos: nombre → rótulos de estado ≈8 px; chips de estado → dirección ≈12 px (±2) ──
  const huecos = await fila(a1).evaluate(huecosDe);
  assert.ok(Math.abs(huecos.nombreRotulo - 8) <= 2, `nombre → estados ≈8 px (${huecos.nombreRotulo})`);
  assert.ok(Math.abs(huecos.estadosDireccion - 12) <= 2, `estados → dirección ≈12 px (${huecos.estadosDireccion})`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, "1440: sin scroll horizontal");

  // ── Hover: la tarjeta suma sombra (como las de Pedidos) sin volverse botón; sin hover, ninguna ──
  const cajaT1 = await aVista(fila(a1));
  await page.mouse.move(cajaT1.x + 30, cajaT1.y + cajaT1.height - 4);
  await page.waitForTimeout(300);
  assert.notEqual(await fila(a1).evaluate((el) => getComputedStyle(el).boxShadow), "none", "hover: la tarjeta tiene sombra");
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  assert.equal(await fila(a1).evaluate((el) => getComputedStyle(el).boxShadow), "none", "sin hover: sin sombra");
  // Sobre el folio: texto plano, sin fondo ni borde (ya no es un botón con hover:bg-accent).
  const sobreFolio = await aVista(fila(a1).locator("strong"));
  await page.mouse.move(sobreFolio.x + sobreFolio.width / 2, sobreFolio.y + sobreFolio.height / 2);
  await page.waitForTimeout(300);
  assert.deepEqual(await fila(a1).locator("strong").evaluate((el) => {
    const c = getComputedStyle(el.parentElement);
    return { fondo: c.backgroundColor, borde: c.borderTopWidth };
  }), { fondo: "rgba(0, 0, 0, 0)", borde: "0px" }, "folio y nombre sin fondo ni borde al pasar el cursor");
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);

  // ── Alturas iguales en la cuadrícula de escritorio; dirección recortada a 2 líneas ──
  const alturas = await panel.locator("li").evaluateAll((lis) => lis.map((li) => {
    const r = li.getBoundingClientRect();
    return { top: Math.round(r.top), alto: Math.round(r.height), folio: li.querySelector("strong")?.textContent ?? "" };
  }));
  const porFila = new Map();
  for (const a of alturas) {
    const clave = [...porFila.keys()].find((t) => Math.abs(t - a.top) <= 1) ?? a.top;
    porFila.set(clave, [...(porFila.get(clave) ?? []), a]);
  }
  const filasMulti = [...porFila.values()].filter((f) => f.length >= 2);
  assert.ok(filasMulti.length >= 1, "hay al menos una fila con varias tarjetas");
  for (const f of filasMulti) {
    const altos = new Set(f.map((x) => x.alto));
    assert.equal(altos.size, 1, `tarjetas de una fila con la misma altura: ${JSON.stringify(f)}`);
  }
  const altoA1 = await fila(a1).evaluate((el) => Math.round(el.getBoundingClientRect().height));
  const altoA3 = await fila(a3).evaluate((el) => Math.round(el.getBoundingClientRect().height));
  assert.equal(altoA1, altoA3, "la dirección larga no estira la tarjeta");
  // Dirección corta, larga y ausente en la misma fila: misma altura (grid stretch + pie al fondo).
  // A 1920 px la lista tiene tres columnas; el día es propio, así que solo estas tres tarjetas forman la fila.
  await page.setViewportSize({ width: 1920, height: 1000 });
  await page.waitForTimeout(300);
  const trio = await Promise.all([corta, larga, sinDireccion].map((id) => fila(id).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), alto: Math.round(r.height) };
  })));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);
  const enLaFila = trio.filter((t) => Math.abs(t.top - trio[0].top) <= 1);
  assert.equal(enLaFila.length, 3, `corta, larga y ausente en la misma fila: ${JSON.stringify(trio)}`);
  assert.equal(new Set(enLaFila.map((t) => t.alto)).size, 1, `misma altura con dirección corta, larga y ausente: ${JSON.stringify(trio)}`);
  const direccionRecortada = await fila(a3).locator('span.line-clamp-2').evaluate((el) => {
    const c = getComputedStyle(el); const r = el.getBoundingClientRect();
    return { clamp: c.webkitLineClamp, alto: Math.round(r.height), desborda: el.scrollHeight > el.clientHeight };
  });
  assert.equal(direccionRecortada.clamp, "2", "dirección con line-clamp de 2 líneas");
  assert.ok(direccionRecortada.alto <= 40, `dirección ocupa como máximo 2 líneas (${direccionRecortada.alto}px)`);
  assert.ok(direccionRecortada.desborda, "el texto largo queda recortado");
  const accionDireccion = fila(a3).getByRole("button", { name: /^Ver dirección completa y referencia/ });
  // Hitbox ≥44 px (escalada al zoom de la app: 44 px a escala 1).
  const escala = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
  const cajaDireccion = await accionDireccion.boundingBox();
  assert.ok(cajaDireccion.height >= 44 * escala - 1, `«Ver dirección completa»: hitbox ≥44 px (${cajaDireccion.height})`);
  await accionDireccion.click();
  const cajonDireccion = page.getByRole("dialog", { name: "Pedido", exact: true });
  await cajonDireccion.getByText(new RegExp(`avisar al conserje`)).waitFor();
  assert.equal(await fila(a3).evaluate((el) => Math.round(el.getBoundingClientRect().height)), altoA3, "abrir el detalle no estira la tarjeta");
  await page.keyboard.press("Escape");
  await cajonDireccion.waitFor({ state: "detached" });
  assert.ok(await accionDireccion.evaluate((el) => el === document.activeElement), "al cerrar vuelve el foco a la acción");
  // Dejar que termine la transición de padding del cajón antes de medir posiciones.
  await page.waitForTimeout(300);
  if (capturas) await page.screenshot({ path: join(capturas, "envios-1440-claro.png") });

  // ── Clic en el cuerpo de la tarjeta = elegir (como la casilla); «Ver detalle» abre sin tocar la selección ──
  const casillaDe = (id) => page.getByRole("checkbox", { name: `Elegir ${folio(id)}` });
  const contarElegidos = () => page.getByRole("checkbox", { name: /^Elegir PED-/ }).evaluateAll((cs) => cs.filter((c) => c.checked).length);
  // Margen derecho de la tarjeta (padding de 12 px): no cae en ningún control ni en texto.
  const puntoCuerpo = async (id) => {
    const caja = await aVista(fila(id));
    return { x: caja.x + caja.width - 6, y: caja.y + caja.height / 2 };
  };
  const baseEl = await contarElegidos();
  assert.equal(baseEl, 0, "sin selección al empezar este bloque");
  const cuerpoA1 = await puntoCuerpo(a1);
  await page.mouse.click(cuerpoA1.x, cuerpoA1.y);
  assert.equal(await casillaDe(a1).isChecked(), true, "clic en el cuerpo: elige");
  assert.equal(await contarElegidos(), baseEl + 1);
  await page.mouse.click(cuerpoA1.x, cuerpoA1.y);
  assert.equal(await casillaDe(a1).isChecked(), false, "otro clic en el cuerpo: deselecciona");
  assert.equal(await contarElegidos(), baseEl);
  // La casilla cuenta una sola vez: su etiqueta no la vuelve a alternar.
  await casillaDe(a1).click();
  assert.equal(await contarElegidos(), baseEl + 1, "clic en la casilla: alterna una sola vez");
  await page.mouse.click(cuerpoA1.x, cuerpoA1.y);
  assert.equal(await contarElegidos(), baseEl, "vuelve a 0");
  // «Ver detalle» abre el pedido sin cambiar la selección; al cerrar, el foco vuelve a él.
  await page.mouse.click(cuerpoA1.x, cuerpoA1.y);
  assert.equal(await contarElegidos(), baseEl + 1);
  const verDetalleA1 = fila(a1).getByRole("button", { name: new RegExp(`^Ver detalle de ${folio(a1)}, `) });
  await verDetalleA1.click();
  await page.getByRole("dialog", { name: "Pedido", exact: true }).waitFor();
  assert.equal(await contarElegidos(), baseEl + 1, "Ver detalle no cambia la selección");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "Pedido", exact: true }).waitFor({ state: "detached" });
  assert.ok(await verDetalleA1.evaluate((el) => el === document.activeElement), "al cerrar, el foco vuelve a Ver detalle");
  const cajaVer = await verDetalleA1.boundingBox();
  assert.ok(cajaVer.height >= 44 * escala - 1 && cajaVer.width >= 44 * escala - 1, `«Ver detalle»: hitbox ≥44 px (${cajaVer.width}×${cajaVer.height})`);
  await page.mouse.click(cuerpoA1.x, cuerpoA1.y);
  assert.equal(await contarElegidos(), baseEl, "vuelve a 0 tras Ver detalle");
  // Con texto seleccionado (arrastre sobre folio y nombre para copiar) el clic no alterna.
  const folioA2 = await aVista(fila(a2).locator("strong"));
  const nombreA2 = await aVista(fila(a2).locator("span.truncate"));
  await page.mouse.move(folioA2.x + 2, folioA2.y + folioA2.height / 2);
  await page.mouse.down();
  await page.mouse.move(nombreA2.x + nombreA2.width - 2, nombreA2.y + nombreA2.height / 2, { steps: 8 });
  await page.mouse.up();
  assert.notEqual(await page.evaluate(() => getSelection()?.toString() ?? ""), "", "el arrastre deja texto seleccionado");
  assert.equal(await casillaDe(a2).isChecked(), false, "con texto seleccionado, el clic no alterna");
  assert.equal(await contarElegidos(), baseEl);
  await page.evaluate(() => getSelection()?.removeAllRanges());
  // Foco con teclado: anillo visible en la casilla y en «Ver detalle» (tarjeta sin enlace de dirección).
  await casillaDe(a1).focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const anilloCasilla = await casillaDe(a1).evaluate((el) => ({
    enfoque: el.matches(":focus-visible"), anillo: getComputedStyle(el.nextElementSibling).boxShadow,
  }));
  assert.equal(anilloCasilla.enfoque, true, "casilla con foco por teclado");
  assert.notEqual(anilloCasilla.anillo, "none", "casilla: anillo de foco visible");
  await page.keyboard.press("Tab");
  const anilloDetalle = await verDetalleA1.evaluate((el) => ({
    enfoque: document.activeElement === el && el.matches(":focus-visible"), anillo: getComputedStyle(el).boxShadow,
  }));
  assert.equal(anilloDetalle.enfoque, true, "Tab lleva a Ver detalle con foco visible");
  assert.notEqual(anilloDetalle.anillo, "none", "Ver detalle: anillo de foco visible");
  // Sin teclado, el folio y el nombre no muestran anillo ni fondo (no son botón).
  assert.equal(await fila(a1).getByRole("button", { name: /^Abrir / }).count(), 0, "el folio y el nombre ya no abren un botón");

  // ── Barra: Imprimir y Más acciones siempre visibles, nativos deshabilitados con 0 y sin saltos ──
  const botonImprimir = panel.getByRole("button", { name: /^Imprimir etiquetas:/ });
  const botonMas = panel.getByRole("button", { name: "Más acciones", exact: true });
  const rectDe = (loc) => loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
  });
  const mismoRect = (a, b, texto) => {
    for (const k of ["x", "y", "w", "h"]) assert.ok(Math.abs(a[k] - b[k]) <= 0.5, `${texto}: ${k} ${a[k]} → ${b[k]}`);
  };
  const badge = panel.locator("[data-forma]");
  assert.equal(await badge.getAttribute("aria-hidden"), "true", "el badge es aria-hidden");
  assert.equal(await botonImprimir.isDisabled(), true, "Imprimir deshabilitado con 0");
  assert.equal(await botonMas.isDisabled(), true, "Más acciones deshabilitado con 0");
  assert.equal(await botonImprimir.getAttribute("aria-label"), "Imprimir etiquetas: ningún pedido seleccionado");
  assert.equal(await botonMas.getAttribute("aria-expanded"), "false");
  const rectImprimir0 = await rectDe(botonImprimir);
  const rectMas0 = await rectDe(botonMas);
  const anchoBadge0 = (await badge.boundingBox()).width;
  assert.equal(await badge.innerText(), "0");
  // Colores computados (canvas, así valen también color(srgb) y oklab): con 0 seleccionados, gris neutro
  // y sin tinte verde. «Más acciones» trae borde; el contador, fondo y texto. Oscuro: la base del
  // tema tiene un poco de tinte, así que la tolerancia es mayor.
  const pintar = (loc) => loc.evaluate((el) => {
    const lienzo = document.createElement("canvas"); lienzo.width = lienzo.height = 1;
    const x = lienzo.getContext("2d");
    const como = (valor) => { x.clearRect(0, 0, 1, 1); x.fillStyle = valor; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
    const cs = getComputedStyle(el);
    // Un borde de 0 px no se pinta: su color no cuenta.
    const borde = parseFloat(cs.borderTopWidth) > 0 ? como(cs.borderTopColor) : [0, 0, 0, 0];
    return { fondo: como(cs.backgroundColor), borde, texto: como(cs.color) };
  });
  const cromaticidad = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b);
  const grisNeutro = async (tolerancia, etiqueta) => {
    for (const [nombre, loc] of [["Imprimir", botonImprimir], ["Más acciones", botonMas], ["contador", badge]]) {
      const c = await pintar(loc);
      for (const k of ["fondo", "borde", "texto"]) {
        if (c[k][3] === 0) continue;
        assert.ok(cromaticidad(c[k]) <= tolerancia, `${etiqueta} ${nombre} ${k} gris neutro: ${JSON.stringify(c[k])}`);
      }
    }
  };
  await grisNeutro(4, "claro, 0 seleccionados");
  const temaAntes = await page.evaluate(() => document.documentElement.dataset.theme ?? null);
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.waitForTimeout(300);
  try {
    await grisNeutro(10, "oscuro, 0 seleccionados");
  } finally {
    await page.evaluate((t) => { if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }, temaAntes);
  }
  await page.getByRole("checkbox", { name: `Elegir ${folio(a1)}` }).check();
  await panel.getByText("1 pedido elegido", { exact: true }).waitFor();
  assert.equal(await botonImprimir.isDisabled(), false, "Imprimir habilitado con 1");
  assert.equal(await botonMas.isDisabled(), false, "Más acciones habilitado con 1");
  assert.equal(await botonImprimir.getAttribute("aria-label"), "Imprimir etiquetas: 1 pedido seleccionado");
  assert.equal(await badge.innerText(), "1");
  assert.equal((await badge.boundingBox()).width, anchoBadge0, "el badge reserva el mismo espacio con 0 y con 1");
  // Con 1 seleccionado vuelven el primario (Imprimir) y el contorno (Más acciones, fondo transparente).
  // El botón tiene transición de color (200 ms): se lee cuando ya terminó.
  await page.waitForTimeout(300);
  const imprimir1 = await pintar(botonImprimir);
  assert.ok(cromaticidad(imprimir1.fondo) >= 100, `con 1: Imprimir recupera el color primario ${JSON.stringify(imprimir1.fondo)}`);
  assert.equal((await pintar(botonMas)).fondo[3], 0, "con 1: Más acciones vuelve a contorno (fondo transparente)");
  // La tarjeta elegida conserva su borde primario aunque el cursor esté encima.
  const cajaE1 = await aVista(fila(a1));
  await page.mouse.move(cajaE1.x + 30, cajaE1.y + cajaE1.height - 4);
  await page.waitForTimeout(300);
  assert.equal(await fila(a1).evaluate((el) => getComputedStyle(el).borderTopColor), await botonImprimir.evaluate((el) => getComputedStyle(el).backgroundColor),
    "tarjeta elegida: el hover no cambia su borde primario");
  assert.notEqual(await fila(a1).evaluate((el) => getComputedStyle(el).boxShadow), "none", "tarjeta elegida con hover: sombra");
  await page.mouse.move(0, 0);
  mismoRect(await rectDe(botonImprimir), rectImprimir0, "Imprimir no salta al seleccionar");
  mismoRect(await rectDe(botonMas), rectMas0, "Más acciones no salta al seleccionar");
  // Deseleccionar el último con el foco en la barra: se cierra «Más acciones» y el foco va a la casilla.
  await botonMas.click();
  await panel.getByRole("button", { name: "Marcar En camino", exact: true }).waitFor();
  await botonMas.focus();
  await page.getByRole("checkbox", { name: `Elegir ${folio(a1)}` }).evaluate((el) => el.click());
  await panel.getByText("Ningún pedido elegido", { exact: true }).waitFor();
  assert.equal(await botonMas.getAttribute("aria-expanded"), "false", "al vaciar la selección se cierra Más acciones");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Seleccionar todos los envíos", "el foco vuelve a la casilla");
  mismoRect(await rectDe(botonImprimir), rectImprimir0, "Imprimir vuelve al mismo sitio con 0");
  mismoRect(await rectDe(botonMas), rectMas0, "Más acciones vuelve al mismo sitio con 0");

  // ── Marcar En camino sin tocar el estado del pedido (desde Más acciones) ──
  await page.getByRole("checkbox", { name: `Elegir ${folio(a1)}` }).check();
  await panel.getByText("1 pedido elegido", { exact: true }).waitFor();
  await botonMas.click();
  await panel.getByRole("button", { name: "Marcar En camino", exact: true }).click();
  await panel.getByRole("status").filter({ hasText: "1 pedido marcado En camino." }).waitFor();
  await fila(a1).locator('[data-campo="envio"] dd').getByText("En camino", { exact: true }).waitFor();
  assert.equal(await estadoDe(a1), "confirmado", "el estado del pedido no cambia");
  assert.equal((await api("GET", "/api/orders/shipments", undefined, 200)).orders.find((o) => o.id === a1).shipmentState, "en_camino");
  await panel.getByRole("button", { name: "Volver a Pendiente", exact: true }).click();
  await panel.getByRole("status").filter({ hasText: "1 pedido vuelto a Pendiente." }).waitFor();
  await fila(a1).locator('[data-campo="envio"] dd').getByText("Pendiente", { exact: true }).waitFor();
  await page.getByRole("checkbox", { name: `Elegir ${folio(a1)}` }).uncheck();
  await panel.getByText("Ningún pedido elegido", { exact: true }).waitFor();
  assert.equal(await botonMas.getAttribute("aria-expanded"), "false", "sin selección, Más acciones queda plegado");

  // ── Editar el día de despacho en bloque: pasa de grupo ──
  await page.getByRole("checkbox", { name: `Elegir ${folio(b1)}` }).check();
  await panel.getByText("1 pedido elegido", { exact: true }).waitFor();
  await botonMas.click();
  const dia = panel.getByLabel("Día de despacho de los pedidos elegidos");
  await dia.fill(pasado);
  await panel.getByRole("button", { name: "Aplicar día", exact: true }).click();
  await panel.getByRole("status").filter({ hasText: "Día de despacho cambiado en 1 pedido." }).waitFor();
  const ship = (await api("GET", "/api/orders/shipments", undefined, 200)).orders;
  assert.equal(ship.find((o) => o.id === b1).shipDate, pasado);
  assert.equal(await estadoDe(b1), "confirmado");
  assert.equal(ship.find((o) => o.id === a2).shipDate, null, "el día de otros pedidos no cambia");
  assert.doesNotMatch(await fila(b1).innerText(), /toma la fecha de entrega/, "con día propio ya no usa la entrega");
  const grupoPasado = panel.getByRole("region").filter({ has: page.getByRole("heading", { level: 2, name: new RegExp(`^${new Date(`${pasado}T00:00:00Z`).toLocaleDateString("es", { weekday: "long", timeZone: "UTC" })}`, "i") }) });
  assert.ok((await grupoPasado.count()) >= 1);
  await page.getByRole("checkbox", { name: `Elegir ${folio(b1)}` }).uncheck();
  await panel.getByText("Ningún pedido elegido", { exact: true }).waitFor();

  // ── En bloque: elegir dos y marcar En camino ──
  await page.getByRole("checkbox", { name: `Elegir ${folio(a1)}` }).check();
  await page.getByRole("checkbox", { name: `Elegir ${folio(a2)}` }).check();
  await panel.getByText("2 pedidos elegidos").waitFor();
  await botonMas.click();
  await panel.getByRole("button", { name: "Marcar En camino", exact: true }).click();
  await panel.getByRole("status").filter({ hasText: "2 pedidos marcados En camino." }).waitFor();
  const tras = (await api("GET", "/api/orders/shipments", undefined, 200)).orders;
  assert.deepEqual(tras.filter((o) => [a1, a2].includes(o.id)).map((o) => o.shipmentState), ["en_camino", "en_camino"]);
  assert.equal(tras.find((o) => o.id === b1).shipmentState, "pendiente");
  assert.deepEqual([await estadoDe(a1), await estadoDe(a2)], ["confirmado", "confirmado"]);
  await panel.getByRole("button", { name: "Volver a Pendiente", exact: true }).click();
  await panel.getByRole("status").filter({ hasText: "2 pedidos vuelto" }).waitFor();

  await visitarFocoMovil(ctx, [a1, b1]);

  // ── Etiqueta individual desde el detalle ──
  assert.equal((await api("GET", `/api/orders/${a1}`, undefined, 200)).order.note, notaPrivada);
  const etiquetasApi = await api("GET", `/api/orders/labels?ids=${a1}`, undefined, 200);
  assert.equal(etiquetasApi.etiquetas[0].ok, true);
  assert.deepEqual(Object.keys(etiquetasApi.etiquetas[0].etiqueta).sort(),
    ["destinatario", "direccion", "fechaEntrega", "folio", "orderId", "remitente", "telefono"]);
  assert.doesNotMatch(JSON.stringify(etiquetasApi), datosPrivados);
  const fechaEntrega = etiquetasApi.etiquetas[0].etiqueta.fechaEntrega;
  assert.ok(fechaEntrega);
  await page.goto(`${base}/orders?pedido=${encodeURIComponent(a1)}`);
  const cajon = page.getByRole("dialog", { name: "Pedido", exact: true });
  const tabs = cajon.getByRole("tablist", { name: "Detalle del pedido" });
  for (const nombre of ["Pedido", "Entrega", "Cobro"]) await tabs.getByRole("tab", { name: nombre, exact: true }).waitFor();
  await tabs.getByRole("tab", { name: "Entrega", exact: true }).click();
  const enlace = cajon.getByRole("link", { name: "Imprimir etiqueta" });
  await enlace.waitFor();
  await enlace.click();
  await page.waitForURL(/\/imprimir\/etiquetas\?ids=/);
  await page.getByRole("link", { name: "Volver a Pedidos" }).waitFor();
  const hoja = () => page.getByRole("region", { name: /^Hoja \d+ de \d+$/ });
  await hoja().first().waitFor();
  const etiqueta = page.getByRole("article", { name: `Etiqueta ${folio(a1)}` });
  const texto = await etiqueta.innerText();
  for (const parte of [`Ana Envíos ${run}`, "Av. 9 de Octubre 123", `Guayaquil ${run}`, folio(a1), `Entrega: ${fechaEntrega}`, "PARA"]) {
    assert.ok(texto.includes(parte), `la etiqueta lleva «${parte}»: ${texto}`);
  }
  assert.match(texto, /Tel\. 59398/, "lleva el teléfono del contacto");
  assert.doesNotMatch(texto, /cobr|saldo|total|\$|USD/i, "sin importes ni leyenda de cobro (PROV-03)");
  assert.doesNotMatch(texto, datosPrivados);
  await page.locator(".etiquetas-salida[data-validada=true]").waitFor();
  if (capturas) await page.screenshot({ path: join(capturas, "etiqueta-previa-1440-claro.png"), fullPage: true });

  // En impresión: sin controles del CRM, sin chat, sin menú; solo la etiqueta.
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.getByRole("heading", { name: "Etiquetas de envío" }).isVisible(), false, "la barra de controles no se imprime");
  assert.equal(await page.getByRole("button", { name: /^Imprimir/ }).isVisible(), false);
  assert.equal(await page.getByRole("link", { name: "Volver a Pedidos" }).isVisible(), false);
  assert.equal(await page.getByRole("navigation").count(), 0, "no hay menú del CRM");
  assert.ok(await etiqueta.isVisible());
  const imprimible = await page.locator("body").innerText();
  assert.doesNotMatch(imprimible, /cobr|saldo|Bandeja|Pedidos|Contactos|Escribe un mensaje/i);
  await imprimir(page, "etiqueta-termica", {
    paginas: 1, incluye: [folio(a1), `Entrega: ${fechaEntrega}`], excluye: [datosPrivados],
  });

  // ── Varias etiquetas desde Envíos: A4 de 8 y térmica ──
  await page.goto(`${base}/orders?vista=envios`);
  const panel2 = page.getByRole("tabpanel", { name: "Envíos" });
  await panel2.getByRole("list").first().waitFor();
  const total = (await api("GET", "/api/orders/shipments", undefined, 200)).orders.length;
  await panel2.getByRole("checkbox", { name: "Seleccionar todos los envíos" }).check();
  await panel2.getByText(`${total} ${total === 1 ? "pedido elegido" : "pedidos elegidos"}`).waitFor();
  await panel2.getByRole("checkbox", { name: "Seleccionar todos los envíos" }).uncheck();
  await panel2.getByText("Ningún pedido elegido").waitFor();
  // La instancia de prueba acumula pedidos de otras corridas: se eligen solo los de esta.
  const todos = 3;
  for (const id of [a1, a2, b1]) await page.getByRole("checkbox", { name: `Elegir ${folio(id)}` }).check();
  await panel2.getByText("3 pedidos elegidos").waitFor();
  await panel2.getByRole("button", { name: "Imprimir etiquetas: 3 pedidos seleccionados" }).click();
  await page.waitForURL(/\/imprimir\/etiquetas\?ids=[^&]+&volver=envios/);
  assert.equal(await page.getByRole("link", { name: "Volver a Envíos" }).getAttribute("href"), "/orders?vista=envios");
  await hoja().first().waitFor();
  // Térmica por defecto (Ajustes sin tocar): una por página.
  assert.equal(await hoja().count(), todos);
  await page.getByRole("radio", { name: "Hoja A4" }).click();
  await page.getByRole("radio", { name: "8", exact: true }).click();
  await page.getByText(new RegExp(`${todos} etiquetas en 1 hoja · quedan ${8 - todos} espacios libres`)).waitFor();
  assert.equal(await hoja().count(), 1);
  assert.equal(await page.getByRole("article").count(), todos);
  assert.equal(await page.locator(".etiqueta-vacia").count(), 8 - todos);
  const grid = await hoja().first().evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  assert.equal(grid, 2, "8 por hoja = 2 columnas");
  if (capturas) await page.screenshot({ path: join(capturas, "hoja-a4-8-1440-claro.png"), fullPage: true });
  for (const densidad of ["8", "16"]) {
    await page.getByRole("radio", { name: densidad, exact: true }).click();
    await page.locator(".etiquetas-salida[data-validada=true]").waitFor();
    await imprimir(page, `hoja-a4-${densidad}`, {
      paginas: 1, incluye: [folio(a1), folio(a2), folio(b1), `Entrega: ${fechaEntrega}`], excluye: [datosPrivados],
    });
  }
  await page.getByRole("radio", { name: "4", exact: true }).click();
  await page.getByText(/3 etiquetas en 1 hoja · quedan 1 espacio libre/).waitFor();
  await page.getByRole("radio", { name: "Térmica 10×15 cm" }).click();
  assert.equal(await hoja().count(), todos);
  await page.locator(".etiquetas-salida[data-validada=true]").waitFor();
  await imprimir(page, "lote-termica", { paginas: todos, incluye: [folio(a1), folio(a2), folio(b1)], excluye: [datosPrivados] });

  // ── Volver a Envíos conserva la selección (y la limpia); ida directa avisa ──
  await page.getByRole("link", { name: "Volver a Envíos" }).click();
  await page.waitForURL(/\/orders\?vista=envios$/);
  const panel3 = page.getByRole("tabpanel", { name: "Envíos" });
  await panel3.getByRole("list").first().waitFor();
  await panel3.getByText("3 pedidos elegidos", { exact: true }).waitFor();
  for (const id of [a1, a2, b1]) {
    assert.equal(await page.getByRole("checkbox", { name: `Elegir ${folio(id)}` }).isChecked(), true, `selección restaurada: ${folio(id)}`);
  }
  assert.equal(await page.evaluate(() => sessionStorage.getItem("ferrychat.envios.seleccion")), null, "la clave de selección se limpia al volver");
  // Sin selección guardada, el enlace avisa de que no se conservará; un origen desconocido cae a Pedidos.
  await page.goto(`${base}/imprimir/etiquetas?ids=${encodeURIComponent(a1)}&volver=envios`);
  await page.getByText("La selección de pedidos no se conservará al volver a Envíos.").waitFor();
  assert.equal(await page.getByRole("link", { name: "Volver a Envíos" }).getAttribute("href"), "/orders?vista=envios");
  await page.goto(`${base}/imprimir/etiquetas?ids=${encodeURIComponent(a1)}&volver=otro`);
  await page.getByRole("link", { name: "Volver a Pedidos" }).waitFor();
  assert.equal(await page.getByRole("link", { name: "Volver a Envíos" }).count(), 0);

  // ── Pedido sin dirección: error claro, sin etiqueta engañosa ──
  await sql`update customer_order set delivery_address = null where id = ${a2}`;
  await page.goto(`${base}/imprimir/etiquetas?ids=${encodeURIComponent(a2)}`);
  const alerta = page.getByRole("alert").filter({ hasText: "No se puede generar ninguna etiqueta" });
  await alerta.waitFor();
  assert.match(await alerta.innerText(), /Falta la dirección de entrega[\s\S]*Entrega/);
  assert.equal(await page.getByRole("article").count(), 0);
  assert.equal(await page.getByRole("button", { name: "Imprimir", exact: true }).isDisabled(), true);
  // Mezclado: se excluye solo ese y el resto sale.
  await page.goto(`${base}/imprimir/etiquetas?ids=${encodeURIComponent(`${a1},${a2}`)}`);
  await page.getByRole("alert").filter({ hasText: "no se incluyen" }).waitFor();
  assert.equal(await page.getByRole("article").count(), 1);
  // La impresión nativa tampoco debe exponer una hoja desbordada o aún sin medir.
  const remate = "REMATE DOMICILIO QA";
  const direccionLarga = ("torre norte, piso alto, departamento interior, ".repeat(15)).slice(0, 599 - remate.length) + ` ${remate}`;
  const largo = await crear(beto, { deliveryType: "domicilio", deliveryAddress: direccionLarga, deliveryDate: manana });
  await page.addInitScript(() => {
    const fuentes = document.fonts.ready;
    window.retenerMedicion = () => {
      Object.defineProperty(document.fonts, "ready", {
        configurable: true, value: fuentes.then(() => new Promise((resolver) => { window.liberarMedicion = resolver; })),
      });
    };
    window.retenerMedicion();
  });
  await page.goto(`${base}/imprimir/etiquetas?ids=${encodeURIComponent(largo)}`);
  await hoja().first().waitFor();
  const botonIndividual = page.getByRole("button", { name: /^Imprimir 1 etiqueta$/ });
  const salidaBloqueada = {
    paginas: 1, incluye: [avisoImpreso], excluye: [/PED-|torre norte|Entrega:/i],
  };
  assert.ok(await botonIndividual.isDisabled(), "ni una etiqueta válida puede salir sin medir");
  await imprimir(page, "termica-medicion-pendiente", salidaBloqueada);
  await page.evaluate(() => window.liberarMedicion());
  await page.locator(".etiquetas-salida[data-validada=true]").waitFor();

  await page.evaluate(() => window.retenerMedicion());
  await page.getByRole("radio", { name: "Hoja A4" }).click();
  assert.ok(await botonIndividual.isDisabled(), "el formato nuevo no reutiliza la medición anterior");
  await imprimir(page, "hoja-a4-medicion-pendiente", salidaBloqueada);
  await page.evaluate(() => window.liberarMedicion());
  const noCabe = page.getByRole("alert").filter({ hasText: "no caben a este tamaño" });
  for (const densidad of ["8", "16"]) {
    await page.getByRole("radio", { name: densidad, exact: true }).click();
    await noCabe.waitFor();
    assert.match(await noCabe.innerText(), new RegExp(folio(largo)));
    assert.ok(await botonIndividual.isDisabled());
    await imprimir(page, `larga-a4-${densidad}-nativa`, salidaBloqueada);
  }
  await page.getByRole("radio", { name: "Térmica 10×15 cm" }).click();
  await page.locator(".etiquetas-salida[data-validada=true]").waitFor();
  assert.equal(await botonIndividual.isDisabled(), false);
  assert.equal(await noCabe.count(), 0);
  await imprimir(page, "larga-termica", { paginas: 1, incluye: [remate, folio(largo), `Entrega: ${fechaEntrega}`] });
  // Un pedido de retiro tampoco genera etiqueta.
  await page.goto(`${base}/imprimir/etiquetas?ids=${encodeURIComponent(retiro)}`);
  await page.getByRole("alert").filter({ hasText: "Solo se imprimen etiquetas de pedidos a domicilio" }).waitFor();

  // ── El detalle de retiro/borrador no ofrece etiqueta ──
  for (const id of [retiro, borrador]) {
    await page.goto(`${base}/orders?pedido=${encodeURIComponent(id)}`);
    const c = page.getByRole("dialog", { name: "Pedido", exact: true });
    await c.getByRole("tablist", { name: "Detalle del pedido" }).getByRole("tab", { name: "Entrega", exact: true }).click();
    await c.getByRole("tab", { name: "Cobro", exact: true }).waitFor();
    assert.equal(await c.getByRole("link", { name: "Imprimir etiqueta" }).count(), 0, "sin etiqueta para retiro o borrador");
  }

  // ── Ajustes › Empresa e Impresión ──
  await page.goto(`${base}/settings/company`);
  await page.getByRole("heading", { name: "Empresa", exact: true }).waitFor();
  const navAjustes = page.getByRole("navigation", { name: "Ajustes" });
  for (const nombre of ["Pagos", "Empresa", "Impresión"]) await navAjustes.getByRole("link", { name: nombre, exact: true }).waitFor();
  assert.equal(await page.getByText(/RUC|cédula/i).count(), 0, "Empresa no pide RUC ni cédula");
  await page.getByLabel("Nombre comercial").fill(`Ferretería QA ${run}`);
  await page.getByLabel("Dirección").fill("Calle del remitente 55");
  await page.getByLabel("Teléfono del remitente").fill("042001122");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await page.getByRole("status").filter({ hasText: "Datos de la empresa guardados." }).waitFor();
  assert.equal((await api("GET", "/api/settings/company", undefined, 200)).company.tradeName, `Ferretería QA ${run}`);
  if (capturas) await page.screenshot({ path: join(capturas, "ajustes-empresa-1440-claro.png") });
  await page.goto(`${base}/settings/printing`);
  await page.getByRole("heading", { name: "Impresión", exact: true }).waitFor();
  assert.equal(await page.getByRole("radio", { name: "Térmica 10×15 cm" }).getAttribute("aria-checked"), "true");
  await page.getByRole("radio", { name: "Hoja A4" }).click();
  await page.getByRole("radio", { name: "12", exact: true }).click();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await page.getByRole("status").filter({ hasText: "Ajustes de impresión guardados." }).waitFor();
  assert.deepEqual((await api("GET", "/api/settings/printing", undefined, 200)).printing, { labelFormat: "hoja", labelSize: "a4", labelsPerSheet: 12 });
  if (capturas) await page.screenshot({ path: join(capturas, "ajustes-impresion-1440-claro.png") });
  // Con esos ajustes la vista de etiquetas abre en A4 de 12 y con el remitente de Empresa.
  await page.goto(`${base}/imprimir/etiquetas?ids=${encodeURIComponent(a1)}`);
  await page.getByRole("radio", { name: "Hoja A4" }).waitFor();
  assert.equal(await page.getByRole("radio", { name: "Hoja A4" }).getAttribute("aria-checked"), "true");
  assert.equal(await page.getByRole("radio", { name: "12", exact: true }).getAttribute("aria-checked"), "true");
  assert.match(await page.getByRole("article", { name: `Etiqueta ${folio(a1)}` }).innerText(), new RegExp(`Ferretería QA ${run}[\\s\\S]*Calle del remitente 55[\\s\\S]*042001122`));
  // Restablece el formato para no dejar la instancia en A4 (los demás guiones esperan el valor por defecto).
  await api("PUT", "/api/settings/printing", { labelFormat: "etiqueta", labelSize: "10x15", labelsPerSheet: 8 }, 200);

  // ── Regresión: la lista de Pedidos conserva todo ──
  await page.goto(`${base}/orders`);
  await cerrarAvisoEsperando(page);
  const tabPedidos = page.getByRole("tabpanel", { name: "Pedidos" });
  await tabPedidos.getByRole("searchbox").or(tabPedidos.getByPlaceholder("Buscar por ID o cliente")).first().waitFor();
  const buscar = tabPedidos.getByPlaceholder("Buscar por ID o cliente");
  await buscar.fill(`Ana Envíos ${run}`);
  await tabPedidos.getByText(folio(a1)).first().waitFor();
  assert.equal(await tabPedidos.getByText(folio(b1)).count(), 0, "el buscador filtra por cliente");
  assert.ok((await tabPedidos.getByText(folio(a2)).count()) >= 1, "varios pedidos por cliente");
  await buscar.fill("");
  await tabPedidos.getByText(folio(retiro)).first().waitFor();
  await tabPedidos.getByRole("combobox", { name: "Filtrar por estado" }).selectOption("borrador").catch(async () => {
    await tabPedidos.getByLabel("Filtrar por estado").selectOption("borrador");
  });
  await tabPedidos.getByText(folio(borrador)).first().waitFor();
  assert.equal(await tabPedidos.getByText(folio(a1)).count(), 0, "el filtro por estado funciona");
  await tabPedidos.getByLabel("Filtrar por estado").selectOption({ index: 0 });
  await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/orders?conSaldo=true")),
    tabPedidos.getByRole("checkbox", { name: "Con saldo" }).check(),
  ]);
  await tabPedidos.getByText(folio(a1)).first().waitFor();
  assert.equal(await tabPedidos.getByText(folio(borrador)).count(), 0, "«Con saldo» excluye borradores");
  await tabPedidos.getByRole("checkbox", { name: "Con saldo" }).uncheck();
  const vistas = tabPedidos.getByRole("group", { name: "Vista del listado" });
  assert.ok((await vistas.getByRole("button").count()) >= 2, "la vista del listado es conmutable");
  await vistas.getByRole("button").nth(1).click();
  await tabPedidos.getByText(folio(a1)).first().waitFor();
  await page.getByRole("button", { name: "Nuevo pedido" }).first().waitFor();
  await tabPedidos.getByText(folio(a1)).first().click();
  const detalle = page.getByRole("dialog", { name: "Pedido", exact: true });
  for (const nombre of ["Pedido", "Entrega", "Cobro"]) await detalle.getByRole("tab", { name: nombre, exact: true }).waitFor();
  await detalle.getByRole("tab", { name: "Cobro", exact: true }).click();
  await detalle.getByRole("button", { name: "Registrar abono" }).waitFor();
  await detalle.getByRole("tab", { name: "Pedido", exact: true }).click();
  await detalle.getByRole("region", { name: "Artículos", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Nuevo pedido" }).first().click();
  await page.getByRole("dialog", { name: "Nuevo pedido" }).waitFor();

  // ── Un pedido entregado deja Envíos ──
  await api("PATCH", `/api/orders/${a2}/status`, { status: "preparando" }, 200);
  assert.ok((await api("GET", "/api/orders/shipments", undefined, 200)).orders.some((o) => o.id === a2), "Preparando sigue en Envíos");
  await api("PATCH", `/api/orders/${a2}/status`, { status: "entregado" }, 200);
  assert.ok(!(await api("GET", "/api/orders/shipments", undefined, 200)).orders.some((o) => o.id === a2), "Entregado sale de Envíos");
  await api("PATCH", "/api/orders/shipments", { orderIds: [a2], shipmentState: "en_camino" }, 409);

  console.log("✓ envios");
} finally {
  await sql.end({ timeout: 2 }).catch(() => {});
  await browser.close();
}
