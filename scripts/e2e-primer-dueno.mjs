/**
 * Self-test E2E — 125: el primer dueño. Guion tests/e2e/us-primer-dueno.md.
 *
 * Registro por la pantalla en una instancia vacía, zona horaria del navegador,
 * registro cerrado para el segundo y cambio de zona en Ajustes a 1440 y 375.
 * Necesita una base SIN organización (`--aislado` la da).
 *
 * La app debe correr sin ALLOW_SIGNUP=true (exporta ALLOW_SIGNUP=false si tu
 * .env lo trae). Con CODIGO_INSTALACION en la app y en este entorno, además prueba el campo.
 * CAPTURAS=<carpeta> guarda las pantallas.
 */
import { chromium } from "playwright";
import postgres from "postgres";
import path from "node:path";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const CODIGO = process.env.CODIGO_INSTALACION?.trim();
const CAPTURAS = process.env.CAPTURAS;
const EMAIL = process.env.E2E_EMAIL ?? "e2e@ferrychat.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "password-e2e-123";

let fallos = 0;
let checks = 0;
const ok = (nombre, cond, extra = "") => {
  checks++;
  if (cond) console.log(`  OK  ${nombre}`);
  else {
    fallos++;
    console.log(`  FAIL ${nombre}${extra ? ` — ${extra}` : ""}`);
  }
};

// El arnés aislado siembra una cuenta: en SU base desechable se vacía.
if (/\/ferry_e2e_w_/.test(process.env.DATABASE_URL ?? "")) {
  const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
  await sql`truncate organization, "user" cascade`;
  await sql.end();
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: "America/Guayaquil" });
const page = await ctx.newPage();
const foto = async (nombre) => {
  if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`), fullPage: true });
};
const zona = async () => (await (await ctx.request.get(`${BASE}/api/settings/timezone`)).json()).timezone;
const sinDesbordar = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

try {
  console.log("== Registro del primer dueño ==");
  await page.goto(`${BASE}/register`, { waitUntil: "networkidle" });
  await page.getByLabel("Tu nombre").fill("Dueña E2E");
  await page.getByLabel("Correo").fill(EMAIL);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  if (CODIGO) {
    const campo = page.getByLabel("Código de instalación");
    ok("pide el código de instalación", await campo.isVisible());
    await campo.fill("codigo-equivocado");
    await foto("registro-codigo-1440");
    await page.setViewportSize({ width: 375, height: 800 });
    await foto("registro-codigo-375");
    ok("a 375 no hay desplazamiento horizontal", await sinDesbordar());
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    await page.getByText("El código de instalación no es correcto.").waitFor({ timeout: 30000 });
    ok("con un código malo no registra", true);
    await foto("registro-codigo-malo-375");
    await page.setViewportSize({ width: 1440, height: 900 });
    await campo.fill(CODIGO);
  }
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/register"), { timeout: 60000 });
  ok("queda dentro de la app", true);
  ok("la zona es la del navegador", (await zona()) === "America/Guayaquil", await zona());

  console.log("\n== El segundo no entra ==");
  const otro = await fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE, "x-codigo-instalacion": encodeURIComponent(CODIGO ?? "") },
    body: JSON.stringify({ name: "Otra", email: `otra-${Date.now()}@ferrychat.test`, password: PASSWORD }),
  });
  ok("registro cerrado (403)", otro.status === 403, String(otro.status));

  console.log("\n== Ajustes → Zona horaria, sin agenda ==");
  for (const [ancho, destino, busqueda, opcion] of [
    [1440, "America/Bogota", "colombia", /^Colombia · UTC−5/],
    [375, "America/Guayaquil", "utc-5", /^Ecuador \(Quito, Guayaquil\) · UTC−5/],
  ]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    // La app mantiene una conexión en vivo: no hay «networkidle».
    await page.goto(`${BASE}/settings/timezone`, { waitUntil: "load" });
    await page.waitForTimeout(2000);
    const campo = page.getByRole("combobox", { name: "Zona del negocio" });
    const elegida = await campo.inputValue();
    await campo.fill("zzzz");
    ok(`[${ancho}] avisa si nada coincide`, await page.getByText("Ninguna zona coincide").first().isVisible());
    await campo.press("Tab");
    ok(`[${ancho}] escribir sin elegir no cambia la zona`, (await campo.inputValue()) === elegida, await campo.inputValue());
    await campo.fill(busqueda);
    await page.getByRole("option", { name: opcion }).click();
    ok(`[${ancho}] muestra la hora de la zona`, await page.getByText(/^Ahora (son las|es la) \d{1,2}:\d{2} en esta zona$/).isVisible());
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.getByText("Zona horaria guardada.").waitFor({ timeout: 30000 });
    ok(`[${ancho}] guarda ${destino}`, (await zona()) === destino, await zona());
    ok(`[${ancho}] sin desplazamiento horizontal`, await sinDesbordar());
    await foto(`zona-horaria-${ancho}`);
  }
  const mala = await ctx.request.put(`${BASE}/api/settings/timezone`, {
    headers: { origin: BASE },
    data: { timezone: "Luna/Base" },
  });
  ok("una zona inventada responde 422", mala.status() === 422, String(mala.status()));
  const actividad = await (await ctx.request.get(`${BASE}/api/settings/activity`)).text();
  ok("el cambio queda en Actividad", actividad.includes("Zona horaria"), actividad.slice(0, 200));
} finally {
  await browser.close();
}

console.log(`\n${checks - fallos}/${checks} checks en verde`);
process.exit(fallos ? 1 : 0);
