/**
 * 092: Envíos (pestaña de Pedidos), etiquetas de envío y Ajustes › Empresa e Impresión.
 * Instancia de prueba con PEDIDOS y WA_MOCK_ENABLED (`pnpm dev`, no `next start`).
 * Variables opcionales: CAPTURAS_T3 (carpeta de capturas), E2E_EMAIL / E2E_PASSWORD.
 * Guion: tests/e2e/us-envios.md.
 * Parcial (no sustituye la corrida completa; no admite `--sin-ui`):
 *   pnpm e2e envios --solo=filtros   # buscador, «N de M», «Con saldo» y selección con filtros
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";
import { aLaVista, areaEfectiva, cajasDe, cerrarAvisoEsperando, enReposo, esperarSinCarga, estadoDeCasillas } from "./aux-pedidos-cajones.mjs";
import { estadoDesdeCookie, obtenerSesion } from "./aux-sesion.mjs";
import { analizarEscenario } from "./lib/e2e-escenarios.mjs";
import { fechaCivilDelNegocio, zonaNegocioDeContacto } from "./lib/fechas-negocio.mjs";
import { cookieDePrimeraEntrada, temporalDe } from "./aux-primera-entrada.mjs";

// Antes de abrir base y navegador: un argumento mal escrito no toca nada.
const { solo: SOLO, error: errorArgs } = analizarEscenario("envios", process.argv.slice(2), {
  sinUi: process.env.E2E_SIN_UI,
});
if (errorArgs) {
  console.error(errorArgs);
  process.exit(2);
}

const base = (process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const email = process.env.E2E_EMAIL ?? "e2e-pedidos@ferrychat.test";
const password = process.env.E2E_PASSWORD ?? "password-e2e-pedidos";
const run = Date.now().toString(36).toUpperCase();
const pn = `PN-ENV-${run}`;
const capturas = process.env.CAPTURAS_T3;
if (capturas) await mkdir(capturas, { recursive: true });
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const browser = await lanzarNavegador();
let fallo = true;
const folio = (x) => `PED-${x.slice(x.indexOf("_") + 1).toUpperCase()}`;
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

/** Con 0 seleccionadas NO hay barra de lote (ni hueco): la barra de herramientas ocupa su sitio. */
const sinSeleccion = (panel) => panel.getByRole("toolbar", { name: "Acciones de la selección" }).waitFor({ state: "detached" });
const interseccion = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
/** Área de contenido de Envíos (tanda 1): el ancho de `.envios-raiz`, la misma medida de la que depende el conmutador y la tabla. */
const areaDeContenido = (panel) => panel.locator(".envios-raiz").evaluate((el) => el.getBoundingClientRect().width);

/**
 * Selecciona con un clic real: en la tarjeta (sobre el nombre, fuera de sus controles) o, en la tabla, en su casilla.
 * `quieta` devuelve la lista a donde estaba si el clic tuvo que desplazarla para alcanzar la tarjeta.
 */
async function elegir(page, id, { quieta = false } = {}) {
  const casilla = page.getByRole("checkbox", { name: `Seleccionar ${folio(id)}` });
  if (await casilla.isChecked()) return;
  const tarjeta = page.locator(`li[data-envio="${id}"]`);
  if (await tarjeta.isVisible()) {
    const lista = page.locator(".envios-lista");
    const arriba = quieta ? await lista.evaluate((el) => el.scrollTop) : 0;
    await tarjeta.locator("span.truncate").click();
    if (quieta) await lista.evaluate((el, y) => { el.scrollTop = y; }, arriba);
  } else await casilla.click();
  assert.equal(await casilla.isChecked(), true, `seleccionado: ${folio(id)}`);
}

/**
 * Opción A: la barra de lote SUSTITUYE a la de herramientas en su mismo sitio. Con 0, 1 y 3 seleccionadas mide la zona de
 * herramientas (alto), la primera cabecera de día, la primera tarjeta y el conmutador: nada se mueve (≤ 0,5 px) y el alto de la
 * zona cambia ≤ 2 px; con 0 no hay hueco (la lista empieza 16 px bajo la zona: pb-2 + pt-2, como antes de la barra de lote);
 * con ≥ 1 el buscador deja de estar disponible (visibility: hidden, fuera de Tab), la barra no se solapa con el conmutador
 * y «Cancelar» devuelve el buscador con su texto y el foco. Debe llamarse con la vista Tarjetas y 0 seleccionadas.
 */
async function medirRanura(page, panel, ancho) {
  const zona = panel.locator(".barra-pedidos");
  const buscador = panel.locator('input[type="search"]'); // por tipo: con selección no está en el árbol de accesibilidad
  const conmutador = panel.getByRole("radiogroup", { name: "Vista de envíos" });
  const barraLote = panel.getByRole("toolbar", { name: "Acciones de la selección" });
  // Tanda 1: el conmutador existe solo con el área de contenido ≥ 760 px (una sola medida: `.envios-raiz`).
  const conConmutador = (await areaDeContenido(panel)) >= 760;
  const toma = async () => ({
    zona: await zona.boundingBox(), cabecera: await panel.getByRole("heading", { level: 2 }).first().boundingBox(),
    tarjeta: await panel.locator("li[data-envio]:visible").first().boundingBox(),
    conmutador: conConmutador ? await conmutador.boundingBox() : null,
  });
  const clavesMedidas = conConmutador ? ["cabecera", "tarjeta", "conmutador", "zona"] : ["cabecera", "tarjeta", "zona"];
  await sinSeleccion(panel);
  assert.equal(await panel.locator("[data-lote]").count(), 0, `${ancho}: con 0 no hay barra de lote en el DOM`);
  assert.equal(await buscador.isVisible(), true, `${ancho}: con 0 el buscador se ve`);
  const t0 = await toma();
  const hueco = t0.cabecera.y - (t0.zona.y + t0.zona.height);
  assert.ok(Math.abs(hueco - 16) <= 0.5, `${ancho}: sin hueco reservado: la lista empieza 16 px bajo la zona (pb-2 + pt-2), mide ${hueco}`);
  const casillas = panel.locator('li[data-envio]:visible input[type="checkbox"]');
  const idsVisibles = await panel.locator("li[data-envio]:visible").evaluateAll((lis) => lis.slice(0, 3).map((li) => li.dataset.envio));
  const medidas = { ancho, areaContenido: Math.round(await areaDeContenido(panel)), conConmutador, altoZona0: t0.zona.height, huecoSinSeleccion: hueco };
  for (const [cuantas, clave] of [[1, "con1"], [3, "con3"]]) {
    for (let i = 0; i < cuantas; i++) await elegir(page, idsVisibles[i], { quieta: true });
    assert.equal(await casillas.evaluateAll((cs) => cs.filter((c) => c.checked).length), cuantas, `${ancho} ${clave}: un clic, un cambio`);
    await barraLote.waitFor();
    await page.waitForTimeout(120);
    const t = await toma();
    const dif = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.width - b.width));
    assert.ok(Math.abs(t.zona.height - t0.zona.height) <= 2, `${ancho} ${clave}: el alto de la zona cambia ≤ 2 px (${t0.zona.height} → ${t.zona.height})`);
    for (const k of clavesMedidas) {
      assert.ok(Math.abs(t[k].y - t0[k].y) <= 0.5 && Math.abs(t[k].x - t0[k].x) <= 0.5, `${ancho} ${clave}: ${k} no se desplaza (${JSON.stringify(t0[k])} → ${JSON.stringify(t[k])})`);
    }
    medidas[`altoZona${cuantas}`] = t.zona.height;
    medidas[`desplazamiento${cuantas}`] = Math.max(dif(t.cabecera, t0.cabecera), dif(t.tarjeta, t0.tarjeta), conConmutador ? dif(t.conmutador, t0.conmutador) : 0);
    const caja = await barraLote.boundingBox();
    assert.ok(caja.x >= t.zona.x - 0.5 && caja.x + caja.width <= t.zona.x + t.zona.width + 0.5, `${ancho} ${clave}: la barra cabe a lo ancho de la zona`);
    medidas.sobresaleArriba = Math.round((t.zona.y - caja.y) * 10) / 10;
    medidas.sobresaleAbajo = Math.round((caja.y + caja.height - (t.zona.y + t.zona.height)) * 10) / 10;
    assert.ok(medidas.sobresaleArriba <= 8 && medidas.sobresaleAbajo <= 8, `${ancho}: la barra sobresale ≤ 8 px (queda dentro del relleno): ${JSON.stringify(medidas)}`);
    // Ningún control de la barra tapa al conmutador y todos son alcanzables con el puntero.
    const controles = await barraLote.locator("button, input").evaluateAll((els) => els.filter((el) => el.getClientRects().length > 0).map((el) => {
      const r = el.getBoundingClientRect(); const c = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { r: { x: r.x, y: r.y, width: r.width, height: r.height }, alcanzable: el.contains(c) || c?.closest("label")?.contains(el) === true };
    }));
    for (const c of controles) {
      if (conConmutador) assert.ok(interseccion(c.r, t.conmutador) < 1, `${ancho} ${clave}: un control de la barra solapa al conmutador ${JSON.stringify(c.r)}`);
      assert.ok(c.alcanzable, `${ancho} ${clave}: control de la barra cubierto ${JSON.stringify(c.r)}`);
    }
    // Con conmutador: visible y recibe el puntero. Sin él (< 760 px): no existe en el árbol de accesibilidad ni se ve.
    if (conConmutador) {
      assert.ok(await conmutador.evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), `${ancho} ${clave}: el conmutador recibe el puntero`);
    } else {
      assert.equal(await conmutador.count(), 0, `${ancho} ${clave}: sin conmutador en el árbol de accesibilidad`);
      assert.equal(await panel.locator(".envios-conmutador").evaluate((el) => getComputedStyle(el).display), "none", `${ancho} ${clave}: el conmutador oculto (display: none)`);
    }
    assert.equal(await buscador.isVisible(), false, `${ancho} ${clave}: el buscador no está disponible`);
    assert.equal(await buscador.evaluate((el) => getComputedStyle(el).visibility), "hidden", `${ancho} ${clave}: buscador con visibility hidden (fuera de Tab)`);
    // La barra de lote solo reserva el sitio de la píldora cuando esta existe. Ancha: en la propia barra (.barra-lote);
    // estrecha: en la fila de acciones (.bll-acciones, a la izquierda del conmutador). Se mide el máximo de ambas.
    const reserva = await barraLote.evaluate((el) => Math.max(
      parseFloat(getComputedStyle(el).paddingRight),
      parseFloat(getComputedStyle(el.querySelector(".bll-acciones") ?? el).paddingRight),
    ));
    assert.ok(conConmutador ? reserva > 0 : reserva === 0, `${ancho} ${clave}: reserva de la píldora ${reserva} px (con conmutador: ${conConmutador})`);
  }
  // Cancelar: la barra de herramientas vuelve idéntica y el foco va al buscador.
  await panel.getByRole("button", { name: "Cancelar", exact: true }).click();
  await sinSeleccion(panel);
  const tF = await toma();
  for (const k of clavesMedidas) assert.ok(Math.abs(tF[k].y - t0[k].y) <= 0.5, `${ancho}: al cancelar ${k} vuelve a su sitio`);
  assert.equal(tF.zona.height, t0.zona.height, `${ancho}: la zona recupera su alto`);
  assert.equal(await buscador.isVisible(), true, `${ancho}: al cancelar el buscador vuelve`);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("type")), "search", `${ancho}: «Cancelar» devuelve el foco al buscador`);
  return medidas;
}

/**
 * Medidas de una tarjeta (se ejecuta en el navegador): nombre arriba con la esquina derecha reservada (casilla de
 * 44×44 o «⋮» de 32), chips sin recortar y, abajo, la dirección a la izquierda y «Saldo» sobre su cifra a la derecha.
 */
const medidasB3 = (li) => {
  const r = (el) => el.getBoundingClientRect();
  const label = li.querySelector('input[type="checkbox"]').closest("label");
  const rotulo = [...li.querySelectorAll("span")].find((s) => s.textContent.trim() === "Saldo") ?? null;
  const saldo = rotulo?.parentElement ?? null;
  const acciones = li.querySelector('button[aria-haspopup="menu"]');
  const dir = li.querySelector("span.line-clamp-2") ?? [...li.querySelectorAll("span")].find((s) => s.textContent.trim() === "Falta la dirección");
  const chips = [...li.querySelectorAll("span.rounded-full.border")];
  const rl = r(li);
  const area = r(label);
  const nombre = li.querySelector("span.truncate");
  const pisa = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
  const abajo = [...chips, dir, saldo].filter(Boolean);
  return {
    areaAncho: area.width, areaAlto: area.height,
    areaArribaDerecha: rl.right - area.right >= 0 && rl.right - area.right <= 6 && area.top - rl.top >= 0 && area.top - rl.top <= 6,
    nombreLibre: r(nombre).right <= area.left + 0.5,
    solapa: [nombre, ...abajo].some((el) => pisa(area, r(el))),
    botonesConMenu: li.querySelectorAll('button[aria-haspopup="menu"]').length,
    accionesEnLaEsquina: pisa(area, r(acciones)) && r(acciones).left >= area.left && r(acciones).right <= area.right + 0.5,
    accionesAlto: Math.round(r(acciones).height * 10) / 10, accionesAncho: Math.round(r(acciones).width * 10) / 10,
    saldoAbajoDerecha: saldo ? r(saldo).left >= r(dir).right - 0.5 && rl.right - r(saldo).right <= 16 && Math.abs(r(saldo).bottom - r(dir).bottom) <= 1.5 : true,
    rotuloSobreCifra: saldo ? r(rotulo).bottom <= r(saldo.lastElementChild).top + 1.5 : true,
    direccionAlto: Math.round(r(dir).height), direccionTop: Math.round(r(dir).top - rl.top),
    chipsCompletos: chips.length >= 3 && chips.every((c) => c.scrollWidth <= c.clientWidth + 1 && r(c).left >= rl.left && r(c).right <= rl.right),
    desborda: li.scrollWidth > li.clientWidth + 1,
  };
};

/** Acota la lista a los pedidos de esta corrida y comprueba que buscar no mueve nada. */
async function buscarCorrida({ panel, api, buscadorEnvios }) {
  // La instancia puede acumular pedidos de otras corridas: se acota a los de
  // esta (contactos y direcciones llevan `run`) para que quepan en la página
  // de Envíos (24 tarjetas); el denominador del contador sigue siendo el total.
  // Se espera a que el servidor responda la búsqueda antes de medir nada.
  const totalInicial = (await api("GET", "/api/orders/shipments", undefined, 200)).orders.length;
  const propiasInicial = (await api("GET", `/api/orders/shipments?q=${encodeURIComponent(run)}`, undefined, 200)).orders.length;
  const cajaListaSinBuscar = await panel.getByRole("list").first().boundingBox();
  const cajaPrimeraSinBuscar = await panel.locator("li[data-envio]").first().boundingBox();
  await buscadorEnvios.fill(run);
  await esperarSinCarga(panel);
  // «Limpiar filtros» aparece cuando el debounce aplica la búsqueda: esperarlo evita medir antes de tiempo.
  await panel.getByRole("button", { name: "Limpiar filtros", exact: true }).waitFor();
  await panel.getByRole("status")
    .filter({ hasText: new RegExp(`^\\s*${propiasInicial} de ${totalInicial}\\s*$`) }).first().waitFor();
  const cajaListaBuscando = await panel.getByRole("list").first().boundingBox();
  const cajaPrimeraBuscando = await panel.locator("li[data-envio]").first().boundingBox();
  assert.ok(
    !!cajaListaSinBuscar && !!cajaListaBuscando && Math.abs(cajaListaBuscando.y - cajaListaSinBuscar.y) <= 0.5,
    `buscar no desplaza la lista (${cajaListaSinBuscar?.y} → ${cajaListaBuscando?.y})`
  );
  assert.ok(
    !!cajaPrimeraSinBuscar && !!cajaPrimeraBuscando && Math.abs(cajaPrimeraBuscando.y - cajaPrimeraSinBuscar.y) <= 0.5,
    `buscar no desplaza las tarjetas (${cajaPrimeraSinBuscar?.y} → ${cajaPrimeraBuscando?.y})`
  );
}

/** Buscador, «N de M», «Con saldo», selección con filtros y anchos del buscador. Exige la búsqueda de la corrida ya aplicada. */
async function recorridoFiltros({ page, panel, api, buscadorEnvios, chipSaldo, fila, a1, b1, corta }) {
  // ── Buscador, «N de M» y «Con saldo» ──
  const cuenta = () => panel.getByRole("status").filter({ hasText: /^\s*\d+ de \d+\s*$/ }).first().innerText();
  const enviosTodos = (await api("GET", "/api/orders/shipments", undefined, 200)).orders;
  const TOTAL = enviosTodos.length;
  const enviosApi = enviosTodos.filter((o) => (o.contactName ?? "").includes(run));
  const M = enviosApi.length;
  assert.ok(M > 0 && M <= 24, `los envíos de la corrida caben en una página (${M} de ${TOTAL})`);
  assert.equal((await cuenta()).trim(), `${M} de ${TOTAL}`, "N de M con la búsqueda de la corrida");
  await buscadorEnvios.fill(folio(a1));
  await esperarSinCarga(panel);
  await panel.getByRole("status").filter({ hasText: new RegExp(`^\\s*1 de ${TOTAL}\\s*$`) }).first().waitFor();
  assert.equal(await fila(a1).count(), 1);
  assert.equal(await fila(b1).count(), 0, "buscar por folio oculta lo demás");
  await buscadorEnvios.fill(`ana envios ${run}`);
  await esperarSinCarga(panel);
  const deAna = enviosTodos.filter((o) => o.contactName === `Ana Envíos ${run}`).length;
  await panel.getByRole("status").filter({ hasText: new RegExp(`^\\s*${deAna} de ${TOTAL}\\s*$`) }).first().waitFor();
  await buscadorEnvios.fill(`Km 2 ${run}`);
  await esperarSinCarga(panel);
  await fila(corta).waitFor();
  assert.equal(await fila(a1).count(), 0, "buscar por dirección oculta lo que no coincide");
  await buscadorEnvios.fill("");
  await esperarSinCarga(panel);
  await panel.getByRole("status").filter({ hasText: new RegExp(`^\\s*${TOTAL} de ${TOTAL}\\s*$`) }).first().waitFor();
  await buscadorEnvios.fill(run);
  await esperarSinCarga(panel);
  await panel.getByRole("status").filter({ hasText: new RegExp(`^\\s*${M} de ${TOTAL}\\s*$`) }).first().waitFor();
  const conSaldoN = enviosApi.filter((o) => o.cobro.saldoMinor > 0).length;
  await chipSaldo.click();
  await esperarSinCarga(panel);
  assert.equal(await chipSaldo.getAttribute("aria-pressed"), "true");
  await panel.getByRole("status").filter({ hasText: new RegExp(`^\\s*${conSaldoN} de ${TOTAL}\\s*$`) }).first().waitFor();
  assert.equal(await panel.locator("li[data-envio]").count(), conSaldoN, "«Con saldo» deja solo los envíos con saldo");
  await panel.getByRole("button", { name: "Limpiar filtros", exact: true }).click();
  await esperarSinCarga(panel);
  await panel.getByRole("status").filter({ hasText: new RegExp(`^\\s*${TOTAL} de ${TOTAL}\\s*$`) }).first().waitFor();
  assert.equal(await panel.getByRole("button", { name: "Limpiar filtros", exact: true }).count(), 0, "sin filtros no hay «Limpiar»");
  // Con texto de búsqueda y «Con saldo» activos, elegir una tarjeta cambia el buscador por la barra de lote (que lo sustituye
  // en su sitio): la selección sigue, el buscador deja de estar disponible (ni se ve ni recibe Tab) y, al cancelar, vuelve con su
  // texto, el filtro «Con saldo» y el foco.
  await buscadorEnvios.fill(`Ana Envíos ${run}`);
  await esperarSinCarga(panel);
  await panel.getByRole("status").filter({ hasText: new RegExp(`^\\s*${deAna} de ${TOTAL}\\s*$`) }).first().waitFor();
  await chipSaldo.click();
  await esperarSinCarga(panel);
  const deAnaConSaldo = enviosApi.filter((o) => o.contactName === `Ana Envíos ${run}` && o.cobro.saldoMinor > 0).length;
  await panel.getByRole("status").filter({ hasText: new RegExp(`^\\s*${deAnaConSaldo} de ${TOTAL}\\s*$`) }).first().waitFor();
  await elegir(page, a1);
  await panel.getByText("1 seleccionado", { exact: true }).waitFor();
  assert.equal(await panel.getByRole("status").filter({ hasText: "Selección: 1 seleccionado" }).count(), 1, "región aria-live persistente: «Selección: 1 seleccionado»");
  assert.equal(await panel.getByRole("status").filter({ hasText: "Selección: 1 seleccionado" }).getAttribute("aria-live"), "polite");
  assert.equal(await buscadorEnvios.isVisible(), false, "con selección el buscador no está disponible");
  assert.equal(await chipSaldo.isVisible(), false, "con selección «Con saldo» tampoco");
  assert.equal(await panel.getByRole("status").filter({ hasText: /^\s*\d+ de \d+\s*$/ }).first().isVisible(), false, "ni el contador «N de M» (lo reemplaza «1 seleccionado»)");
  // Tab (y Shift+Tab) nunca llegan al buscador oculto: se recorren los controles tabulables de la página.
  await panel.getByRole("checkbox", { name: "Seleccionar o quitar todos los visibles" }).focus();
  const visitadosTab = new Set();
  for (const tecla of ["Tab", "Shift+Tab"]) {
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press(tecla);
      visitadosTab.add(await page.evaluate(() => { const a = document.activeElement; return `${a?.tagName}:${a?.getAttribute("type") ?? ""}:${a?.getAttribute("aria-label") ?? ""}`; }));
    }
  }
  assert.ok(![...visitadosTab].some((v) => v.includes(":search:")), `Tab no entra al buscador oculto: ${[...visitadosTab]}`);
  await panel.getByRole("button", { name: "Cancelar", exact: true }).click();
  await sinSeleccion(panel);
  assert.equal(await buscadorEnvios.inputValue(), `Ana Envíos ${run}`, "al cancelar, el buscador conserva su texto");
  assert.equal(await chipSaldo.getAttribute("aria-pressed"), "true", "al cancelar, «Con saldo» sigue activo");
  assert.equal(await buscadorEnvios.evaluate((el) => el === document.activeElement), true, "al cancelar, el foco vuelve al buscador");
  // Escape con el foco en la barra de lote también devuelve el buscador (con texto) y el foco.
  await elegir(page, a1);
  await panel.getByText("1 seleccionado", { exact: true }).waitFor();
  await panel.getByRole("checkbox", { name: "Seleccionar o quitar todos los visibles" }).focus();
  await page.keyboard.press("Escape");
  await sinSeleccion(panel);
  assert.equal(await buscadorEnvios.inputValue(), `Ana Envíos ${run}`, "Escape: el buscador conserva su texto");
  assert.equal(await buscadorEnvios.evaluate((el) => el === document.activeElement), true, "Escape en la barra: el foco vuelve al buscador");
  await panel.getByRole("button", { name: "Limpiar filtros", exact: true }).click();
  await esperarSinCarga(panel);
  await panel.getByRole("status").filter({ hasText: new RegExp(`^\\s*${TOTAL} de ${TOTAL}\\s*$`) }).first().waitFor();
  await buscadorEnvios.fill("zzz-sin-coincidencias");
  await esperarSinCarga(panel);
  await panel.getByText("Ningún envío coincide").waitFor();
  await buscadorEnvios.fill("");
  await esperarSinCarga(panel);
  await panel.getByRole("status").filter({ hasText: new RegExp(`^\\s*${TOTAL} de ${TOTAL}\\s*$`) }).first().waitFor();
  // De vuelta al alcance de esta corrida para los recorridos siguientes.
  await buscadorEnvios.fill(run);
  await esperarSinCarga(panel);
  await panel.getByRole("status").filter({ hasText: new RegExp(`^\\s*${M} de ${TOTAL}\\s*$`) }).first().waitFor();
  // El buscador crece sin tope en la fila ancha y llena el ancho en la estrecha.
  const medidaBuscador = () => panel.locator(".barra-pedidos").evaluate((barra) => {
    const buscador = barra.querySelector("input[type=search]").parentElement.getBoundingClientRect();
    const raiz = barra.getBoundingClientRect();
    const vecinos = [...barra.querySelectorAll(".bl-cont-controles, button")].filter((e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().left >= buscador.right - 0.5);
    const siguiente = vecinos.map((e) => e.getBoundingClientRect().left).sort((a, b) => a - b)[0];
    return { barra: Math.round(raiz.width), buscador: Math.round(buscador.width), hueco: siguiente === undefined ? null : Math.round(siguiente - buscador.right) };
  });
  const medidasBuscador = [];
  for (const [ancho, alto] of [[1920, 1000], [1440, 900], [1100, 900], [768, 900], [390, 844]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(300);
    const m = await medidaBuscador();
    medidasBuscador.push({ ventana: ancho, ...m });
    assert.ok(m.buscador >= 240 - 1 || m.barra < 240, `buscador ≥ 240 px (${JSON.stringify(m)})`);
    if (m.barra >= 1100) assert.ok(m.buscador > 340 && m.hueco !== null && m.hueco <= 12, `fila ancha: buscador sin tope y sin hueco (${JSON.stringify(m)})`);
    else assert.ok(m.buscador >= m.barra - 2, `fila estrecha: buscador a todo el ancho (${JSON.stringify(m)})`);
  }
  console.log("(medidas) buscador de Envíos:", JSON.stringify(medidasBuscador));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);
  return { TOTAL, M };
}

const medidasMoviles = [];
async function visitarFocoMovil(ctx, ids) {
  for (const [ancho, alto] of [[390, 844], [360, 800], [320, 800]]) {
    const movil = await ctx.newPage();
    await movil.setViewportSize({ width: ancho, height: alto });
    try {
      await movil.goto(`${base}/orders?vista=envios`);
      await cerrarAvisoEsperando(movil);
      const panel = movil.getByRole("tabpanel", { name: "Envíos" });
      const casillas = panel.getByRole("checkbox", { name: /^Seleccionar PED-/ });
      const primera = ids[0];
      // La barra de lote sustituye a la de herramientas (sin hueco con 0): elegir una tarjeta no mueve ninguna (0 px).
      // En reposo la casilla está en el DOM con su nombre, pero ni se ve ni recibe el puntero.
      const topPrimera = async () => (await panel.getByRole("listitem").filter({ hasText: folio(primera) }).boundingBox()).y;
      await panel.getByRole("checkbox", { name: `Seleccionar ${folio(primera)}` }).waitFor({ state: "attached" });
      assert.ok((await estadoDeCasillas(casillas)).every(enReposo), `${ancho}: casillas en reposo`);
      medidasMoviles.push(await medirRanura(movil, panel, ancho));
      // La lista acumula pedidos: la tarjeta se lleva a la vista antes de medir (marcarla ya no puede desplazar la lista).
      await panel.getByRole("listitem").filter({ hasText: folio(primera) }).scrollIntoViewIfNeeded();
      const topAntes = await topPrimera();
      const tarjetas = panel.locator("li[data-envio]:visible");
      const cajasAntes = await cajasDe(tarjetas);
      await elegir(movil, primera, { quieta: true });
      await panel.getByText("1 seleccionado", { exact: true }).waitFor();
      await movil.waitForTimeout(350);
      assert.deepEqual(await cajasDe(tarjetas), cajasAntes, `${ancho}: seleccionar no cambia ninguna caja`);
      assert.ok((await estadoDeCasillas(casillas)).every(aLaVista), `${ancho}: con una elegida se ven todas las casillas`);
      assert.equal(await panel.getByRole("button", { name: /^Acciones de / }).count(), 0, `${ancho}: con selección «⋮» se oculta`);
      assert.ok(Math.abs((await topPrimera()) - topAntes) <= 0.5, `${ancho}: la barra de lote no empuja las tarjetas (${topAntes} → ${await topPrimera()})`);
      assert.equal(await movil.evaluate(() => innerWidth), ancho);
      const botonMas = panel.getByRole("button", { name: "Más acciones", exact: true });
      await botonMas.click();
      await panel.getByRole("button", { name: "Marcar En camino", exact: true }).waitFor();
      const geometria = await panel.evaluate((el) => {
        const [barra, lista] = [...el.querySelector(".envios-raiz").children];
        const rb = barra.getBoundingClientRect();
        const rl = lista.getBoundingClientRect();
        return {
          barraBottom: rb.bottom, listaTop: rl.top,
          docScrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth,
          listaScrollW: lista.scrollWidth, listaClientW: lista.clientWidth,
        };
      });
      assert.ok(geometria.barraBottom <= geometria.listaTop + 1, `${ancho}: la barra no invade la lista`);
      const medidas = await panel.getByRole("listitem").filter({ hasText: folio(primera) }).evaluate(medidasB3);
      assert.equal(medidas.botonesConMenu, 1, `${ancho}: un solo botón de acciones`);
      assert.ok(medidas.chipsCompletos, `${ancho}: los chips envuelven sin cortarse ${JSON.stringify(medidas)}`);
      assert.ok(medidas.accionesEnLaEsquina && medidas.saldoAbajoDerecha && medidas.rotuloSobreCifra,
        `${ancho}: «⋮» en la esquina y «Saldo» sobre su cifra abajo a la derecha ${JSON.stringify(medidas)}`);
      assert.ok(medidas.areaAncho >= 43.99 && medidas.areaAlto >= 43.99 && medidas.areaArribaDerecha && medidas.nombreLibre && !medidas.solapa,
        `${ancho}: selección arriba a la derecha, sin pisar el nombre ni nada ${JSON.stringify(medidas)}`);
      assert.ok(!medidas.desborda, `${ancho}: la tarjeta no desborda`);
      assert.equal(geometria.docScrollW, geometria.clientW, `${ancho}: sin scroll horizontal`);
      assert.ok(geometria.listaScrollW <= geometria.listaClientW + 1, `${ancho}: la lista no desborda en horizontal`);
      // Deseleccionar el último con el foco en los controles cierra «Más acciones» y devuelve el foco al buscador.
      // Un clic real movería el foco antes: se comprueba que la casilla recibe el puntero y se pulsa sin moverlo.
      await panel.getByRole("checkbox", { name: `Seleccionar ${folio(primera)}` }).click({ trial: true });
      await botonMas.focus();
      await panel.getByRole("checkbox", { name: `Seleccionar ${folio(primera)}` }).evaluate((el) => el.click());
      await sinSeleccion(panel);
      assert.equal(await panel.getByRole("button", { name: "Marcar En camino", exact: true }).count(), 0, `${ancho}: Más acciones se cierra`);
      assert.equal(await botonMas.count(), 0, `${ancho}: sin selección no hay «Más acciones»`);
      assert.equal(await movil.evaluate(() => document.activeElement?.getAttribute("type")), "search",
        `${ancho}: el foco, que estaba en la barra de lote, vuelve al buscador`);
      // Tab y Mayús+Tab: en reposo pasan por cada casilla (que aparece con el foco) y cada «⋮»; con selección, solo casillas.
      for (const conSeleccion of [false, true]) {
        if (conSeleccion) {
          await elegir(movil, primera);
          await panel.getByText("1 seleccionado", { exact: true }).waitFor();
        }
        // Presupuesto: todos los controles del panel (barra, casillas, «⋮») + margen.
        const pasos = (await panel.locator('button, input[type="checkbox"]').count()) + 8;
        const primeraCasilla = panel.locator('li[data-envio] input[type="checkbox"]').first();
        const ultimaCasilla = panel.locator('li[data-envio] input[type="checkbox"]').last();
        for (const [tecla, origen] of [["Tab", primeraCasilla], ["Shift+Tab", ultimaCasilla]]) {
          await origen.focus();
          const visitadas = { "Seleccionar ": new Set(), "Acciones de ": new Set() };
          const leerFoco = () => movil.evaluate(() => {
            const el = document.activeElement;
            if (!el?.closest("li")) return null;
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            const marca = el.closest("label");
            return { accion: el.getAttribute("aria-label"), visible: el.contains(hit) && (!marca || getComputedStyle(marca).opacity === "1"),
              anillo: el.matches(":focus-visible") };
          });
          const comprobar = (foco) => {
            assert.ok(foco.visible, `${ancho} ${tecla}: control cubierto o invisible (${foco.accion})`);
            for (const prefijo of Object.keys(visitadas)) {
              if (!foco.accion?.startsWith(prefijo)) continue;
              assert.ok(foco.anillo, `${ancho} ${tecla}: ${foco.accion} sin indicador de foco`);
              visitadas[prefijo].add(foco.accion.slice(prefijo.length).split(",")[0]);
            }
          };
          await movil.keyboard.press(tecla);
          await movil.keyboard.press(tecla === "Tab" ? "Shift+Tab" : "Tab");
          const inicial = await leerFoco();
          if (inicial) comprobar(inicial);
          for (let i = 0; i < pasos; i++) {
            await movil.keyboard.press(tecla);
            const foco = await leerFoco();
            if (!foco) continue; // fuera de las tarjetas (el conmutador de vista, p. ej.)
            comprobar(foco);
          }
          for (const id of ids) {
            assert.ok(visitadas["Seleccionar "].has(folio(id)), `${ancho} ${tecla}: pasó por la casilla de ${folio(id)}`);
            assert.equal(visitadas["Acciones de "].has(folio(id)), !conSeleccion, `${ancho} ${tecla}: «⋮» de ${folio(id)} (selección: ${conSeleccion})`);
          }
        }
      }
      if (capturas) await movil.screenshot({ path: join(capturas, `envios-foco-${ancho}.png`) });
    } finally {
      await movil.close();
    }
  }
}

/** 128 — Casilla apagada de inicio, saldo vigente al imprimir, permiso efectivo y móvil. */
async function instruccionesDeCobro({ page, api, crear, beto }) {
  const id = await crear(beto, { deliveryType: "domicilio", deliveryAddress: `Km 9 ${run}` });
  await sql`update customer_order set collection_mode = 'contraentrega' where id = ${id}`;
  const abonar = (centavos) => sql`insert into order_payment (id, organization_id, order_id, amount_minor, method, paid_at)
    select ${`pay_e2e_${run}_${centavos}`}, organization_id, id, ${centavos}, 'efectivo', now() from customer_order where id = ${id}`;
  await abonar(400);
  const url = `${base}/imprimir/etiquetas?ids=${encodeURIComponent(id)}`;
  await page.addInitScript(() => { window.print = () => { window.impresiones = (window.impresiones ?? 0) + 1; }; });
  await page.goto(url);
  const casilla = page.getByRole("checkbox", { name: "Incluir instrucciones de cobro" });
  const etiqueta = page.getByRole("article", { name: `Etiqueta ${folio(id)}` });
  const boton = page.getByRole("button", { name: "Imprimir 1 etiqueta" });
  const lista = () => page.locator(".etiquetas-salida[data-validada=true]").waitFor();
  const impresiones = () => page.evaluate(() => window.impresiones ?? 0);
  await lista();
  assert.equal(await casilla.isChecked(), false, "apagada de inicio");
  assert.doesNotMatch(await etiqueta.innerText(), /cobr|USD/i);

  await casilla.click();
  await etiqueta.getByText(/Cobrar al entregar · USD\s6\.00/i).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("ferrychat.etiquetas.incluir-cobro")), "1");
  await page.reload();
  await etiqueta.getByText(/USD\s6\.00/).waitFor();
  assert.equal(await casilla.isChecked(), true, "la preferencia se recuerda");
  // Ctrl+P no relee el saldo: sale solo el aviso.
  await imprimir(page, "cobro-nativa", { paginas: 1, incluye: [avisoImpreso], excluye: [/USD|PED-/i] });

  // Un abono entre la vista previa y el papel: no imprime, enseña el saldo nuevo y pide repetir.
  await abonar(200);
  await boton.click();
  await page.getByRole("alert").filter({ hasText: "Los datos cambiaron" }).waitFor();
  await etiqueta.getByText(/USD\s4\.00/).waitFor();
  assert.equal(await impresiones(), 0, "no imprime un saldo que no se ha visto");
  await boton.and(page.locator(":enabled")).click();
  await page.locator(".etiquetas-salida[data-validada=true]").waitFor();
  assert.equal(await impresiones(), 1);
  await imprimir(page, "cobro-termica", { paginas: 1, incluye: [folio(id), "USD 4.00"], excluye: [/USD\s6\.00/] });

  // Sin permiso (excepción sobre Bodega): la leyenda, nunca el importe.
  const correo = `bodega-${run}@ferrychat.test`.toLowerCase();
  const clave = "password-e2e-bodega";
  await api("POST", "/api/settings/team", { name: "Bodega QA", email: correo, password: temporalDe(clave), perfil: { tipo: "sistema", clave: "bodega" } }, 201);
  const equipo = await api("GET", "/api/settings/team", undefined, 200);
  const miembro = equipo.members.find((m) => m.email.toLowerCase() === correo);
  const cookie = await cookieDePrimeraEntrada(base, correo, clave);
  const ctx = await browser.newContext({ viewport: { width: 375, height: 800 }, storageState: estadoDesdeCookie(base, cookie) });
  try {
    const movil = await ctx.newPage();
    movil.setDefaultTimeout(20_000);
    await movil.addInitScript(() => localStorage.setItem("ferrychat.etiquetas.incluir-cobro", "1"));
    await movil.goto(url);
    const suya = movil.getByRole("article", { name: `Etiqueta ${folio(id)}` });
    await suya.getByText(/USD\s4\.00/).waitFor();
    assert.equal((await ctx.request.get(`${base}/api/orders/${id}`)).status(), 403, "ver el saldo en la etiqueta no abre Pedidos");
    assert.ok((await movil.getByText("Incluir instrucciones de cobro", { exact: true }).boundingBox()).height >= 20);
    assert.ok((await movil.locator("label").filter({ hasText: "Incluir instrucciones de cobro" }).boundingBox()).height >= 44, "área táctil ≥ 44 px");
    assert.ok(await movil.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "sin desplazamiento horizontal a 375 px");
    if (capturas) await movil.screenshot({ path: join(capturas, "cobro-bodega-375.png"), fullPage: true });
    await api("PUT", `/api/settings/team/permisos/miembros/${miembro.id}/excepciones`, { permiso: "etiquetas.ver_saldo", efecto: "denegar" }, 200);
    await movil.reload();
    await suya.getByText(/confirmar el cobro antes de entregar/i).waitFor();
    assert.doesNotMatch(await suya.innerText(), /USD|4\.00/);
    const json = await (await ctx.request.get(`${base}/api/orders/labels?ids=${id}&cobro=1`)).text();
    assert.doesNotMatch(json, /saldo|Minor|USD/i, "sin permiso el importe no viaja");
  } finally {
    await ctx.close();
  }

  await abonar(399);
  await abonar(1);
  await page.goto(url);
  await boton.and(page.locator(":enabled")).waitFor();
  assert.doesNotMatch(await etiqueta.innerText(), /cobr|USD/i, "pagado: nada");
  // Casilla encendida y nada que cobrar al cargar: aun así no sale papel sin releer.
  await imprimir(page, "cobro-pagado-nativa", { paginas: 1, incluye: [avisoImpreso], excluye: [/USD|PED-/i] });
  await api("POST", `/api/orders/${id}/payments/pay_e2e_${run}_400/void`, { reason: "Anulado tras cargar la vista" }, 200);
  await boton.click();
  await page.getByRole("alert").filter({ hasText: "Los datos cambiaron" }).waitFor();
  await etiqueta.getByText(/USD\s4\.00/).waitFor();
  assert.equal(await impresiones(), 0, "un abono anulado tras cargar no puede imprimirse sin verse");
  await boton.and(page.locator(":enabled")).click();
  await page.locator(".etiquetas-salida[data-validada=true]").waitFor();
  assert.equal(await impresiones(), 1);
  await imprimir(page, "cobro-anulado", { paginas: 1, incluye: [folio(id), "USD 4.00"] });
  await page.evaluate(() => localStorage.removeItem("ferrychat.etiquetas.incluir-cobro"));
}

// La etiqueta permite cerrar un escenario parcial pasando por el `finally`.
corrida: try {
  const { cookie: cookieSesion } = await obtenerSesion({ base, email, password, nombre: "Dueña QA Envíos" });
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { origin: base },
    storageState: estadoDesdeCookie(base, cookieSesion),
  });
  async function api(metodo, ruta, datos, esperado) {
    const r = await ctx.request.fetch(`${base}${ruta}`, { method: metodo, data: datos });
    assert.equal(r.status(), esperado, `${metodo} ${ruta}: ${r.status()} ${r.ok() ? "" : await r.text()}`);
    return r.json();
  }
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
  const zona = await zonaNegocioDeContacto(sql, ana.contact.id);
  const ahora = new Date();
  const enDias = (dias) => {
    const fecha = fechaCivilDelNegocio(ahora, zona, dias);
    assert.ok(fecha, `fecha civil inválida para la zona ${zona}`);
    return fecha;
  };
  const manana = enDias(1);
  if (SOLO === "filtros") {
    // Mínimo para los filtros: un envío de Ana, uno de Beto y otro de Beto con una dirección distinguible.
    const envio = (cliente, deliveryAddress) =>
      crear(cliente, { deliveryType: "domicilio", deliveryAddress, deliveryDate: manana });
    const a1 = await envio(ana, `Av. 9 de Octubre 123\nGuayaquil ${run}`);
    const b1 = await envio(beto, `Km 4 vía a la costa ${run}`);
    const corta = await envio(beto, `Km 2 ${run}`);
    const page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    const errores = [];
    page.on("pageerror", (error) => errores.push(String(error)));
    await page.goto(`${base}/orders?vista=envios`);
    await cerrarAvisoEsperando(page);
    const panel = page.getByRole("tabpanel", { name: "Envíos" });
    await panel.getByRole("list").first().waitFor();
    const buscadorEnvios = panel.getByRole("searchbox", { name: "Buscar por folio, cliente o dirección" });
    const chipSaldo = panel.getByRole("button", { name: "Con saldo", exact: true });
    const fila = (id) => panel.getByRole("listitem").filter({ hasText: folio(id) });
    await buscarCorrida({ panel, api, buscadorEnvios });
    for (const id of [a1, b1, corta]) await fila(id).waitFor();
    await recorridoFiltros({ page, panel, api, buscadorEnvios, chipSaldo, fila, a1, b1, corta });
    assert.deepEqual(errores, [], "sin errores de JavaScript en el escenario");
    console.log("✓ envios · escenario «filtros» (parcial: no sustituye la corrida completa)");
    fallo = false;
    break corrida;
  }
  const pasado = enDias(2);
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
  // Un día propio de CADA corrida (no fijo): con una base reutilizada, corridas anteriores no cuentan en la fila.
  const diaTrio = enDias(30 + (Date.now() % 3000));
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
  const buscadorEnvios = panel.getByRole("searchbox", { name: "Buscar por folio, cliente o dirección" });
  const chipSaldo = panel.getByRole("button", { name: "Con saldo", exact: true });
  await buscarCorrida({ panel, api, buscadorEnvios });
  const fila = (id) => panel.getByRole("listitem").filter({ hasText: folio(id) });
  for (const id of [a1, a2, a3, b1]) await fila(id).waitFor();
  assert.equal(await fila(retiro).count(), 0, "un pedido de retiro no aparece en Envíos");
  assert.equal(await fila(borrador).count(), 0, "un borrador no aparece en Envíos");
  const titulos = await panel.getByRole("heading", { level: 2 }).allInnerTexts();
  assert.ok(titulos.some((t) => /^Mañana/i.test(t)), `grupo Mañana en ${titulos}`);
  assert.ok(titulos.some((t) => /^Sin fecha/i.test(t)), `grupo Sin fecha en ${titulos}`);
  assert.ok(/^Sin fecha/i.test(titulos.at(-1)), "«Sin fecha» va al final");
  assert.match(await fila(a1).innerText(), new RegExp(`Ana Envíos ${run}[\\s\\S]*Guayaquil ${run}`));
  // Estados rotulados: «Pedido / Cobro / Envío» con icono y texto (el rótulo es solo para lector de pantalla).
  assert.match(await fila(a1).innerText(), /Pedido:\s+Confirmado\s+Cobro:\s+Por cobrar\s+Envío:\s+Por enviar/, "estados rotulados");
  assert.match(await fila(a1).innerText(), /Saldo\s+USD\s+10\.00/);
  assert.equal(await fila(a1).locator('input[type="date"], input[placeholder="AAAA-MM-DD"]').count(), 0, "la tarjeta ya no edita el día inline");
  assert.equal(await fila(a1).getByText(/Ver dirección completa|Agregar dirección/).count(), 0, "sin rótulos de dirección");
  // «Por cobrar» es el chip del estado de cobro (diseño del issue #14); ninguna otra leyenda de «cobrar».
  assert.doesNotMatch((await panel.innerText()).replace(/\bPor cobrar\b/g, ""), /cobrar/i, "Envíos no dice «cobrar» fuera del chip");

  // ── Tarjeta: nombre arriba; en la esquina derecha «⋮» en reposo y la casilla con selección; «Saldo» abajo ──
  // Las áreas se mantienen ≥ 44 px en pantalla también en «chico» (globals.css compensa el zoom).
  // elementFromPoint solo ve lo que está en pantalla: la tarjeta se lleva a la vista antes de medir.
  await fila(a1).scrollIntoViewIfNeeded();
  const acciones = (id) => fila(id).getByRole("button", { name: new RegExp(`^Acciones de ${folio(id)}, `) });
  const casillaDe = (id) => page.getByRole("checkbox", { name: `Seleccionar ${folio(id)}` });
  const todasLasCasillas = panel.locator('li[data-envio] input[type="checkbox"]');
  assert.ok((await estadoDeCasillas(todasLasCasillas)).every(enReposo), "en reposo las casillas ni se ven ni reciben el puntero");
  const areaPuntos = await areaEfectiva(acciones(a1));
  assert.ok(areaPuntos.ancho >= 43 && areaPuntos.alto >= 43, `área efectiva de «⋮» ≥ 44×44: ${JSON.stringify(areaPuntos)}`);
  const m1 = await fila(a1).evaluate(medidasB3);
  assert.equal(m1.botonesConMenu, 1, "un solo botón con menú");
  assert.ok(m1.areaAncho >= 43.99 && m1.areaAlto >= 43.99, `área de selección real de 44×44 (${m1.areaAncho}×${m1.areaAlto})`);
  assert.ok(m1.areaArribaDerecha && m1.nombreLibre && !m1.solapa, `casilla arriba a la derecha sin pisar nada: ${JSON.stringify(m1)}`);
  assert.ok(m1.accionesEnLaEsquina, "«⋮» ocupa la misma esquina que la casilla");
  assert.ok(Math.abs(m1.accionesAlto - m1.accionesAncho) <= 0.5 && m1.accionesAncho <= 36, `«⋮» de 32 px visibles (${m1.accionesAncho}×${m1.accionesAlto})`);
  assert.ok(m1.saldoAbajoDerecha && m1.rotuloSobreCifra, `«Saldo» sobre su cifra, abajo a la derecha: ${JSON.stringify(m1)}`);
  assert.ok(m1.chipsCompletos, `chips Pedido/Cobro/Envío completos: ${JSON.stringify(m1)}`);
  assert.ok(!m1.desborda, "la tarjeta no desborda");
  // Seleccionar enseña todas las casillas, oculta «⋮», no mueve ni redimensiona ninguna tarjeta y un clic es un cambio.
  const tarjetas = panel.locator("li[data-envio]");
  const cajasReposo = await cajasDe(tarjetas);
  await elegir(page, a1, { quieta: true });
  assert.equal(await todasLasCasillas.evaluateAll((cs) => cs.filter((c) => c.checked).length), 1);
  assert.ok((await estadoDeCasillas(todasLasCasillas)).every(aLaVista), "con una elegida todas enseñan su casilla");
  assert.equal(await panel.getByRole("button", { name: /^Acciones de / }).count(), 0, "con selección «⋮» se oculta");
  await page.waitForTimeout(250);
  assert.deepEqual(await cajasDe(tarjetas), cajasReposo, "seleccionar no cambia la caja de ninguna tarjeta");
  const areaCasilla = await areaEfectiva(casillaDe(a1).locator("xpath=ancestor::label"));
  assert.ok(areaCasilla.ancho >= 43 && areaCasilla.alto >= 43, `área táctil de la casilla ≥ 44×44: ${JSON.stringify(areaCasilla)}`);
  await casillaDe(a1).click();
  await sinSeleccion(panel);
  assert.ok((await estadoDeCasillas(todasLasCasillas)).every(enReposo), "al soltar la última vuelven «⋮» y el reposo");
  assert.equal(await acciones(a1).count(), 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, "1440: sin scroll horizontal");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, "1440: sin scroll horizontal");

  // ── Hover: la tarjeta suma sombra (como las de Pedidos) sin volverse botón; sin hover, ninguna ──
  const cajaT1 = await aVista(fila(a1));
  await page.mouse.move(cajaT1.x + 30, cajaT1.y + cajaT1.height - 4);
  await page.waitForTimeout(300);
  assert.notEqual(await fila(a1).evaluate((el) => getComputedStyle(el).boxShadow), "none", "hover: la tarjeta tiene sombra");
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  assert.equal(await fila(a1).evaluate((el) => getComputedStyle(el).boxShadow), "none", "sin hover: sin sombra");
  // El nombre es texto plano: sin fondo ni borde al pasar el cursor (no es un botón).
  const sobreNombre = await aVista(fila(a1).locator("span.truncate"));
  await page.mouse.move(sobreNombre.x + sobreNombre.width / 2, sobreNombre.y + sobreNombre.height / 2);
  await page.waitForTimeout(300);
  assert.deepEqual(await fila(a1).locator("span.truncate").evaluate((el) => {
    const c = getComputedStyle(el);
    return { fondo: c.backgroundColor, borde: c.borderTopWidth };
  }), { fondo: "rgba(0, 0, 0, 0)", borde: "0px" }, "el nombre no tiene fondo ni borde al pasar el cursor");
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);

  // ── Alturas iguales en la cuadrícula de escritorio; dirección recortada a 2 líneas ──
  const alturas = await panel.locator("li").evaluateAll((lis) => lis.map((li) => {
    const r = li.getBoundingClientRect();
    return { top: Math.round(r.top), alto: Math.round(r.height), folio: li.querySelector("span.truncate")?.textContent ?? "" };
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
  const escala = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
  // Dejar que termine cualquier transición antes de medir posiciones.
  await page.waitForTimeout(300);
  if (capturas) await page.screenshot({ path: join(capturas, "envios-1440-claro.png") });

  // ── Clic en el cuerpo de la tarjeta = elegir; la casilla alterna una sola vez; «⋮» solo abre su menú ──
  const contarElegidos = () => page.getByRole("checkbox", { name: /^Seleccionar PED-/ }).evaluateAll((cs) => cs.filter((c) => c.checked).length);
  // Margen derecho de la tarjeta (padding de 12 px), a media altura: no cae en ningún control ni en texto.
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
  await page.mouse.click(cuerpoA1.x, cuerpoA1.y);
  await casillaDe(a2).click();
  assert.equal(await contarElegidos(), baseEl + 2, "clic en la casilla de otra: alterna una sola vez");
  await casillaDe(a2).click();
  assert.equal(await contarElegidos(), baseEl + 1);
  await casillaDe(a1).click();
  assert.equal(await contarElegidos(), baseEl, "vuelve a 0");
  // Abrir el menú de «⋮» no selecciona; «Ver detalle» abre el pedido y, al cerrar, el foco vuelve al botón.
  const botonAcciones = acciones(a1);
  await botonAcciones.click();
  assert.equal(await botonAcciones.getAttribute("aria-expanded"), "true", "el botón abre el menú");
  assert.equal(await contarElegidos(), baseEl, "abrir el menú no cambia la selección");
  const menuA1 = page.getByRole("menu");
  await menuA1.getByRole("menuitem", { name: "Ver detalle", exact: true }).click();
  await page.getByRole("dialog", { name: "Pedido", exact: true }).waitFor();
  assert.equal(await contarElegidos(), baseEl, "Ver detalle no cambia la selección");
  assert.equal(await fila(a3).evaluate((el) => Math.round(el.getBoundingClientRect().height)), altoA3, "abrir el detalle no estira la tarjeta");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "Pedido", exact: true }).waitFor({ state: "detached" });
  assert.ok(await botonAcciones.evaluate((el) => el === document.activeElement), "al cerrar el detalle, el foco vuelve a «⋮»");
  await page.waitForTimeout(300);
  // Con texto seleccionado (arrastre sobre el nombre para copiar) el clic no alterna.
  const nombreA2 = await aVista(fila(a2).locator("span.truncate"));
  await page.mouse.move(nombreA2.x + 2, nombreA2.y + nombreA2.height / 2);
  await page.mouse.down();
  await page.mouse.move(nombreA2.x + nombreA2.width - 2, nombreA2.y + nombreA2.height / 2, { steps: 8 });
  await page.mouse.up();
  assert.notEqual(await page.evaluate(() => getSelection()?.toString() ?? ""), "", "el arrastre deja texto seleccionado");
  assert.equal(await casillaDe(a2).isChecked(), false, "con texto seleccionado, el clic no alterna");
  assert.equal(await contarElegidos(), baseEl);
  await page.evaluate(() => getSelection()?.removeAllRanges());
  // Con teclado: la casilla en reposo aparece con el foco (y aparta a «⋮»), con anillo; Tab sigue a «⋮».
  await casillaDe(a1).focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const anilloCasilla = await casillaDe(a1).evaluate((el) => ({
    enfoque: el.matches(":focus-visible"), anillo: getComputedStyle(el.nextElementSibling).boxShadow,
  }));
  assert.equal(anilloCasilla.enfoque, true, "casilla con foco por teclado");
  assert.notEqual(anilloCasilla.anillo, "none", "casilla: anillo de foco visible");
  assert.ok(aLaVista((await estadoDeCasillas(casillaDe(a1)))[0]), "con foco de teclado la casilla se ve");
  assert.equal(await botonAcciones.evaluate((el) => getComputedStyle(el.closest("div.absolute")).opacity), "0", "«⋮» se aparta bajo la casilla enfocada");
  await page.keyboard.press("Tab");
  const anilloAcciones = await botonAcciones.evaluate((el) => ({
    enfoque: document.activeElement === el && el.matches(":focus-visible"), anillo: getComputedStyle(el).boxShadow,
    opacidad: getComputedStyle(el.closest("div.absolute")).opacity,
  }));
  assert.equal(anilloAcciones.enfoque, true, "Tab lleva a «⋮» con foco visible");
  assert.notEqual(anilloAcciones.anillo, "none", "«⋮»: anillo de foco visible");
  assert.equal(anilloAcciones.opacidad, "1", "y «⋮» vuelve a verse");
  assert.equal(await fila(a1).getByRole("button", { name: /^Abrir / }).count(), 0, "el nombre ya no abre un botón");

  // ── Menú «Acciones ›» con teclado: Enter abre, flechas navegan, Escape cierra y devuelve el foco ──
  await botonAcciones.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menu").waitFor();
  assert.deepEqual(await menuA1.getByRole("menuitem").allInnerTexts(), ["Ver detalle", "Marcar En camino", "Llamar", "WhatsApp"], "elementos del menú");
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), "Ver detalle", "el foco entra al primer elemento");
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), "Marcar En camino");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), "WhatsApp", "ArrowUp da la vuelta");
  assert.match(await menuA1.getByRole("menuitem", { name: /^Llamar a / }).getAttribute("href"), /^tel:\+593\d+$/);
  assert.match(await menuA1.getByRole("menuitem", { name: /^WhatsApp a / }).getAttribute("href"), /^https:\/\/wa\.me\/593\d+$/);
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("menu").count(), 0, "Escape cierra el menú");
  assert.ok(await botonAcciones.evaluate((el) => el === document.activeElement), "Escape devuelve el foco al botón");
  assert.equal(await botonAcciones.getAttribute("aria-expanded"), "false");
  // Tocar fuera cierra el menú.
  await botonAcciones.click();
  await page.getByRole("menu").waitFor();
  await page.mouse.click(5, 5);
  assert.equal(await page.getByRole("menu").count(), 0, "un clic fuera cierra el menú");
  // «Marcar En camino» desde el menú: cambia solo el envío y deja la selección como estaba.
  const elegidosAntes = await contarElegidos();
  await botonAcciones.click();
  await page.getByRole("menu").getByRole("menuitem", { name: "Marcar En camino", exact: true }).click();
  await panel.getByRole("status").filter({ hasText: "Pedido marcado En camino." }).waitFor();
  await fila(a1).getByText("En camino", { exact: true }).waitFor();
  assert.equal(await estadoDe(a1), "confirmado", "el menú no cambia el estado del pedido");
  assert.equal((await api("GET", "/api/orders/shipments", undefined, 200)).orders.find((o) => o.id === a1).shipmentState, "en_camino");
  assert.equal(await contarElegidos(), elegidosAntes, "marcar desde el menú no toca la selección");
  await botonAcciones.click();
  await page.getByRole("menu").getByRole("menuitem", { name: "Volver a Por enviar", exact: true }).click();
  await panel.getByRole("status").filter({ hasText: "Pedido vuelto a Por enviar." }).waitFor();
  // Contacto sin teléfono y pedido sin dirección: «Sin teléfono» y «Falta la dirección» con el mismo espacio.
  const carla = await crearContacto(`Carla Envíos ${run}`, 3);
  const sinTel = await crear(carla, { deliveryType: "domicilio", deliveryAddress: `Provisional ${run}`, deliveryDate: diaTrio });
  await sql`update customer_order set delivery_address = null where id = ${sinTel}`;
  await sql`update contact set phone = null where id = ${carla.contact.id}`;
  await page.goto(`${base}/orders?vista=envios`);
  await cerrarAvisoEsperando(page);
  await panel.getByRole("list").first().waitFor();
  const totalConSinTel = (await api("GET", "/api/orders/shipments", undefined, 200)).orders.length;
  const propiosConSinTel = (await api("GET", `/api/orders/shipments?q=${encodeURIComponent(run)}`, undefined, 200)).orders.length;
  await panel.getByRole("searchbox", { name: "Buscar por folio, cliente o dirección" }).fill(run);
  await esperarSinCarga(panel);
  await panel.getByRole("status")
    .filter({ hasText: new RegExp(`^\\s*${propiosConSinTel} de ${totalConSinTel}\\s*$`) }).first().waitFor();
  await fila(sinTel).waitFor();
  assert.equal(await fila(sinTel).getByText("Falta la dirección", { exact: true }).count(), 1, "sin dirección: «Falta la dirección»");
  const colorFalta = await fila(sinTel).getByText("Falta la dirección", { exact: true }).evaluate((el) => getComputedStyle(el).color);
  assert.notEqual(colorFalta, await fila(sinTel).locator("span.truncate").evaluate((el) => getComputedStyle(el).color), "«Falta la dirección» va en ámbar");
  // La lista acumula pedidos: la tarjeta se lleva a la vista y se espera a que termine el desplazamiento antes del clic
  // (el menú se cierra con cualquier scroll; sin esto era intermitente con listas largas, ajeno a la barra de lote).
  await fila(sinTel).scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await acciones(sinTel).click();
  await page.getByRole("menu").waitFor();
  await page.getByRole("menu").getByRole("menuitem").nth(2).waitFor();
  assert.deepEqual((await page.getByRole("menu").getByRole("menuitem").allInnerTexts()).map((t) => t.trim()), ["Ver detalle", "Marcar En camino", "Sin teléfono"]);
  await page.keyboard.press("Escape");
  const mSin = await fila(sinTel).evaluate(medidasB3);
  const mCon = await fila(a1).evaluate(medidasB3);
  assert.equal(mSin.direccionAlto >= 18, true);
  assert.equal(mSin.accionesAncho, mCon.accionesAncho, "la columna de «Acciones ›» mide lo mismo con y sin dirección");
  assert.equal(await fila(sinTel).evaluate((el) => Math.round(el.getBoundingClientRect().height)),
    await fila(a1).evaluate((el) => Math.round(el.getBoundingClientRect().height)), "con y sin dirección, misma altura");

  // ── Menú: un solo ítem resaltado, anillo solo con teclado, sin cortarse en la última tarjeta ──
  const itemsMenu = () => page.getByRole("menu").getByRole("menuitem");
  const estiloItems = () => page.getByRole("menu").evaluate((m) => [...m.querySelectorAll("[role=menuitem]")].map((el) => {
    const c = getComputedStyle(el);
    return { texto: el.textContent.trim(), foco: document.activeElement === el, focoVisible: el.matches(":focus-visible"),
      fondo: c.backgroundColor, anillo: c.boxShadow };
  }));
  const resaltados = (est) => est.filter((i) => i.fondo !== "rgba(0, 0, 0, 0)");
  await acciones(a1).scrollIntoViewIfNeeded();
  await acciones(a1).click(); // con ratón
  await page.getByRole("menu").waitFor();
  let est = await estiloItems();
  assert.equal(est[0].foco, true, "al abrir, el foco entra al primer ítem");
  assert.equal(est[0].focoVisible, false, "abrir con ratón: sin :focus-visible");
  assert.equal(est[0].anillo, "none", "abrir con ratón: sin anillo");
  assert.equal(resaltados(est).length, 1, "abrir con ratón: un solo ítem resaltado");
  const cajaItem2 = await itemsMenu().nth(1).boundingBox();
  await page.mouse.move(cajaItem2.x + 20, cajaItem2.y + cajaItem2.height / 2);
  est = await estiloItems();
  assert.equal(est[1].foco, true, "el foco sigue al puntero");
  assert.equal(resaltados(est).length, 1, "ratón sobre otro ítem: un solo resaltado (sin doble resaltado)");
  assert.equal(est[1].anillo, "none", "ratón: sin anillo");
  assert.equal(est[0].fondo, "rgba(0, 0, 0, 0)", "el primer ítem ya no está resaltado");
  await page.keyboard.press("Escape");
  assert.ok(await acciones(a1).evaluate((el) => el === document.activeElement), "Escape devuelve el foco al «⋯»");
  // Con teclado: anillo fino en el ítem enfocado y, si luego el puntero pasa por otro, vuelve a mandar el puntero.
  await acciones(a1).focus();
  await page.keyboard.press("ArrowDown");
  await page.getByRole("menu").waitFor();
  est = await estiloItems();
  assert.equal(est[0].focoVisible, true, "teclado: :focus-visible real en el primer ítem");
  assert.notEqual(est[0].anillo, "none", "teclado: anillo visible");
  assert.equal(resaltados(est).length, 1, "teclado: un solo ítem resaltado");
  await page.keyboard.press("End");
  est = await estiloItems();
  assert.equal(est.at(-1).foco && est.at(-1).focoVisible, true, "Fin lleva al último ítem");
  await page.keyboard.press("Home");
  assert.equal((await estiloItems())[0].foco, true, "Inicio lleva al primero");
  await page.mouse.move(cajaItem2.x + 20, cajaItem2.y + cajaItem2.height / 2);
  est = await estiloItems();
  assert.equal(resaltados(est).length, 1, "teclado y luego puntero: un solo resaltado");
  await page.keyboard.press("Escape");
  // Última tarjeta: el menú se abre hacia arriba y queda dentro de la ventana.
  const lis = panel.locator("li[data-envio]");
  const ultimoId = await lis.last().getAttribute("data-envio");
  await lis.last().scrollIntoViewIfNeeded();
  await acciones(ultimoId).click();
  await page.getByRole("menu").waitFor();
  const cajaMenu = await page.getByRole("menu").boundingBox();
  const vp = page.viewportSize();
  assert.ok(cajaMenu.y >= 0 && cajaMenu.y + cajaMenu.height <= vp.height, `el menú de la última tarjeta no se corta (${JSON.stringify(cajaMenu)} en ${vp.height})`);
  await page.keyboard.press("Escape");

  const { TOTAL, M } = await recorridoFiltros({ page, panel, api, buscadorEnvios, chipSaldo, fila, a1, b1, corta });

  // ── Tarjetas del mismo ancho y misma altura por fila, a varios anchos ──
  const medidasTarjetas = [];
  for (const [ancho, alto] of [[1920, 1000], [1440, 900], [1100, 900], [768, 900], [390, 844], [360, 800]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(350);
    const m = await panel.locator("li[data-envio]").evaluateAll((lis) => {
      const r = lis.map((li) => li.getBoundingClientRect());
      const porFila = new Map();
      for (const x of r) { const k = [...porFila.keys()].find((t) => Math.abs(t - x.top) <= 1) ?? x.top; porFila.set(k, [...(porFila.get(k) ?? []), Math.round(x.height)]); }
      return {
        anchos: [...new Set(r.map((x) => Math.round(x.width * 10) / 10))], n: lis.length,
        alturasPorFila: [...porFila.values()].every((h) => new Set(h).size === 1),
        lista: document.querySelector(".envios-lista").clientWidth,
        desborde: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    medidasTarjetas.push({ ventana: ancho, ...m });
    assert.equal(m.anchos.length, 1, `${ancho}: todas las tarjetas miden lo mismo ${JSON.stringify(m)}`);
    assert.ok(m.alturasPorFila, `${ancho}: misma altura dentro de cada fila ${JSON.stringify(m)}`);
    assert.equal(m.desborde, 0, `${ancho}: sin desborde horizontal`);
  }
  console.log("(medidas) tarjetas de Envíos:", JSON.stringify(medidasTarjetas));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(350);

  // ── Conmutador Tarjetas | Tabla: solo iconos, aria-label, tooltip, selección compartida, vista recordada ──
  const conmutadorVista = panel.getByRole("radiogroup", { name: "Vista de envíos" });
  const btnTarjetas = conmutadorVista.getByRole("radio", { name: "Tarjetas", exact: true });
  const btnTabla = conmutadorVista.getByRole("radio", { name: "Tabla", exact: true });
  assert.equal(await btnTarjetas.getAttribute("aria-checked"), "true", "abre en Tarjetas");
  assert.equal(await btnTabla.getAttribute("aria-checked"), "false");
  assert.equal((await btnTarjetas.innerText()).trim(), "", "botones solo con icono");
  for (const b of [btnTarjetas, btnTabla]) {
    const r = await b.evaluate((el) => { const c = getComputedStyle(el); const q = el.getBoundingClientRect(); return { w: q.width, h: q.height, radio: c.borderTopLeftRadius }; });
    assert.ok(Math.abs(r.w - 44) <= 1 && Math.abs(r.h - 44) <= 1, `conmutador de 44×44 (${JSON.stringify(r)})`);
  }
  // Píldora de solo iconos: el activo lleva círculo con el tinte de marca; el inactivo, fondo transparente.
  const circuloActivo = btnTarjetas.locator("span[aria-hidden]").first();
  assert.ok(await circuloActivo.evaluate((el) => getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)"), "el activo lleva círculo con el tinte de marca");
  assert.equal(await btnTabla.locator("span[aria-hidden]").first().evaluate((el) => getComputedStyle(el).backgroundColor), "rgba(0, 0, 0, 0)", "el inactivo no lleva fondo");
  await btnTabla.hover();
  await page.waitForTimeout(700);
  // El tooltip es el que el propio botón describe (aria-describedby), no otro con el mismo texto.
  const idTooltip = await btnTabla.getAttribute("aria-describedby");
  assert.equal(await page.locator(`[id="${idTooltip}"]`).evaluate((el) => getComputedStyle(el).opacity), "1", "tooltip «Tabla» al pasar el cursor");
  await page.mouse.move(0, 0);
  await elegir(page, a1);
  await panel.getByText("1 seleccionado", { exact: true }).waitFor();
  await btnTabla.click();
  assert.equal(await btnTabla.getAttribute("aria-checked"), "true");
  const tabla = panel.getByRole("table");
  await tabla.waitFor();
  assert.deepEqual((await tabla.locator("th[scope=col]").allInnerTexts()).map((t) => t.trim()),
    ["", "Pedido", "Cliente", "Saldo", "Estados", "Dirección", "Día de despacho", "Acciones"], "columnas de la tabla (la primera es la casilla maestra)");
  assert.equal(await tabla.locator("tbody tr").count(), M, "una fila por envío");
  assert.equal(await page.getByRole("checkbox", { name: `Seleccionar ${folio(a1)}` }).isChecked(), true, "la selección se conserva al cambiar de vista");
  assert.equal(await panel.locator("li[data-envio]:visible").count(), 0, "en la tabla no se ven tarjetas (las ocultas por la preferencia siguen en el DOM)");
  await elegir(page, b1);
  await panel.getByText("2 seleccionados", { exact: true }).waitFor();
  // Maestra del encabezado: th scope=col de 44 px, «Seleccionar todos», parcial con 2 de M; la barra de lote va encima.
  const maestraTabla = tabla.locator("thead").getByRole("checkbox", { name: "Seleccionar todos", exact: true });
  assert.equal(await maestraTabla.count(), 1, "la tabla lleva la maestra en el encabezado");
  assert.equal(await tabla.locator('thead th[scope="col"]').first().evaluate((th) => Math.round(th.getBoundingClientRect().width)), 44, "columna de la maestra de 44 px");
  assert.equal(await maestraTabla.evaluate((el) => el.indeterminate), true, "tabla: maestra en estado parcial con 2 de M");
  assert.equal(await panel.getByRole("toolbar", { name: "Acciones de la selección" }).count(), 1, "la barra de lote está encima de la tabla");
  assert.equal(await panel.locator("label").filter({ hasText: /^\s*Seleccionar todos\s*$/ }).count(), 0, "sin fila fija «Seleccionar todos»");
  assert.equal(await panel.getByRole("checkbox", { name: "Seleccionar todos", exact: true }).count(), 1, "una sola «Seleccionar todos» (la del encabezado)");
  await maestraTabla.click();
  await panel.getByText(`${M} seleccionados`, { exact: true }).waitFor();
  assert.equal(await maestraTabla.isChecked(), true, "maestra marcada con todos");
  assert.equal(await maestraTabla.evaluate((el) => el.indeterminate), false);
  await maestraTabla.click();
  await sinSeleccion(panel);
  assert.equal(await maestraTabla.isChecked(), false, "maestra vacía sin selección");
  await elegir(page, a1);
  await elegir(page, b1);
  await panel.getByText("2 seleccionados", { exact: true }).waitFor();
  const filaTabla = (id) => tabla.locator(`tr[data-envio="${id}"]`);
  const cuerpoTabla = await aVista(filaTabla(a2).locator("td.te-dia"));
  await page.mouse.click(cuerpoTabla.x + cuerpoTabla.width - 3, cuerpoTabla.y + cuerpoTabla.height / 2);
  await panel.getByText("3 seleccionados", { exact: true }).waitFor();
  await page.getByRole("checkbox", { name: `Seleccionar ${folio(a2)}` }).uncheck();
  // El menú de una fila de la tabla funciona igual (portal).
  const accionesTabla = filaTabla(a1).getByRole("button", { name: new RegExp(`^Acciones de ${folio(a1)}, `) });
  await accionesTabla.click();
  await page.getByRole("menu").waitFor();
  await page.keyboard.press("Escape");
  assert.ok(await accionesTabla.evaluate((el) => el === document.activeElement), "tabla: Escape devuelve el foco al «⋯»");
  await page.reload();
  await cerrarAvisoEsperando(page);
  await panel.getByRole("table").waitFor();
  assert.equal(await btnTabla.getAttribute("aria-checked"), "true", "la vista Tabla se recuerda tras recargar");
  // La recarga empieza sin búsqueda: se vuelve al alcance de esta corrida.
  await buscadorEnvios.fill(run);
  await esperarSinCarga(panel);
  await panel.getByRole("status").filter({ hasText: new RegExp(`^\\s*${M} de ${TOTAL}\\s*$`) }).first().waitFor();
  // ── Umbral de 760 px del ÁREA DE CONTENIDO (`.envios-raiz`): conmutador, tabla y tarjetas se deciden con la misma medida ──
  // Con la preferencia «tabla» guardada: ≥ 760 px se ve la tabla; por debajo, solo tarjetas, sin conmutador (ni en el árbol
  // de accesibilidad ni en Tab), sin desborde y con el contador «N de M» a la derecha. La preferencia no se borra.
  const ajustarArea = async (objetivo) => {
    let ventana = objetivo + (page.viewportSize().width - (await areaDeContenido(panel)));
    for (let i = 0; i < 6; i++) {
      await page.setViewportSize({ width: Math.round(ventana), height: 900 });
      await page.waitForTimeout(300);
      const area = await areaDeContenido(panel);
      if (Math.abs(area - objetivo) < 1) return { ventana: Math.round(ventana), area };
      ventana += objetivo - area;
    }
    throw new Error(`No se pudo fijar el área de contenido en ${objetivo} px`);
  };
  const umbral = [];
  for (const objetivo of [1000, 800, 760, 759]) {
    const { ventana, area } = await ajustarArea(objetivo);
    const estado = { area_px: Math.round(area * 10) / 10, ventana, conmutador: false, tabla: false, tarjetas: 0 };
    estado.conmutador = await conmutadorVista.isVisible();
    estado.tabla = await tabla.isVisible();
    estado.tarjetas = await panel.locator("li[data-envio]:visible").count();
    if (area >= 760) {
      assert.equal(estado.conmutador, true, `área ${area}: el conmutador está`);
      assert.equal(estado.tabla, true, `área ${area}: la tabla se ve`);
      assert.equal(estado.tarjetas, 0, `área ${area}: las tarjetas que cede la tabla están ocultas`);
    } else {
      assert.equal(await conmutadorVista.count(), 0, `área ${area}: sin conmutador en el árbol de accesibilidad`);
      assert.equal(await panel.locator(".envios-conmutador").evaluate((el) => getComputedStyle(el).display), "none", `área ${area}: conmutador con display none`);
      // getByRole omite lo oculto: aquí se mide el botón en el DOM (sigue montado, con display: none).
      assert.equal(await panel.locator('.envios-conmutador [role="radio"][aria-label="Tabla"]').evaluate((el) => el.getClientRects().length), 0, `área ${area}: «Tabla» no es enfocable`);
      assert.equal(estado.tabla, false, `área ${area}: no hay tabla`);
      assert.equal(estado.tarjetas, M, `área ${area}: se ven las ${M} tarjetas`);
      assert.equal(await page.evaluate(() => localStorage.getItem("ferrychat.envios.vista")), "tabla", "la preferencia «tabla» sigue guardada");
      const contador = await panel.locator(".barra-pedidos p.bp-solo-estrecha").evaluate((p) => ({
        derecha: p.getBoundingClientRect().right, barra: p.closest(".barra-pedidos").getBoundingClientRect().right,
      }));
      assert.ok(Math.abs(contador.derecha - contador.barra) <= 1.5, `área ${area}: el contador queda a la derecha (${JSON.stringify(contador)})`);
      estado.contadorADerecha = Math.round((contador.barra - contador.derecha) * 10) / 10;
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `área ${area}: sin desborde horizontal`);
    }
    if (capturas) await page.screenshot({ path: join(capturas, `envios-area-${objetivo}-${area >= 760 ? "tabla" : "tarjetas"}.png`) });
    umbral.push(estado);
  }
  console.log("(medidas) umbral de 760 px del área de contenido de Envíos:", JSON.stringify(umbral));
  // 390 px de ventana: solo tarjetas, con la preferencia «tabla» guardada.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(350);
  assert.equal(await conmutadorVista.count(), 0, "390 px: sin conmutador");
  assert.equal(await panel.getByRole("table").count(), 0, "390 px: sin tabla");
  assert.equal(await panel.locator("li[data-envio]:visible").count(), M, "390 px: tarjetas");
  assert.equal(await panel.locator("[data-lote]").count(), 0, "390 px, sin selección, no hay barra de lote ni hueco reservado");
  assert.equal(await panel.getByRole("searchbox", { name: "Buscar por folio, cliente o dirección" }).isVisible(), true, "390 px el buscador ocupa su sitio");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, "390 px sin desborde horizontal");
  if (capturas) await page.screenshot({ path: join(capturas, "envios-390-tarjetas-con-preferencia-tabla.png") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(350);
  // Al ensanchar vuelve la tabla (la preferencia nunca se borró).
  assert.equal(await tabla.isVisible(), true, "al volver a 1440 px la tabla vuelve");
  await btnTarjetas.click();
  await panel.locator("li[data-envio]").first().waitFor();
  await sinSeleccion(panel);
  if (capturas) await page.screenshot({ path: join(capturas, "envios-1440-tarjetas-conmutador-visible.png") });

  // ── Barra de lote en la ranura de la barra de herramientas: sin hueco con 0, sin desplazamientos, mismo alto ──
  const botonImprimir = panel.locator('button[aria-label^="Imprimir etiquetas:"]');
  const botonMas = panel.getByRole("button", { name: "Más acciones", exact: true });
  const rectDe = (loc) => loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
  });
  const mismoRect = (a, b, texto) => {
    for (const k of ["x", "y", "w", "h"]) assert.ok(Math.abs(a[k] - b[k]) <= 0.5, `${texto}: ${k} ${a[k]} → ${b[k]}`);
  };
  const badge = panel.locator("[data-forma]");
  const conmutador = panel.getByRole("radiogroup", { name: "Vista de envíos" });
  const barraLote = panel.getByRole("toolbar", { name: "Acciones de la selección" });
  const maestraLote = panel.getByRole("checkbox", { name: "Seleccionar o quitar todos los visibles" });
  const botonTodos = panel.getByRole("button", { name: /^Seleccionar (todos|los \d+)$/ });
  const botonCancelar = panel.getByRole("button", { name: "Cancelar", exact: true });
  const primeraTarjeta = panel.locator("li[data-envio]").first();
  // Con 0 seleccionadas no existe NINGUNA barra de lote (ni hueco): se ve la barra de herramientas y nada más.
  assert.equal(await barraLote.count(), 0, "con 0 no hay barra de lote (toolbar)");
  assert.equal(await panel.locator("[data-lote]").count(), 0, "con 0 no hay barra de lote en el DOM");
  assert.equal(await panel.getByRole("group", { name: "Acciones de la selección" }).count(), 0, "con 0 no queda un grupo vacío reservado");
  for (const [nombre, loc] of [["Imprimir", botonImprimir], ["Más acciones", botonMas], ["Cancelar", botonCancelar], ["la maestra de la barra", maestraLote], ["Seleccionar todos", botonTodos]]) {
    assert.equal(await loc.count(), 0, `con 0 no existe ${nombre}`);
  }
  assert.equal(await buscadorEnvios.isVisible(), true, "con 0 se ve el buscador");
  assert.equal(await chipSaldo.isVisible(), true, "con 0 se ve «Con saldo»");
  assert.equal(await panel.getByRole("status").filter({ hasText: /^\s*\d+ de \d+\s*$/ }).first().isVisible(), true, "con 0 se ve el contador «N de M»");
  assert.equal(await panel.getByRole("status").filter({ hasText: "Sin selección" }).count(), 1, "región aria-live persistente: «Sin selección»");
  assert.equal(await panel.locator('[aria-live="polite"]').filter({ hasText: "Sin selección" }).count() >= 1, true, "aria-live polite para el recuento");
  // Con 0 no hay fila fija «Seleccionar todos» y las casillas de tarjeta están en reposo (en el DOM, sin verse ni puntero).
  const casillasTarjetas = panel.locator('li[data-envio] input[type="checkbox"]');
  assert.equal(await casillasTarjetas.count(), M, "una casilla por tarjeta");
  const reposo = await estadoDeCasillas(casillasTarjetas);
  assert.ok(reposo.every(enReposo), "con 0 seleccionadas ninguna casilla de tarjeta se ve");
  assert.ok(reposo.every((c) => c.ancho >= 43.99 && c.alto >= 43.99), `área de 44 px en cada casilla ${JSON.stringify(reposo[0])}`);
  assert.equal(await panel.getByRole("checkbox", { name: "Seleccionar todos", exact: true }).count(), 0, "sin fila fija «Seleccionar todos» (casilla)");
  assert.equal(await panel.locator("label").filter({ hasText: /Seleccionar todos/ }).count(), 0, "sin fila fija «Seleccionar todos» (etiqueta)");
  // Medidas de la ranura a varios anchos de escritorio/tableta (los móviles se miden en visitarFocoMovil).
  const medidasEscritorio = [];
  for (const [ancho, alto] of [[1440, 900], [1100, 900], [768, 900]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(350);
    medidasEscritorio.push(await medirRanura(page, panel, ancho));
  }
  console.log("(medidas) barra de lote en la ranura (escritorio):", JSON.stringify(medidasEscritorio));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(350);
  await page.locator(".envios-lista").evaluate((el) => { el.scrollTop = 0; }); // la lista acumula pedidos: se mide desde arriba
  await page.waitForTimeout(200);
  const rectVista0 = await rectDe(conmutador);
  const rectTarjeta0 = await rectDe(primeraTarjeta);
  const rectZona0 = await rectDe(panel.locator(".barra-pedidos"));
  const pintar = (loc) => loc.evaluate((el) => {
    const lienzo = document.createElement("canvas"); lienzo.width = lienzo.height = 1;
    const x = lienzo.getContext("2d");
    const como = (valor) => { x.clearRect(0, 0, 1, 1); x.fillStyle = valor; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
    const cs = getComputedStyle(el);
    return { fondo: como(cs.backgroundColor), texto: como(cs.color) };
  });
  const cromaticidad = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b);
  // Clic real en la tarjeta, devolviendo la lista a su sitio: lo que se mide es el efecto de la barra de lote.
  await elegir(page, a1, { quieta: true });
  await panel.getByText("1 seleccionado", { exact: true }).waitFor();
  await botonImprimir.waitFor({ state: "visible" });
  assert.equal(await botonImprimir.isDisabled(), false, "Imprimir habilitado con 1");
  assert.equal(await botonMas.isDisabled(), false, "Más acciones habilitado con 1");
  assert.equal(await botonImprimir.getAttribute("aria-label"), "Imprimir etiquetas: 1 pedido seleccionado");
  assert.equal(await badge.innerText(), "1");
  const imprimir1 = await pintar(botonImprimir);
  assert.ok(cromaticidad(imprimir1.fondo) >= 100, `con 1: Imprimir es la píldora primaria ${JSON.stringify(imprimir1.fondo)}`);
  assert.equal((await pintar(botonMas)).fondo[3], 0, "con 1: Más acciones es de contorno (fondo transparente)");
  mismoRect(await rectDe(conmutador), rectVista0, "el conmutador no se mueve al seleccionar");
  const rectTarjeta1 = await rectDe(primeraTarjeta);
  mismoRect(rectTarjeta1, rectTarjeta0, "la primera tarjeta no se desplaza al aparecer la barra (0 px)");
  assert.ok(Math.abs((await rectDe(panel.locator(".barra-pedidos"))).h - rectZona0.h) <= 2, "la zona de herramientas conserva su alto (±2 px)");
  console.log(`(medidas) zona de herramientas: alto ${rectZona0.h} px (igual con la barra de lote), desplazamiento de tarjetas ${Math.abs(rectTarjeta1.y - rectTarjeta0.y)} px`);
  // Con 1 de M: toolbar, maestra parcial, recuento, «Seleccionar todos» y «Cancelar».
  await barraLote.waitFor();
  assert.equal(await maestraLote.evaluate((el) => ({ i: el.indeterminate, c: el.checked })).then((x) => `${x.i}/${x.c}`), "true/false", "con 1 de M la maestra está en estado parcial");
  await botonTodos.waitFor({ state: "visible" });
  await botonCancelar.waitFor({ state: "visible" });
  assert.equal(await panel.getByText("1 seleccionado", { exact: true }).count(), 1, "el recuento es un único texto");
  assert.ok(Math.abs((await botonImprimir.evaluate((el) => el.getBoundingClientRect().height)) - 44) <= 1, "Imprimir mide 44 px");
  assert.ok(Math.abs((await botonMas.evaluate((el) => el.getBoundingClientRect().height)) - 44) <= 1, "Más acciones mide 44 px");
  // La tarjeta elegida conserva su borde primario aunque el cursor esté encima.
  const cajaE1 = await aVista(fila(a1));
  await page.mouse.move(cajaE1.x + 30, cajaE1.y + cajaE1.height - 4);
  await page.waitForTimeout(300);
  assert.equal(await fila(a1).evaluate((el) => getComputedStyle(el).borderTopColor), await botonImprimir.evaluate((el) => getComputedStyle(el).backgroundColor),
    "tarjeta elegida: el hover no cambia su borde primario");
  await page.mouse.move(0, 0);
  // Deseleccionar el último con el foco en la barra: se cierra «Más acciones», la barra de lote desaparece y el foco va al buscador.
  await botonMas.click();
  await panel.getByRole("button", { name: "Marcar En camino", exact: true }).waitFor();
  // Un clic real movería el foco antes: se comprueba que la casilla recibe el puntero y se pulsa sin moverlo.
  await page.getByRole("checkbox", { name: `Seleccionar ${folio(a1)}` }).click({ trial: true });
  await botonMas.focus();
  await page.getByRole("checkbox", { name: `Seleccionar ${folio(a1)}` }).evaluate((el) => el.click());
  await sinSeleccion(panel);
  assert.equal(await panel.getByRole("button", { name: "Marcar En camino", exact: true }).count(), 0, "al vaciar la selección se cierra Más acciones");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("type")), "search", "el foco, que estaba en la barra, vuelve al buscador");
  assert.equal(await botonImprimir.count(), 0, "al vaciar la selección Imprimir desaparece");
  await page.locator(".envios-lista").evaluate((el) => { el.scrollTop = 0; }); // el hover de arriba desplazó la lista a propósito
  await page.waitForTimeout(300);
  mismoRect(await rectDe(primeraTarjeta), rectTarjeta0, "al vaciar la selección las tarjetas vuelven a su sitio");
  mismoRect(await rectDe(conmutador), rectVista0, "ni el conmutador");

  // ── Barra de lote: maestra (parcial → todos → quitar), «Seleccionar todos», «Cancelar» y Escape ──
  await elegir(page, a1);
  await panel.getByText("1 seleccionado", { exact: true }).waitFor();
  await maestraLote.click(); // parcial → seleccionar todos los visibles
  await panel.getByText(`${M} seleccionados`, { exact: true }).waitFor();
  assert.equal(await maestraLote.isChecked(), true, "maestra marcada con todos");
  assert.equal(await maestraLote.evaluate((el) => el.indeterminate), false);
  await botonTodos.waitFor({ state: "hidden" }); // con todo marcado «Seleccionar todos» se oculta (tras la transición de 200 ms)
  await maestraLote.click(); // marcada → quitar
  await sinSeleccion(panel);
  await elegir(page, a1);
  await botonTodos.click();
  await panel.getByText(`${M} seleccionados`, { exact: true }).waitFor();
  await botonCancelar.click();
  await sinSeleccion(panel);
  assert.equal(await casillasTarjetas.evaluateAll((cs) => cs.filter((c) => c.checked).length), 0, "«Cancelar» vacía la selección");
  // Escape con el foco en la lista y en la barra; con «Más acciones» abierto, el primer Escape solo lo cierra.
  await elegir(page, a1);
  await panel.getByText("1 seleccionado", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await sinSeleccion(panel);
  await elegir(page, a1);
  await botonMas.click();
  await panel.getByRole("button", { name: "Marcar En camino", exact: true }).waitFor();
  await botonMas.focus();
  await page.keyboard.press("Escape");
  assert.equal(await botonMas.getAttribute("aria-expanded"), "false", "Escape cierra primero «Más acciones»");
  assert.equal(await panel.getByRole("button", { name: "Marcar En camino", exact: true }).count(), 0, "el panel de «Más acciones» se cierra");
  await panel.getByText("1 seleccionado", { exact: true }).waitFor();
  await maestraLote.focus();
  await page.keyboard.press("Escape");
  await sinSeleccion(panel);
  // Tab desde la casilla de una tarjeta llega al foco visible de los controles de la barra (maestra → Seleccionar todos → Imprimir → Más → Cancelar).
  await elegir(page, a1);
  await maestraLote.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab"); // con el teclado en uso, el foco se dibuja (:focus-visible)
  const ordenTab = [];
  for (let i = 0; i < 5; i++) {
    ordenTab.push(await page.evaluate(() => { const a = document.activeElement; return `${a?.getAttribute("aria-label") ?? a?.textContent?.trim()}|${a?.matches(":focus-visible")}`; }));
    await page.keyboard.press("Tab");
  }
  assert.ok(ordenTab.every((t) => t.endsWith("|true")), `foco visible en toda la barra ${ordenTab}`);
  assert.deepEqual(ordenTab.map((t) => t.split("|")[0]).filter((t) => /Cancelar|Imprimir|Más acciones|Seleccionar o quitar/.test(t)).length >= 4, true, `Tab recorre la barra: ${ordenTab}`);
  await botonCancelar.focus();
  await page.keyboard.press("Enter");
  await sinSeleccion(panel);

  // ── Marcar En camino sin tocar el estado del pedido (desde Más acciones) ──
  await elegir(page, a1);
  await panel.getByText("1 seleccionado", { exact: true }).waitFor();
  await botonMas.click();
  await panel.getByRole("button", { name: "Marcar En camino", exact: true }).click();
  await panel.getByRole("status").filter({ hasText: "1 pedido marcado En camino." }).waitFor();
  await fila(a1).getByText("En camino", { exact: true }).waitFor();
  assert.equal(await estadoDe(a1), "confirmado", "el estado del pedido no cambia");
  assert.equal((await api("GET", "/api/orders/shipments", undefined, 200)).orders.find((o) => o.id === a1).shipmentState, "en_camino");
  await panel.getByRole("button", { name: "Volver a Por enviar", exact: true }).click();
  await panel.getByRole("status").filter({ hasText: "1 pedido vuelto a Por enviar." }).waitFor();
  await fila(a1).getByText("Por enviar", { exact: true }).waitFor();
  await page.getByRole("checkbox", { name: `Seleccionar ${folio(a1)}` }).uncheck();
  await sinSeleccion(panel);
  assert.equal(await botonMas.count(), 0, "sin selección no hay «Más acciones» ni panel abierto");
  assert.equal(await panel.getByRole("button", { name: "Marcar En camino", exact: true }).count(), 0, "sin selección, el panel de acciones queda plegado");

  // ── Editar el día de despacho en bloque: pasa de grupo ──
  await elegir(page, b1);
  await panel.getByText("1 seleccionado", { exact: true }).waitFor();
  await botonMas.click();
  const dia = panel.getByLabel("Día de despacho de los pedidos elegidos");
  await dia.fill(pasado);
  await panel.getByRole("button", { name: "Aplicar día", exact: true }).click();
  await panel.getByRole("status").filter({ hasText: "Día de despacho cambiado en 1 pedido." }).waitFor();
  const ship = (await api("GET", "/api/orders/shipments", undefined, 200)).orders;
  assert.equal(ship.find((o) => o.id === b1).shipDate, pasado);
  assert.equal(await estadoDe(b1), "confirmado");
  assert.equal(ship.find((o) => o.id === a2).shipDate, null, "el día de otros pedidos no cambia");
  const grupoPasado = panel.getByRole("region").filter({ has: page.getByRole("heading", { level: 2, name: new RegExp(`^${new Date(`${pasado}T00:00:00Z`).toLocaleDateString("es", { weekday: "long", timeZone: "UTC" })}`, "i") }) });
  assert.ok((await grupoPasado.count()) >= 1);
  await page.getByRole("checkbox", { name: `Seleccionar ${folio(b1)}` }).uncheck();
  await sinSeleccion(panel);

  // ── En bloque: elegir dos y marcar En camino ──
  await elegir(page, a1);
  await elegir(page, a2);
  await panel.getByText("2 seleccionados", { exact: true }).waitFor();
  await botonMas.click();
  await panel.getByRole("button", { name: "Marcar En camino", exact: true }).click();
  await panel.getByRole("status").filter({ hasText: "2 pedidos marcados En camino." }).waitFor();
  const tras = (await api("GET", "/api/orders/shipments", undefined, 200)).orders;
  assert.deepEqual(tras.filter((o) => [a1, a2].includes(o.id)).map((o) => o.shipmentState), ["en_camino", "en_camino"]);
  assert.equal(tras.find((o) => o.id === b1).shipmentState, "pendiente");
  assert.deepEqual([await estadoDe(a1), await estadoDe(a2)], ["confirmado", "confirmado"]);
  await panel.getByRole("button", { name: "Volver a Por enviar", exact: true }).click();
  await panel.getByRole("status").filter({ hasText: "2 pedidos vuelto" }).waitFor();

  await visitarFocoMovil(ctx, [a1, b1]);
  console.log("(medidas) barra de lote en la ranura (móvil):", JSON.stringify(medidasMoviles));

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
  await page.getByRole("link", { name: "Volver al pedido" }).waitFor();
  assert.equal(await page.getByRole("link", { name: "Volver al pedido" }).getAttribute("href"),
    `/orders?pedido=${encodeURIComponent(a1)}&tab=entrega`, "desde Entrega, «Volver al pedido» reabre el cajón en Entrega");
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
  assert.equal(await page.getByRole("link", { name: "Volver al pedido" }).isVisible(), false);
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
  await panel2.getByRole("searchbox", { name: "Buscar por folio, cliente o dirección" }).fill(run);
  await esperarSinCarga(panel2);
  await panel2.getByRole("status").filter({ hasText: new RegExp(`^\\s*${M} de ${TOTAL}\\s*$`) }).first().waitFor();
  await panel2.getByRole("listitem").filter({ hasText: folio(a1) }).waitFor();
  const total = (await api("GET", `/api/orders/shipments?q=${encodeURIComponent(run)}`, undefined, 200)).orders.length;
  assert.equal(total, M, "los envíos de la corrida son los mismos antes de imprimir");
  await elegir(page, a1); // abre la barra de lote
  await panel2.getByRole("checkbox", { name: "Seleccionar o quitar todos los visibles" }).check();
  await panel2.getByText(`${total} ${total === 1 ? "seleccionado" : "seleccionados"}`, { exact: true }).waitFor();
  await panel2.getByRole("checkbox", { name: "Seleccionar o quitar todos los visibles" }).click(); // marcada → quitar: la barra desaparece (no se puede verificar el estado)
  await sinSeleccion(panel2);
  // La instancia de prueba acumula pedidos de otras corridas: se eligen solo los de esta.
  const todos = 3;
  for (const id of [a1, a2, b1]) await elegir(page, id);
  await panel2.getByText("3 seleccionados", { exact: true }).waitFor();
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
  await panel3.getByText("3 seleccionados", { exact: true }).waitFor();
  for (const id of [a1, a2, b1]) {
    assert.equal(await page.getByRole("checkbox", { name: `Seleccionar ${folio(id)}` }).isChecked(), true, `selección restaurada: ${folio(id)}`);
  }
  assert.equal(await page.evaluate(() => sessionStorage.getItem("ferrychat.envios.seleccion")), null, "la clave de selección se limpia al volver");
  // Sin selección guardada, el enlace avisa de que no se conservará; un origen desconocido cae a Pedidos.
  await page.goto(`${base}/imprimir/etiquetas?ids=${encodeURIComponent(a1)}&volver=envios`);
  await page.getByText("La selección de pedidos no se conservará al volver a Envíos.").waitFor();
  assert.equal(await page.getByRole("link", { name: "Volver a Envíos" }).getAttribute("href"), "/orders?vista=envios");
  await page.goto(`${base}/imprimir/etiquetas?ids=${encodeURIComponent(a1)}&volver=otro`);
  await page.getByRole("link", { name: "Volver a Pedidos" }).waitFor();
  assert.equal(await page.getByRole("link", { name: "Volver a Envíos" }).count(), 0);

  // ── Volver al pedido: el cajón se reabre en la misma pestaña y con el mismo folio ──
  await page.emulateMedia({ media: "screen" });
  await page.goto(`${base}/orders`);
  await page.getByRole("button", { name: new RegExp(folio(a1)) }).first().click().catch(async () => {
    await page.goto(`${base}/orders#pedido=${encodeURIComponent(a1)}`);
  });
  const cajonVuelta = page.getByRole("dialog", { name: "Pedido", exact: true });
  await cajonVuelta.getByRole("tab", { name: "Entrega", exact: true }).click();
  await cajonVuelta.getByRole("link", { name: "Imprimir etiqueta" }).click();
  await page.waitForURL(/\/imprimir\/etiquetas\?ids=.*volver=pedido/);
  await page.getByRole("link", { name: "Volver al pedido" }).click();
  await page.waitForURL(/\/orders/);
  const cajonVuelto = page.getByRole("dialog", { name: "Pedido", exact: true });
  await cajonVuelto.getByRole("tab", { name: "Entrega", exact: true, selected: true }).waitFor();
  await cajonVuelto.getByText(folio(a1)).first().waitFor();
  // Sin tab válida abre «Pedido»; valores manipulados nunca sacan de la app.
  await page.goto(`${base}/orders?pedido=${encodeURIComponent(a1)}&tab=zzz`);
  await page.getByRole("dialog", { name: "Pedido", exact: true }).getByRole("tab", { name: "Pedido", exact: true, selected: true }).waitFor();
  for (const malo of ["//evil.com", "javascript:alert(1)", "ord_inexistente%2F..%2F..", "https://evil.com"]) {
    await page.goto(`${base}/imprimir/etiquetas?ids=${encodeURIComponent(a1)}&volver=pedido&pedido=${malo.startsWith("ord_") ? malo : encodeURIComponent(malo)}&tab=entrega`);
    const href = await page.getByRole("link", { name: "Volver a Pedidos" }).getAttribute("href");
    assert.equal(href, "/orders", `retorno manipulado «${malo}» cae a Pedidos`);
  }
  await page.goto(`${base}/imprimir/etiquetas?ids=${encodeURIComponent(a1)}&volver=pedido&pedido=${encodeURIComponent(a1)}&tab=%2F%2Fevil.com`);
  assert.equal(await page.getByRole("link", { name: "Volver al pedido" }).getAttribute("href"),
    `/orders?pedido=${encodeURIComponent(a1)}&tab=pedido`, "pestaña inválida cae a «pedido»");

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
  await esperarSinCarga(tabPedidos);
  await tabPedidos.getByText(folio(a1)).first().waitFor();
  assert.equal(await tabPedidos.getByText(folio(b1)).count(), 0, "el buscador filtra por cliente");
  assert.ok((await tabPedidos.getByText(folio(a2)).count()) >= 1, "varios pedidos por cliente");
  await buscar.fill("");
  await esperarSinCarga(tabPedidos);
  await tabPedidos.getByText(folio(retiro)).first().waitFor();
  await tabPedidos.getByRole("combobox", { name: "Filtrar por estado" }).selectOption("borrador").catch(async () => {
    await tabPedidos.getByLabel("Filtrar por estado").selectOption("borrador");
  });
  await tabPedidos.getByText(folio(borrador)).first().waitFor();
  // 112 — Cambiar el filtro conserva las filas anteriores atenuadas (`aria-busy`) hasta que llega la respuesta.
  await esperarSinCarga(tabPedidos);
  assert.equal(await tabPedidos.getByText(folio(a1)).count(), 0, "el filtro por estado funciona");
  await tabPedidos.getByLabel("Filtrar por estado").selectOption({ index: 0 });
  await esperarSinCarga(tabPedidos);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/orders?conSaldo=true")),
    tabPedidos.getByRole("button", { name: "Con saldo", exact: true }).click(),
  ]);
  await esperarSinCarga(tabPedidos);
  await tabPedidos.getByText(folio(a1)).first().waitFor();
  assert.equal(await tabPedidos.getByText(folio(borrador)).count(), 0, "«Con saldo» excluye borradores");
  await tabPedidos.getByRole("button", { name: "Con saldo", exact: true }).click();
  await esperarSinCarga(tabPedidos);
  const vistas = tabPedidos.getByRole("radiogroup", { name: "Vista del listado" });
  assert.ok((await vistas.getByRole("radio").count()) >= 2, "la vista del listado es conmutable");
  await vistas.getByRole("radio").nth(1).click();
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

  // Página nueva: la anterior retiene la medición de fuentes a propósito.
  await instruccionesDeCobro({ page: await ctx.newPage(), api, crear, beto });
  console.log("✓ etiquetas: instrucciones de cobro, saldo vigente y permiso");

  // ── Un pedido entregado deja Envíos ──
  await api("PATCH", `/api/orders/${a2}/status`, { status: "preparando" }, 200);
  assert.ok((await api("GET", "/api/orders/shipments", undefined, 200)).orders.some((o) => o.id === a2), "Preparando sigue en Envíos");
  await api("PATCH", `/api/orders/${a2}/status`, { status: "entregado" }, 200);
  assert.ok(!(await api("GET", "/api/orders/shipments", undefined, 200)).orders.some((o) => o.id === a2), "Entregado sale de Envíos");
  await api("PATCH", "/api/orders/shipments", { orderIds: [a2], shipmentState: "en_camino" }, 409);

  console.log("✓ envios");
  fallo = false;
} finally {
  if (fallo && SOLO) console.error(`✗ envios · escenario «${SOLO}» FALLÓ`);
  await sql.end({ timeout: 2 }).catch(() => {});
  await cerrarNavegador(browser, { fallo, nombre: "envios" });
}
