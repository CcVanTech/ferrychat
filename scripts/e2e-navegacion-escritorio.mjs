/**
 * Self-test E2E — Prototipo A/B de navegación en escritorio.
 *
 * Cubre la regresión del scroll cuando se activa «Barra superior»: en
 * escritorio el cascarón pasa a columna y el hijo flex que envuelve a `main`
 * debe poder encogerse (`min-h-0`) para que `main` conserve el tope de altura
 * y el scroll interno de cada pantalla siga siendo el dueño del desplazamiento.
 *
 * Comprueba:
 *  - 1280×800: Lateral → Superior → Lateral, recarga en cada tramo y rueda
 *    real sobre Ajustes → Apariencia (sin scroll de ventana ni del marco).
 *  - 1280×600 (alto corto): mismo contrato y rueda real.
 *  - 390×932 y 820×932: con «Barra superior» guardada manda el cajón vertical
 *    y el contenido sigue haciendo scroll interno.
 *  - Smoke de Bandeja (lista y, si hay conversación, hilo) y de Pedidos si la
 *    bandera PEDIDOS está encendida: scrollers independientes intactos.
 *
 * Uso: node --env-file=.env scripts/e2e-navegacion-escritorio.mjs
 * Requiere app viva (pnpm dev) con E2E_EMAIL / E2E_PASSWORD de una cuenta que
 * pueda entrar y, para Bandeja/Pedidos, datos de la demo. No imprime secretos
 * ni cambia la apariencia del negocio: todo corre en contextos aislados.
 */
import { chromium } from "playwright";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3219";
const EMAIL = process.env.E2E_EMAIL;
const PASSWORD = process.env.E2E_PASSWORD;
if (!EMAIL || !PASSWORD) {
  console.error("Faltan E2E_EMAIL / E2E_PASSWORD en el entorno (p. ej. --env-file=.env).");
  process.exit(2);
}

let failures = 0;
let checks = 0;
function ok(name, cond, extra = "") {
  checks++;
  if (cond) console.log(`  OK  ${name}`);
  else {
    failures++;
    console.log(`  FAIL ${name}${extra ? ` — ${extra}` : ""}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function hasta(fn, ms = 15000, paso = 250) {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > fin) return null;
    await sleep(paso);
  }
}

const CORE_HREFS = ["/inbox", "/contacts", "/pipeline", "/results"];
const SUPERIOR = { name: "ferrychat-nav-escritorio", value: "superior" };

const browser = await chromium.launch();
const errores = [];
const base = await browser.newContext({ viewport: { width: 1280, height: 800 } });
base.setDefaultNavigationTimeout(120000);
base.setDefaultTimeout(30000);
await base.route("**/api/events*", (route) => route.abort());

try {
  let r = await base.request.post(`${BASE}/api/auth/sign-in/email`, {
    headers: { origin: BASE },
    data: { email: EMAIL, password: PASSWORD },
  });
  if (!r.ok()) {
    r = await base.request.post(`${BASE}/api/auth/sign-up/email`, {
      headers: { origin: BASE },
      data: { email: EMAIL, password: PASSWORD, name: "Dueña Navegación" },
    });
  }
  ok("login", r.ok());
  const sesion = await base.storageState();
  const cookiesSesion = sesion.cookies;

  // Los smokes de Bandeja y Pedidos necesitan datos. En `--aislado` la base
  // nace vacía: se carga la demo y se añaden chats y pedidos suficientes para
  // que las listas y el hilo tengan su propio desplazamiento.
  console.log("\n== Datos para los smokes de Bandeja y Pedidos ==");
  const demo = await base.request.post(`${BASE}/api/seed/demo`, {
    headers: { origin: BASE },
    data: {},
  });
  ok("la demo está cargada (o la base ya tenía datos)", demo.ok() || demo.status() === 409, String(demo.status()));
  const PN = `PN-NAV-${Date.now().toString(36).toUpperCase()}`;
  const wa = await base.request.put(`${BASE}/api/settings/whatsapp`, {
    headers: { origin: BASE },
    data: { wabaId: "WABA-NAV", phoneNumberId: PN, token: "tok-nav" },
  });
  ok("número de pruebas para la Bandeja", wa.ok(), String(wa.status()));
  const entrada = (from, name, text) =>
    base.request.post(`${BASE}/api/dev/wa-mock/inbound`, {
      headers: { origin: BASE },
      data: { phoneNumberId: PN, from, name, text },
    });
  const digitos = String(Date.now()).slice(-6);
  for (let i = 0; i < 20; i++) {
    await entrada(`52155${digitos}${String(i).padStart(2, "0")}`, `Nav Cliente ${i}`, `hola ${i}`);
  }
  // Un chat con muchos mensajes para que el hilo tenga scroll propio.
  const telHilo = `52155${digitos}99`;
  for (let i = 0; i < 24; i++) {
    await entrada(telHilo, "Nav Hilo Largo", `mensaje ${i} del hilo de navegación`);
  }
  let listo = false;
  for (let i = 0; i < 60 && !listo; i++) {
    const convs = (await (await base.request.get(`${BASE}/api/conversations`)).json().catch(() => null))?.conversations ?? [];
    listo = convs.filter((c) => String(c.contact?.name ?? "").startsWith("Nav ")).length >= 21;
    if (!listo) await sleep(500);
  }
  ok("Bandeja con chats y un hilo largo", listo);
  const inventario = (await (await base.request.get(`${BASE}/api/inventory?limit=100`)).json().catch(() => null))?.items ?? [];
  const convs = (await (await base.request.get(`${BASE}/api/conversations`)).json().catch(() => null))?.conversations ?? [];
  const pedidos = (await (await base.request.get(`${BASE}/api/orders?limit=500`)).json().catch(() => null))?.orders ?? [];
  if (inventario[0] && convs[0]) {
    const faltan = Math.max(0, 30 - pedidos.length);
    let creados = 0;
    for (let i = 0; i < faltan; i++) {
      const o = await base.request.post(`${BASE}/api/orders`, {
        headers: { origin: BASE },
        data: {
          contactId: convs[0].contact.id,
          lines: [{ inventoryItemId: inventario[0].id, quantity: 1 }],
        },
      });
      if (o.ok()) creados++;
    }
    ok("Pedidos con filas para desplazarse", creados === faltan, `${creados}/${faltan}`);
  } else {
    ok("Pedidos: hay inventario y contactos de la demo", false, JSON.stringify({ inventario: inventario.length, convs: convs.length }));
  }

  // Calienta las rutas en `pnpm dev` para no medir compilaciones.
  for (const ruta of ["/settings/appearance", "/inbox", "/orders"]) {
    await base.request.get(`${BASE}${ruta}`, { timeout: 180000 }).catch(() => null);
  }

  async function nuevoContexto(viewport, opciones = {}) {
    const ctx = await browser.newContext({
      viewport,
      ...opciones,
      storageState: { cookies: cookiesSesion, origins: [] },
    });
    ctx.setDefaultNavigationTimeout(120000);
    ctx.setDefaultTimeout(30000);
    await ctx.route("**/api/events*", (route) => route.abort());
    return ctx;
  }

  async function abrir(ctx, ruta) {
    const p = await ctx.newPage();
    p.setDefaultNavigationTimeout(120000);
    p.setDefaultTimeout(30000);
    await p.route("**/api/events*", (route) => route.abort());
    p.on("pageerror", (e) => errores.push(e.message));
    await p.goto(`${BASE}${ruta}`, { waitUntil: "domcontentloaded" });
    await sleep(700);
    return p;
  }

  async function esperarBarraLista(p) {
    await sleep(300);
    await p
      .waitForFunction(() => {
        const barra = document.querySelector('[data-nav-escritorio="superior"]');
        if (!barra || barra.getBoundingClientRect().width === 0) return true;
        const cont = barra.querySelector('nav[aria-label="Secciones"] > div.overflow-hidden');
        return !cont || cont.scrollWidth <= cont.clientWidth + 1;
      })
      .catch(() => {});
  }

  async function abrirCajon(p) {
    const btn = p.getByRole("button", { name: "Abrir el menú" });
    await btn.waitFor({ timeout: 30000 });
    for (let i = 0; i < 20; i++) {
      const abierto = await p.evaluate(() =>
        [...document.querySelectorAll("aside")].some((a) => {
          const r = a.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(a).visibility !== "hidden";
        })
      );
      if (abierto) return true;
      await btn.click().catch(() => {});
      await sleep(250);
    }
    return false;
  }

  /** Contrato del cascarón y de sus scrollers internos. */
  async function medirLayout(p) {
    return p.evaluate(() => {
      const vh = window.innerHeight;
      const marco = document.querySelector(".app-marco");
      if (!marco) return null;
      const main = document.querySelector("main");
      const col = [...marco.children].find((e) => e.querySelector(":scope > main")) ?? main?.parentElement;
      const rect = (el) => {
        const r = el.getBoundingClientRect();
        return { h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom) };
      };
      const scrollables = [...document.querySelectorAll("main *")]
        .filter((el) => {
          const s = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return (
            (s.overflowY === "auto" || s.overflowY === "scroll") &&
            r.width > 0 &&
            r.height > 0 &&
            s.visibility !== "hidden"
          );
        })
        .map((el, index) => {
          const r = el.getBoundingClientRect();
          return {
            index,
            cl: el.className.slice(0, 90),
            ...rect(el),
            left: Math.round(r.left),
            width: Math.round(r.width),
            sh: el.scrollHeight,
            ch: el.clientHeight,
            st: el.scrollTop,
            scrollable: el.scrollHeight > el.clientHeight + 1,
            cx: Math.round(r.left + r.width / 2),
            cy: Math.round(r.top + r.height / 2),
          };
        });
      return {
        vh,
        docH: document.documentElement.scrollHeight,
        winY: window.scrollY,
        marco: {
          ...rect(marco),
          sh: marco.scrollHeight,
          ch: marco.clientHeight,
          st: marco.scrollTop,
          overflowY: getComputedStyle(marco).overflowY,
          flexDir: getComputedStyle(marco).flexDirection,
        },
        col: col
          ? {
              ...rect(col),
              sh: col.scrollHeight,
              ch: col.clientHeight,
              minH: getComputedStyle(col).minHeight,
              flex: getComputedStyle(col).flex,
            }
          : null,
        main: main
          ? {
              ...rect(main),
              sh: main.scrollHeight,
              ch: main.clientHeight,
              overflowY: getComputedStyle(main).overflowY,
            }
          : null,
        scrollables,
        barraVisible: (() => {
          const b = document.querySelector('[data-nav-escritorio="superior"]');
          if (!b) return false;
          const r = b.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        })(),
        lateralVisible: (() => {
          const l = document.querySelector('[data-nav-escritorio="lateral"]');
          if (!l) return false;
          const r = l.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        })(),
      };
    });
  }

  function contratoFlex(m, etiqueta) {
    if (!m) {
      ok(`${etiqueta}: existe el cascarón`, false);
      return;
    }
    ok(
      `${etiqueta}: el marco no desborda su propia altura`,
      m.marco.sh <= m.marco.ch + 1 && m.marco.overflowY === "hidden",
      JSON.stringify({ marco: m.marco })
    );
    ok(
      `${etiqueta}: el hijo flex padre de main tiene min-height:0 y cabe en el marco`,
      Boolean(m.col) &&
        m.col.minH === "0px" &&
        m.col.h <= m.marco.h + 1 &&
        m.col.top >= 0 &&
        m.col.bottom <= m.vh + 1,
      JSON.stringify({ col: m.col, marco: m.marco })
    );
    ok(
      `${etiqueta}: main queda acotado por el marco y no lo desborda`,
      Boolean(m.main) &&
        m.main.h < m.vh &&
        m.main.h <= m.col.h + 1 &&
        m.main.bottom <= m.vh + 1 &&
        m.main.overflowY === "hidden",
      JSON.stringify({ main: m.main, col: m.col })
    );
    ok(
      `${etiqueta}: la ventana no es el scroller (sin scroll de documento)`,
      m.docH <= m.vh + 1 && m.winY === 0 && m.marco.st === 0,
      JSON.stringify({ vh: m.vh, docH: m.docH, winY: m.winY, marcoSt: m.marco.st })
    );
  }

  /** El scroller de Ajustes: el que más desborda dentro de main, visible. */
  async function scrollerAjustes(p) {
    return p.evaluate(() => {
      const main = document.querySelector("main");
      if (!main) return null;
      const candidatos = [...main.querySelectorAll("*")]
        .filter((el) => {
          const s = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return (
            (s.overflowY === "auto" || s.overflowY === "scroll") &&
            r.width > 80 &&
            r.height > 40 &&
            el.scrollHeight > el.clientHeight + 20
          );
        })
        .sort((a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight));
      const el = candidatos[0];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const mr = main.getBoundingClientRect();
      return {
        cl: el.className.slice(0, 90),
        cx: Math.round(r.left + r.width / 2),
        cy: Math.round(r.top + r.height / 2),
        h: Math.round(r.height),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        mainTop: Math.round(mr.top),
        mainBottom: Math.round(mr.bottom),
        sh: el.scrollHeight,
        ch: el.clientHeight,
        st: el.scrollTop,
      };
    });
  }

  async function probarRuedaAjustes(p) {
    const s = await scrollerAjustes(p);
    if (!s) return { ok: false, motivo: "sin scroller visible" };
    const max = s.sh - s.ch;
    const delta = s.st >= max - 20 ? -500 : 500;
    await p.mouse.move(s.cx, s.cy);
    await p.mouse.wheel(0, delta);
    await sleep(320);
    const despues = await p.evaluate(() => {
      const main = document.querySelector("main");
      const cand = [...main.querySelectorAll("*")]
        .filter((el) => {
          const st = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return (
            (st.overflowY === "auto" || st.overflowY === "scroll") &&
            r.width > 80 &&
            r.height > 40 &&
            el.scrollHeight > el.clientHeight + 20
          );
        })
        .sort((a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight))[0];
      return {
        st: cand?.scrollTop ?? null,
        winY: window.scrollY,
        marcoSt: document.querySelector(".app-marco")?.scrollTop ?? null,
      };
    });
    return {
      ok: despues.st !== null && Math.abs(despues.st - s.st) >= 20 && despues.winY === 0 && despues.marcoSt === 0,
      antes: s.st,
      despues: despues.st,
      delta,
      ventana: despues.winY,
      marco: despues.marcoSt,
      scroller: s,
    };
  }

  async function radiogroupNav(p) {
    const g = p.getByRole("radiogroup", { name: "Navegación en escritorio" });
    await g.waitFor({ timeout: 30000 });
    return g;
  }

  async function esperarMarcoSuperior(p) {
    await p.locator('[data-nav-escritorio="superior"]').waitFor({ timeout: 30000 });
    await esperarBarraLista(p);
  }

  console.log("\n== A · Escritorio 1280×800: rueda real + ida y vuelta Lateral ↔ Superior con recargas ==");
  const ctx1280 = await nuevoContexto({ width: 1280, height: 800 });
  let p = await abrir(ctx1280, "/settings/appearance");
  let grupo = await radiogroupNav(p);
  ok(
    "por defecto arranca en Lateral",
    (await grupo.getByRole("radio", { name: "Lateral" }).isChecked()) &&
      !(await grupo.getByRole("radio", { name: "Barra superior" }).isChecked())
  );
  let m = await medirLayout(p);
  contratoFlex(m, "1280×800 Lateral");
  ok("1280×800 Lateral: riel visible y sin barra superior", m.lateralVisible && !m.barraVisible);
  let rueda = await probarRuedaAjustes(p);
  ok("1280×800 Lateral: la rueda desplaza el panel de Apariencia", rueda.ok, JSON.stringify(rueda));

  await grupo.getByRole("radio", { name: "Barra superior" }).click();
  await esperarMarcoSuperior(p);
  m = await medirLayout(p);
  contratoFlex(m, "1280×800 Superior");
  ok("1280×800 Superior: barra superior visible, sin riel", m.barraVisible && !m.lateralVisible, JSON.stringify({ b: m.barraVisible, l: m.lateralVisible }));
  const sc = await scrollerAjustes(p);
  ok(
    "1280×800 Superior: el scroller de Apariencia queda dentro de main y tiene excedente",
    Boolean(sc) &&
      sc.top >= sc.mainTop - 1 &&
      sc.bottom <= sc.mainBottom + 1 &&
      sc.h < sc.ch + Math.max(0, sc.sh - sc.ch) &&
      sc.sh > sc.ch + 20,
    JSON.stringify(sc)
  );
  rueda = await probarRuedaAjustes(p);
  ok("1280×800 Superior: la rueda desplaza el panel de Apariencia (no el documento)", rueda.ok, JSON.stringify(rueda));

  // Vuelta a Lateral sin recargar
  await grupo.getByRole("radio", { name: "Lateral" }).click();
  await hasta(async () => (await p.locator('[data-nav-escritorio="lateral"]').count()) === 1 && (await p.locator('[data-nav-escritorio="lateral"]').isVisible()));
  m = await medirLayout(p);
  contratoFlex(m, "1280×800 vuelta a Lateral");
  ok("volver a Lateral restaura el riel al momento", m.lateralVisible && !m.barraVisible);
  rueda = await probarRuedaAjustes(p);
  ok("vuelta a Lateral: la rueda sigue desplazando Apariencia", rueda.ok, JSON.stringify(rueda));

  await p.reload({ waitUntil: "domcontentloaded" });
  await sleep(500);
  grupo = await radiogroupNav(p);
  ok("recarga en Lateral conserva Lateral", await grupo.getByRole("radio", { name: "Lateral" }).isChecked());
  m = await medirLayout(p);
  contratoFlex(m, "1280×800 Lateral recargado");
  rueda = await probarRuedaAjustes(p);
  ok("1280×800 Lateral recargado: la rueda sigue funcionando", rueda.ok, JSON.stringify(rueda));

  // Superior + recarga
  await grupo.getByRole("radio", { name: "Barra superior" }).click();
  await esperarMarcoSuperior(p);
  await p.reload({ waitUntil: "domcontentloaded" });
  await esperarMarcoSuperior(p);
  grupo = await radiogroupNav(p);
  ok("recarga en Superior conserva Barra superior", await grupo.getByRole("radio", { name: "Barra superior" }).isChecked());
  m = await medirLayout(p);
  contratoFlex(m, "1280×800 Superior recargado");
  ok("1280×800 Superior recargado: barra visible", m.barraVisible && !m.lateralVisible);
  rueda = await probarRuedaAjustes(p);
  ok("1280×800 Superior recargado: la rueda funciona tras recargar", rueda.ok, JSON.stringify(rueda));

  // Cierre de ida y vuelta: volver a Lateral y recargar
  await grupo.getByRole("radio", { name: "Lateral" }).click();
  await sleep(300);
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.locator('[data-nav-escritorio="lateral"]').waitFor({ timeout: 30000 });
  grupo = await radiogroupNav(p);
  ok("ida y vuelta completa: termina en Lateral tras recargar", await grupo.getByRole("radio", { name: "Lateral" }).isChecked());
  await ctx1280.close();

  console.log("\n== B · Escritorio alto corto (1280×600) con Barra superior guardada ==");
  const ctxCorta = await nuevoContexto({ width: 1280, height: 600 });
  await ctxCorta.addCookies([{ ...SUPERIOR, url: BASE }]);
  p = await abrir(ctxCorta, "/settings/appearance");
  await esperarMarcoSuperior(p);
  m = await medirLayout(p);
  contratoFlex(m, "1280×600 Superior");
  ok("1280×600 Superior: barra visible y main acotado al alto corto", m.barraVisible && m.main.h < 600 && m.main.h > 120, JSON.stringify(m.main));
  const scCorta = await scrollerAjustes(p);
  ok(
    "1280×600 Superior: el scroller interno cabe en el viewport y tiene excedente",
    Boolean(scCorta) && scCorta.bottom <= 600 && scCorta.top >= 0 && scCorta.sh > scCorta.ch + 20,
    JSON.stringify(scCorta)
  );
  rueda = await probarRuedaAjustes(p);
  ok("1280×600 Superior: la rueda desplaza el contenido", rueda.ok, JSON.stringify(rueda));
  await ctxCorta.close();

  console.log("\n== C · Móvil 390×932 y tableta 820×932 con Barra superior guardada ==");
  for (const caso of [
    { nombre: "móvil 390×932", viewport: { width: 390, height: 932 }, opciones: { hasTouch: true, isMobile: true } },
    { nombre: "tableta 820×932", viewport: { width: 820, height: 932 }, opciones: { hasTouch: true } },
  ]) {
    const ctx = await nuevoContexto(caso.viewport, caso.opciones);
    await ctx.addCookies([{ ...SUPERIOR, url: BASE }]);
    p = await abrir(ctx, "/settings/appearance");
    await p.getByRole("button", { name: "Abrir el menú" }).waitFor({ timeout: 30000 });
    m = await medirLayout(p);
    contratoFlex(m, `${caso.nombre} Superior guardada`);
    ok(`${caso.nombre}: manda el patrón vertical (sin barra superior)`, !m.barraVisible && !m.lateralVisible, JSON.stringify({ b: m.barraVisible, l: m.lateralVisible }));
    const scMovil = await scrollerAjustes(p);
    ok(
      `${caso.nombre}: el scroller de contenido existe y cabe en el viewport`,
      Boolean(scMovil) && scMovil.bottom <= 932 && scMovil.top >= 0 && scMovil.sh > scMovil.ch + 20,
      JSON.stringify(scMovil)
    );
    rueda = await probarRuedaAjustes(p);
    ok(`${caso.nombre}: la rueda desplaza el contenido interno`, rueda.ok, JSON.stringify(rueda));

    const abierto = await abrirCajon(p);
    ok(`${caso.nombre}: el cajón vertical abre desde la hamburguesa`, Boolean(abierto));
    await sleep(250);
    const cajon = await p.evaluate(() => {
      const asides = [...document.querySelectorAll("aside")].filter((a) => {
        const r = a.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(a).visibility !== "hidden";
      });
      const aside = asides[0];
      const nav = aside?.querySelector('nav[aria-label="Secciones"]');
      const links = [...(nav?.querySelectorAll("a[href]") ?? [])].map((a) => ({
        href: a.getAttribute("href"),
        top: a.getBoundingClientRect().top,
      }));
      const todos = [...(aside?.querySelectorAll("a[href]") ?? [])].map((a) => a.getAttribute("href"));
      return {
        asides: asides.length,
        hrefs: links.map((l) => l.href),
        todos,
        tops: links.map((l) => l.top),
        ancho: asides.length ? Math.round(asides[0].getBoundingClientRect().width) : 0,
      };
    });
    ok(
      `${caso.nombre}: cajón vertical con los destinos y apilado en vertical`,
      cajon.asides === 1 &&
        cajon.ancho >= 260 &&
        CORE_HREFS.every((h) => cajon.hrefs.includes(h)) &&
        cajon.todos.includes("/settings") &&
        cajon.tops.length > 4 &&
        cajon.tops.every((t, i) => i === 0 || t > cajon.tops[i - 1]),
      JSON.stringify(cajon)
    );
    // Navegar desde el cajón cierra el cajón y el contenido sigue acotado
    await p.locator('aside nav[aria-label="Secciones"] a[href="/contacts"]').click();
    await p.waitForURL("**/contacts");
    await sleep(500);
    const trasNav = await medirLayout(p);
    contratoFlex(trasNav, `${caso.nombre} tras navegar desde el cajón`);
    const asidesVisibles = await p.evaluate(
      () =>
        [...document.querySelectorAll("aside")].filter((a) => {
          const r = a.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(a).visibility !== "hidden";
        }).length
    );
    ok(`${caso.nombre}: navegar desde el cajón lo cierra`, asidesVisibles === 0);
    await ctx.close();
  }

  console.log("\n== D · Smoke Bandeja (1280×800, Barra superior) ==");
  const ctxInbox = await nuevoContexto({ width: 1280, height: 800 });
  await ctxInbox.addCookies([{ ...SUPERIOR, url: BASE }]);
  p = await abrir(ctxInbox, "/inbox");
  await esperarMarcoSuperior(p);
  await sleep(900);
  m = await medirLayout(p);
  contratoFlex(m, "Bandeja 1280×800 Superior");
  const lista = await p.evaluate(() => {
    const main = document.querySelector("main");
    if (!main) return null;
    const el = [...main.querySelectorAll("*")]
      .filter((e) => {
        const s = getComputedStyle(e);
        const r = e.getBoundingClientRect();
        return (s.overflowY === "auto" || s.overflowY === "scroll") && r.width > 100 && r.height > 100 && e.scrollHeight > e.clientHeight + 20;
      })
      .sort((a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight))[0];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      cl: el.className.slice(0, 80),
      cx: Math.round(r.left + r.width / 2),
      cy: Math.round(r.top + r.height / 2),
      st: el.scrollTop,
      sh: el.scrollHeight,
      ch: el.clientHeight,
      bottom: Math.round(r.bottom),
    };
  });
  ok("Bandeja: la lista tiene su propio scroller visible dentro del viewport", Boolean(lista) && lista.bottom <= 800 && lista.sh > lista.ch + 20, JSON.stringify(lista));
  if (lista) {
    await p.mouse.move(lista.cx, lista.cy);
    await p.mouse.wheel(0, 400);
    await sleep(320);
    const listaDespues = await p.evaluate(() => {
      const main = document.querySelector("main");
      const els = [...main.querySelectorAll("*")].filter((e) => {
        const s = getComputedStyle(e);
        const r = e.getBoundingClientRect();
        return (s.overflowY === "auto" || s.overflowY === "scroll") && r.width > 100 && r.height > 100 && e.scrollHeight > e.clientHeight + 20;
      }).sort((a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight));
      return {
        st: els[0]?.scrollTop ?? null,
        winY: window.scrollY,
        marcoSt: document.querySelector(".app-marco")?.scrollTop ?? null,
      };
    });
    ok(
      "Bandeja: la rueda sobre la lista mueve solo su scroller",
      listaDespues.st !== null && Math.abs(listaDespues.st - lista.st) >= 20 && listaDespues.winY === 0 && listaDespues.marcoSt === 0,
      JSON.stringify({ antes: lista.st, despues: listaDespues })
    );
  }
  const convBtn = p.locator("main ul > li button").first();
  if ((await convBtn.count()) > 0) {
    await convBtn.click();
    await sleep(900);
    m = await medirLayout(p);
    contratoFlex(m, "Bandeja con conversación");
    const scrollers = await p.evaluate(() => {
      const main = document.querySelector("main");
      const mr = main?.getBoundingClientRect();
      return [...(main?.querySelectorAll("*") ?? [])]
        .filter((e) => {
          const s = getComputedStyle(e);
          const r = e.getBoundingClientRect();
          return (s.overflowY === "auto" || s.overflowY === "scroll") && r.width > 80 && r.height > 80;
        })
        .map((e, index) => {
          const r = e.getBoundingClientRect();
          return {
            index,
            cl: e.className.slice(0, 80),
            left: Math.round(r.left),
            cx: Math.round(r.left + r.width / 2),
            cy: Math.round(r.top + r.height / 2),
            h: Math.round(r.height),
            top: Math.round(r.top),
            bottom: Math.round(r.bottom),
            sh: e.scrollHeight,
            ch: e.clientHeight,
            st: e.scrollTop,
            dentroDeMain: mr ? r.top >= mr.top - 1 && r.bottom <= mr.bottom + 1 : false,
          };
        });
    });
    ok(
      "Bandeja con conversación: lista e hilo tienen scrollers separados dentro de main",
      scrollers.length >= 2 && scrollers.every((s) => s.dentroDeMain),
      JSON.stringify(scrollers)
    );
    // Rueda real sobre el hilo: mueve SOLO su scroller (no lista, panel, marco ni ventana).
    const hilo = scrollers.find((s) => s.cl.includes("px-3 py-5")) ?? scrollers.find((s) => s.cx > 450);
    if (hilo && hilo.sh > hilo.ch + 20) {
      const max = hilo.sh - hilo.ch;
      const delta = hilo.st >= max - 20 ? -350 : 350;
      await p.mouse.move(hilo.cx, hilo.cy);
      await p.mouse.wheel(0, delta);
      await sleep(320);
      const estado = await p.evaluate(() => {
        const main = document.querySelector("main");
        return {
          scrollers: [...main.querySelectorAll("*")]
            .filter((e) => {
              const s = getComputedStyle(e);
              const r = e.getBoundingClientRect();
              return (s.overflowY === "auto" || s.overflowY === "scroll") && r.width > 80 && r.height > 80;
            })
            .map((e) => e.scrollTop),
          winY: window.scrollY,
          marcoSt: document.querySelector(".app-marco")?.scrollTop ?? 0,
          docH: document.documentElement.scrollHeight,
          vh: window.innerHeight,
        };
      });
      const antes = scrollers.map((s) => s.st);
      ok(
        "Bandeja con conversación: la rueda sobre el hilo mueve solo el hilo y no la ventana",
        estado.scrollers.length === antes.length &&
          estado.scrollers.every((st, i) => (i === hilo.index ? Math.abs(st - antes[i]) >= 20 : st === antes[i])) &&
          estado.winY === 0 &&
          estado.marcoSt === 0 &&
          estado.docH <= estado.vh + 1,
        JSON.stringify({ antes, despues: estado, delta })
      );
    }
  } else {
    ok("Bandeja: no hay conversaciones en la demo (se omite el hilo)", true);
  }
  await ctxInbox.close();

  console.log("\n== E · Smoke Pedidos si PEDIDOS está encendido ==");
  const rOrders = await base.request.get(`${BASE}/orders`);
  if (rOrders.status() === 404) {
    ok("Pedidos: bandera PEDIDOS apagada (se omite)", true);
  } else {
    ok("Pedidos responde", rOrders.ok(), String(rOrders.status()));
    const ctxOrders = await nuevoContexto({ width: 1280, height: 800 });
    await ctxOrders.addCookies([{ ...SUPERIOR, url: BASE }]);
    p = await abrir(ctxOrders, "/orders");
    await esperarMarcoSuperior(p);
    await sleep(1000);
    m = await medirLayout(p);
    contratoFlex(m, "Pedidos 1280×800 Superior");
    const scOrders = await scrollerAjustes(p);
    ok(
      "Pedidos: su scroller independiente queda acotado y con excedente",
      Boolean(scOrders) && scOrders.top >= scOrders.mainTop - 1 && scOrders.bottom <= scOrders.mainBottom + 1 && scOrders.sh > scOrders.ch + 20,
      JSON.stringify(scOrders)
    );
    if (scOrders) {
      const max = scOrders.sh - scOrders.ch;
      const delta = scOrders.st >= max - 20 ? -400 : 400;
      await p.mouse.move(scOrders.cx, scOrders.cy);
      await p.mouse.wheel(0, delta);
      await sleep(320);
      const stOrders = await p.evaluate(() => {
        const main = document.querySelector("main");
        const el = [...main.querySelectorAll("*")].filter((e) => {
          const s = getComputedStyle(e);
          const r = e.getBoundingClientRect();
          return (s.overflowY === "auto" || s.overflowY === "scroll") && r.width > 80 && r.height > 40 && e.scrollHeight > e.clientHeight + 20;
        }).sort((a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight))[0];
        return { st: el?.scrollTop ?? null, winY: window.scrollY, marcoSt: document.querySelector(".app-marco")?.scrollTop ?? 0 };
      });
      ok(
        "Pedidos: la rueda desplaza su contenido sin mover la ventana",
        stOrders.st !== null && Math.abs(stOrders.st - scOrders.st) >= 20 && stOrders.winY === 0 && stOrders.marcoSt === 0,
        JSON.stringify({ antes: scOrders.st, despues: stOrders })
      );
    }
    await ctxOrders.close();
  }

  await base.close();
  ok("sin errores de página en el navegador", errores.length === 0, JSON.stringify(errores.slice(0, 3)));
} catch (e) {
  failures++;
  console.error("ERROR en verificación:", e);
  try {
    await base.close();
  } catch {
    /* nada */
  }
} finally {
  await browser.close();
}
console.log(`\n${checks - failures}/${checks} checks OK${failures ? ` · ${failures} fallos` : ""}`);
process.exit(failures ? 1 : 0);
