/**
 * Self-test E2E — 113 (fase B): el hilo por partes.
 * Guion: tests/e2e/us-hilo-por-partes.md.
 *
 *   - Un chat de 180 mensajes (algunos con el mismo instante, imágenes y una
 *     cita a uno antiguo), con nota y evento anteriores a la primera página.
 *   - Abre con los últimos 50, al final; carga anteriores con `antes` sin
 *     mover lo que se lee (también cuando las imágenes cargan después) y
 *     reintenta si falla.
 *   - Salta con `alrededor` a un mensaje antiguo citado; avisa de un mensaje
 *     nuevo sin mover la vista; «Ir a lo último» y `despues` hasta el presente
 *     sin huecos ni repetidos.
 *   - Al cambiar de chat se descarta una página en vuelo y se conserva el
 *     borrador y la URL.
 *
 * Uso: node --env-file=<env> scripts/e2e-hilo-por-partes.mjs
 * `CAPTURAS_DIR` guarda las capturas a 1440 y 390.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import postgres from "postgres";

const BASE = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const EMAIL = process.env.E2E_EMAIL ?? "e2e@ferrychat.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "password-e2e-123";
const SALIDA = process.env.CAPTURAS_DIR ?? null;
const RUN = Date.now().toString(36);
const PN = `PN-HILO-${RUN}`;
const TOTAL = 180;
const IMAGENES = new Set([95, 105, 115, 125, 145, 160]);

let cookie = "";
let failures = 0;
let checks = 0;
function ok(nombre, cond, extra = "") {
  checks++;
  if (cond) console.log(`  OK  ${nombre}`);
  else {
    failures++;
    console.log(`  FAIL ${nombre}${extra ? ` — ${String(extra).slice(0, 400)}` : ""}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function hasta(fn, ms = 20000, paso = 200) {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > fin) return null;
    await sleep(paso);
  }
}

async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      origin: BASE,
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const set = res.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  const texto = await res.text();
  let json = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {}
  return { status: res.status, ok: res.ok, json, texto };
}

function cookiesDe(cabecera) {
  return cabecera
    .split("; ")
    .map((par) => {
      const i = par.indexOf("=");
      return { name: par.slice(0, i), value: par.slice(i + 1), url: BASE };
    })
    .filter((c) => c.name);
}

const pad = (n) => String(n).padStart(3, "0");
const textoDe = (i) => `Hilo ${RUN} mensaje ${pad(i)}`;
const tokenDe = (i) =>
  IMAGENES.has(i) ? `foto ${pad(i)}` : `mensaje ${pad(i)}`;
const secuenciaDe = (desde, hasta, extra = []) => [
  ...Array.from({ length: hasta - desde + 1 }, (_, k) => tokenDe(desde + k)),
  ...extra,
];

let convLargo;
let convCorto;
let NOMBRE_CORTO;
let NOMBRE_LARGO;
let FROM_LARGO;
let BASE_SEC;

async function preparar() {
  console.log("== Preparación ==");
  let r = await api("/api/auth/sign-in/email", {
    method: "POST",
    body: { email: EMAIL, password: PASSWORD },
  });
  if (!r.ok) {
    r = await api("/api/auth/sign-up/email", {
      method: "POST",
      body: { email: EMAIL, password: PASSWORD, name: "Dueña E2E" },
    });
  }
  ok("sesión de la dueña", r.ok, `${r.status} ${r.texto}`);
  r = await api("/api/settings/whatsapp", {
    method: "PUT",
    body: { wabaId: `WABA-HILO-${RUN}`, phoneNumberId: PN, token: "tok-hilo-e2e" },
  });
  ok("WhatsApp apuntando al wa-mock", r.ok, r.texto);

  const NOMBRE = `Hilo Largo ${RUN}`;
  NOMBRE_LARGO = NOMBRE;
  const from = `52155${String(Date.now()).slice(-8)}`;
  FROM_LARGO = from;
  const baseSec = Math.floor(Date.now() / 1000) + 300;
  BASE_SEC = baseSec;
  const wamid = (i) => `wamid.hilo.${RUN}.${pad(i)}`;
  const entra = async (extra) => {
    const x = await api("/api/dev/wa-mock/inbound", {
      method: "POST",
      body: { phoneNumberId: PN, from, name: NOMBRE, ...extra },
    });
    if (!x.ok) throw new Error(`Entrante ${x.status}: ${x.texto}`);
  };

  await entra({ text: textoDe(1), waMessageId: wamid(1), timestamp: baseSec });
  convLargo = await hasta(async () => {
    const lista = (await api("/api/conversations")).json?.conversations ?? [];
    return lista.find((c) => c.contact.name === NOMBRE) ?? null;
  });
  if (!convLargo) throw new Error("No apareció la conversación larga");

  // Nota y evento antes de la primera página (131).
  r = await api(`/api/conversations/${convLargo.id}/notes`, {
    method: "POST",
    body: { texto: `Nota vieja ${RUN}` },
  });
  ok("nota interna anterior a la primera página", r.ok, r.texto);

  const tablero = (await api("/api/pipeline/board")).json;
  const lead = tablero?.leads?.find(
    (l) => l.conversationId === convLargo.id || l.contact?.id === convLargo.contact?.id
  );
  const otraEtapa = tablero?.stages?.find(
    (s) => s.kind === "open" && s.id !== lead?.stageId
  );
  if (lead && otraEtapa) {
    r = await api(`/api/pipeline/leads/${lead.id}`, {
      method: "PATCH",
      body: { stageId: otraEtapa.id },
    });
  }
  ok("evento de etapa anterior a la primera página", Boolean(lead && otraEtapa) && r.ok, r.texto);

  for (let i = 2; i <= TOTAL; i++) {
    const ts = baseSec + Math.floor((i - 1) / 3); // tercios de mensajes al mismo instante
    if (IMAGENES.has(i)) {
      await entra({
        type: "image",
        mediaId: `media-hilo-${RUN}-${i}`,
        mimeType: "image/png",
        caption: `Hilo ${RUN} foto ${pad(i)}`,
        waMessageId: wamid(i),
        timestamp: ts,
      });
    } else if (i === TOTAL) {
      await entra({
        text: textoDe(i),
        waMessageId: wamid(i),
        timestamp: ts,
        replyTo: wamid(10), // cita a un mensaje muy anterior a la última página
      });
    } else {
      await entra({ text: textoDe(i), waMessageId: wamid(i), timestamp: ts });
    }
  }

  // El mock procesa los webhooks en paralelo: se espera a que estén los 180
  // en la base y se fija el orden de llegada del servidor (001…180, con la
  // nota y los eventos entre el 001 y el 002). `created_at` queda en el pasado:
  // lo que llegue después va al final.
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("Falta DATABASE_URL para ordenar la siembra en la base");
  const sqlBase = postgres(databaseUrl, { max: 1, onnotice: () => {} });
  try {
    const patron = `^wamid\\.hilo\\.${RUN}\\.\\d{3}$`;
    const completo = await hasta(async () => {
      const [fila] = await sqlBase`
        SELECT count(*)::int AS n FROM message
        WHERE conversation_id = ${convLargo.id} AND wa_message_id ~ ${patron}
      `;
      return fila?.n === TOTAL;
    }, 60000, 150);
    ok("los 180 mensajes quedaron procesados", Boolean(completo));
    if (!completo) throw new Error("No se procesaron los 180 mensajes");
    await sqlBase`
      UPDATE message
      SET created_at = date_trunc('second', now()) - interval '2 hours'
        + ((right(wa_message_id, 3))::int * interval '10 seconds')
      WHERE conversation_id = ${convLargo.id}
        AND wa_message_id ~ ${patron}
    `;
    await sqlBase`
      UPDATE conversation_note
      SET created_at = date_trunc('second', now()) - interval '2 hours' + interval '15 seconds'
      WHERE conversation_id = ${convLargo.id} AND texto = ${`Nota vieja ${RUN}`}
    `;
    if (lead) {
      const eventos = await sqlBase`
        SELECT id FROM lead_stage_event WHERE lead_id = ${lead.id}
        ORDER BY occurred_at, id
      `;
      for (let i = 0; i < eventos.length; i++) {
        await sqlBase`
          UPDATE lead_stage_event
          SET occurred_at = date_trunc('second', now()) - interval '2 hours'
            + interval '16 seconds' + ${`${i} seconds`}::interval
          WHERE id = ${eventos[i].id}
        `;
      }
    }
  } finally {
    await sqlBase.end({ timeout: 2 }).catch(() => {});
  }

  const notas = (await api(`/api/conversations/${convLargo.id}/notes`)).json?.notas ?? [];
  const eventos = (await api(`/api/conversations/${convLargo.id}/eventos`)).json?.eventos ?? [];
  ok("la API trae la nota y el evento", notas.length >= 1 && eventos.length >= 1, `${notas.length}/${eventos.length}`);

  NOMBRE_CORTO = `Hilo Corto ${RUN}`;
  const from2 = `52156${String(Date.now()).slice(-8)}`;
  for (const [n, texto] of [
    [1, `Corto ${RUN} uno`],
    [2, `Corto ${RUN} dos`],
  ]) {
    await api("/api/dev/wa-mock/inbound", {
      method: "POST",
      body: {
        phoneNumberId: PN,
        from: from2,
        name: NOMBRE_CORTO,
        text: texto,
        waMessageId: `wamid.hilo.${RUN}.c${n}`,
      },
    });
  }
  convCorto = await hasta(async () => {
    const lista = (await api("/api/conversations")).json?.conversations ?? [];
    return lista.find((c) => c.contact.name === NOMBRE_CORTO) ?? null;
  });
  await hasta(async () => {
    const d = (await api(`/api/conversations/${convCorto.id}/messages?limit=50`)).json;
    return (d?.messages?.length ?? 0) === 2 ? d : null;
  });
  ok("las dos conversaciones están listas", Boolean(convLargo && convCorto));
}

async function capturar(page, nombre) {
  if (!SALIDA) return;
  mkdirSync(SALIDA, { recursive: true });
  await page.screenshot({ path: join(SALIDA, nombre) });
}

async function principal(browser) {
  console.log("\n== 1-2 · últimos 50 al final, anteriores con ancla y reintento ==");
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies(cookiesDe(cookie));
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));

  // Las fotos tardan: se comprueba que el ancla aguanta cuando crecen.
  await page.route("**/api/media/**", async (route) => {
    await sleep(900);
    await route.continue().catch(() => {});
  });

  await page.goto(`${BASE}/inbox?conversation=${convLargo.id}`, { waitUntil: "domcontentloaded" });
  const hilo = page.locator("[data-hilo-por-partes]");
  const secuencia = () =>
    page.locator("[data-message-id]").evaluateAll((ns, run) => {
      const re = new RegExp(
        `Hilo ${run} (mensaje \\d{3}|foto \\d{3}|nuevo mientras mira|tarde con hora vieja)`
      );
      return ns.map((n) => {
        const clon = n.cloneNode(true);
        clon.querySelectorAll("[data-quote-of]").forEach((x) => x.remove());
        const texto = clon.textContent ?? "";
        return (texto.match(re) || [])[1] ?? "?";
      });
    }, RUN);
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  await hilo.waitFor({ timeout: 30000 });
  await page.locator("[data-message-id]").filter({ hasText: textoDe(TOTAL) }).first().waitFor({ timeout: 30000 });
  await hasta(async () => (await page.locator("[data-message-id]").count()) === 50);
  const inicial = await page.locator("[data-message-id]").evaluateAll((ns) => ns.map((n) => n.getAttribute("data-message-id")));
  ok("abre con los últimos 50", inicial.length === 50 && new Set(inicial).size === 50, `n=${inicial.length}`);
  ok("el primero cargado es el 131", await page.locator("[data-message-id]").filter({ hasText: textoDe(131) }).count() === 1);
  const seqInicial = await secuencia();
  ok(
    "la última página está en el orden exacto y continuo del servidor (131→180)",
    igual(seqInicial, secuenciaDe(131, 180)),
    JSON.stringify(seqInicial)
  );

  const alFondo = await hilo.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);
  ok("abre pegado al final", alFondo >= 0 && alFondo < 8, `faltan ${alFondo}px`);
  await sleep(300);
  ok("la nota anterior al primer cargado no se amontona arriba", await page.locator("[data-nota-id]").count() === 0);
  ok("ni el evento anterior al primer cargado", await page.locator("[data-evento-id]").count() === 0);
  ok(
    "el botón accesible «Cargar mensajes anteriores» existe",
    (await page.getByRole("button", { name: "Cargar mensajes anteriores" }).count()) === 1
  );
  await capturar(page, "hilo-1440-ultimos.png");

  // Primer intento de anteriores: falla y se reintenta.
  let fallosAntes = 1;
  const manejarAntes = async (route) => {
    const url = route.request().url();
    if (!url.includes("/messages?") || !url.includes("antes=")) return route.continue();
    if (fallosAntes > 0) {
      fallosAntes--;
      return route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "fallo_e2e", message: "fallo simulado" } }),
      });
    }
    await sleep(500); // deja ver el aviso pequeño de carga
    return route.continue();
  };
  await page.route(/\/api\/conversations\/[^/]+\/messages\?/, manejarAntes);

  await hilo.evaluate((el) => {
    el.scrollTop = 0;
    el.dispatchEvent(new Event("scroll"));
  });
  await page.locator("[data-reintentar-anteriores]").waitFor({ timeout: 8000 });
  ok("si falla el anterior, avisa con Reintentar sin perder lo cargado", (await page.locator("[data-message-id]").count()) === 50);
  await capturar(page, "hilo-1440-error-anteriores.png");

  const ancla = await hilo.evaluate((el) => {
    const caja = el.getBoundingClientRect();
    const nodos = [...el.querySelectorAll("[data-message-id]")];
    const visible = nodos.find((n) => n.getBoundingClientRect().bottom > caja.top + 1) ?? nodos[0];
    return visible
      ? { id: visible.getAttribute("data-message-id"), top: visible.getBoundingClientRect().top - caja.top }
      : null;
  });

  await page.locator("[data-reintentar-anteriores]").click();
  const avisoCarga = await page
    .locator("[data-cargando-anteriores]")
    .waitFor({ state: "visible", timeout: 1400 })
    .then(() => true)
    .catch(() => false);
  ok("arriba sale el aviso pequeño de carga", avisoCarga);
  await page.waitForFunction(() => document.querySelectorAll("[data-message-id]").length === 100, null, { timeout: 15000 });
  // Fuerza a cargar las fotos perezosas del tramo recién insertado.
  await page.evaluate(() => document.querySelectorAll("img").forEach((img) => { img.loading = "eager"; }));

  const medirPorId = (id) =>
    hilo.evaluate((el, msgId) => {
      const caja = el.getBoundingClientRect();
      const nodo = el.querySelector(`[data-message-id="${CSS.escape(msgId)}"]`);
      return nodo ? { top: nodo.getBoundingClientRect().top - caja.top, scrollTop: el.scrollTop } : null;
    }, id);
  const medirAncla = () => (ancla?.id ? medirPorId(ancla.id) : Promise.resolve(null));

  const tras = await medirAncla();
  ok(
    "cargar anteriores conserva el ancla de scroll",
    Boolean(ancla && tras) && Math.abs(tras.top - ancla.top) <= 2 && tras.scrollTop > 0,
    JSON.stringify({ ancla, tras })
  );
  await sleep(1600);
  const trasFotos = await medirAncla();
  ok(
    "el ancla aguanta cuando las imágenes cargan después",
    Boolean(trasFotos) && Math.abs(trasFotos.top - ancla.top) <= 3,
    JSON.stringify({ ancla, trasFotos })
  );
  const ids100 = await page.locator("[data-message-id]").evaluateAll((ns) => ns.map((n) => n.getAttribute("data-message-id")));
  ok("anteriores se agregan sin duplicar (100 únicos)", ids100.length === 100 && new Set(ids100).size === 100);
  ok("llegó el mensaje 081", await page.locator("[data-message-id]").filter({ hasText: textoDe(81) }).count() === 1);
  const seq100 = await secuencia();
  ok(
    "tras antes el hilo sigue exacto y continuo (81→180)",
    igual(seq100, secuenciaDe(81, 180)),
    JSON.stringify(seq100)
  );

  console.log("\n== 3 · salto con alrededor, aviso y despues hasta el presente ==");
  await hilo.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  const msj180 = page.locator("[data-message-id]").filter({ hasText: textoDe(TOTAL) }).first();
  await msj180.scrollIntoViewIfNeeded();
  const cita = msj180.locator("[data-quote-of]").first();
  await cita.waitFor({ timeout: 10000 });
  await cita.click();

  const msj10 = page.locator("[data-message-id]").filter({ hasText: textoDe(10) }).first();
  await msj10.waitFor({ timeout: 15000 });
  await page.locator("[data-ir-a-lo-ultimo]").waitFor({ timeout: 10000 });
  await page.waitForFunction(() => document.querySelectorAll("[data-message-id]").length === 50, null, { timeout: 10000 });
  const saltado = await page.evaluate((texto) => {
    const el = [...document.querySelectorAll("[data-message-id]")].find((n) => n.textContent?.includes(texto));
    if (!el) return null;
    const sc = el.closest("[data-hilo-por-partes]");
    const a = el.getBoundingClientRect();
    const b = sc.getBoundingClientRect();
    return {
      visible: a.top >= b.top && a.bottom <= b.bottom,
      resaltado: /ring-2/.test(el.className),
      alFondo: sc.scrollHeight - sc.scrollTop - sc.clientHeight < 24,
    };
  }, textoDe(10));
  ok("el salto a un mensaje antiguo lo deja a la vista y resaltado", saltado?.visible && saltado?.resaltado && !saltado?.alFondo, JSON.stringify(saltado));
  ok("la ventana antigua no mezcla el mensaje nuevo del final", await page.locator("[data-message-id]").filter({ hasText: textoDe(TOTAL) }).count() === 0);
  const seqAlrededor = await secuencia();
  ok(
    "alrededor trae una ventana continua y en orden (001→050)",
    igual(seqAlrededor, secuenciaDe(1, 50)),
    JSON.stringify(seqAlrededor)
  );
  const posBoton = await page.evaluate(() => {
    const sc = document.querySelector("[data-hilo-por-partes]");
    const btn = document.querySelector("[data-ir-a-lo-ultimo]");
    if (!sc || !btn) return null;
    const a = sc.getBoundingClientRect();
    const b = btn.getBoundingClientRect();
    return {
      dentro: b.left >= a.left && b.right <= a.right && b.top >= a.top && b.bottom <= a.bottom,
      abajoDerecha: b.left > a.left + a.width * 0.55 && b.top > a.top + a.height * 0.55,
    };
  });
  ok("«Ir a lo último» va abajo a la derecha del hilo", posBoton?.dentro && posBoton?.abajoDerecha, JSON.stringify(posBoton));
  ok("la URL conserva la conversación", new URL(page.url()).searchParams.get("conversation") === convLargo.id);
  await capturar(page, "hilo-1440-ventana-antigua.png");

  const id10 = await msj10.getAttribute("data-message-id");
  const antesAviso = await hilo.evaluate((el) => el.scrollTop);
  const top10Antes = await medirPorId(id10);
  const nuevoTexto = `Hilo ${RUN} nuevo mientras mira`;
  const rNuevo = await api("/api/dev/wa-mock/inbound", {
    method: "POST",
    body: {
      phoneNumberId: PN,
      from: FROM_LARGO,
      name: NOMBRE_LARGO,
      text: nuevoTexto,
      waMessageId: `wamid.hilo.${RUN}.nuevo`,
      timestamp: Math.floor(Date.now() / 1000) + 900,
    },
  });
  ok("entra un mensaje nuevo mientras se ve la ventana antigua", rNuevo.ok, rNuevo.texto);
  const aviso = await page.locator("[data-aviso-nuevos]").waitFor({ timeout: 12000 }).then(() => true).catch(() => false);
  ok("el mensaje nuevo avisa en la ventana antigua", aviso);
  const trasAviso = await hilo.evaluate((el) => el.scrollTop);
  const top10Despues = await medirPorId(id10);
  ok(
    "el aviso no mueve la vista",
    Math.abs(trasAviso - antesAviso) <= 1 && (!top10Antes || !top10Despues || Math.abs(top10Despues.top - top10Antes.top) <= 2),
    JSON.stringify({ antesAviso, trasAviso, top10Antes, top10Despues })
  );
  ok("el mensaje nuevo no se mezcla en la ventana antigua", await page.locator("[data-message-id]").filter({ hasText: nuevoTexto }).count() === 0);
  await capturar(page, "hilo-1440-aviso-nuevos.png");

  await page.locator("[data-ir-a-lo-ultimo]").click();
  const ultimoMsg = page.locator("[data-message-id]").filter({ hasText: nuevoTexto }).first();
  await ultimoMsg.waitFor({ timeout: 15000 });
  await hasta(async () => (await page.locator("[data-ir-a-lo-ultimo]").count()) === 0);
  ok("«Ir a lo último» vuelve al presente y quita el aviso", await page.locator("[data-aviso-nuevos]").count() === 0);
  ok("el mensaje nuevo ya está en la última página", await ultimoMsg.count() === 1);
  ok("la ventana última tiene 50 mensajes y ya no está el 131", (await page.locator("[data-message-id]").count()) === 50 && await page.locator("[data-message-id]").filter({ hasText: textoDe(131) }).count() === 0);
  const seqUltima = await secuencia();
  ok(
    "la última página nueva va exacta y continua (132→180 + nuevo)",
    igual(seqUltima, secuenciaDe(132, 180, ["nuevo mientras mira"])),
    JSON.stringify(seqUltima)
  );
  const alFondoFinal = await hilo.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);
  ok("«Ir a lo último» queda al final", alFondoFinal >= 0 && alFondoFinal < 8, `faltan ${alFondoFinal}px`);

  console.log("\n== 3b · desde alrededor se baja con despues hasta el presente ==");
  const msj180b = page.locator("[data-message-id]").filter({ hasText: textoDe(TOTAL) }).first();
  await msj180b.scrollIntoViewIfNeeded();
  await msj180b.locator("[data-quote-of]").first().click();
  await page.locator("[data-ir-a-lo-ultimo]").waitFor({ timeout: 15000 });
  await page.locator("[data-message-id]").filter({ hasText: textoDe(10) }).first().waitFor({ timeout: 15000 });
  let vueltas = 0;
  while ((await page.locator("[data-ir-a-lo-ultimo]").count()) > 0 && vueltas < 10) {
    const antes = await page.locator("[data-message-id]").count();
    await hilo.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      el.dispatchEvent(new Event("scroll"));
    });
    const crecio = await page
      .waitForFunction((n) => document.querySelectorAll("[data-message-id]").length > n, antes, { timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    if (!crecio) break;
    vueltas++;
  }
  const todos = await page.locator("[data-message-id]").evaluateAll((ns) => ns.map((n) => n.getAttribute("data-message-id")));
  ok("bajando con despues se llega al presente sin huecos", todos.length === TOTAL + 1, `n=${todos.length}`);
  ok("ningún mensaje se repite en el recorrido", todos.length === new Set(todos).size);
  const seqTodos = await secuencia();
  ok(
    "el recorrido completo queda en el orden exacto del servidor (001→180 + nuevo)",
    igual(seqTodos, secuenciaDe(1, TOTAL, ["nuevo mientras mira"])),
    JSON.stringify(seqTodos)
  );
  ok("«Ir a lo último» desaparece al llegar al presente", await page.locator("[data-ir-a-lo-ultimo]").count() === 0);
  await hasta(async () => (await page.locator("[data-nota-id]").count()) >= 1, 8000);
  ok("al llegar al inicio aparece la nota vieja (no antes)", await page.locator("[data-nota-id]").filter({ hasText: `Nota vieja ${RUN}` }).count() === 1);
  ok("y el evento viejo", await page.locator("[data-evento-id]").count() >= 1);
  const ordenInicio = await page.evaluate((run) => {
    const msgs = [...document.querySelectorAll("[data-message-id]")];
    const m1 = msgs.find((n) => n.textContent?.includes("mensaje 001"));
    const m2 = msgs.find((n) => n.textContent?.includes("mensaje 002"));
    const nota = [...document.querySelectorAll("[data-nota-id]")].find((n) =>
      n.textContent?.includes(`Nota vieja ${run}`)
    );
    const evento = document.querySelector("[data-evento-id]");
    const sigue = (a, b) =>
      Boolean(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
    return {
      tieneM1: Boolean(m1),
      ok: Boolean(m1 && m2 && nota && evento) && sigue(m1, nota) && sigue(nota, evento) && sigue(evento, m2),
    };
  }, RUN);
  ok(
    "nota y evento quedan intercalados por llegada entre el 001 y el 002, no amontonados arriba",
    ordenInicio.ok,
    JSON.stringify(ordenInicio)
  );
  await page.locator("[data-inicio-conversacion]").waitFor({ timeout: 5000 });
  ok("al llegar al principio dice «Inicio de la conversación»", (await page.locator("[data-inicio-conversacion]").innerText()).includes("Inicio de la conversación"));
  await hilo.evaluate((el) => { el.scrollTop = 0; });
  await capturar(page, "hilo-1440-inicio.png");

  console.log("\n== 3c · mensaje tarde con hora de WhatsApp antigua ==");
  const tardeTexto = `Hilo ${RUN} tarde con hora vieja`;
  const rTarde = await api("/api/dev/wa-mock/inbound", {
    method: "POST",
    body: {
      phoneNumberId: PN,
      from: FROM_LARGO,
      name: NOMBRE_LARGO,
      text: tardeTexto,
      waMessageId: `wamid.hilo.${RUN}.tarde`,
      timestamp: BASE_SEC - 5000, // hora visible muy anterior; llegada = ahora
    },
  });
  ok("entra un mensaje tarde con hora antigua", rTarde.ok, rTarde.texto);
  await page.locator("[data-message-id]").filter({ hasText: tardeTexto }).first().waitFor({ timeout: 12000 });
  await sleep(300);
  const idsTarde = await page.locator("[data-message-id]").evaluateAll((ns) => ns.map((n) => n.getAttribute("data-message-id")));
  const seqTarde = await secuencia();
  ok(
    "el mensaje tarde no se pierde, no se repite y queda al final donde lo pone el servidor",
    idsTarde.length === TOTAL + 2 &&
      idsTarde.length === new Set(idsTarde).size &&
      igual(seqTarde, secuenciaDe(1, TOTAL, ["nuevo mientras mira", "tarde con hora vieja"])),
    JSON.stringify({ n: idsTarde.length, seq: seqTarde.slice(-3) })
  );
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("[data-hilo-por-partes]").waitFor({ timeout: 30000 });
  await page.locator("[data-message-id]").filter({ hasText: tardeTexto }).first().waitFor({ timeout: 30000 });
  await hasta(async () => (await page.locator("[data-message-id]").count()) === 50);
  const seqRecarga = await page.locator("[data-message-id]").evaluateAll((ns, run) => {
    const re = new RegExp(
      `Hilo ${run} (mensaje \\d{3}|foto \\d{3}|nuevo mientras mira|tarde con hora vieja)`
    );
    return ns.map((n) => {
      const clon = n.cloneNode(true);
      clon.querySelectorAll("[data-quote-of]").forEach((x) => x.remove());
      return ((clon.textContent ?? "").match(re) || [])[1] ?? "?";
    });
  }, RUN);
  ok(
    "tras recargar, la última página sigue exacta y sin duplicar al tarde (133→180 + nuevo + tarde)",
    igual(seqRecarga, secuenciaDe(133, 180, ["nuevo mientras mira", "tarde con hora vieja"])),
    JSON.stringify(seqRecarga)
  );

  ok("sin errores de JavaScript en la página principal", errores.length === 0, errores.join(" | "));
  await ctx.close();
}

async function cambiarChat(browser) {
  console.log("\n== 5 · cambiar de chat descarta una página en vuelo y conserva el borrador ==");
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies(cookiesDe(cookie));
  const page = await ctx.newPage();
  await page.route(/\/api\/conversations\/[^/]+\/messages\?/, async (route) => {
    if (route.request().url().includes("antes=")) {
      await sleep(1200);
    }
    await route.continue().catch(() => {});
  });
  await page.goto(`${BASE}/inbox?conversation=${convLargo.id}`, { waitUntil: "domcontentloaded" });
  const hilo = page.locator("[data-hilo-por-partes]");
  await hilo.waitFor({ timeout: 30000 });
  await page.locator("[data-message-id]").filter({ hasText: textoDe(TOTAL) }).first().waitFor({ timeout: 30000 });
  const caja = page.getByPlaceholder("Escribe una respuesta…");
  await caja.fill(`Borrador hilo ${RUN}`);
  await page.locator("[data-lista-chats]").waitFor({ timeout: 15000 });

  await hilo.evaluate((el) => {
    el.scrollTop = 0;
    el.dispatchEvent(new Event("scroll"));
  });
  await sleep(120);
  const cortoFila = page.getByRole("button").filter({ hasText: NOMBRE_CORTO }).first();
  await cortoFila.click();
  await page.locator("[data-message-id]").filter({ hasText: `Corto ${RUN} uno` }).first().waitFor({ timeout: 15000 });
  await sleep(1600);
  const trasCambio = await page.locator("[data-message-id]").allInnerTexts();
  ok("la respuesta vieja de la página anterior se descarta", trasCambio.length === 2 && !trasCambio.some((t) => t.includes(`Hilo ${RUN} mensaje`)), JSON.stringify(trasCambio));
  ok("la URL apunta al chat nuevo", new URL(page.url()).searchParams.get("conversation") === convCorto.id);
  ok("en el chat nuevo la caja está vacía", (await caja.inputValue()) === "");
  const leido = (await api("/api/conversations")).json?.conversations?.find((c) => c.id === convCorto.id)?.unreadCount;
  ok("el chat nuevo quedó leído", leido === 0, String(leido));

  const largoFila = page.getByRole("button").filter({ hasText: `Hilo Largo ${RUN}` }).first();
  await largoFila.click();
  await page.locator("[data-message-id]").filter({ hasText: textoDe(TOTAL) }).first().waitFor({ timeout: 15000 });
  ok("al volver al chat largo, el borrador sigue", (await caja.inputValue()) === `Borrador hilo ${RUN}`, await caja.inputValue());
  ok("y la URL vuelve a la conversación larga", new URL(page.url()).searchParams.get("conversation") === convLargo.id);
  await ctx.close();
}

async function movil(browser) {
  console.log("\n== 390 px · capturas y sin desborde ==");
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies(cookiesDe(cookie));
  const page = await ctx.newPage();
  await page.route("**/api/media/**", async (route) => {
    await sleep(500);
    await route.continue().catch(() => {});
  });
  await page.goto(`${BASE}/inbox?conversation=${convLargo.id}`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-hilo-por-partes]").waitFor({ timeout: 30000 });
  await page.locator("[data-message-id]").filter({ hasText: textoDe(TOTAL) }).first().waitFor({ timeout: 30000 });
  await sleep(500);
  ok("390: sin desplazamiento horizontal", !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)));
  await capturar(page, "hilo-390-ultimos.png");

  const msj180 = page.locator("[data-message-id]").filter({ hasText: textoDe(TOTAL) }).first();
  await msj180.scrollIntoViewIfNeeded();
  await msj180.locator("[data-quote-of]").first().click();
  await page.locator("[data-message-id]").filter({ hasText: textoDe(10) }).first().waitFor({ timeout: 15000 });
  await page.locator("[data-ir-a-lo-ultimo]").waitFor({ timeout: 10000 });
  const enVista = await page.locator("[data-hilo-por-partes]").evaluate((el) => {
    const nodo = [...el.querySelectorAll("[data-message-id]")].find((n) => n.textContent?.includes("mensaje 010"));
    const a = nodo?.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    return Boolean(a && b && a.top >= b.top && a.bottom <= b.bottom);
  });
  ok("390: el salto deja el mensaje a la vista", enVista);
  ok("390: sin desplazamiento horizontal en la ventana antigua", !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)));
  await capturar(page, "hilo-390-ventana-antigua.png");

  const rMovil = await api("/api/dev/wa-mock/inbound", {
    method: "POST",
    body: {
      phoneNumberId: PN,
      from: FROM_LARGO,
      name: NOMBRE_LARGO,
      text: `Hilo ${RUN} nuevo movil`,
      waMessageId: `wamid.hilo.${RUN}.movil`,
      timestamp: Math.floor(Date.now() / 1000) + 1200,
    },
  });
  ok("390: entra un mensaje nuevo en la ventana antigua", rMovil.ok, rMovil.texto);
  await page.locator("[data-aviso-nuevos]").waitFor({ timeout: 12000 });
  const botones390 = await page.evaluate(() => {
    const sc = document.querySelector("[data-hilo-por-partes]");
    const aviso = document.querySelector("[data-aviso-nuevos]");
    const ir = document.querySelector("[data-ir-a-lo-ultimo]");
    if (!sc || !aviso || !ir) return null;
    const a = aviso.getBoundingClientRect();
    const b = ir.getBoundingClientRect();
    const c = sc.getBoundingClientRect();
    return {
      solapan: !(a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5 || a.right <= b.left || b.right <= a.left),
      abajoDerecha: a.left >= c.left && b.right <= c.right && b.bottom <= c.bottom && b.top > c.top + c.height * 0.5,
    };
  });
  ok("390: «Hay mensajes nuevos» e «Ir a lo último» no se montan y van abajo a la derecha", botones390 && !botones390.solapan && botones390.abajoDerecha, JSON.stringify(botones390));
  await capturar(page, "hilo-390-aviso-nuevos.png");
  await ctx.close();
}

async function main() {
  let browser;
  try {
    await preparar();
    browser = await chromium.launch();
    await principal(browser);
    await cambiarChat(browser);
    await movil(browser);
  } catch (err) {
    failures++;
    console.error("Error conduciendo el guion:", err?.stack ?? err);
  } finally {
    await browser?.close().catch(() => {});
  }
  console.log(`\n${checks - failures}/${checks} checks en verde`);
  process.exit(failures > 0 ? 1 : 0);
}

await main();
