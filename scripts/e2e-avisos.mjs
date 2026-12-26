/**
 * Self-test E2E de comportamiento — avisos de mensaje nuevo y compositor sin
 * ubicación ni contacto (spec 045, guion tests/e2e/us-avisos.md).
 *
 * El sonido se cuenta reemplazando `AudioContext` antes de que cargue la
 * página: cada aviso son dos notas (dos osciladores). Ningún mensaje sale a
 * Meta.
 *
 * Uso: node --env-file=.env scripts/e2e-avisos.mjs
 * Requiere: app corriendo con WA_MOCK_ENABLED=true y BD migrada.
 */
import { chromium } from "playwright";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const PN = "PN-AVISOS-1";
const S = Math.random().toString(36).slice(2, 6).toUpperCase();

let failures = 0;
let checks = 0;
const ok = (name, cond, extra = "") => {
  checks++;
  if (cond) console.log(`  ✓ ${name}`);
  else {
    failures++;
    console.log(`  ✗ ${name}${extra ? ` — ${extra}` : ""}`);
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 20000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await fn()) return true;
    await sleep(150);
  }
  return false;
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
const req = ctx.request;

// Un AudioContext de mentira que cuenta las notas que se tocan.
await ctx.addInitScript(() => {
  window.__notas = 0;
  class ContextoFalso {
    constructor() {
      this.state = "suspended";
      this.currentTime = 0;
      this.destination = {};
    }
    resume() {
      this.state = "running";
      return Promise.resolve();
    }
    createOscillator() {
      return {
        type: "sine",
        frequency: { value: 0 },
        connect: (n) => n,
        start: () => {
          window.__notas++;
        },
        stop() {},
      };
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect: (n) => n,
      };
    }
  }
  window.AudioContext = ContextoFalso;
});

console.log("== Setup: operador, conexión y dos conversaciones ==");
const email = process.env.E2E_EMAIL ?? "e2e@ferrychat.test";
const password = process.env.E2E_PASSWORD ?? "password-e2e-123";
let su = await req.post(`${BASE}/api/auth/sign-up/email`, {
  data: { email, password, name: "Operador E2E" },
});
if (!su.ok()) su = await req.post(`${BASE}/api/auth/sign-in/email`, { data: { email, password } });
ok("registro o login del operador", su.ok(), `HTTP ${su.status()}`);
if (!su.ok()) {
  await browser.close();
  process.exit(1);
}
const conn = await req.put(`${BASE}/api/settings/whatsapp`, {
  data: { wabaId: "WABA-AVISOS", phoneNumberId: PN, token: "tok-avisos" },
});
ok("conexión WhatsApp guardada", conn.ok());

const rnd = () => Math.floor(1000 + Math.random() * 8999);
const A = { name: `AvisoA${S}`, from: `52155553${rnd()}` };
const B = { name: `AvisoB${S}`, from: `52155554${rnd()}` };
let n = 0;
const entra = (quien, text = `hola ${++n} ${S}`) =>
  req.post(`${BASE}/api/dev/wa-mock/inbound`, {
    data: { phoneNumberId: PN, from: quien.from, name: quien.name, text },
  });
await entra(A);
await entra(B);
let convs = [];
await until(async () => {
  const d = await (await req.get(`${BASE}/api/conversations`)).json();
  convs = d.conversations ?? [];
  return [A, B].every((q) => convs.some((c) => c.contact.name === q.name));
}, 60000);
ok("las dos conversaciones existen", [A, B].every((q) => convs.some((c) => c.contact.name === q.name)));
const idDe = (quien) => convs.find((c) => c.contact.name === quien.name)?.id ?? "";
const A_ID = idDe(A);
const B_ID = idDe(B);
ok("cada chat tiene id", Boolean(A_ID && B_ID), `A=${A_ID} B=${B_ID}`);
const previewDe = async (quien) => {
  const d = await (await req.get(`${BASE}/api/conversations`)).json();
  return (d.conversations ?? []).find((c) => c.contact.name === quien.name)?.preview ?? "";
};
// Que solo cuenten las de este guion: las demás de la base, leídas.
for (const c of convs) {
  if (c.unreadCount > 0 && ![A.name, B.name].includes(c.contact.name)) {
    await req.patch(`${BASE}/api/conversations/${c.id}`, { data: { markRead: true } });
  }
}

const page = await ctx.newPage();
const errores = [];
page.on("pageerror", (e) => errores.push(e.message));
await page.goto(`${BASE}/inbox`);
const notas = () => page.evaluate(() => window.__notas);
const titulo = () => page.title();
const cabeceraDelHilo = () =>
  page.evaluate(() => {
    const caja = document.querySelector('[placeholder^="Escribe una respuesta"]');
    const seccion = caja?.closest("section");
    return seccion?.querySelector("header .truncate")?.textContent?.trim() ?? "";
  });
/** Pulsa la fila exacta por id y comprueba que el hilo abierto es ese chat. */
const abrirChat = async (quien, id) => {
  await page.locator(`li[data-chat="${id}"] button`).first().click();
  await page.getByPlaceholder("Escribe una respuesta").waitFor({ timeout: 20000 });
  const bien = await until(async () => (await cabeceraDelHilo()) === quien.name, 5000, 50);
  ok(`abrir «${quien.name}» deja ese chat en la cabecera`, bien, await cabeceraDelHilo());
  if (!bien) throw new Error(`La cabecera no es el chat pulsado (${quien.name})`);
};

console.log("\n== Título de la pestaña ==");
ok(
  "con dos chats sin leer dice «(2) …»",
  await until(async () => (await titulo()).startsWith("(2) "), 10000),
  await titulo()
);

// El primer clic despierta el audio (antes el navegador no deja sonar).
await abrirChat(A, A_ID);
const box = page.getByPlaceholder("Escribe una respuesta");
ok(
  "abrir un chat lo marca leído y el título baja a «(1) …»",
  await until(async () => (await titulo()).startsWith("(1) "), 10000),
  await titulo()
);

console.log("\n== Compositor: sin ubicación ni contacto ==");
ok("no hay botón de ubicación", (await page.getByRole("button", { name: "Enviar ubicación" }).count()) === 0);
ok("no hay botón de contacto", (await page.getByRole("button", { name: "Compartir contacto" }).count()) === 0);
ok("el clip sigue", await page.getByRole("button", { name: "Adjuntar archivo" }).isVisible());
ok("los emojis siguen", (await page.getByRole("button", { name: /emoji/i }).count()) > 0);

console.log("\n== Sonido ==");
let antes = await notas();
await entra(B);
ok(
  "un mensaje en otro chat suena (dos notas)",
  await until(async () => (await notas()) === antes + 2, 8000),
  `notas=${(await notas()) - antes}`
);
ok(
  "y el título lo cuenta como un chat sin leer",
  await until(async () => (await titulo()).startsWith("(1) "), 5000),
  await titulo()
);

await sleep(1700);
antes = await notas();
await page.bringToFront();
const conFoco = await page.evaluate(() => document.visibilityState === "visible" && document.hasFocus());
await entra(A);
const llegoAbierto = await until(async () => (await page.getByText(`hola ${n} ${S}`).count()) > 0, 8000);
ok("el mensaje del chat abierto aparece en el hilo", llegoAbierto);
await sleep(800);
if (conFoco) {
  ok("un mensaje en el chat que estás mirando no suena", (await notas()) === antes, `notas=${(await notas()) - antes}`);
} else {
  console.log("  · (el navegador sin foco: no se puede comprobar el chat abierto)");
}

await sleep(1700);
antes = await notas();
await Promise.all([entra(B), entra(B), entra(B)]);
ok(
  "una ráfaga de tres mensajes suena una sola vez",
  Boolean(await until(async () => (await notas()) >= antes + 2, 8000))
);
await sleep(500);
ok("y no repite el sonido por cada mensaje de la ráfaga", (await notas()) === antes + 2, `notas=${(await notas()) - antes}`);

await sleep(1700);
antes = await notas();
await box.fill(`respuesta ${S}`);
await page.getByRole("button", { name: "Enviar", exact: true }).click();
await until(async () => (await page.getByText(`respuesta ${S}`).count()) > 0, 8000);
await sleep(1500);
ok("lo que mandas tú no suena", (await notas()) === antes);

console.log("\n== Silenciar ==");
const CAMPANA =
  '[data-nav-escritorio="lateral"] > nav[aria-label="Secciones"] button[aria-label^="Sonido de mensajes"]';
const campanaSilencio = () => page.locator(CAMPANA);
ok("la campana dice activado", (await campanaSilencio().getAttribute("aria-label")) === "Sonido de mensajes: activado");
await campanaSilencio().click();
ok("un clic la silencia", (await campanaSilencio().getAttribute("aria-label")) === "Sonido de mensajes: silenciado");
await sleep(1700);
antes = await notas();
const textoSilencio = `silencio ${S}`;
await entra(B, textoSilencio);
await until(async () => (await previewDe(B)).includes(textoSilencio), 8000, 200);
await sleep(400);
ok("silenciado, un mensaje nuevo no suena", (await notas()) === antes);
await page.reload();
await abrirChat(A, A_ID);
ok(
  "al recargar sigue silenciado",
  (await campanaSilencio().getAttribute("aria-label")) === "Sonido de mensajes: silenciado"
);
await campanaSilencio().click();

// El riel de escritorio pinta a la vez el panel expandido (inert) y la barra
// de iconos: los enlaces se buscan en la barra visible.
const riel = () => page.locator('[data-nav-escritorio="lateral"] > nav[aria-label="Secciones"]');
const irA = (nombre) => riel().getByRole("link", { name: nombre }).click();

console.log("\n== Fuera de la Bandeja ==");
await irA("Pipeline");
await page.waitForURL(/\/pipeline/);
ok(
  "en otra pantalla el título sigue contando",
  await until(async () => /^\(\d+\) /.test(await titulo()), 8000),
  await titulo()
);
await sleep(1700);
antes = await notas();
await entra(A);
ok(
  "y un mensaje nuevo suena también ahí",
  await until(async () => (await notas()) === antes + 2, 8000),
  `notas=${(await notas()) - antes}`
);

console.log("\n== El hilo abre en el último mensaje ==");
// Una conversación corta con una foto que tarda: antes se quedaba en el
// primer mensaje (al bajar todavía cabía todo, y la foto lo hacía crecer).
const F = { name: `AvisoFoto${S}`, from: `52155555${rnd()}` };
for (let i = 1; i <= 9; i++) await entra(F, `línea ${i} ${S}`);
await req.post(`${BASE}/api/dev/wa-mock/inbound`, {
  data: { phoneNumberId: PN, from: F.from, name: F.name, type: "image", mediaId: `media-imagen-${S}`, mimeType: "image/png" },
});
await entra(F, `última ${S}`);
let F_ID = "";
await until(async () => {
  const d = await (await req.get(`${BASE}/api/conversations`)).json();
  const f = (d.conversations ?? []).find((c) => c.contact.name === F.name);
  F_ID = f?.id ?? "";
  return Boolean(f);
}, 30000);
await sleep(2500);
await page.route("**/api/media/**", async (route) => {
  await sleep(1500);
  await route.continue();
});
const alFondo = () =>
  page.evaluate(() => {
    const el = document.querySelector(".thread-bg");
    return el ? el.scrollHeight - el.scrollTop - el.clientHeight : -1;
  });
await irA(/Bandeja/);
await page.waitForURL(/\/inbox/);
await abrirChat(F, F_ID);
await page.getByText(`última ${S}`).last().waitFor({ timeout: 15000 });
await sleep(3500);
ok("con una foto que tarda, abre abajo", Math.abs(await alFondo()) < 4, `faltan ${await alFondo()} px`);
await irA("Pipeline");
await page.waitForURL(/\/pipeline/);
await irA(/Bandeja/);
await page.waitForURL(/\/inbox/);
await abrirChat(F, F_ID);
await page.getByText(`última ${S}`).last().waitFor({ timeout: 15000 });
await sleep(3500);
ok("al salir a otra pantalla y volver, también", Math.abs(await alFondo()) < 4, `faltan ${await alFondo()} px`);
await page.evaluate(() => {
  const el = document.querySelector(".thread-bg");
  if (el) el.scrollTop = 0;
});
await sleep(300);
await page.evaluate(() => {
  const img = document.querySelector('.thread-bg img');
  if (img) img.style.minHeight = "500px";
});
await sleep(500);
ok(
  "si subiste a leer, crecer el hilo no te baja",
  await page.evaluate(() => document.querySelector(".thread-bg")?.scrollTop === 0),
  JSON.stringify(
    await page.evaluate(() => {
      const el = document.querySelector(".thread-bg");
      return { top: el?.scrollTop, max: el ? el.scrollHeight - el.clientHeight : null };
    })
  )
);
await page.unroute("**/api/media/**");

ok("sin errores de página", errores.length === 0, errores.join(" | "));

await browser.close();
console.log(`\n${checks - failures}/${checks} verificaciones en verde`);
process.exit(failures ? 1 : 0);
