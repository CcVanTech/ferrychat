/**
 * Self-test E2E — 049/132: respuestas rápidas con «/» y con botón.
 * Guion: tests/e2e/us-respuestas-rapidas.md.
 *
 * Requiere la app viva con WA_MOCK_ENABLED=true y META_GRAPH_BASE_URL →
 * wa-mock. `E2E_EMAIL` / `E2E_PASSWORD` para entrar con una cuenta que ya
 * exista (si no, se crea la suya).
 *
 * Uso: node --env-file=<env> scripts/e2e-respuestas-rapidas.mjs
 * Sale con 1 si algún check falla. Capturas: E2E_CAPTURAS_RESPUESTAS o .tmp/.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";
import { asignarPerfilSiAplica } from "./aux-permisos.mjs";
import { primeraEntrada, temporalDe } from "./aux-primera-entrada.mjs";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const EMAIL = process.env.E2E_EMAIL ?? "e2e-rapidas@ferrychat.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "password-e2e-rapidas";
const S = Date.now().toString(36);
const PN = `PN-QR-${S}`;
const capturas = process.env.E2E_CAPTURAS_RESPUESTAS || ".tmp";

let failures = 0;
let checks = 0;
function ok(name, cond, extra = "") {
  checks++;
  if (cond) console.log(`  OK  ${name}`);
  else {
    failures++;
    console.log(`  FALLA  ${name}${extra ? ` — ${extra}` : ""}`);
  }
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function hasta(fn, ms = 20000) {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > fin) return v;
    await espera(250);
  }
}

mkdirSync(capturas, { recursive: true });
const browser = await lanzarNavegador();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const req = ctx.request;
const api = (p, init = {}) => req.fetch(`${BASE}${p}`, { ...init, headers: { origin: BASE, ...(init.headers ?? {}) } });
const botonRapido = (pagina) => pagina.getByRole("button", { name: "Respuestas", exact: true });
const buscarRapida = (pagina) => pagina.getByRole("combobox", { name: "Buscar respuesta" });
const menuRapido = (pagina) => pagina.getByTestId("menu-respuestas-rapidas");
const cajaRapida = (pagina) => pagina.getByPlaceholder("Escribe una respuesta");
const tieneFoco = (locator) => locator.evaluate((el) => el === document.activeElement);
const convDe = async (nombre) => ((await (await api("/api/conversations")).json()).conversations ?? []).find((c) => c.contact.name === nombre);

let termino = false;
try {
  console.log("== Preparación ==");
  let r = await api("/api/auth/sign-up/email", { method: "POST", data: { email: EMAIL, password: PASSWORD, name: "Dueña" } });
  if (!r.ok()) r = await api("/api/auth/sign-in/email", { method: "POST", data: { email: EMAIL, password: PASSWORD } });
  ok("login", r.ok());
  await api("/api/settings/whatsapp", { method: "PUT", data: { wabaId: "WABA-QR", phoneNumberId: PN, token: "tok-qr" } });

  // AC7 va primero: la demo solo se carga sobre una base sin datos, y el
  // guion crea conversaciones después.
  console.log("\n== AC7 · la demo ==");
  r = await api("/api/seed/demo", { method: "POST" });
  if (r.status() === 409) {
    console.log("  ·  la demo no se carga sobre una base con datos (409): se salta AC7");
  } else {
    const trasDemo = (await (await api("/api/quick-replies")).json()).respuestas ?? [];
    ok("la demo deja hola, horario, envio y pago", JSON.stringify(trasDemo.map((q) => q.atajo)) === JSON.stringify(["envio", "hola", "horario", "pago"]), JSON.stringify(trasDemo.map((q) => q.atajo)));
    const hola = trasDemo.find((q) => q.atajo === "hola");
    ok("la de saludo trae {nombre}", /\{nombre\}/.test(hola?.texto ?? ""), hola?.texto);
  }

  // Lo que hubiera de corridas anteriores, fuera: el guion parte de cero.
  for (const q of (await (await api("/api/quick-replies")).json()).respuestas ?? []) {
    await api(`/api/quick-replies/${q.id}`, { method: "DELETE" });
  }

  console.log("\n== AC4 · Ajustes por API ==");
  r = await api("/api/quick-replies", { method: "POST", data: { atajo: "/Horario", texto: "Abrimos de lunes a sábado de 8:00 a 19:00." } });
  const horario = (await r.json()).respuesta;
  ok("crear → 201, con el atajo normalizado", r.status() === 201 && horario?.atajo === "horario", JSON.stringify(horario));
  r = await api("/api/quick-replies", { method: "POST", data: { atajo: "Pago", texto: "Aceptamos transferencia y tarjeta." } });
  ok("otra → 201", r.status() === 201);
  r = await api("/api/quick-replies", { method: "POST", data: { atajo: "Envío", texto: "¡Hola {nombre}! Enviamos el mismo día." } });
  const envio = (await r.json()).respuesta;
  ok("«Envío» se guarda como «envio»", envio?.atajo === "envio", JSON.stringify(envio));
  r = await api("/api/quick-replies", { method: "POST", data: { atajo: "horario", texto: "otro" } });
  ok("atajo repetido → 409 duplicado", r.status() === 409 && (await r.json()).error?.code === "duplicado");
  r = await api("/api/quick-replies", { method: "POST", data: { atajo: "¡¡!!", texto: "x" } });
  ok("atajo inválido → 422", r.status() === 422);
  r = await api("/api/quick-replies", { method: "POST", data: { atajo: "vacio", texto: "   " } });
  ok("texto vacío → 422", r.status() === 422);
  r = await api(`/api/quick-replies/${envio.id}`, { method: "PATCH", data: { atajo: "envio", texto: "¡Hola {nombre}! Enviamos el mismo día si pides antes de las 14:00." } });
  ok("editar → 200", r.status() === 200 && /14:00/.test((await r.json()).respuesta?.texto ?? ""));

  console.log("\n== El compositor ==");
  const NOMBRE = `María Fernanda ${S}`;
  const CERRADA = `Lucía Ventana Cerrada ${S}`;
  await api("/api/dev/wa-mock/inbound", {
    method: "POST",
    data: { phoneNumberId: PN, from: `52155540${Math.floor(1000 + Math.random() * 8999)}`, name: NOMBRE, text: "Hola, ¿hacen entregas a domicilio?" },
  });
  await api("/api/dev/wa-mock/inbound", {
    method: "POST",
    data: { phoneNumberId: PN, from: `52155541${Math.floor(1000 + Math.random() * 8999)}`, name: CERRADA, text: "Hola de ayer.", timestamp: Math.floor(Date.now() / 1000) - 30 * 3600 },
  });
  const [conversacion, cerrada] = await Promise.all([hasta(() => convDe(NOMBRE)), hasta(() => convDe(CERRADA))]);
  if (!conversacion || !cerrada) throw new Error("No aparecieron las dos conversaciones ficticias.");
  const chat = `${BASE}/inbox?conversation=${conversacion.id}`;
  const outbox = async () => ((await (await api("/api/dev/wa-mock/outbox")).json()).outbox ?? []).length;
  const enviadosAntes = await outbox();

  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await page.goto(chat);
  const caja = cajaRapida(page);
  await caja.waitFor();
  const menu = menuRapido(page);
  const opciones = menu.getByRole("option");
  const boton = botonRapido(page);
  const buscador = buscarRapida(page);
  const peticionesEnvio = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && /\/api\/conversations\/[^/]+\/messages(?:\/media)?$/.test(req.url())) {
      peticionesEnvio.push(req.url());
    }
  });

  console.log("\n== 132 · Botón Respuestas ==");
  await caja.fill("Gracias por escribirnos.");
  await caja.evaluate((el) => el.setSelectionRange(0, 0));
  await page.getByText("¿hacen entregas a domicilio?").last().waitFor();
  await page.screenshot({ path: join(capturas, "1440-claro-cerrado.png") });
  await boton.click();
  await opciones.first().waitFor();
  ok("un único botón abre y enfoca el buscador", await boton.count() === 1 && await boton.getAttribute("aria-expanded") === "true" && await tieneFoco(buscador));
  ok("la vista previa muestra el nombre y personaliza el texto", /Envio.*¡Hola María!/s.test(await opciones.first().innerText()));
  await page.screenshot({ path: join(capturas, "1440-claro.png") });
  await buscador.fill("tárjeta");
  await menu.getByRole("option", { name: /pago/i }).waitFor();
  ok("busca en el texto sin acentos", await opciones.count() === 1);
  await buscador.fill("hor");
  ok("busca por atajo", await opciones.count() === 1 && /\/horario/.test(await opciones.first().innerText()));
  await buscador.fill("sin coincidencia");
  await buscador.press("Enter");
  ok("sin coincidencias: Enter no escribe ni envía", await menu.getByText("Ninguna respuesta coincide.").isVisible() && (await caja.inputValue()) === "Gracias por escribirnos." && peticionesEnvio.length === 0);
  await buscador.press("Escape");
  ok("Escape cierra solo el menú, conserva el borrador y devuelve el foco al botón", await menu.count() === 0 && await tieneFoco(boton) && (await caja.inputValue()) === "Gracias por escribirnos.");
  await boton.click();
  await boton.click();
  ok("segundo clic cierra el menú", await menu.count() === 0 && await boton.getAttribute("aria-expanded") === "false");
  await boton.click();
  await caja.click();
  ok("clic fuera cierra el menú", await menu.count() === 0);

  await caja.evaluate((el) => el.setSelectionRange(0, 0));
  await boton.click();
  await buscador.press("ArrowDown");
  await buscador.press("ArrowUp");
  await buscador.press("Enter");
  ok("flechas y Enter añaden al final aunque el cursor no estuviera ahí", (await caja.inputValue()) === "Gracias por escribirnos.\n¡Hola María! Enviamos el mismo día si pides antes de las 14:00.");
  ok("devuelve el foco a la caja y no envía", await tieneFoco(caja) && peticionesEnvio.length === 0 && await outbox() === enviadosAntes);
  await page.getByRole("tab", { name: "Nota interna" }).click();
  ok("no aparece en Nota interna", await boton.count() === 0);
  await page.getByRole("tab", { name: "Responder" }).click();
  await caja.fill("");

  // AC1
  await caja.click();
  await caja.pressSequentially("/");
  await menu.waitFor({ timeout: 10000 }).catch(() => {});
  ok("AC1 · «/» abre el menú con las tres", (await opciones.count()) === 3, String(await opciones.count()));
  await caja.pressSequentially("hor");
  ok("AC1 · «/hor» deja solo «horario»", (await opciones.count()) === 1 && /\/horario/.test(await opciones.first().innerText()));
  ok("«/» no muestra buscador", await buscador.count() === 0);
  await caja.press("Escape");
  ok("AC1 · Escape lo cierra sin tocar el texto", (await menu.count()) === 0 && (await caja.inputValue()) === "/hor");

  // AC2 con el teclado
  await caja.fill("");
  await caja.pressSequentially("/env");
  await menu.waitFor();
  await caja.press("Enter");
  const conNombre = await caja.inputValue();
  ok("AC2 · Enter elige: «{nombre}» sale con el primer nombre", conNombre === "¡Hola María! Enviamos el mismo día si pides antes de las 14:00.", conNombre);
  ok("AC2 · el menú se cierra", (await menu.count()) === 0);
  ok("AC2 · no se envía solo", peticionesEnvio.length === 0 && (await outbox()) === enviadosAntes);

  // AC2 con ↓ y Tab
  await caja.fill("");
  await caja.pressSequentially("/");
  await menu.waitFor();
  await caja.press("ArrowDown");
  ok("↓ mueve la fila resaltada", (await menu.getByRole("option", { selected: true }).innerText()).includes("/horario"));
  await caja.press("Tab");
  ok("Tab elige", (await caja.inputValue()) === "Abrimos de lunes a sábado de 8:00 a 19:00.");

  // AC3 — en medio del texto, y barras que no abren nada
  await caja.fill("");
  await caja.pressSequentially("Gracias /pa");
  await menu.waitFor();
  await opciones.first().click();
  ok("AC3 · «Gracias /pa» → «Gracias » + la respuesta, con un clic", (await caja.inputValue()) === "Gracias Aceptamos transferencia y tarjeta.", await caja.inputValue());
  await caja.fill("");
  await caja.pressSequentially("son 3/4 de kilo");
  ok("AC3 · «3/4» no abre el menú", (await menu.count()) === 0);
  await caja.fill("");
  await caja.pressSequentially("mira https://tienda.mx");
  ok("AC3 · una URL no abre el menú", (await menu.count()) === 0);

  // Enter sin menú sigue enviando
  await caja.fill(`mensaje normal ${S}`);
  await caja.press("Enter");
  ok("Enter sin menú envía como siempre", Boolean(await hasta(async () => (await outbox()) === enviadosAntes + 1, 10000)));

  await ctx.addCookies([{ name: "ferrychat-theme", value: "dark", url: BASE }]);
  await page.reload();
  await boton.waitFor();
  await page.getByText(`mensaje normal ${S}`).last().waitFor();
  await page.screenshot({ path: join(capturas, "1440-oscuro-cerrado.png") });
  await boton.click();
  await opciones.first().waitFor();
  await page.screenshot({ path: join(capturas, "1440-oscuro.png") });
  for (const [ancho, alto] of [[800, 900], [375, 844]]) {
    const movil = await browser.newContext({
      viewport: { width: ancho, height: alto }, isMobile: true, hasTouch: true,
      storageState: await ctx.storageState(),
    });
    const pantalla = await movil.newPage();
    const tecla = botonRapido(pantalla);
    const panel = menuRapido(pantalla);
    const filasMovil = panel.getByRole("option");
    for (const [tema, cookie] of [["claro", "light"], ["oscuro", "dark"]]) {
      await movil.addCookies([{ name: "ferrychat-theme", value: cookie, url: BASE }]);
      await pantalla.goto(chat);
      await tecla.waitFor();
      await pantalla.getByText(`mensaje normal ${S}`).last().waitFor();
      if (ancho === 375) await pantalla.screenshot({ path: join(capturas, `375-${tema}-cerrado.png`) });
      const [responder, notaTab, derecha] = await Promise.all(
        [pantalla.getByRole("tab", { name: "Responder" }), pantalla.getByRole("tab", { name: "Nota interna" }), tecla].map((l) => l.boundingBox()),
      );
      const centro = (c) => c.y + c.height / 2;
      ok(`${ancho} px, ${tema}: pestañas y botón en una línea, botón a la derecha`, Math.abs(centro(responder) - centro(derecha)) < 2 && Math.abs(centro(notaTab) - centro(derecha)) < 2 && derecha.x >= notaTab.x + notaTab.width, JSON.stringify({ responder, notaTab, derecha }));
      await tecla.tap();
      await filasMovil.first().waitFor();
      if (ancho === 375) await pantalla.screenshot({ path: join(capturas, `375-${tema}.png`) });
      const b = await panel.boundingBox();
      const cajaMovil = await cajaRapida(pantalla).boundingBox();
      const desborde = await pantalla.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      ok(`${ancho} px, ${tema}: cabe y no tapa la caja`, !desborde && b && cajaMovil && b.x >= 0 && b.x + b.width <= ancho && b.y >= 0 && b.y + b.height <= cajaMovil.y, JSON.stringify(b));
    }
    if (ancho === 375) {
      ok("el botón tiene un alto táctil de al menos 44 px", (await tecla.boundingBox())?.height >= 44);
      // Chromium de escritorio no abre el teclado del SO: se baja el alto de
      // la ventana para comprobar que el menú se encoge y desplaza por dentro.
      await pantalla.setViewportSize({ width: ancho, height: 460 });
      const cabe = await hasta(async () => {
        const b = await panel.boundingBox();
        const pie = await cajaRapida(pantalla).boundingBox();
        return b && pie && b.y >= 0 && b.y + b.height <= pie.y && pie.y + pie.height <= 460;
      }, 5000);
      ok("con poco alto caben menú y caja", Boolean(cabe));
      await filasMovil.nth(1).tap();
      ok("se elige tocando", (await cajaRapida(pantalla).inputValue()) === "Abrimos de lunes a sábado de 8:00 a 19:00.");
    }
    await movil.close();
  }

  await page.goto(`${BASE}/inbox?conversation=${cerrada.id}`);
  await page.getByText("La ventana de 24 horas está cerrada.").waitFor();
  ok("la ventana cerrada no ofrece Respuestas", await boton.count() === 0);

  let responderCarga;
  const cargaPendiente = new Promise((resolver) => { responderCarga = resolver; });
  const rutaRespuestas = "**/api/quick-replies";
  await page.route(rutaRespuestas, async (ruta) => {
    await cargaPendiente;
    await ruta.fulfill({ status: 503, json: {} });
  });
  await page.goto(chat);
  await boton.click();
  ok("la carga se anuncia sin mostrar un vacío falso", await menu.getByRole("status").isVisible() && /Cargando/.test(await menu.getByRole("status").innerText()));
  responderCarga();
  await menu.getByText("No se pudieron cargar las respuestas.").waitFor();
  await page.unroute(rutaRespuestas);
  await menu.getByRole("button", { name: "Reintentar" }).click();
  await opciones.first().waitFor();
  ok("tras un error se puede reintentar sin salir del menú", await opciones.count() === 3 && await tieneFoco(buscador));

  console.log("\n== AC4 · un miembro sin permiso ==");
  const mEmail = `miembro-qr-${S}@ferrychat.test`;
  r = await api("/api/settings/team", { method: "POST", data: { name: "Vendedor", email: mEmail, password: temporalDe("password-miembro-qr"), perfil: { tipo: "sistema", clave: "vendedor" } } });
  ok("alta del miembro", r.status() === 201);
  await asignarPerfilSiAplica(async (method, ruta, data) => {
    const x = await api(ruta, { method, data });
    return { status: x.status(), json: await x.json().catch(() => null) };
  }, mEmail);
  const ctxM = await browser.newContext();
  const apiM = (p, init = {}) => ctxM.request.fetch(`${BASE}${p}`, { ...init, headers: { origin: BASE, ...(init.headers ?? {}) } });
  await primeraEntrada(async (ruta, data) => (await apiM(ruta, { method: "POST", data })).status(), mEmail, "password-miembro-qr");
  const listaM = await apiM("/api/quick-replies");
  const jm = await listaM.json();
  ok("el miembro sí las lista (y las usa)", listaM.status() === 200 && jm.respuestas?.length === 3 && jm.puedeEditar === false, JSON.stringify(jm).slice(0, 120));
  ok("crear → 403", (await apiM("/api/quick-replies", { method: "POST", data: { atajo: "x", texto: "y" } })).status() === 403);
  ok("editar → 403", (await apiM(`/api/quick-replies/${horario.id}`, { method: "PATCH", data: { atajo: "x", texto: "y" } })).status() === 403);
  ok("borrar → 403", (await apiM(`/api/quick-replies/${horario.id}`, { method: "DELETE" })).status() === 403);
  await ctxM.close();

  console.log("\n== Ajustes → Respuestas rápidas (interfaz) ==");
  await page.goto(`${BASE}/settings/quick-replies`);
  // En las filas: la descripción de la tarjeta también menciona «/horario».
  const filas = page.locator("li").filter({ hasText: /^\/(horario|pago|envio)/ });
  await filas.first().waitFor({ timeout: 30000 });
  ok("la pantalla lista las tres", (await filas.count()) === 3, String(await filas.count()));
  await page.getByRole("button", { name: "Nueva respuesta" }).click();
  await page.getByLabel("Atajo").fill("Dirección");
  ok("enseña cómo queda el atajo", (await page.getByTestId("form-respuesta").innerText()).includes("/direccion"));
  await page.getByLabel("Texto").fill("Estamos en Av. Juárez 123, Centro.");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByText("/direccion").waitFor({ timeout: 10000 }).catch(() => {});
  ok("crear desde la interfaz", (await page.getByText("/direccion").count()) === 1);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Borrar /direccion" }).click();
  await page.getByText("/direccion").waitFor({ state: "detached", timeout: 10000 }).catch(() => {});
  ok("borrar desde la interfaz", (await page.getByText("/direccion").count()) === 0);

  console.log("\n== AC6 · sin respuestas ==");
  for (const q of (await (await api("/api/quick-replies")).json()).respuestas ?? []) {
    await api(`/api/quick-replies/${q.id}`, { method: "DELETE" });
  }
  await page.goto(chat);
  await caja.waitFor();
  // 051 guarda el borrador de esta conversación: lo que quedó de un paso
  // anterior haría que la «/» caiga pegada al final, donde no abre el menú.
  await caja.fill("");
  await caja.click();
  await caja.pressSequentially("/");
  await menu.getByText("Aún no hay respuestas rápidas.").waitFor();
  const vacio = await menu.innerText();
  ok("el menú dice «Aún no hay respuestas rápidas»", /Aún no hay respuestas rápidas/.test(vacio), vacio);
  ok("y a quien configura le ofrece Ajustes", /Crearlas en Ajustes/.test(vacio));
  await boton.click();
  ok("el menú del botón también muestra el vacío y el enlace", await menu.getByText("Aún no hay respuestas rápidas.").isVisible() && await menu.getByRole("link", { name: "Crearlas en Ajustes" }).isVisible());

  ok("sin errores de JavaScript en la página", errores.length === 0, errores.join(" | "));
  termino = true;
} finally {
  await cerrarNavegador(browser, { fallo: !termino || failures > 0, nombre: "respuestas-rapidas" });
}

console.log(`\n${checks - failures}/${checks} checks en verde`);
process.exit(failures > 0 ? 1 : 0);
