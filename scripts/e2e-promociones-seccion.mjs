/**
 * E2E 140 — Promociones como sección propia de Gestión comercial.
 *
 * Comprueba el ítem con icono en «Gestión comercial», el encabezado «Promociones»
 * en `/promotions`, que Pipeline ya no muestra la pestaña ni las acciones de
 * vista y que `/pipeline?vista=promociones` redirige a `/promotions`.
 *
 * Uso contra una instancia local con PEDIDOS=on:
 *   BASE_URL=http://127.0.0.1:3900 E2E_EMAIL=... E2E_PASSWORD=... pnpm e2e promociones-seccion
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

  const page = await ctx.newPage();

  // Pipeline: solo tablero, sin pestañas ni grupo de secciones.
  await page.goto(`${base.origin}/pipeline`, { waitUntil: "domcontentloaded" });
  await page.locator("main [data-columna]").first().waitFor({ timeout: 30_000 });
  assert.equal(await page.getByRole("group", { name: "Secciones de Pipeline" }).count(), 0, "Pipeline ya no tiene pestañas");
  assert.equal(await page.getByRole("button", { name: "Promociones", exact: true }).count(), 0, "Pipeline ya no muestra el botón Promociones");
  await page.getByRole("button", { name: "Nuevo trato", exact: true }).waitFor();
  await page.getByRole("button", { name: "Gestionar etapas", exact: true }).waitFor();
  console.log("  OK  /pipeline: solo tablero, sin pestaña Promociones");

  // Menú: Gestión comercial › Promociones con icono.
  await page.getByRole("button", { name: "Abrir el menú" }).click();
  const nav = page.locator("aside[aria-label='Menú'] nav[aria-label='Secciones']");
  await nav.waitFor();
  const grupo = nav.locator("div").filter({ hasText: "Gestión comercial" }).first();
  const enlace = grupo.locator('a[href="/promotions"]');
  assert.equal(await enlace.count(), 1, "El menú tiene un único enlace a /promotions en Gestión comercial");
  assert.ok((await enlace.innerText()).includes("Promociones"), "El ítem se llama Promociones");
  assert.equal(await enlace.locator("svg").count(), 1, "El ítem lleva su icono");
  assert.equal(await enlace.isVisible(), true, "El ítem es visible con PEDIDOS=on y permiso de lectura");
  console.log("  OK  menú: Gestión comercial › Promociones con icono");

  // Entrar por el menú a la sección nueva.
  await enlace.click();
  await page.waitForURL((url) => url.pathname === "/promotions", { timeout: 15_000 });
  const titulo = page.getByRole("heading", { name: "Promociones", exact: true, level: 1 });
  await titulo.waitFor({ timeout: 30_000 });
  assert.equal(await page.locator("aside[aria-label='Menú'] a[href='/promotions']").getAttribute("aria-current"), "page", "El ítem queda activo");
  assert.equal(await page.getByRole("button", { name: "Nueva promoción", exact: true }).isVisible(), true, "Se ve la acción de administración");
  console.log("  OK  /promotions: encabezado Promociones y enlace activo");

  // Compatibilidad de la URL vieja: redirige sin mostrar el tablero.
  const respuesta = await page.goto(`${base.origin}/pipeline?vista=promociones`, { waitUntil: "domcontentloaded" });
  assert.ok(respuesta?.ok(), `respuesta final ${respuesta?.status()}`);
  assert.equal(new URL(page.url()).pathname, "/promotions", "?vista=promociones redirige a /promotions");
  assert.equal(new URL(page.url()).searchParams.has("vista"), false, "La URL nueva no arrastra vista=promociones");
  await titulo.waitFor({ timeout: 30_000 });
  console.log("  OK  /pipeline?vista=promociones redirige a /promotions");

  console.log("✓ 140 promociones en Gestión comercial");
} finally {
  await browser.close();
}
