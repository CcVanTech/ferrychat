/**
 * Promociones (117) — alta/edición en diálogo, foco, descarte, error y heredado.
 *
 * Uso contra una instancia local con PEDIDOS=on:
 *   BASE_URL=http://127.0.0.1:3900 E2E_EMAIL=... E2E_PASSWORD=... pnpm e2e promociones-dialogo
 * Crea un código heredado de prueba y no toca datos reales ni comparte E2E ajenos.
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = new URL(process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://127.0.0.1:3000");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname), "Usa una instancia local de pruebas.");
assert.ok(process.env.E2E_EMAIL && process.env.E2E_PASSWORD, "Faltan E2E_EMAIL y E2E_PASSWORD.");

const browser = await chromium.launch();
const ctx = await browser.newContext({
  baseURL: base.origin,
  viewport: { width: 1440, height: 900 },
  extraHTTPHeaders: { origin: base.origin },
});
try {
  const login = await ctx.request.post("/api/auth/sign-in/email", {
    data: { email: process.env.E2E_EMAIL, password: process.env.E2E_PASSWORD },
  });
  assert.equal(login.status(), 200, "Inicio de sesión del operador");

  const sufijo = Date.now().toString(36).toUpperCase().slice(-6);
  const codigo = `LEG-${sufijo}`;
  const alta = await ctx.request.post("/api/promos", {
    data: { code: codigo, kind: "percent", percentBps: 500, appliesToAll: true, active: true },
  });
  assert.equal(alta.status(), 201, await alta.text());

  const page = await ctx.newPage();
  await page.goto(`${base.origin}/pipeline?vista=promociones`, { waitUntil: "domcontentloaded" });
  const lista = page.getByRole("heading", { name: "Promociones", exact: true });
  await lista.waitFor({ timeout: 30_000 });
  await page.getByText(codigo, { exact: true }).first().waitFor({ timeout: 30_000 });

  const dialogo = page.getByRole("dialog");

  // Abrir + Escape sin cambios cierra y devuelve foco a quien abrió.
  const abridor = page.getByRole("button", { name: "Nueva promoción" });
  await abridor.click();
  await dialogo.waitFor();
  await page.keyboard.press("Escape");
  await dialogo.waitFor({ state: "detached" });
  assert.equal(await abridor.evaluate((el) => el === document.activeElement), true, "Foco vuelve a Nueva promoción");

  // Validación: error propio bajo el campo y foco en el primer inválido.
  await abridor.click();
  await page.getByRole("button", { name: "Crear código" }).click();
  await dialogo.getByText("Escribe el código.").waitFor();
  await page.waitForFunction(() => document.activeElement?.id.endsWith("-code"), null, { timeout: 5000 });
  assert.equal(await page.getByLabel("Código *").evaluate((el) => el === document.activeElement), true, "Foco en código inválido");
  await page.keyboard.press("Escape");
  await dialogo.waitFor({ state: "detached" });

  // Automática resaltada, foco inicial, y descarte con confirmación.
  await abridor.click();
  await page.getByRole("button", { name: /Promoción automática/ }).click();
  assert.equal(await page.getByRole("button", { name: /Promoción automática/ }).getAttribute("aria-pressed"), "true");
  assert.equal(await page.getByRole("button", { name: "Código de descuento" }).getAttribute("aria-pressed"), "false");
  await page.getByLabel("Nombre de la promoción").fill("Prueba automática");
  await page.keyboard.press("Escape");
  const confirmar = page.getByRole("dialog", { name: "¿Descartar cambios?" });
  await confirmar.waitFor();
  await confirmar.getByRole("button", { name: "Descartar cambios" }).click();
  await dialogo.waitFor({ state: "detached" });

  // Error de servidor conserva lo escrito.
  await abridor.click();
  await page.getByLabel("Código *").fill(codigo);
  await page.locator('input[id$="-desde"]').fill("2026-12-01");
  await page.locator('input[id$="-hasta"]').fill("2027-01-31");
  await page.getByRole("button", { name: "Crear código" }).click();
  await dialogo.getByRole("alert").filter({ hasText: "Ya existe" }).waitFor();
  assert.equal(await page.getByLabel("Código *").inputValue(), codigo, "El error no borra el código escrito");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "¿Descartar cambios?" }).getByRole("button", { name: "Descartar cambios" }).click();
  await dialogo.waitFor({ state: "detached" });

  // Editar un heredado y guardar sin cambios conserva sus condiciones.
  const antes = (await (await ctx.request.get("/api/promos")).json()).promos.find((p) => p.code === codigo);
  await page.getByRole("button", { name: `Editar ${codigo}` }).first().click();
  await page.getByRole("button", { name: "Guardar promoción" }).click();
  await page.getByText("Código guardado.").waitFor();
  const despues = (await (await ctx.request.get("/api/promos")).json()).promos.find((p) => p.code === codigo);
  for (const campo of ["origin", "perCustomerLimit", "validFrom", "validTo", "fixedScope", "percentBps"]) {
    assert.equal(despues[campo], antes[campo], `El heredado conserva ${campo}`);
  }
  console.log("✓ diálogo de promociones: abrir, Escape, descarte, error y heredado intacto");
} finally {
  await browser.close();
}
