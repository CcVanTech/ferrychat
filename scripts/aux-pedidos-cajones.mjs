/** Recorridos del spec 082, invocados únicamente por e2e-pedidos.mjs. */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const CLAVE_VISTA = "ferrychat.pedidos.cajon-vista";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const escapar = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const boton = (raiz, name) => raiz.getByRole("button", { name, exact: typeof name === "string" });
const status = (raiz, texto) => raiz.getByRole("status").filter({ hasText: texto });
const articulos = (cajon) => cajon.getByRole("region", { name: "Artículos", exact: true });
const titulo = (cajon, a) => articulos(cajon).getByText(a.name, { exact: true });
const listaArticulos = (cajon) => articulos(cajon).getByRole("list", { name: /^Artículos (?:del|en el) pedido$/ });
const fila = (cajon, a) => listaArticulos(cajon).getByRole("listitem")
  .filter({ has: cajon.page().getByText(a.name, { exact: true }) });
const campo = (cajon, a) => articulos(cajon).getByRole("textbox", { name: new RegExp(`^Cantidad de ${escapar(a.name)}(?: en .+)?$`) });
// Desde la fila de Lista final, el «chip» es el lápiz de cantidad (mismo nombre accesible, sin «×N»).
const chip = (cajon, a) => boton(articulos(cajon), new RegExp(`^Cambiar cantidad de ${escapar(a.name)}:`));
const casilla = (cajon, a, marcada = false) =>
  articulos(cajon).getByRole("button", { name: `${marcada ? "Quitar selección de" : "Seleccionar"} ${a.name}`, exact: true, pressed: marcada });
const vistas = (cajon) => {
  const grupo = articulos(cajon).getByRole("group", { name: "Vista de la lista", exact: true });
  return {
    comoda: boton(grupo, "Vista cómoda (con imagen)"),
    lista: boton(grupo, "Vista lista (compacta, sin imagen)"),
  };
};
const agregar = (cajon) => boton(cajon, /^(?:Agregar(?: artículos)?|Buscar en catálogo(?: y agregar artículos)?)$/);

/**
 * El aviso flotante de «clientes esperando» puede aparecer en cualquier momento y
 * tapar el pie del cajón («Crear borrador»). Si está, se cierra antes de pulsar;
 * no se cambia la app para esto.
 */
/**
 * 112 — Al cambiar búsqueda o filtro las filas anteriores siguen visibles atenuadas
 * (`aria-busy` + `inert`) hasta que llega la respuesta; `elementFromPoint` y los
 * clics no ven las filas viejas. Espera a que el ámbito (el panel o la página)
 * quede sin ninguna región `aria-busy`: primero a que el aviso se encienda (el
 * debounce de búsqueda lo enciende ~150 ms después de teclear) y luego a que se
 * apague. Sin tiempos fijos; solo topes de espera.
 */
export async function esperarSinCarga(ambito, { aparecer = 2000, total = 30000 } = {}) {
  const ocupado = ambito.locator('[aria-busy="true"]');
  await ocupado.first().waitFor({ state: "attached", timeout: aparecer }).catch(() => {});
  let limite = Date.now() + total;
  while ((await ambito.locator('[aria-busy="true"]').count()) > 0) {
    if (Date.now() > limite) throw new Error("La lista sigue ocupada (aria-busy)");
    await ambito.locator('[aria-busy="true"]').first().waitFor({ state: "detached", timeout: Math.max(1, limite - Date.now()) });
    limite = Date.now() + total;
  }
}

export async function cerrarAvisoEsperando(page) {
  const aviso = page.getByRole("alertdialog");
  if (await aviso.isVisible().catch(() => false)) {
    // `click()` del DOM y no del puntero: dentro de un modal el aviso queda bajo la capa y el puntero no lo alcanza.
    await aviso.getByRole("button", { name: "Cerrar el aviso" }).evaluate((b) => b.click());
    await aviso.waitFor({ state: "hidden" }).catch(() => {});
  }
}

/** Casillas de esquina de tarjeta: cómo se ven y si reciben el puntero (lo decide su `<label>`). */
export const estadoDeCasillas = (casillas) => casillas.evaluateAll((cs) => cs.map((c) => {
  const label = c.closest("label") ?? c;
  const css = getComputedStyle(label);
  const r = label.getBoundingClientRect();
  return { opacidad: css.opacity, puntero: css.pointerEvents, ancho: r.width, alto: r.height };
}));
export const enReposo = (e) => e.opacidad === "0" && e.puntero === "none";
export const aLaVista = (e) => e.opacidad === "1" && e.puntero !== "none";

/** Caja de cada elemento (tarjeta o miniatura), sin desplazar nada: para exigir que seleccionar no mueve ni redimensiona. */
export const cajasDe = (elementos) => elementos.evaluateAll((els) => els.map((el) => {
  const r = el.getBoundingClientRect();
  return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10);
}));

/**
 * Lado del área que de verdad recibe el clic alrededor del centro de un control (incluye pseudo-elementos),
 * barriendo con `elementFromPoint`. El elemento debe estar en pantalla.
 */
export const areaEfectiva = (control) => control.evaluate((el) => {
  const r = el.getBoundingClientRect();
  const cx = r.x + r.width / 2; const cy = r.y + r.height / 2;
  const dentro = (x, y) => { const golpe = document.elementFromPoint(x, y); return Boolean(golpe && el.contains(golpe)); };
  const extension = (dx, dy) => { let d = 0; while (d < 60 && dentro(cx + dx * d, cy + dy * d)) d += 0.5; return d - 0.5; };
  const [izq, der, arriba, abajo] = [extension(-1, 0), extension(1, 0), extension(0, -1), extension(0, 1)];
  return { ancho: izq + der, alto: arriba + abajo, izquierda: cx - izq, derecha: cx + der };
});

export async function abrirCatalogo(page, cajon) {
  await agregar(cajon).click();
  const catalogo = page.getByRole("dialog", { name: "Buscar en catálogo", exact: true });
  await catalogo.waitFor();
  return catalogo;
}

async function vistaActiva(cajon, esperada) {
  const { comoda, lista } = vistas(cajon);
  await (esperada === "comoda" ? comoda : lista).and(cajon.locator('[aria-pressed="true"]')).waitFor();
  assert.deepEqual([await comoda.getAttribute("aria-pressed"), await lista.getAttribute("aria-pressed")],
    esperada === "comoda" ? ["true", "false"] : ["false", "true"]);
}

async function foco(control) {
  await control.and(control.page().locator(":focus")).waitFor({ timeout: 2000 });
}

async function cantidadEnCampo(campo, cantidad) {
  await campo.and(campo.page().locator(`input[value="${cantidad}"]`)).waitFor({ timeout: 2000 });
  assert.equal(await campo.inputValue(), String(cantidad));
}

async function cantidadEnChip(cajon, a, n) {
  const control = chip(cajon, a);
  await control.and(boton(cajon, `Cambiar cantidad de ${a.name}: ${n} pieza${n === 1 ? "" : "s"}`)).waitFor();
  // Vista Lista: la cantidad es texto simple («3 piezas») junto al lápiz; con el editor abierto el texto se oculta.
  if ((await control.getAttribute("aria-expanded")) !== "true") {
    const texto = await fila(cajon, a).textContent();
    assert(texto.includes(`${n} pieza${n === 1 ? "" : "s"}`), `La fila debe decir «${n} pieza(s)»: ${texto}`);
  }
}

async function ordenVisible(cajon, esperado) {
  const filas = listaArticulos(cajon).getByRole("listitem");
  for (const a of esperado) await fila(cajon, a).waitFor();
  assert.equal(await filas.count(), esperado.length);
  const textos = await filas.allTextContents();
  esperado.forEach((a, i) => assert(textos[i].includes(a.name), `Orden visual: se esperaba ${a.name} en la posición ${i + 1}; DOM: ${JSON.stringify(textos.map((t) => t.slice(0, 40)))}`));
}

async function sinSeleccion(cajon) {
  await boton(cajon, "Quitar").waitFor({ state: "detached" });
  assert.equal(await status(cajon, /\d+ seleccionados?/).count(), 0, "La barra vacía no debe quedar en el DOM");
}

/** Selecciona un renglón con un clic real: en Lista, su casilla; en Tarjetas en reposo, el cuerpo de la tarjeta. */
async function elegirRenglon(cajon, a) {
  const control = casilla(cajon, a);
  await control.waitFor({ state: "attached" });
  if (enReposo((await estadoDeCasillas(control))[0])) await titulo(cajon, a).click();
  else await control.click();
  await casilla(cajon, a, true).waitFor();
}

async function estiloFila(control) {
  return control.evaluate((el) => {
    const css = getComputedStyle(el);
    const lado = [
      css.borderLeftWidth,
      css.borderLeftWidth === "0px" ? "" : css.borderLeftColor,
      css.boxShadow.includes("inset") ? css.boxShadow : "",
      ...["::before", "::after"].map((pseudo) => {
        const p = getComputedStyle(el, pseudo);
        return p.content === "none" || p.content === "normal"
          ? "" : [p.position, p.left, p.width, p.backgroundColor, p.borderLeftWidth].join("|");
      }),
    ];
    return { fondo: css.backgroundColor, lado, ancho: el.offsetWidth, alto: el.offsetHeight };
  });
}

async function probarCantidadComoda(cajon, a, ok) {
  const input = campo(cajon, a);
  const mas = boton(fila(cajon, a), new RegExp(`^Agregar uno.*${escapar(a.name)}`));
  const menos = boton(fila(cajon, a), new RegExp(`^Quitar uno.*${escapar(a.name)}`));
  assert(await menos.isDisabled(), "No se debe bajar de 1");
  assert.equal(await fila(cajon, a).getByText(/c\/u/).count(), 0);
  await mas.click();
  await foco(mas);
  await cantidadEnCampo(input, 2);
  await fila(cajon, a).getByText(/c\/u/).waitFor();
  await menos.click();
  await foco(input); // «−» se ha deshabilitado
  await cantidadEnCampo(input, 1);
  await input.fill("9a23456");
  assert.match(await input.inputValue(), /^\d{1,4}$/);
  await input.press("Enter");
  await cantidadEnCampo(input, 4);
  await foco(input);
  assert(await mas.isDisabled(), "No se debe superar la existencia");
  await fila(cajon, a).getByText("Máx. 4", { exact: true }).waitFor();
  await input.press("ArrowDown");
  await cantidadEnCampo(input, 3);
  await input.press("ArrowUp");
  await cantidadEnCampo(input, 4);
  await input.fill("");
  await input.press("Enter");
  await cantidadEnCampo(input, 4);
  await escenario(ok, "082 D2/K3 Nuevo: Esc restaura la cantidad anterior y deja abierto el cajón", async () => {
    await input.fill("2");
    await input.press("Escape");
    await cantidadEnCampo(input, 4);
    assert(!await input.evaluate((el) => el === document.activeElement), "Esc debe soltar el foco, no cerrar el cajón");
  });
  await input.fill("2");
  await input.press("Enter");
  await cantidadEnCampo(input, 2);
}

/** 085 — Geometría real de las piezas compartidas; capturas opcionales en ambos temas. */
async function probarTarjetaCompartida(articulo, control, a, ancho) {
  const miniatura = await articulo.locator("img").locator("xpath=..").boundingBox();
  const caja = await articulo.boundingBox();
  const cas = await control.boundingBox();
  const stepper = await articulo.getByRole("group", { name: /^Cantidad:/ }).boundingBox();
  const texto = await articulo.locator("p[title]").evaluate((el) => ({
    nombre: el.title, alto: el.clientHeight, altoLinea: parseFloat(getComputedStyle(el).lineHeight),
    overflow: getComputedStyle(el).textOverflow, izquierda: el.getBoundingClientRect().left,
    arriba: el.getBoundingClientRect().top, ancho: el.clientWidth,
  }));
  assert.equal(texto.nombre, a.name);
  assert.equal(texto.overflow, "clip", "El nombre en Tarjetas no lleva elipsis");
  assert(texto.alto > texto.altoLinea, `El nombre largo ocupa varias líneas a ${ancho}px`);
  assert.deepEqual([miniatura.width, miniatura.height], [56, 56], "Miniatura de 56 × 56 px");
  assert(miniatura.x + miniatura.width <= texto.izquierda && texto.arriba < miniatura.y + miniatura.height && texto.arriba + texto.alto > miniatura.y,
    "Miniatura a la izquierda del nombre en la misma fila");
  assert.deepEqual([Math.round(cas.width), Math.round(cas.height)], [44, 44], "Área de selección real de 44 × 44");
  assert.equal(Math.round((await control.locator("span[aria-hidden]").boundingBox()).width), 22);
  assert(cas.x + cas.width <= caja.x + caja.width && caja.x + caja.width - (cas.x + cas.width) <= 6 && cas.y >= caja.y && cas.y - caja.y <= 6,
    `Casilla arriba a la derecha de la tarjeta: ${JSON.stringify({ cas, caja })}`);
  // Las líneas de texto (no la caja del párrafo) respetan la casilla visible de 22 px.
  const marca = await control.locator("span[aria-hidden]").boundingBox();
  const lineas = await articulo.locator("p[title]").evaluate((el) => {
    // Solo el nombre visible: el prefijo para lector de pantalla («En el pedido: ») no se pinta.
    return [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).flatMap((n) => {
      const rango = document.createRange(); rango.selectNodeContents(n);
      return [...rango.getClientRects()].map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height }));
    });
  });
  assert(lineas.every((l) => l.x + l.width <= marca.x + 0.5 || l.y >= marca.y + marca.height - 0.5) && cas.y + cas.height <= stepper.y + 0.5,
    `La casilla no pisa el nombre ni el stepper: ${JSON.stringify({ marca, lineas, stepper })}`);
  assert(Math.abs(stepper.x - miniatura.x) <= 2 && stepper.width < caja.width && stepper.y >= miniatura.y + miniatura.height,
    `Stepper compacto alineado con el borde de la foto: ${JSON.stringify({ stepper, miniatura })}`);
  assert(await articulo.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), "Tarjeta sin desborde");
}

async function probarPiezasCompartidas(page, cajon, a) {
  const carpeta = process.env.E2E_PEDIDOS_CAPTURAS;
  if (carpeta) await mkdir(carpeta, { recursive: true });
  const html = page.locator("html");
  const temaAnterior = await html.getAttribute("data-theme");
  const presetAnterior = await html.getAttribute("data-tema");
  const aplicarTema = ([tema, preset]) => html.evaluate((el, [t, p]) => {
    if (t === null) delete el.dataset.theme; else el.dataset.theme = t;
    if (p === null) delete el.dataset.tema; else el.dataset.tema = p;
  }, [tema, preset]);
  const capturar = async (dialogo, nombre, ancho) => {
    if (!carpeta) return;
    for (const tema of ["light", "dark"]) {
      await aplicarTema([tema, tema === "dark" ? "noche" : "menta"]);
      await dialogo.screenshot({ animations: "disabled", path: join(carpeta, `085-${nombre}-${ancho}-${tema}.png`) });
    }
    await aplicarTema([temaAnterior, presetAnterior]);
  };
  const { width, height } = page.viewportSize();
  try {
    for (const ancho of [375, 1440]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      const catalogo = await abrirCatalogo(page, cajon);
      try {
        await boton(catalogo, "Ver en rejilla").click();
        await catalogo.getByRole("searchbox", { name: "Buscar artículo" }).fill(a.sku);
        const tarjeta = catalogo.getByRole("list", { name: "Artículos del catálogo" }).getByRole("listitem")
          .filter({ has: boton(page, `Agregar ${a.name}`) });
        const agregarA = boton(tarjeta, `Agregar ${a.name}`);
        await tarjeta.locator("img").waitFor();
        assert.equal(await agregarA.getAttribute("aria-pressed"), "true");
        await probarTarjetaCompartida(tarjeta, agregarA, a, ancho);
        assert(await catalogo.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), "Catálogo sin desborde");
        await capturar(catalogo, "catalogo-tarjetas", ancho);
      } finally {
        await boton(catalogo, "Cerrar catálogo").click();
        await catalogo.waitFor({ state: "hidden" });
      }
      for (const [vista, nombre] of [["comoda", "tarjetas"], ["lista", "lista"]]) {
        await vistas(cajon)[vista].click();
        await vistaActiva(cajon, vista);
        const articulo = fila(cajon, a);
        const control = casilla(cajon, a);
        if (vista === "comoda") {
          await articulo.getByText(`Stock ${a.stock}`, { exact: false }).waitFor();
          await probarTarjetaCompartida(articulo, control, a, ancho);
        } else {
          const [caja, cas] = await Promise.all([articulo.boundingBox(), control.boundingBox()]);
          const nombre = await titulo(cajon, a).boundingBox();
          const pseudo = await control.evaluate((el) => Math.abs(parseFloat(getComputedStyle(el, "::before").left)));
          assert.equal(cas.width, 18);
          // Spec 082 §C3: en la Lista del cajón la casilla va en la columna derecha de 44 px, tras el título.
          assert(cas.width + 2 * pseudo >= 44 && cas.x >= nombre.x + nombre.width && cas.x + cas.width <= caja.x + caja.width,
            "Casilla a la derecha dentro de la fila, con área táctil de 44 px");
        }
        if (carpeta) await articulo.scrollIntoViewIfNeeded();
        await capturar(cajon, `cajon-${nombre}`, ancho);
      }
    }
  } finally {
    await aplicarTema([temaAnterior, presetAnterior]);
    await page.setViewportSize({ width, height });
    await vistas(cajon).comoda.click();
  }
}

async function probarEditorLista(page, cajon, a, b) {
  const control = casilla(cajon, a, true);
  await control.focus();
  await page.keyboard.press("Tab");
  await foco(chip(cajon, a));
  assert(await chip(cajon, a).evaluate((el) => {
    const css = getComputedStyle(el);
    return el.matches(":focus-visible") && (css.boxShadow !== "none" || css.outlineStyle !== "none");
  }), "Al tabular se debe ver el foco en el chip");
  await page.keyboard.press("Space");
  assert.equal(await chip(cajon, a).getAttribute("aria-expanded"), "true");
  await foco(campo(cajon, a));
  assert(await campo(cajon, a).evaluate((el) => el.selectionStart === 0 && el.selectionEnd === el.value.length),
    "Al abrir el editor se selecciona la cantidad");
  await chip(cajon, b).click();
  await campo(cajon, b).waitFor();
  assert.equal(await chip(cajon, a).getAttribute("aria-expanded"), "false");
  assert.equal(await campo(cajon, a).count(), 0);
  await chip(cajon, b).click();
  await foco(chip(cajon, b));
  assert.equal(await chip(cajon, b).getAttribute("aria-expanded"), "false");
  // Con todos los editores cerrados se tabula de casilla a chip a la fila siguiente.
  await casilla(cajon, a, true).focus();
  await page.keyboard.press("Tab");
  await foco(chip(cajon, a));
  await page.keyboard.press("Tab");
  await foco(casilla(cajon, b));
  await chip(cajon, a).click();
}

async function quitarYDeshacer(cajon, todos, mensaje, restantes, vistaTrasQuitar) {
  await boton(cajon, "Quitar").press("Enter");
  // AvisoDeshacer puede vivir en un portal, no forzar que sea hijo del diálogo.
  const aviso = status(cajon.page(), mensaje);
  await aviso.waitFor();
  await ordenVisible(cajon, restantes);
  await sinSeleccion(cajon);
  if (vistaTrasQuitar) await vistas(cajon)[vistaTrasQuitar].press("Space");
  await boton(aviso, "Deshacer").press("Space");
  await aviso.waitFor({ state: "detached" });
  await ordenVisible(cajon, todos);
  await sinSeleccion(cajon);
}

async function abrirNuevo(page, base, contacto, prepararVista = false) {
  await page.goto(`${base}/orders`, { waitUntil: "domcontentloaded" });
  if (prepararVista) await page.evaluate((clave) => localStorage.setItem(clave, "valor-roto"), CLAVE_VISTA);
  await boton(page, "Nuevo pedido").click();
  const cajon = page.getByRole("dialog", { name: "Nuevo pedido", exact: true });
  await cajon.getByRole("searchbox", { name: "Buscar cliente" }).fill(contacto);
  // Un contacto con WhatsApp incluye el teléfono en el nombre accesible del botón.
  await cajon.getByRole("list", { name: "Contactos", exact: true }).getByRole("button")
    .filter({ has: page.getByText(contacto, { exact: true }) }).click();
  return cajon;
}

/** Agrega con un clic real: en Lista, la casilla (siempre a la vista); en rejilla, la tarjeta (la casilla está en reposo). */
async function agregarEnCatalogo(page, catalogo, a) {
  const control = boton(catalogo, `Agregar ${a.name}`);
  await control.waitFor({ state: "attached" });
  if (enReposo((await estadoDeCasillas(control))[0])) {
    await catalogo.getByRole("list", { name: "Artículos del catálogo" }).getByRole("listitem")
      .filter({ has: boton(page, `Agregar ${a.name}`) }).locator("p[title]").click();
  } else await control.click();
  await control.and(page.locator('[aria-pressed="true"]')).waitFor();
}

/** Issue #14 — Rejilla del catálogo: tocar la tarjeta agrega 1; la casilla se ve solo en las agregadas y quita. */
async function probarTarjetaDelCatalogo(page, cajon, a) {
  const catalogo = await abrirCatalogo(page, cajon);
  await boton(catalogo, "Ver en rejilla").click();
  await catalogo.getByRole("searchbox", { name: "Buscar artículo" }).fill(a.sku);
  const control = boton(catalogo, `Agregar ${a.name}`);
  const tarjeta = catalogo.getByRole("list", { name: "Artículos del catálogo" }).getByRole("listitem")
    .filter({ has: boton(page, `Agregar ${a.name}`) });
  await page.mouse.move(0, 0);
  assert(enReposo((await estadoDeCasillas(control))[0]), "Fuera del pedido la casilla no se ve ni recibe el puntero");
  const caja = await tarjeta.locator("p[title]").boundingBox();
  await tarjeta.locator("p[title]").click();
  await control.and(page.locator('[aria-pressed="true"]')).waitFor();
  assert(aLaVista((await estadoDeCasillas(control))[0]), "Agregada, la casilla se ve");
  assert.equal(await campo(catalogo, a).count(), 0);
  assert.equal(await tarjeta.getByRole("textbox").inputValue(), "1", "Un toque agrega una unidad");
  assert.deepEqual(await tarjeta.locator("p[title]").boundingBox(), caja, "Agregar no mueve el nombre");
  await control.click();
  await control.and(page.locator('[aria-pressed="false"]')).waitFor();
  await boton(catalogo, "Ver en lista").click();
  await boton(catalogo, "Cerrar catálogo").click();
  await catalogo.waitFor({ state: "hidden" });
}

async function agregarArticulos(page, cajon, items) {
  const catalogo = await abrirCatalogo(page, cajon);
  for (const a of items) {
    await catalogo.getByRole("searchbox", { name: "Buscar artículo" }).fill(a.sku);
    await agregarEnCatalogo(page, catalogo, a);
  }
  await boton(catalogo, "Listo").click();
}

/**
 * Issue #14 — Tarjetas del cajón: la casilla está en la esquina derecha, invisible y sin puntero en reposo; con ≥ 1
 * seleccionada se ve en todas; tocar la tarjeta alterna (un clic = un cambio); nada cambia de caja ni de miniatura;
 * Escape y «Cancelar» limpian sin cerrar el cajón. Empieza y termina sin selección.
 */
async function probarSeleccionEnTarjetas(page, cajon, items) {
  const [a, b] = items;
  const tarjetas = listaArticulos(cajon).getByRole("listitem");
  const casillas = tarjetas.locator("button[aria-pressed]");
  const marcadas = () => casillas.evaluateAll((bs) => bs.filter((x) => x.getAttribute("aria-pressed") === "true").length);
  const fotos = () => tarjetas.locator("p[title]").evaluateAll((ps) => ps.map((p) => p.closest("li").firstElementChild.firstElementChild.outerHTML));
  await titulo(cajon, a).scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  assert((await estadoDeCasillas(casillas)).every(enReposo), `En reposo ninguna casilla se ve ni recibe el puntero: ${JSON.stringify(await estadoDeCasillas(casillas))}`);
  const [cajas, miniaturas] = [await cajasDe(tarjetas), await fotos()];

  await titulo(cajon, a).click();
  await status(cajon, /\b1 seleccionado\b/).waitFor();
  assert.equal(await marcadas(), 1, "Un clic, un cambio");
  assert((await estadoDeCasillas(casillas)).every(aLaVista), "Con una seleccionada todas enseñan su casilla");
  assert.deepEqual(await cajasDe(tarjetas), cajas, "Seleccionar no mueve ni redimensiona ninguna tarjeta");
  assert.deepEqual(await fotos(), miniaturas, "La miniatura no cambia al seleccionar");
  await casilla(cajon, a, true).click();
  await sinSeleccion(cajon);
  assert.equal(await marcadas(), 0, "La casilla también alterna una sola vez");
  await page.mouse.move(0, 0);

  // Escape sin foco en ningún control (se tocó la tarjeta) y con el foco en la casilla: limpia y el cajón sigue abierto.
  await titulo(cajon, a).click();
  await titulo(cajon, b).click();
  await status(cajon, /\b2 seleccionados\b/).waitFor();
  await page.keyboard.press("Escape");
  await sinSeleccion(cajon);
  assert(await cajon.isVisible(), "El primer Escape no cierra el cajón");
  await titulo(cajon, a).click();
  await casilla(cajon, a, true).focus();
  await page.keyboard.press("Escape");
  await sinSeleccion(cajon);
  assert(await cajon.isVisible(), "Escape desde la casilla tampoco cierra el cajón");

  await titulo(cajon, a).click();
  await boton(cajon, "Cancelar").click();
  await sinSeleccion(cajon);
  await foco(casilla(cajon, a)); // el botón desaparece: el foco pasa a la casilla, no se pierde
  // Con teclado, la casilla en reposo se ve al recibir el foco.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await foco(casilla(cajon, a));
  assert(aLaVista((await estadoDeCasillas(casilla(cajon, a)))[0]), "Con foco de teclado la casilla se ve");
  await casilla(cajon, a).evaluate((el) => el.blur());
}

async function probarNuevo({ page, base, contacto, items, ok }) {
  const cajon = await abrirNuevo(page, base, contacto, true);
  await vistaActiva(cajon, "comoda");
  await cajon.getByText("Aún no hay artículos en el pedido.", { exact: true }).waitFor();
  await vistas(cajon).lista.click();
  await vistaActiva(cajon, "lista");
  await cajon.getByText("Aún no hay artículos en el pedido.", { exact: true }).waitFor();
  await vistas(cajon).comoda.click();

  await agregarArticulos(page, cajon, items);

  const [a, b, c] = items;
  await ordenVisible(cajon, items);
  const imagen = fila(cajon, a).locator("img");
  await imagen.waitFor();
  assert.equal(await imagen.getAttribute("src"), a.imageUrl);
  await probarPiezasCompartidas(page, cajon, a);
  await probarCantidadComoda(cajon, a, ok);
  await campo(cajon, b).fill("2");
  await campo(cajon, b).press("Enter");
  await sinSeleccion(cajon);
  await probarSeleccionEnTarjetas(page, cajon, items);
  await casilla(cajon, a).press("Space");
  await status(cajon, /\b1 seleccionado\b/).waitFor();
  await titulo(cajon, c).click();
  await status(cajon, /\b2 seleccionados\b/).waitFor();
  await vistas(cajon).lista.click();
  await vistaActiva(cajon, "lista");
  await foco(vistas(cajon).lista);
  await ordenVisible(cajon, items);
  assert.equal(await articulos(cajon).locator("img").count(), 0);
  await cantidadEnChip(cajon, a, 2);
  await cantidadEnChip(cajon, b, 2);
  await casilla(cajon, a, true).waitFor();
  await casilla(cajon, c, true).waitFor();

  const marcada = await estiloFila(fila(cajon, a));
  await casilla(cajon, a, true).click();
  const sinMarcar = await estiloFila(fila(cajon, a));
  assert.notEqual(marcada.fondo, sinMarcar.fondo, "La selección debe tintar el fondo");
  assert.deepEqual({ ...marcada, fondo: null }, { ...sinMarcar, fondo: null }, "La selección no añade franja ni cambia dimensiones");
  await elegirRenglon(cajon, a);
  await probarEditorLista(page, cajon, a, b);
  await vistas(cajon).comoda.click();
  await vistas(cajon).lista.click();
  assert.equal(await chip(cajon, a).getAttribute("aria-expanded"), "false");
  assert.equal(await campo(cajon, a).count(), 0);
  await quitarYDeshacer(cajon, items, /Quitados: 2 artículos/, items.filter((x) => x !== a && x !== c), "comoda");
  assert.equal(await campo(cajon, a).inputValue(), "2");
  await elegirRenglon(cajon, b);
  await quitarYDeshacer(cajon, items, `Quitado: ${b.name}`, items.filter((x) => x !== b), "lista");
  await cantidadEnChip(cajon, b, 2);
  for (const item of items) await elegirRenglon(cajon, item);
  await boton(cajon, "Quitar").click();
  await cajon.getByText("Aún no hay artículos en el pedido.", { exact: true }).waitFor();
  assert(await boton(cajon, "Crear borrador").isDisabled(), "Quitar el último renglón está permitido solo en Nuevo");
  const aviso = status(page, /Quitados: 6 artículos/);
  await boton(aviso, "Deshacer").click();
  await ordenVisible(cajon, items);
  await sinSeleccion(cajon);
  ok("082 Nuevo: vistas, stepper y teclado, selección, quitar y deshacer conservan posición y cantidad", true);

  const [respuesta] = await Promise.all([
    page.waitForResponse((r) => r.url() === `${base}/api/orders` && r.request().method() === "POST"),
    boton(cajon, "Crear borrador").click(),
  ]);
  assert.equal(respuesta.status(), 201, await respuesta.text());
  const id = (await respuesta.json()).order?.id;
  assert(id, "Crear borrador debe devolver un ID");
  return id;
}

async function probarAvisoNuevo({ page, base, contacto, api, articulo }) {
  const cajon = await abrirNuevo(page, base, contacto);
  await probarTarjetaDelCatalogo(page, cajon, articulo);
  await agregarArticulos(page, cajon, [articulo]);
  const total = cajon.getByRole("region", { name: "Total y acción del pedido", exact: true });
  await total.getByText(/10[.,]00/).waitFor();
  const precio = await api(`/api/inventory/${articulo.id}`, {
    method: "PATCH", body: JSON.stringify({ priceMinor: 1900 }),
  });
  assert(precio.res.ok, precio.texto);
  await page.clock.fastForward(61_000);
  await boton(await abrirCatalogo(page, cajon), "Listo").click();
  const pie = cajon.getByRole("status").filter({ has: page.getByText("1 precio sin aplicar", { exact: true }) });
  await pie.waitFor();
  const previo = await total.getByText(/10[.,]00/).count();
  await boton(pie, /^Actualizar\b/).click();
  await pie.waitFor({ state: "detached" });
  await total.getByText(/19[.,]00/).waitFor();
  assert.equal(previo, 1, "El total de Nuevo ya mostró 19.00 antes de «Actualizar», con el precio todavía pendiente");
}

async function abrirDetalle(page, base, id) {
  await page.goto(`${base}/orders?pedido=${encodeURIComponent(id)}`, { waitUntil: "domcontentloaded" });
  const cajon = page.getByRole("dialog", { name: "Pedido", exact: true });
  const pestaña = cajon.getByRole("tab", { name: "Pedido", exact: true });
  await pestaña.waitFor({ timeout: 20_000 });
  if ((await pestaña.getAttribute("aria-selected")) !== "true") await pestaña.click();
  await articulos(cajon.getByRole("tabpanel", { name: "Pedido", exact: true })).waitFor({ timeout: 20_000 });
  return cajon;
}

const guardarCambios = (cajon) => boton(cajon, "Guardar cambios");
const sinGuardar = (cajon) => cajon.getByRole("status").filter({ hasText: /^Cambios sin guardar$/ });
const franjaRecuperar = (cajon) => status(cajon, /Hay cambios sin guardar de esta sesión/);
const claveCopia = (id) => `ferrychat:pedido-borrador:${id}`;

/** Pulsa «Guardar cambios» y espera la respuesta del PATCH del pedido (una sola petición con todo lo editado). */
async function guardarYEsperar(page, cajon, url) {
  const [r] = await Promise.all([
    page.waitForResponse((x) => x.url() === url && x.request().method() === "PATCH"),
    guardarCambios(cajon).click(),
  ]);
  assert(r.ok(), await r.text());
  await sinGuardar(cajon).waitFor({ state: "detached" });
}

async function cantidadGuardada(detalle, id, a, n) {
  const datos = await detalle(id);
  assert.equal(datos?.lines?.find((linea) => linea.inventoryItemId === a.id)?.quantity, n, `Cantidad persistida de ${a.name}`);
}

async function cambiarExistencia(api, a, delta, clave) {
  const r = await api(`/api/inventory/${a.id}/adjust`, {
    method: "POST", body: JSON.stringify({ delta, reason: "Prueba de avisos 082", idempotencyKey: clave }),
  });
  assert(r.res.ok, r.texto);
}

async function subirFoto(api, itemId) {
  const foto = await api(`/api/inventory/${itemId}/image`, {
    method: "PUT", headers: { "content-type": "image/png" }, body: PNG,
  });
  assert(foto.res.ok && foto.json?.item?.imageUrl, `Preparar la foto de prueba: ${foto.texto}`);
  return foto.json.item.imageUrl;
}

async function probarMovil(page, cajon, items, pie, revisar) {
  const carpeta = process.env.E2E_PEDIDOS_CAPTURAS;
  if (carpeta) await mkdir(carpeta, { recursive: true });
  const [a] = items;
  await elegirRenglon(cajon, a);
  const barra = status(cajon, /\b1 seleccionado\b/);
  try {
    for (const ancho of [360, 375, 420, 460]) {
      await page.setViewportSize({ width: ancho, height: 700 });
      const cuerpo = await articulos(cajon).evaluate((el) => {
        let padre = el.parentElement;
        while (padre && !/^(auto|scroll)$/.test(getComputedStyle(padre).overflowY)) padre = padre.parentElement;
        return padre && { scroll: padre.scrollWidth, cliente: padre.clientWidth };
      });
      assert(cuerpo && cuerpo.scroll <= cuerpo.cliente + 1, `Desborde del cuerpo en ${ancho}px: ${JSON.stringify(cuerpo)}`);
      for (const [nombre, control] of [["cajón", cajon], ["lista", listaArticulos(cajon)], ["selección", barra], ["franja", pie]]) {
        const anchoReal = await control.evaluate((el) => ({ scroll: el.scrollWidth, cliente: el.clientWidth }));
        assert(anchoReal.scroll <= anchoReal.cliente + 1, `Desborde de ${nombre} en ${ancho}px: ${JSON.stringify(anchoReal)}`);
      }
      const alto = (await fila(cajon, a).boundingBox()).height;
      // Fila de Lista del cajón (spec 082 §C): dos filas (título + total + casilla; SKU + cantidad + lápiz), ≈58 px con
      // el título en una línea y ≈74 px con dos; nunca crece más allá de eso por importes o cantidades largas.
      assert(alto >= 48 && alto <= 96, `Fila compacta de ${alto}px en ${ancho}px (se esperan ≈58–74 px)`);
      assert.equal(await titulo(cajon, a).getAttribute("title"), a.name);
    }
    await page.setViewportSize({ width: 375, height: 700 });
    const ultima = casilla(cajon, items.at(-1));
    const antes = await barra.boundingBox();
    await ultima.click({ trial: true }); // hace scroll y comprueba que ninguna barra intercepta el toque
    const ultimaCaja = await ultima.boundingBox();
    const barraCaja = await barra.boundingBox();
    const pieCaja = await pie.boundingBox();
    assert(ultimaCaja.y + ultimaCaja.height <= barraCaja.y + 1 && barraCaja.y < pieCaja.y,
      "La última fila debe quedar alcanzable por encima de la barra y la franja");
    assert(Math.abs(antes.y - barraCaja.y) <= 1, "La barra de selección no debe desplazarse con el cuerpo");
    await revisar.click({ trial: true }); // el chip del encabezado debe seguir siendo accesible
    // Se comprueba la hoja de estilos real, no el selector de tema (otro flujo).
    for (const tema of ["light", "dark"]) {
      await page.locator("html").evaluate((el, valor) => {
        el.dataset.theme = valor;
        el.dataset.tema = valor === "dark" ? "noche" : "menta";
      }, tema);
      assert(await revisar.isVisible() && await pie.isVisible() && await barra.isVisible());
      if (carpeta) await page.screenshot({ animations: "disabled", path: join(carpeta, `082-lista-375-${tema}.png`) });
    }
  } finally {
    await page.setViewportSize({ width: 1440, height: 900 });
    await casilla(cajon, a, true).click();
    await sinSeleccion(cajon);
  }
}

/** Chip de estado junto al folio, «Estado del pedido» dentro del scroll (sin divisor) y sin anillo al clic. */
async function probarCabeceraYFoco(cajon, a, ok) {
  const encabezado = cajon.getByRole("heading", { level: 3, name: /PED-/ });
  const fila = encabezado.locator("xpath=..");
  assert.equal(await fila.getByText("Borrador", { exact: true }).count(), 1, "El chip de estado va junto al folio");
  assert.equal(await encabezado.getByText("Borrador", { exact: true }).count(), 0, "El chip no forma parte del título del folio");
  // Mismo chip que las listas: punto de color + etiqueta (Chip), sin icono.
  const chipEstado = fila.getByText("Borrador", { exact: true });
  assert.equal(await chipEstado.locator("svg").count(), 0, "El estado no lleva icono, sino punto");
  const punto = await chipEstado.evaluate((el) => {
    const d = el.querySelector("span[aria-hidden]");
    if (!d) return null;
    const r = d.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), color: getComputedStyle(d).backgroundColor };
  });
  assert(punto && punto.w === punto.h && punto.w >= 6 && punto.color !== "rgba(0, 0, 0, 0)", `El estado lleva un punto de color: ${JSON.stringify(punto)}`);
  const [cajaFolio, cajaChip, cajaFila] = await Promise.all([encabezado, chipEstado, fila].map((l) => l.boundingBox()));
  assert(cajaChip.x > cajaFolio.x + cajaFolio.width + 24, "El estado va al otro extremo, separado del folio");
  assert(Math.abs((cajaChip.x + cajaChip.width) - (cajaFila.x + cajaFila.width)) <= 16, "El estado queda alineado a la derecha de la cabecera");
  const geometria = await cajon.evaluate((raiz) => {
    const desplazable = (el) => { for (let n = el; n; n = n.parentElement) if (/(auto|scroll)/.test(getComputedStyle(n).overflowY)) return n; return null; };
    const estado = Array.from(raiz.querySelectorAll("section")).find((s) => s.getAttribute("aria-label") === "Estado del pedido" || s.querySelector("#ped-estado"));
    const arts = Array.from(raiz.querySelectorAll("section")).find((s) => s.querySelector("#ped-art"));
    const cabeza = arts.querySelector(".sticky");
    return {
      mismoScroll: !!estado && desplazable(estado) === desplazable(arts) && desplazable(estado) !== null,
      divisor: estado ? getComputedStyle(estado).borderBottomWidth : "?",
      relleno: estado ? getComputedStyle(desplazable(estado)).paddingTop : "?",
      sticky: cabeza ? getComputedStyle(cabeza).position : "?",
      estadoSticky: estado ? getComputedStyle(estado).position : "?",
    };
  });
  assert(geometria.mismoScroll, "«Estado del pedido» debe desplazarse con el contenido");
  assert.equal(geometria.divisor, "0px", "Sin divisor bajo «Estado del pedido»");
  assert.equal(geometria.relleno, "0px", "El scroll no tiene relleno arriba: el encabezado fijo se pega sin hueco");
  assert.equal(geometria.sticky, "sticky");
  assert.notEqual(geometria.estadoSticky, "sticky");
  // Hover y presionado: solo cambia el tono (fondo); el botón no se mueve ni cambia de tamaño.
  const pie = cajon.getByRole("region", { name: "Total y acción del pedido" });
  const fondo = (control) => control.evaluate((el) => getComputedStyle(el).backgroundColor);
  for (const [nombre, control] of [
    ["acción primaria del pie", pie.getByRole("button").first()],
    ["Agregar", boton(cajon, "Buscar en catálogo")],
  ]) {
    const pagina = cajon.page();
    await pagina.mouse.move(5, 5);
    await pagina.waitForTimeout(350);
    const reposo = { caja: await control.boundingBox(), color: await fondo(control) };
    await control.hover();
    await pagina.waitForTimeout(350);
    const hover = { caja: await control.boundingBox(), color: await fondo(control) };
    await pagina.mouse.down();
    await pagina.waitForTimeout(350);
    const presionado = { caja: await control.boundingBox(), color: await fondo(control) };
    await pagina.mouse.move(5, 5); // se suelta fuera: no dispara el clic
    await pagina.mouse.up();
    assert.deepEqual([hover.caja, presionado.caja], [reposo.caja, reposo.caja], `${nombre}: no se mueve ni cambia de tamaño`);
    assert.notEqual(hover.color, reposo.color, `${nombre}: el hover cambia el tono`);
    assert.notEqual(presionado.color, hover.color, `${nombre}: presionar pronuncia el tono`);
  }
  await cajon.page().mouse.move(5, 5);
  await chip(cajon, a).click(); // clic con ratón: el campo recibe el foco por código
  await foco(campo(cajon, a));
  const anillo = await campo(cajon, a).evaluate((el) => ({
    campo: getComputedStyle(el).boxShadow,
    pildora: getComputedStyle(el.parentElement).boxShadow,
  }));
  assert(anillo.campo === "none" && anillo.pildora === "none", `Sin anillo al clic: ${JSON.stringify(anillo)}`);
  await campo(cajon, a).press("Escape");
  await chip(cajon, a).click();
  ok("082 Detalle: chip de estado, estado dentro del scroll sin divisor y sin anillo al clic", true);
}

async function probarDetalle({ page, base, api, detalle, id, items, ok, run }) {
  const [a, b] = items;
  const fotos = [];
  const registrarFoto = (r) => {
    if (r.url() === new URL(a.imageUrl, base).href) fotos.push(r.url());
  };
  page.on("request", registrarFoto);
  // El contexto bloquea service workers; una ruta pasante inhabilita además la caché HTTP.
  const pasarFoto = (route) => route.continue();
  const urlFoto = new URL(a.imageUrl, base).href;
  await page.route(urlFoto, pasarFoto);
  const url = `${base}/api/orders/${encodeURIComponent(id)}`;
  let cajon;
  try {
    cajon = await abrirDetalle(page, base, id);
    await vistaActiva(cajon, "lista");
    await cantidadEnChip(cajon, a, 2);
    await cantidadEnChip(cajon, b, 2);
    await probarCabeceraYFoco(cajon, a, ok);
    // Edición local: la cantidad cambia al instante y NO se envía nada al servidor.
    const parches = [];
    const verParche = (r) => { if (r.url() === url && r.method() === "PATCH") parches.push(r.postData()); };
    page.on("request", verParche);
    await chip(cajon, a).click();
    await campo(cajon, a).press("ArrowUp");
    await cantidadEnChip(cajon, a, 3);
    await sinGuardar(cajon).waitFor();
    await page.clock.fastForward(1000); // vence el debounce (400 ms) de la copia local
    page.off("request", verParche);
    assert.deepEqual(parches, [], "Cambiar una cantidad no debe hacer PATCH");
    await cantidadGuardada(detalle, id, a, 2);
    await page.waitForFunction((k) => localStorage.getItem(k) !== null, claveCopia(id));

    // SIN guardar: al recargar aparece la franja y «Recuperar» restaura la cantidad (el servidor sigue en 2).
    await page.reload({ waitUntil: "domcontentloaded" });
    await vistaActiva(cajon, "lista");
    await cantidadEnChip(cajon, a, 2);
    await franjaRecuperar(cajon).waitFor();
    await boton(franjaRecuperar(cajon), "Recuperar").click();
    await cantidadEnChip(cajon, a, 3);
    await franjaRecuperar(cajon).waitFor({ state: "detached" });
    await sinGuardar(cajon).waitFor();
    await cantidadGuardada(detalle, id, a, 2);

    // «Guardar cambios»: un solo PATCH; después la cantidad vive tras recargar y la copia local desaparece.
    await guardarYEsperar(page, cajon, url);
    await cantidadGuardada(detalle, id, a, 3);
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), claveCopia(id)), null, "Guardar borra la copia local");
    await page.reload({ waitUntil: "domcontentloaded" });
    await vistaActiva(cajon, "lista");
    await cantidadEnChip(cajon, a, 3);
    assert.equal(await franjaRecuperar(cajon).count(), 0, "Sin cambios pendientes no hay franja de recuperación");
    assert.equal(await articulos(cajon).locator("img").count(), 0);
    assert.deepEqual(fotos, [], "Abrir/recargar el detalle en Lista no debe pedir la foto");
  } finally {
    page.off("request", registrarFoto);
    await page.unroute(urlFoto, pasarFoto);
  }
  const ordenDetalle = (await detalle(id)).lines.map((linea) =>
    items.find((item) => item.id === linea.inventoryItemId));
  assert(ordenDetalle.length === items.length && ordenDetalle.every(Boolean), "El detalle debe traer todos los artículos creados");
  await ordenVisible(cajon, ordenDetalle);
  await elegirRenglon(cajon, b);
  await quitarYDeshacer(cajon, ordenDetalle, `Quitado: ${b.name}`, ordenDetalle.filter((x) => x !== b));
  await cantidadGuardada(detalle, id, b, 2);
  ok("082 Detalle: cantidad persistida al guardar y recuperable sin guardar; Lista sin foto; quitar y deshacer (local) preserva el orden", true);

  // Esperar el catálogo inicial; cambiarlo fuera del cajón mediante las API de Inventario.
  await abrirCatalogo(page, cajon);
  await boton(page.getByRole("dialog", { name: "Buscar en catálogo" }), "Listo").click();
  const precio = await api(`/api/inventory/${a.id}`, {
    method: "PATCH", body: JSON.stringify({ priceMinor: 1900 }),
  });
  assert(precio.res.ok, precio.texto);
  await cambiarExistencia(api, a, -3, `082-${run}-stock-a`);
  // Si el catálogo sigue caliente, vencer su TTL de 60s sin sleeps ni mocks de datos.
  await page.clock.fastForward(61_000);
  const catalogo = await abrirCatalogo(page, cajon);
  await boton(catalogo, "Listo").click();
  const revisar = boton(cajon, "2 cambios sin aplicar. Revisar");
  const pie = cajon.getByRole("status").filter({ has: page.getByText("2 cambios sin aplicar", { exact: true }) });
  const punto = articulos(cajon).getByRole("img", { name: "Precio por actualizar", exact: true });
  await revisar.waitFor();
  await pie.waitFor();
  await punto.waitFor();
  assert.equal(await revisar.getAttribute("aria-expanded"), "false");
  await revisar.press("Enter");
  assert.equal(await revisar.getAttribute("aria-expanded"), "true");
  const actualizar = boton(cajon, "Actualizar (2)");
  const cambioStock = cajon.getByText(`Quedan 1 de ${a.name}`, { exact: true });
  const cambioPrecio = cajon.getByText(new RegExp(`^El precio de ${escapar(a.name)} cambió de .+ a .+`));
  await cambioStock.waitFor();
  await cambioPrecio.waitFor();
  await escenario(ok, "082 L Móvil y temas: fila compacta, sin desborde y última casilla alcanzable",
    () => probarMovil(page, cajon, ordenDetalle, pie, revisar));
  await vistas(cajon).comoda.click();
  await pie.waitFor();
  await punto.waitFor();
  await vistas(cajon).lista.click();
  if ((await revisar.getAttribute("aria-expanded")) === "false") await revisar.click();

  // «Actualizar» ahora es local: acota a 1 por el stock y toma el precio nuevo SIN enviar nada.
  const parchesActualizar = [];
  const verActualizar = (r) => { if (r.url() === url && r.method() === "PATCH") parchesActualizar.push(r.method()); };
  page.on("request", verActualizar);
  await actualizar.press("Enter");
  await revisar.waitFor({ state: "detached" });
  for (const control of [pie, punto, actualizar, cambioStock, cambioPrecio]) {
    assert.equal(await control.count(), 0, "Todos los indicadores deben desaparecer tras aplicar los cambios");
  }
  await cantidadEnChip(cajon, a, 1);
  await sinGuardar(cajon).waitFor();
  const total = cajon.getByText("Total estimado", { exact: true }).locator("xpath=..");
  await total.getByText(/79[.,]00/).waitFor();
  page.off("request", verActualizar);
  assert.deepEqual(parchesActualizar, [], "«Actualizar» no debe hacer PATCH");
  await cantidadGuardada(detalle, id, a, 3);

  // Una única respuesta 422 sintética al GUARDAR: se muestra el error y se conservan los cambios locales.
  let liberarFallo;
  const falloPendiente = new Promise((resolver) => { liberarFallo = resolver; });
  const fallarLineas = async (route) => {
    const req = route.request();
    if (req.method() !== "PATCH" || !Array.isArray(req.postDataJSON()?.lines)) return route.fallback();
    await falloPendiente;
    await route.fulfill({ status: 422, json: { error: { code: "invalid_lines" } } });
  };
  const alerta = cajon.getByRole("alert").filter({ hasText: "Artículos inválidos o repetidos." });
  await page.route(url, fallarLineas);
  try {
    await Promise.all([
      page.waitForRequest((r) => r.url() === url && r.method() === "PATCH"),
      guardarCambios(cajon).click(),
    ]);
    assert(await chip(cajon, a).isDisabled() && await casilla(cajon, a).isDisabled(),
      "Los controles se deben bloquear mientras se guarda el pedido");
    liberarFallo();
    await alerta.waitFor();
    await cantidadEnChip(cajon, a, 1);
    await sinGuardar(cajon).waitFor();
    await total.getByText(/79[.,]00/).waitFor();
    await cantidadGuardada(detalle, id, a, 3);
  } finally {
    liberarFallo();
    await page.unroute(url, fallarLineas);
  }

  // Reintentar: una selección simultánea no forma parte del guardado.
  await elegirRenglon(cajon, b);
  await guardarYEsperar(page, cajon, url);
  await casilla(cajon, b, true).waitFor();
  await cantidadEnChip(cajon, a, 1);
  await cantidadGuardada(detalle, id, a, 1);
  await total.getByText(/79[.,]00/).waitFor();
  ok("082 H Detalle: dos avisos, «Actualizar» local, error 422 al guardar conserva los cambios y reintentar deja 79.00", true);

  // Un 409 al guardar: el cambio local se conserva (no se revierte), con selección y vista intactas.
  const rechazar = (route) => route.request().method() !== "PATCH"
    ? route.fallback()
    : route.fulfill({ status: 409, json: { error: { code: "invalid_state" } } });
  await page.route(url, rechazar);
  try {
    await chip(cajon, b).click();
    await campo(cajon, b).press("ArrowUp");
    await cantidadEnChip(cajon, b, 3);
    await guardarCambios(cajon).click();
    await cajon.getByRole("alert").filter({ hasText: "El pedido es de solo lectura en este estado." }).waitFor();
    await cantidadEnChip(cajon, b, 3);
    await sinGuardar(cajon).waitFor();
    await casilla(cajon, b, true).waitFor();
    await vistaActiva(cajon, "lista");
    await cantidadGuardada(detalle, id, b, 2);
    ok("082 I2 Detalle: 409 al guardar conserva el cambio local, la selección y la vista", true);
  } finally {
    await page.unroute(url, rechazar);
  }
  await guardarYEsperar(page, cajon, url);
  await cantidadGuardada(detalle, id, b, 3);

  await cambiarExistencia(api, a, -1, `082-${run}-stock-cero`);
  await page.reload({ waitUntil: "domcontentloaded" });
  await vistaActiva(cajon, "lista");
  await chip(cajon, a).click();
  // «Máx. N» lleva una copia aria-hidden invisible que reserva el ancho (fila-lista-pedido.tsx): se cuenta solo la visible.
  await fila(cajon, a).getByText(/Máx\. 1|Agotado/i).filter({ visible: true }).waitFor();
  assert(await boton(fila(cajon, a), /^Agregar uno/).isDisabled());
  await chip(cajon, a).click();
  await sinSeleccion(cajon);

  for (const articulo of items.slice(1)) await elegirRenglon(cajon, articulo);
  await boton(cajon, "Quitar").click();
  await status(page, /Quitados: 5 artículos/).waitFor();
  await ordenVisible(cajon, [a]);
  await elegirRenglon(cajon, a);
  const quitar = boton(cajon, "Quitar");
  if (await quitar.isEnabled()) await quitar.click();
  // El bloqueo puede anunciarse como descripción accesible o texto visible.
  const explicacion = await quitar.getAttribute("aria-label");
  if (!/al menos un artículo/i.test(explicacion ?? "")) {
    const motivo = page.getByText(/al menos un artículo|Artículos inválidos o repetidos/).first();
    if (!await motivo.isVisible() && await quitar.isDisabled()) await quitar.hover();
    await motivo.waitFor();
  }
  await ordenVisible(cajon, [a]);
  assert.equal((await detalle(id)).lines.length, 6, "Quitar es local: el servidor conserva los 6 artículos hasta guardar");
  await guardarYEsperar(page, cajon, url);
  assert.equal((await detalle(id)).lines.length, 1);
}

async function probarSoloLectura({ page, base, api, detalle, soloLectura, ok }) {
  const idConFoto = (await detalle(soloLectura.confirmado)).lines[0].inventoryItemId;
  const foto = await subirFoto(api, idConFoto);
  for (const [estado, id] of Object.entries(soloLectura)) {
    const cajon = await abrirDetalle(page, base, id);
    const region = articulos(cajon);
    const sinEdicion = async () => {
      assert.equal(await agregar(cajon).count(), 0);
      assert.equal(await region.getByRole("button", { name: /^(Seleccionar|Quitar selección|Cambiar cantidad|Agregar uno|Quitar uno|\d+ cambios? sin aplicar)/ }).count(), 0);
      assert.equal(await region.locator("input").count(), 0);
      assert.equal(await status(cajon, /sin aplicar/).count(), 0);
      assert.equal(await boton(cajon, "Deshacer").count(), 0);
      await sinSeleccion(cajon);
    };
    await escenario(ok, `082 J1 Solo lectura (${estado}): explicación y sin controles de edición`, async () => {
      await region.getByText(estado === "confirmado" ? "Para cambiarlos, vuelve a borrador" : "Para cambiarlos, reabre o crea otro pedido", { exact: true }).waitFor();
      await sinEdicion();
    });
    // La spec 082 se contradice: J2 pide el toggle Cómoda/Lista en solo lectura y J3 pide
    // conservar la tabla de hoy sin rediseñarla. La app implementa J3 (tabla, sin toggle);
    // aquí se verifica ese comportamiento. Si se decide J2, este chequeo debe cambiar.
    await escenario(ok, `082 J3 Solo lectura (${estado}): tabla conservada, sin toggle de vistas, con cantidad e importe`, async () => {
      assert.equal(await vistas(cajon).comoda.count(), 0, "En solo lectura no debe haber toggle (J3: se conserva la tabla)");
      assert.equal(await vistas(cajon).lista.count(), 0, "En solo lectura no debe haber toggle (J3: se conserva la tabla)");
      const linea = (await detalle(id)).lines[0];
      const tabla = region.getByRole("table", { name: "Artículos del pedido" });
      await tabla.waitFor();
      const filaTabla = tabla.getByRole("row").filter({ has: page.getByText(linea.name, { exact: true }) });
      await filaTabla.getByRole("cell", { name: String(linea.quantity), exact: true }).waitFor();
      await sinEdicion();
      if (estado === "confirmado") assert.equal(await region.locator("img").first().getAttribute("src"), foto);
    });
  }
}

/** Un fallo de UI no oculta los resultados de los escenarios independientes. */
async function escenario(ok, nombre, correr) {
  try {
    const resultado = await correr();
    ok(nombre, true);
    return resultado;
  } catch (error) {
    ok(nombre, false);
    console.error(error);
    return null;
  }
}

export async function recorridoCajones({ page, base, run, api, detalle, ok, contacto, contactId, soloLectura }) {
  console.log("\n== 082 · Cajones de pedido: Cómoda y Lista ==");
  page.setDefaultTimeout(8000);
  await page.clock.install();
  const items = [];
  for (let n = 1; n <= 6; n++) {
    const sku = `PED-082-${run}-${n}`;
    const name = `Artículo ${run} ${n} — Accesorio de ferretería para taller de mantenimiento`;
    const stock = 4;
    const alta = await api("/api/inventory", { method: "POST", body: JSON.stringify({
      sku, name, unit: "pieza", priceMinor: 1000, taxRateBps: null, stock, minimumStock: 0,
    }) });
    assert.equal(alta.res.status, 201, alta.texto);
    const id = alta.json?.item?.id;
    assert(id, `Falta el ID del artículo de prueba ${sku}`);
    items.push({ id, sku, name, stock });
  }
  const [a] = items;
  a.imageUrl = await subirFoto(api, a.id);

  let id = await escenario(ok, "082 Nuevo: crea el borrador y deja la preferencia Lista", async () => {
    const creado = await probarNuevo({ page, base, contacto, items, ok });
    assert.equal(await page.evaluate((clave) => localStorage.getItem(clave), CLAVE_VISTA), "lista");
    return creado;
  });
  if (!id) {
    console.log("  → Nuevo sigue fallido; se prepara un borrador por API para probar Detalle de forma independiente.");
    const borrador = await api("/api/orders", { method: "POST", body: JSON.stringify({
      contactId, lines: items.map((item, i) => ({ inventoryItemId: item.id, quantity: i < 2 ? 2 : 1 })),
    }) });
    assert.equal(borrador.res.status, 201, borrador.texto);
    id = borrador.json.order.id;
    await page.evaluate((clave) => localStorage.setItem(clave, "lista"), CLAVE_VISTA);
  }
  await escenario(ok, "082 Detalle: recorrido interactivo", () => probarDetalle({ page, base, api, detalle, id, items, ok, run }));
  await escenario(ok, "082 H3 Nuevo: el total cambia al aplicar el nuevo precio, no antes",
    () => probarAvisoNuevo({ page, base, contacto, api, articulo: items[2] }));
  await probarSoloLectura({ page, base, api, detalle, soloLectura, ok });
}
