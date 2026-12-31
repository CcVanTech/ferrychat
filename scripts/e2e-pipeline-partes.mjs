/**
 * E2E 120 — Pipeline por partes.
 *
 * Carga por columnas (20 en 20), cuatro órdenes y orden recordado, búsqueda,
 * filtros, URL, arrastre con ratón y con el dedo sin
 * bloquear el desplazamiento, Perdido (cancelar y confirmar), fallo del
 * servidor al mover, trato nuevo en vivo, cajón de 400/480/760, altos iguales,
 * comprobación automática de recortes (ayudante común `aux-recortes.mjs`) y
 * `conversation.deleted` (solo hilo y contacto entero).
 *
 * Uso: pnpm e2e pipeline-partes --aislado
 */
import assert from "node:assert/strict";
import postgres from "postgres";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";
import { verificarRecortes } from "./aux-recortes.mjs";
import { fijarMenuEscritorio, esperarPanelDerecho, esperarPanelCerrado, verificarPanelDerecho } from "./aux-panel-derecho.mjs";

const BASE = (process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const EMAIL = process.env.E2E_EMAIL ?? "e2e@ferrychat.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "password-e2e-123";
const SALIDA = process.env.CAPTURAS_DIR ?? "docs/evidencia/pipeline-partes";
const RUN = Date.now().toString(36).toUpperCase().slice(-5);
const PN = `PN-PP-${RUN}`;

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

async function hasta(cond, ms = 15000) {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(cond).catch(() => null);
    if (v) return v;
    if (Date.now() > fin) return null;
    await sleep(150);
  }
}

async function api(ctx, ruta, metodo = "GET", data) {
  const r = await ctx.request.fetch(`${BASE}${ruta}`, {
    method: metodo,
    ...(data !== undefined ? { data } : {}),
    headers: { origin: BASE },
  });
  const cuerpo = await r.json().catch(() => null);
  return { status: r.status(), ok: r.ok(), json: cuerpo };
}

async function captura(page, archivo) {
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" }).catch(() => {});
  await page.screenshot({ path: path.join(SALIDA, archivo) });
}

async function fijarTema(ctx, tema) {
  await ctx.addCookies([{ name: "ferrychat-theme", value: tema, url: BASE }]);
}

const TABLERO = (url) => url.includes("/api/pipeline/board") && url.includes("partes=1");

async function main() {
  browser = await lanzarNavegador();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const entrada = await ctx.request.post(`${BASE}/api/auth/sign-in/email`, {
    data: { email: EMAIL, password: PASSWORD }, headers: { origin: BASE },
  });
  if (!entrada.ok()) {
    const alta = await ctx.request.post(`${BASE}/api/auth/sign-up/email`, {
      data: { email: EMAIL, password: PASSWORD, name: "Dueño Pipeline" }, headers: { origin: BASE },
    });
    assert.ok(alta.ok(), `entrar: ${entrada.status()} / ${alta.status()}`);
  }
  ok("sesión iniciada", entrada.ok() || true);

  // WhatsApp simulado para crear conversaciones y eventos en vivo.
  const wa = await api(ctx, "/api/settings/whatsapp", "PUT", {
    wabaId: `WABA-PP-${RUN}`, phoneNumberId: PN, token: "tok-pp",
  });
  ok("número de WhatsApp simulado conectado", wa.ok, JSON.stringify(wa.json));

  const stages = (await api(ctx, "/api/pipeline/stages")).json.stages;
  const abiertas = stages.filter((s) => s.kind === "open").sort((a, b) => a.position - b.position);
  const perdida = stages.find((s) => s.kind === "lost");
  ok("hay etapas abiertas y una perdida", abiertas.length >= 2 && Boolean(perdida));

  // Datos realistas: 26 tratos en la primera columna (más de una página),
  // unos cuantos en las demás y distintos largos de nombre.
  const NOMBRES = [
    `José Pérez ${RUN}`,
    `María Fernanda de la Cruz ${RUN}`,
    `Constructora Los Pinos S.A. de C.V. ${RUN}`,
    `Ferretería Hermanos Quiroz ${RUN}`,
    `Distribuidora Ferretera del Bajío S.A. de C.V. ${RUN}`,
    `Ana Torres ${RUN}`,
    `Ing. Héctor Salas (Proyectos Delta) ${RUN}`,
    `Refacciones y Tornillos Especializados del Norte ${RUN}`,
    `Sofía Ramírez ${RUN}`,
    `Grupo Comercial Ferretero Santa Lucía ${RUN}`,
  ];
  const contactos = [];
  let tel = 0;
  for (let i = 0; i < 27; i++) {
    const nombre = i < NOMBRES.length ? NOMBRES[i] : `Cliente de prueba ${String(i).padStart(2, "0")} ${RUN}`;
    const telefono = `52155${String(1000000 + (Number.parseInt(RUN, 36) % 8000) + tel++).slice(-7)}`;
    const alta = await api(ctx, "/api/contacts", "POST", {
      name: nombre,
      phone: telefono,
      stageId: abiertas[0].id,
    });
    assert.equal(alta.status, 201, `contacto ${i}: ${JSON.stringify(alta.json)}`);
    contactos.push({ id: alta.json.contact.id, leadId: alta.json.lead.id, nombre, telefono });
  }
  ok("27 tratos creados (26 quedan en la primera etapa y uno se pierde)", contactos.length === 27);

  // Prioridades, montos y actividad variada para los cuatro órdenes.
  await api(ctx, `/api/pipeline/leads/${contactos[0].leadId}`, "PATCH", { priority: "alta" });
  await api(ctx, `/api/pipeline/leads/${contactos[0].leadId}`, "PATCH", { amountCents: 1_234_500 });
  await api(ctx, `/api/pipeline/leads/${contactos[1].leadId}`, "PATCH", { priority: "baja" });
  await api(ctx, `/api/pipeline/leads/${contactos[1].leadId}`, "PATCH", { amountCents: 99_999_900 });
  await api(ctx, `/api/pipeline/leads/${contactos[2].leadId}`, "PATCH", { priority: "media" });
  await api(ctx, `/api/pipeline/leads/${contactos[4].leadId}`, "PATCH", { priority: "alta" });
  await api(ctx, `/api/pipeline/leads/${contactos[4].leadId}`, "PATCH", { amountCents: 250_000 });
  await api(ctx, `/api/pipeline/leads/${contactos[5].leadId}`, "PATCH", { priority: "alta" });

  for (let i = 0; i < 3; i++) {
    const telefono = `52156${String(2000000 + tel++).slice(-7)}`;
    const alta = await api(ctx, "/api/contacts", "POST", {
      name: `Segunda etapa ${i} ${RUN}`, phone: telefono, stageId: abiertas[1].id,
    });
    assert.equal(alta.status, 201, JSON.stringify(alta.json));
    if (i === 0) {
      await api(ctx, `/api/pipeline/leads/${alta.json.lead.id}`, "PATCH", { priority: "media" });
      await api(ctx, `/api/pipeline/leads/${alta.json.lead.id}`, "PATCH", { amountCents: 45_000 });
    }
  }
  const enPerdido = await api(ctx, `/api/pipeline/leads/${contactos[25].leadId}`, "PATCH", {
    stageId: perdida.id, position: 0, lossReason: "precio",
  });
  ok("un trato ya vive en Perdido", enPerdido.ok, JSON.stringify(enPerdido.json));

  // Conversación en un trato existente (para el enlace de la tarjeta y probar
  // `conversation.deleted` con `contactDeleted: false`).
  await api(ctx, "/api/dev/wa-mock/inbound", "POST", {
    phoneNumberId: PN, from: contactos[3].telefono, name: contactos[3].nombre, text: "Hola, me interesa",
  });
  await hasta(async () => {
    const b = (await api(ctx, "/api/pipeline/board")).json;
    return Boolean(b?.leads?.find((l) => l.id === contactos[3].leadId)?.conversationId);
  }, 20000);
  const boardParaConv = (await api(ctx, "/api/pipeline/board")).json;
  const conv3 = boardParaConv.leads.find((l) => l.id === contactos[3].leadId)?.conversationId;
  ok("el trato con conversación trae su conversationId", Boolean(conv3));

  const sqlBase = postgres(process.env.DATABASE_URL, {
    max: 1, onnotice: () => {}, connection: { TimeZone: "UTC" },
  });

  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 240)));

  console.log("\n== Carga por columnas y forma nueva ==");
  const [inicial] = await Promise.all([
    page.waitForResponse((r) => TABLERO(r.url()) && r.ok(), { timeout: 60000 }),
    page.goto(`${BASE}/pipeline`, { waitUntil: "domcontentloaded" }),
  ]);
  ok("la primera carga pide el tablero por partes", inicial.url().includes("partes=1"));
  await page.locator("main [data-columna]").first().waitFor();
  ok("hay 5 columnas (etapas del negocio)", (await page.locator("main [data-columna]").count()) === 5);
  const col1 = page.locator(`main [data-columna="${abiertas[0].id}"]`);
  ok("la columna 1 carga 20 tratos", (await col1.locator("[data-trato-id]").count()) === 20);
  ok("la columna 1 ofrece cargar más", await col1.getByRole("button", { name: "Cargar más" }).isVisible());
  await Promise.all([
    page.waitForResponse((r) => TABLERO(r.url()) && r.url().includes("etapa=") && r.ok()),
    col1.getByRole("button", { name: "Cargar más" }).click(),
  ]);
  ok("cargar más suma los 6 restantes", await hasta(async () => (await col1.locator("[data-trato-id]").count()) === 26));
  ok("el fin de la columna es claro", await col1.getByText("Fin de la columna").isVisible());
  ok("contador global «N de M»", /26 de 30|30 de 30/.test(await page.locator("main [role=status]").first().innerText()));

  // La rueda horizontal pasa al tablero aun sobre las tarjetas, y la vertical
  // sobre la cabecera de la columna mueve su lista.
  await page.setViewportSize({ width: 1024, height: 768 });
  const tablero = col1.locator("xpath=../..");
  await col1.locator("[data-trato-id]").first().hover();
  await page.mouse.wheel(400, 0);
  ok("la rueda horizontal sobre una tarjeta mueve el tablero", await hasta(async () => (await tablero.evaluate((el) => el.scrollLeft)) > 0));
  await tablero.evaluate((el) => { el.scrollLeft = 0; });
  const cuerpoRueda = col1.locator("[data-cuerpo-columna]");
  await cuerpoRueda.evaluate((el) => { el.scrollTop = 0; });
  await col1.locator("[data-contador-etapa]").hover();
  await page.mouse.wheel(0, 300);
  ok("la rueda sobre la cabecera desplaza la columna", await hasta(async () => (await cuerpoRueda.evaluate((el) => el.scrollTop)) > 0));
  await cuerpoRueda.evaluate((el) => { el.scrollTop = 0; });
  await page.setViewportSize({ width: 1440, height: 900 });

  // Altura fija de todas las tarjetas visibles.
  const alturas = await page.evaluate(() =>
    [...document.querySelectorAll("main [data-trato-id] > div")].map((el) => Math.round(el.getBoundingClientRect().height * 10) / 10)
  );
  ok("todas las tarjetas miden lo mismo", alturas.length > 0 && Math.max(...alturas) - Math.min(...alturas) < 0.6, JSON.stringify(alturas.slice(0, 4)));
  await verificarRecortes(page, "1440 tablero", ok, {
    contenedor: "[data-trato-id]", tarjeta: "[data-trato-id] > div", filas: null, ignorarScrollX: true,
  });

  console.log("\n== Menú Ordenar, cuatro órdenes y recordar ==");
  const btnOrden = page.getByRole("button", { name: /^Ordenar:/ });
  ok("el botón muestra el orden por defecto", (await btnOrden.getAttribute("aria-label")) === "Ordenar: Más importantes");
  await btnOrden.click();
  const menu = page.getByRole("menu", { name: "Ordenar tratos" });
  await menu.waitFor();
  const items = await menu.getByRole("menuitemradio").allInnerTexts();
  ok("el menú explica los cuatro órdenes",
    ["Más importantes", "Más recientes", "Más antiguos", "Mayor monto"].every((t) => items.some((x) => x.includes(t))) &&
    items.some((x) => x.includes("Alta, media y baja")) &&
    items.some((x) => x.includes("importe más alto"))
  );
  await captura(page, "menu-orden-1440.png");
  await menu.getByRole("menuitemradio", { name: /Más recientes/ }).click();
  ok("elegir «Más recientes» actualiza el botón", await hasta(async () => (await btnOrden.getAttribute("aria-label")) === "Ordenar: Más recientes"));
  ok("la URL conserva los filtros (orden no va en URL)", !new URL(page.url()).searchParams.has("orden"));
  await page.getByRole("button", { name: /^Ordenar:/ }).click();
  await Promise.all([
    page.waitForResponse((r) => TABLERO(r.url()) && r.url().includes("orden=monto") && r.ok()),
    page.getByRole("menuitemradio", { name: /Mayor monto/ }).click(),
  ]);
  ok("elegir «Mayor monto» pide orden=monto", await hasta(async () => (await btnOrden.getAttribute("aria-label")) === "Ordenar: Mayor monto"));
  const primeroMonto = await col1.locator("[data-trato-id]").first().getAttribute("data-trato-id");
  ok("el mayor monto abre la columna", primeroMonto === contactos[1].leadId, primeroMonto);
  // Primero de «Más importantes» debe ser prioridad alta.
  await btnOrden.click();
  await Promise.all([
    page.waitForResponse((r) => TABLERO(r.url()) && r.url().includes("orden=importantes") && r.ok()),
    page.getByRole("menuitemradio", { name: /Más importantes/ }).click(),
  ]);
  await hasta(async () => (await btnOrden.getAttribute("aria-label")) === "Ordenar: Más importantes");
  await sleep(150);
  const primeroImp = await col1.locator("[data-trato-id]").first().getAttribute("data-trato-id");
  ok("«Más importantes» pone Alta primero", [contactos[0].leadId, contactos[4].leadId, contactos[5].leadId].includes(primeroImp ?? ""), primeroImp);
  // «Más antiguos» y recordar tras recargar.
  await btnOrden.click();
  await Promise.all([
    page.waitForResponse((r) => TABLERO(r.url()) && r.url().includes("orden=antiguos") && r.ok()),
    page.getByRole("menuitemradio", { name: /Más antiguos/ }).click(),
  ]);
  await hasta(async () => (await btnOrden.getAttribute("aria-label")) === "Ordenar: Más antiguos");
  await sleep(150);
  const primeroAnti = await col1.locator("[data-trato-id]").first().getAttribute("data-trato-id");
  ok("«Más antiguos» abre con el primero creado", primeroAnti === contactos[0].leadId, primeroAnti);
  await Promise.all([
    page.waitForResponse((r) => TABLERO(r.url()) && r.ok()),
    page.reload({ waitUntil: "domcontentloaded" }),
  ]);
  await col1.locator("[data-trato-id]").first().waitFor();
  ok("recargar recuerda el orden elegido", (await page.getByRole("button", { name: /^Ordenar:/ }).getAttribute("aria-label")) === "Ordenar: Más antiguos");
  // Regresar a «Más importantes» para el resto.
  await page.getByRole("button", { name: /^Ordenar:/ }).click();
  await Promise.all([
    page.waitForResponse((r) => TABLERO(r.url()) && r.url().includes("orden=importantes") && r.ok()),
    page.getByRole("menuitemradio", { name: /Más importantes/ }).click(),
  ]);
  await hasta(async () => (await page.getByRole("button", { name: /^Ordenar:/ }).getAttribute("aria-label")) === "Ordenar: Más importantes");

  console.log("\n== Búsqueda, filtros y URL ==");
  const buscar = page.getByRole("searchbox", { name: "Buscar trato" });
  const [respQ] = await Promise.all([
    page.waitForResponse((r) => TABLERO(r.url()) && r.url().includes("q=") && r.ok()),
    buscar.fill("jose"),
  ]);
  ok("buscar sin acentos lleva q a la URL y a la API", respQ.url().includes("q=jose") && new URL(page.url()).searchParams.get("q") === "jose");
  ok("la búsqueda deja solo el trato de José", await hasta(async () =>
    (await page.locator("main [data-trato-id]").count()) === 1 &&
    (await page.locator('main [data-trato-id]').first().innerText()).includes("José Pérez")
  ));
  await Promise.all([
    page.waitForResponse((r) => TABLERO(r.url()) && r.ok()),
    page.reload({ waitUntil: "domcontentloaded" }),
  ]);
  await page.locator("main [data-trato-id]").first().waitFor();
  ok("recargar conserva la búsqueda", (await buscar.inputValue()) === "jose");
  await buscar.fill("");
  await hasta(async () => (await page.locator("main [data-trato-id]").count()) > 1);

  // Filtros en el popover compartido.
  await page.getByRole("button", { name: /^Filtros/ }).click();
  const panel = page.getByRole("dialog", { name: "Filtros" });
  await panel.waitFor();
  await panel.getByRole("button", { name: "Alta", exact: true }).click();
  ok("filtrar por prioridad alta actualiza la URL", await hasta(async () => new URL(page.url()).searchParams.get("prioridades") === "alta"));
  await page.keyboard.press("Escape");
  ok("se ve el chip removible de prioridad", await page.getByText("Prioridad: Alta", { exact: true }).isVisible());
  ok("la columna muestra «N de M» con filtro en su etiqueta", await hasta(async () => /de 26/.test((await col1.locator("[data-contador-etapa]").getAttribute("title")) ?? "")));
  ok("solo quedan tratos de prioridad alta", await hasta(async () => {
    const n = await page.locator("main [data-trato-id]").count();
    return n > 0 && n <= 4;
  }));
  await page.getByRole("button", { name: /Quitar filtro Prioridad: Alta/ }).click();
  ok("quitar el chip limpia el filtro y la URL", await hasta(async () => !new URL(page.url()).searchParams.has("prioridades")));

  // Filtro «Sin origen» (los contactos de la prueba no tienen origen).
  await page.getByRole("button", { name: /^Filtros/ }).click();
  const panel2 = page.getByRole("dialog", { name: "Filtros" });
  await panel2.getByRole("button", { name: "Sin origen", exact: true }).click();
  ok("«Sin origen» queda en la URL", await hasta(async () => new URL(page.url()).searchParams.get("sinOrigen") === "1"));
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Limpiar" }).click();
  ok("Limpiar deja la URL sin filtros", await hasta(async () => !new URL(page.url()).searchParams.has("sinOrigen")));

  // URL directa con búsqueda y filtro.
  await Promise.all([
    page.waitForResponse((r) => TABLERO(r.url()) && r.ok()),
    page.goto(`${BASE}/pipeline?q=constructora&prioridades=media`, { waitUntil: "domcontentloaded" }),
  ]);
  await page.locator("main [data-trato-id]").first().waitFor();
  ok("abrir con URL trae búsqueda y filtro", (await buscar.inputValue()) === "constructora" && await page.getByText("Prioridad: Media", { exact: true }).isVisible());

  console.log("\n== Arrastre con ratón, «Movido ahora» y fallo del servidor ==");
  await Promise.all([
    page.waitForResponse((r) => TABLERO(r.url()) && r.ok(), { timeout: 60000 }),
    page.goto(`${BASE}/pipeline`, { waitUntil: "domcontentloaded" }),
  ]);
  await page.locator("main [data-columna]").first().waitFor();
  const col2 = page.locator(`main [data-columna="${abiertas[1].id}"]`);
  // Tras recargar solo vienen 20 de 26: traemos el resto para que los tratos
  // elegidos por id existan en el DOM sin depender del desempate por id.
  if (await col1.getByRole("button", { name: "Cargar más" }).isVisible()) {
    await Promise.all([
      page.waitForResponse((r) => TABLERO(r.url()) && r.url().includes("etapa=") && r.ok()),
      col1.getByRole("button", { name: "Cargar más" }).click(),
    ]);
  }
  await hasta(async () => (await col1.locator("[data-trato-id]").count()) === 26);
  async function arrastrarConRaton(leadId, destino) {
    const card = page.locator(`main [data-trato-id="${leadId}"]`);
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(120);
    await page.waitForFunction(() => !document.querySelector("main [aria-busy]"), null, { timeout: 10000 }).catch(() => {});
    await sleep(180);
    const cb = await card.boundingBox();
    const db = await destino.boundingBox();
    const x1 = cb.x + cb.width / 2, y1 = cb.y + cb.height / 2;
    const x2 = db.x + db.width / 2, y2 = db.y + 80;
    await page.mouse.move(x1, y1);
    await page.mouse.down();
    await page.mouse.move(x1 + 10, y1 + 3, { steps: 4 });
    await page.waitForTimeout(60);
    await page.mouse.move(x2, y2, { steps: 18 });
    await page.waitForTimeout(120);
    await page.mouse.up();
  }
  // Sin actividad, «Más importantes» desempata por id (aleatorio): cuáles 20 de
  // los 26 se cargan cambia en cada corrida. Se arrastra una que esté cargada.
  await col1.locator("[data-trato-id]").nth(19).waitFor();
  const conPrioridad = new Set([0, 1, 2, 3, 4, 5].map((i) => contactos[i].leadId));
  const cargadas = (await col1.locator("[data-trato-id]").evaluateAll((els) => els.map((e) => e.getAttribute("data-trato-id"))))
    .filter((id) => !conPrioridad.has(id));
  const [moverId, falloId] = cargadas;
  async function arrastrarHastaRespuesta(leadId, destino, predicado) {
    for (let intento = 0; intento < 3; intento++) {
      const espera = page.waitForResponse(predicado, { timeout: 4000 }).catch(() => null);
      await arrastrarConRaton(leadId, destino);
      const respuesta = await espera;
      if (respuesta) return respuesta;
      await sleep(400);
    }
    return null;
  }
  const respMover = await arrastrarHastaRespuesta(
    moverId, col2,
    (r) => r.url().includes(`/api/pipeline/leads/${moverId}`) && r.request().method() === "PATCH" && r.ok()
  );
  ok("el arrastre con ratón manda el PATCH", Boolean(respMover));
  ok("el trato movido queda arriba de la columna destino", await hasta(async () =>
    (await col2.locator("[data-trato-id]").first().getAttribute("data-trato-id")) === moverId
  ));
  ok("la tarjeta muestra «Movido ahora»", await col2.locator(`[data-trato-id="${moverId}"]`).getByText("Movido ahora").isVisible());
  ok("el contador de la columna destino sube a 4", await hasta(async () => (await col2.locator("[data-contador-etapa]").innerText()) === "4"));
  await captura(page, "movido-ahora-1440.png");
  const boardMov = (await api(ctx, "/api/pipeline/board")).json;
  const movidoApi = boardMov.leads.find((l) => l.id === moverId);
  ok("el servidor guardó la etapa y la posición real (total de la etapa)", movidoApi?.stageId === abiertas[1].id && movidoApi?.position === 3, JSON.stringify(movidoApi));

  // Fallo del servidor al mover: vuelve a su sitio y avisa.
  await page.route(`**/api/pipeline/leads/${falloId}`, (route) =>
    route.request().method() === "PATCH" ? route.fulfill({ status: 500, body: "{}" }) : route.continue()
  );
  await page.waitForTimeout(1500);
  const antesFallo = await col1.locator("[data-trato-id]").count();
  const antesCol2 = await col2.locator("[data-trato-id]").count();
  let reqFallo = null;
  for (let intento = 0; intento < 3 && !reqFallo; intento++) {
    const espera = page.waitForRequest((r) => r.url().includes(`/api/pipeline/leads/${falloId}`) && r.method() === "PATCH", { timeout: 4000 }).catch(() => null);
    await arrastrarConRaton(falloId, col2);
    reqFallo = await espera;
    if (!reqFallo) await sleep(400);
  }
  ok("el arrastre al servidor fallido dispara el PATCH", Boolean(reqFallo));
  ok("si el servidor falla, el trato vuelve a su columna", await hasta(async () =>
    (await col1.locator(`[data-trato-id="${falloId}"]`).count()) === 1 &&
    (await col2.locator(`[data-trato-id="${falloId}"]`).count()) === 0
  ));
  ok("y NO conserva «Movido ahora»", (await col1.locator(`[data-trato-id="${falloId}"]`).getByText("Movido ahora").count()) === 0);
  ok("y avisa al usuario", await hasta(async () => (await page.locator('main [role="status"]').allInnerTexts()).some((t) => t.includes("No se pudo mover"))));
  ok("el reparto de tarjetas quedó igual",
    (await col1.locator("[data-trato-id]").count()) === antesFallo &&
    (await col2.locator("[data-trato-id]").count()) === antesCol2,
    `col1 ${antesFallo}→${await col1.locator("[data-trato-id]").count()}, col2 ${antesCol2}→${await col2.locator("[data-trato-id]").count()}`);
  await page.unroute(`**/api/pipeline/leads/${falloId}`);

  console.log("\n== Arrastre con el dedo y desplazamiento táctil ==");
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  async function tocar(type, points) {
    await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  }
  // Un deslizamiento rápido sobre el cuerpo de la columna debe desplazarla (no lo bloquea el arrastre).
  const cuerpo1 = col1.locator("[data-cuerpo-columna]");
  const scrolled = await page.evaluate(() => {
    const c = document.querySelector("main [data-columna] [data-cuerpo-columna]");
    if (!c) return 0;
    c.scrollTop = 0;
    return c.scrollHeight > c.clientHeight ? 1 : 0;
  });
  if (scrolled) {
    const cb = await cuerpo1.boundingBox();
    const x = cb.x + cb.width / 2;
    await tocar("touchStart", [{ x, y: cb.y + cb.height - 40 }]);
    for (let i = 1; i <= 5; i++) await tocar("touchMove", [{ x, y: cb.y + cb.height - 40 - i * 24 }]);
    await tocar("touchEnd", []);
    await sleep(200);
    const top = await cuerpo1.evaluate((el) => el.scrollTop);
    ok("el deslizamiento con el dedo hace scroll de la columna", top > 0, String(top));
    await cuerpo1.evaluate((el) => { el.scrollTop = 0; });
  } else {
    ok("el deslizamiento táctil no bloquea (columna sin scroll: se prueba igual el arrastre)", true);
  }
  async function arrastrarConDedo(leadId, destino) {
    const card = page.locator(`main [data-trato-id="${leadId}"]`);
    await card.scrollIntoViewIfNeeded();
    await destino.scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForFunction(() => !document.querySelector("main [aria-busy]"), null, { timeout: 10000 }).catch(() => {});
    await sleep(150);
    const cb = await card.boundingBox();
    const db = await destino.boundingBox();
    const x1 = cb.x + cb.width / 2, y1 = cb.y + cb.height / 2;
    const x2 = db.x + db.width / 2, y2 = Math.max(db.y + 160, cb.y + 30);
    await tocar("touchStart", [{ x: x1, y: y1 }]);
    await sleep(340); // supera el retardo del TouchSensor (220 ms) sin mover: no es scroll.
    for (let i = 1; i <= 10; i++) {
      await tocar("touchMove", [{ x: x1 + ((x2 - x1) * i) / 10, y: y1 + ((y2 - y1) * i) / 10 }]);
      await sleep(25);
    }
    await tocar("touchEnd", []);
  }
  const dedoId = await col1.locator("[data-trato-id]").nth(1).getAttribute("data-trato-id");
  const patchDedo = page.waitForResponse(
    (r) => r.url().includes(`/api/pipeline/leads/${dedoId}`) && r.request().method() === "PATCH" && r.ok(),
    { timeout: 10000 }
  ).catch(() => null);
  await arrastrarConDedo(dedoId, col2);
  const respDedo = await patchDedo;
  ok("arrastrar con el dedo mueve el trato", Boolean(respDedo));
  ok("y lo deja arriba con «Movido ahora»", await hasta(async () =>
    (await col2.locator("[data-trato-id]").first().getAttribute("data-trato-id")) === dedoId &&
    (await col2.locator(`[data-trato-id="${dedoId}"]`).getByText("Movido ahora").count()) === 1
  ));
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false }).catch(() => {});
  await cdp.detach().catch(() => {});
  await sleep(1200);

  console.log("\n== Perdido: cancelar no mueve y confirmar sí ==");
  const colPerdido = page.locator(`main [data-columna="${perdida.id}"]`);
  const aPerder = await col1.locator("[data-trato-id]").nth(2).getAttribute("data-trato-id");
  const dialogoPerdida = page.getByRole("dialog", { name: "Motivo de pérdida" });
  async function arrastrarHastaPerdida() {
    for (let intento = 0; intento < 3; intento++) {
      await arrastrarConRaton(aPerder, colPerdido);
      if (await dialogoPerdida.waitFor({ timeout: 3000 }).then(() => true).catch(() => false)) return;
      await sleep(300);
    }
    await dialogoPerdida.waitFor();
  }
  await arrastrarHastaPerdida();
  await dialogoPerdida.getByRole("button", { name: "Cancelar" }).click();
  await dialogoPerdida.waitFor({ state: "detached" }).catch(() => {});
  await sleep(250);
  ok("cancelar el motivo no mueve el trato", await hasta(async () =>
    (await col1.locator(`[data-trato-id="${aPerder}"]`).count()) === 1 &&
    (await colPerdido.locator(`[data-trato-id="${aPerder}"]`).count()) === 0
  ));
  await arrastrarHastaPerdida();
  const razonCaro = dialogoPerdida.getByRole("button", { name: "Le pareció caro" });
  for (let intento = 0; intento < 3; intento++) {
    await razonCaro.evaluate((el) => el.click());
    if (await hasta(async () => (await razonCaro.getAttribute("aria-pressed")) === "true", 1500)) break;
  }
  ok("el motivo queda marcado", (await razonCaro.getAttribute("aria-pressed")) === "true");
  const marcarPerdido = dialogoPerdida.getByRole("button", { name: "Marcar como perdido" });
  await hasta(async () => !(await marcarPerdido.isDisabled()), 3000);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes(`/api/pipeline/leads/${aPerder}`) && r.request().method() === "PATCH" && r.ok(), { timeout: 10000 }),
    marcarPerdido.evaluate((el) => el.click()),
  ]);
  ok("confirmar el motivo mueve el trato a Perdido", await hasta(async () =>
    (await colPerdido.locator(`[data-trato-id="${aPerder}"]`).count()) === 1
  ));

  console.log("\n== Cajón con CajonDetalle, 400/480/760 y columna visible ==");
  const abrirId = contactos[0].leadId;
  const tarjetaAbrir = page.locator(`main [data-trato-id="${abrirId}"]`);
  await tarjetaAbrir.scrollIntoViewIfNeeded();
  await tarjetaAbrir.click();
  const cajon = page.getByRole("dialog", { name: contactos[0].nombre });
  await cajon.waitFor();
  await esperarPanelDerecho(page);
  const textoCajon = (await cajon.innerText()).toLowerCase();
  ok("el cajón abre con el contenido del trato", textoCajon.includes("monto") && textoCajon.includes("prioridad"));
  const divisor = page.locator("[data-divisor-cajon]");
  await divisor.waitFor();
  await divisor.focus();
  const anchoCajon = () => page.evaluate(() => {
    const el = document.querySelector("[data-cajon]");
    return el ? Math.round(el.getBoundingClientRect().width) : 0;
  });
  async function columnaVisible() {
    return page.evaluate((stageId) => {
      const col = document.querySelector(`[data-columna="${stageId}"]`);
      const panel = document.querySelector("[data-cajon]");
      if (!col || !panel) return false;
      const cr = col.getBoundingClientRect();
      const pr = panel.getBoundingClientRect();
      return cr.left >= -1 && cr.right <= pr.left + 4;
    }, abiertas[0].id);
  }
  ok("a 480 la columna del trato queda a la vista", await columnaVisible());
  await page.keyboard.press("Home");
  await page.waitForTimeout(300);
  ok("el divisor lleva el cajón a 400", (await anchoCajon()) === 400);
  ok("a 400 la columna sigue a la vista", await columnaVisible());
  await page.keyboard.press("End");
  await page.waitForTimeout(300);
  ok("el divisor lleva el cajón a 760", (await anchoCajon()) === 760);
  ok("a 760 la columna sigue a la vista", await columnaVisible());
  await verificarRecortes(page, "cajón 760", ok, {
    contenedor: "[data-trato-id]", tarjeta: "[data-trato-id] > div", filas: null, ignorarScrollX: true,
  });
  await captura(page, "cajon-760-1440.png");
  await divisor.dblclick();
  await page.waitForTimeout(300);
  ok("doble clic restablece el cajón a 480", (await anchoCajon()) === 480);
  await verificarRecortes(page, "cajón 480", ok, {
    contenedor: "[data-trato-id]", tarjeta: "[data-trato-id] > div", filas: null, ignorarScrollX: true,
  });
  await captura(page, "cajon-480-1440.png");
  // El diálogo de monto se ve por encima del cajón: abrir monto desde una tarjeta con cajón abierto.
  await page.keyboard.press("Escape");
  await esperarPanelCerrado(page);
  await page.locator(`main [data-trato-id="${contactos[2].leadId}"] button[aria-label^="Editar el monto"]`).click();
  const dialogoMonto = page.getByRole("dialog", { name: "Monto y prioridad" });
  await dialogoMonto.waitFor();
  ok("el diálogo de monto se muestra por encima", await dialogoMonto.isVisible());
  await dialogoMonto.getByRole("button", { name: "Cancelar" }).click();
  await dialogoMonto.waitFor({ state: "detached" }).catch(() => {});

  console.log("\n== En vivo: trato nuevo con aviso y conversation.deleted ==");
  // Orden Recientes para que un trato con actividad nueva quede arriba.
  await page.getByRole("button", { name: /^Ordenar:/ }).click();
  await page.getByRole("menuitemradio", { name: /Más recientes/ }).click();
  await hasta(async () => (await page.getByRole("button", { name: /^Ordenar:/ }).getAttribute("aria-label")) === "Ordenar: Más recientes");
  const cuerpoCol1 = col1.locator("[data-cuerpo-columna]");
  await cuerpoCol1.evaluate((el) => { el.scrollTop = 220; });
  await sleep(150);
  const scrollAntes = await cuerpoCol1.evaluate((el) => el.scrollTop);
  const nuevoNombre = `Nuevo en vivo ${RUN}`;
  const nuevoTel = `52157${String(3000000 + tel++).slice(-7)}`;
  await api(ctx, "/api/dev/wa-mock/inbound", "POST", {
    phoneNumberId: PN, from: nuevoTel, name: nuevoNombre, text: "Hola, quiero cotizar",
  });
  ok("un trato nuevo entra en vivo y avisa «1 trato nuevo ↑»", await hasta(async () => {
    const botones = await col1.locator("button").allInnerTexts();
    return botones.some((t) => /1 trato nuevo/.test(t));
  }, 12000));
  const scrollDespues = await cuerpoCol1.evaluate((el) => el.scrollTop);
  ok("el desplazamiento de la columna no salta", Math.abs(scrollDespues - scrollAntes) < 3, `${scrollAntes} -> ${scrollDespues}`);
  await col1.getByRole("button", { name: /1 trato nuevo/ }).click();
  await sleep(200);
  ok("al pulsar el aviso se ve el trato nuevo arriba", await hasta(async () =>
    (await col1.locator("[data-trato-id]").first().innerText()).includes(nuevoNombre)
  ));
  ok("sin duplicar por id", (await col1.locator("[data-trato-id]").filter({ hasText: nuevoNombre }).count()) === 1);

  // conversation.deleted con contactDeleted: false (solo el hilo).
  if (conv3) {
    await api(ctx, `/api/conversations/${conv3}`, "DELETE");
    ok("borrar solo el hilo deja el trato y quita el enlace", await hasta(async () => {
      const tarjeta = page.locator(`main [data-trato-id="${contactos[3].leadId}"]`);
      return (await tarjeta.count()) === 1 && (await tarjeta.getByRole("link", { name: /Abrir conversación/ }).count()) === 0;
    }, 12000));
  }

  // conversation.deleted con contactDeleted: true se publica por el testigo de
  // desarrollo (la ruta de borrado de contacto ahora responde 409): cierra el cajón y avisa.
  const borrarNombre = `Borrar conmigo ${RUN}`;
  const borrarTel = `52158${String(4000000 + tel++).slice(-7)}`;
  await api(ctx, "/api/dev/wa-mock/inbound", "POST", {
    phoneNumberId: PN, from: borrarTel, name: borrarNombre, text: "Hola",
  });
  const leadBorrar = await hasta(async () => {
    const b = (await api(ctx, "/api/pipeline/board")).json;
    const l = b.leads.find((x) => x.contact.name === borrarNombre);
    return l && l.conversationId ? l : null;
  }, 15000);
  ok("el trato con conversación se creó para la prueba de borrado", Boolean(leadBorrar));
  await hasta(async () => (await page.locator(`main [data-trato-id="${leadBorrar.id}"]`).count()) === 1, 12000);
  await page.locator(`main [data-trato-id="${leadBorrar.id}"]`).click();
  const cajonBorrar = page.getByRole("dialog", { name: borrarNombre });
  await cajonBorrar.waitFor();
  const eventoBorrado = await api(ctx, "/api/dev/pipeline/evento", "POST", {
    tipo: "conversation.deleted", conversationId: leadBorrar.conversationId, contactDeleted: true,
  });
  ok("el evento conversación eliminada con contacto se publica", eventoBorrado.ok, JSON.stringify(eventoBorrado.json));
  // El dato lo borra el propio guion en su base aislada: el endpoint solo publica.
  await sqlBase`delete from contact where id = ${leadBorrar.contact.id}`;
  ok("el trato desaparece en vivo", await hasta(async () =>
    (await page.locator(`main [data-trato-id="${leadBorrar.id}"]`).count()) === 0
  , 12000));
  ok("el cajón se cierra si estaba abierto en ese trato", await hasta(async () =>
    (await page.getByRole("dialog", { name: borrarNombre }).count()) === 0
  ));
  ok("y se muestra un aviso breve", await hasta(async () =>
    (await page.locator('main [role="status"]').allInnerTexts()).some((t) => t.includes("Se eliminó el contacto"))
  ));

  // Trato retirado sin conversación: el evento propio del Pipeline lo quita.
  const retirarId = await col1.locator("[data-trato-id]").nth(3).getAttribute("data-trato-id");
  const nAntesRetiro = Number((await col1.locator("[data-contador-etapa]").innerText()).trim());
  const tableroRetiro = (await api(ctx, "/api/pipeline/board")).json;
  const datoRetiro = tableroRetiro?.leads?.find((l) => l.id === retirarId);
  ok("el trato a retirar está en el servidor antes de borrarlo", Boolean(datoRetiro?.contact?.id));
  await sqlBase`delete from lead where id = ${retirarId}`;
  const eventoRetiro = await api(ctx, "/api/dev/pipeline/evento", "POST", {
    tipo: "pipeline.retirado", leadId: retirarId,
    contactId: datoRetiro.contact.id, stageId: datoRetiro.stageId,
  });
  ok("el evento propio del Pipeline (retirado) se publica", eventoRetiro.ok, JSON.stringify(eventoRetiro.json));
  ok("el trato retirado sin conversación desaparece en vivo", await hasta(async () =>
    (await page.locator(`main [data-trato-id="${retirarId}"]`).count()) === 0
  , 12000));
  ok("y la cantidad de su etapa se reconcilia con el servidor", await hasta(async () =>
    Number((await col1.locator("[data-contador-etapa]").innerText()).trim()) === nAntesRetiro - 1
  ), `${nAntesRetiro} → ${await col1.locator("[data-contador-etapa]").innerText()}`);

  // Seguridad del testigo: sin sesión 401 y ninguna fila cambia al publicar.
  const sinSesion = await fetch(`${BASE}/api/dev/pipeline/evento`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE },
    body: JSON.stringify({ tipo: "pipeline.retirado", leadId: retirarId }),
  });
  ok("sin sesión el testigo responde 401", sinSesion.status === 401);
  const otroContacto = await api(ctx, "/api/contacts", "POST", {
    name: `Intacto ${RUN}`, phone: `52159${String(5000000 + tel++).slice(-7)}`,
    stageId: abiertas[1].id,
  });
  const intactoId = otroContacto.json?.lead?.id;
  ok("contacto para comprobar que el testigo no borra", Boolean(intactoId));
  const publicarSinBorrar = await api(ctx, "/api/dev/pipeline/evento", "POST", {
    tipo: "pipeline.retirado", leadId: intactoId,
  });
  ok("el testigo publica para la propia organización", publicarSinBorrar.ok, JSON.stringify(publicarSinBorrar.json));
  const filaIntacta = await sqlBase`select id from lead where id = ${intactoId}`;
  ok("el testigo no borró ninguna fila", filaIntacta.length === 1);
  await sqlBase.end();

  console.log("\n== Capturas 1440 / 1024 / 390, claro y oscuro ==");
  await page.goto(`${BASE}/pipeline`, { waitUntil: "domcontentloaded" });
  await page.locator("main [data-columna]").first().waitFor();
  await page.waitForTimeout(400);
  for (const ancho of [1440, 1024, 390]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    for (const tema of ["light", "dark"]) {
      const etiquetaTema = tema === "light" ? "claro" : "oscuro";
      await fijarTema(ctx, tema);
      await Promise.all([
        page.waitForResponse((r) => TABLERO(r.url()) && r.ok()).catch(() => null),
        page.reload({ waitUntil: "domcontentloaded" }),
      ]);
      await page.locator("main [data-columna]").first().waitFor();
      await page.waitForTimeout(350);
      await verificarRecortes(page, `${ancho} ${etiquetaTema} pipeline`, ok, {
        contenedor: "[data-trato-id]", tarjeta: "[data-trato-id] > div", filas: null, ignorarScrollX: true,
      });
      await captura(page, `pipeline-partes-${ancho}-${etiquetaTema}.png`);
    }
  }
  console.log("\n== Panel derecho de Pipeline: menú superior y lateral, 1024/1280/1440/1920 ==");
  await page.evaluate(() => localStorage.removeItem("ferrychat.cajon.ancho"));
  for (const modo of ["lateral", "superior"]) {
    await fijarMenuEscritorio(ctx, BASE, modo);
    for (const ancho of [1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await page.goto(`${BASE}/pipeline`, { waitUntil: "domcontentloaded" });
      await page.locator("main [data-trato-id]").first().waitFor({ timeout: 20000 });
      await page.locator("main [data-trato-id]").first().click();
      await esperarPanelDerecho(page);
      await verificarPanelDerecho(page, `pipeline ${ancho} ${modo}`, ok, {});
      await page.keyboard.press("Escape");
      await esperarPanelCerrado(page);
    }
  }
  await fijarMenuEscritorio(ctx, BASE, "lateral");
  await fijarTema(ctx, "light");
  fallo = false;
}

try {
  await main();
} catch (err) {
  fallo = true;
  console.error(err);
} finally {
  await cerrarNavegador(browser, { fallo, nombre: "pipeline-partes" });
}
if (fallo) process.exit(1);
console.log(`\n✓ E2E pipeline-partes: ${checks} comprobaciones`);
