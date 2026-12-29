/**
 * Self-test E2E — 129: quitar del equipo y contraseñas. Guion: tests/e2e/us-cuentas.md.
 * Contra una app viva con mocks y `PEDIDOS=on`. Solo datos ficticios.
 * `--capturas=<carpeta>` guarda las pantallas.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import postgres from "postgres";
import { cerrarNavegador, lanzarNavegador } from "./aux-navegador.mjs";

const base = (process.env.APP_BASE_URL ?? "").replace(/\/$/, "");
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const carpeta = process.argv.find((a) => a.startsWith("--capturas="))?.slice("--capturas=".length);
if (carpeta) mkdirSync(carpeta, { recursive: true });

const sufijo = Date.now().toString(36);
const PERSONA = { name: `Prueba Vendedora ${sufijo}`, email: `vende-${sufijo}@ejemplo.test`, password: "clave-ficticia-123" };
const RELEVO = { name: `Prueba Relevo ${sufijo}`, email: `relevo-${sufijo}@ejemplo.test`, password: "clave-ficticia-456" };
const INICIAL = "clave-inicial-de-prueba-6";
const PROPIA = "clave-propia-de-prueba-7";
const SEGUNDA = "clave-propia-de-prueba-8";
const VUELTA = "clave-de-vuelta-9";
const MOVIL = { width: 390, height: 844 };
const sql = postgres(process.env.DATABASE_URL, { max: 1 });

let browser;
let fallo = true;
const paso = (t) => console.log(`✓ ${t}`);

async function sesion(viewport) {
  const ctx = await browser.newContext({ viewport });
  const api = async (metodo, ruta, data) => {
    const r = await ctx.request.fetch(base + ruta, { method: metodo, data, headers: { origin: base } });
    return { estado: r.status(), texto: await r.text() };
  };
  return { ctx, api, page: await ctx.newPage() };
}

async function entrar(page, correo, clave) {
  await page.goto(`${base}/login`);
  await page.locator("#email").fill(correo);
  await page.locator("#password").fill(clave);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

async function cambiar(page, etiquetaActual, actual, nueva) {
  await page.getByLabel(etiquetaActual, { exact: true }).fill(actual);
  await page.getByLabel("Contraseña nueva", { exact: true }).fill(nueva);
  await page.getByLabel("Repite la contraseña nueva", { exact: true }).fill(nueva);
  await page.getByRole("button", { name: "Cambiar contraseña" }).click();
}

const captura = async (page, nombre) => carpeta && page.screenshot({ path: `${carpeta}/${nombre}.png` });
const sinDesborde = async (page) =>
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "desplazamiento horizontal");
const tocable = async (boton) => assert.ok((await boton.boundingBox()).height >= 44, "objetivo táctil menor de 44 px");

try {
  browser = await lanzarNavegador();
  const dueno = await sesion({ width: 1440, height: 900 });
  const alta = await dueno.api("POST", "/api/auth/sign-up/email", { name: "Dana Ficticia", email, password });
  if (alta.estado !== 200) {
    assert.equal((await dueno.api("POST", "/api/auth/sign-in/email", { email, password })).estado, 200, "no pude entrar");
  }
  for (const p of [PERSONA, RELEVO]) {
    const r = await dueno.api("POST", "/api/settings/team", { ...p, perfil: { tipo: "sistema", clave: "vendedor" } });
    assert.equal(r.estado, 201, r.texto);
  }

  const persona = await sesion(MOVIL);
  await entrar(persona.page, PERSONA.email, PERSONA.password);
  await persona.page.waitForURL("**/cambiar-contrasena");
  await cambiar(persona.page, "Contraseña temporal", PERSONA.password, INICIAL);
  await persona.page.waitForURL("**/inbox**");
  paso("la cuenta nueva entra con la contraseña del alta y crea la suya");

  const equipo = dueno.page;
  const abrirPersona = async (nombre) => {
    await equipo.goto(`${base}/settings/team`);
    await equipo.getByRole("button", { name: new RegExp(nombre) }).click();
  };
  await abrirPersona(PERSONA.name);
  await equipo.getByRole("button", { name: "Restablecer contraseña" }).click();
  await equipo.getByRole("dialog", { name: "Restablecer contraseña" }).getByRole("button", { name: "Restablecer", exact: true }).click();
  const temporal = (await equipo.getByTestId("contrasena-temporal").textContent()).trim();
  assert.ok(temporal.length >= 12);
  await equipo.getByRole("button", { name: "Entendido" }).click();
  assert.equal(await equipo.getByText(temporal).count(), 0, "la temporal sigue a la vista");
  paso("el propietario restablece y ve la contraseña temporal una sola vez");

  await persona.page.goto(`${base}/inbox`);
  await persona.page.waitForURL("**/login**");
  await entrar(persona.page, PERSONA.email, temporal);
  await persona.page.waitForURL("**/cambiar-contrasena");
  for (const ruta of ["/inbox", "/settings/password", "/"]) {
    await persona.page.goto(base + ruta);
    await persona.page.waitForURL("**/cambiar-contrasena");
  }
  const bloqueada = await persona.api("GET", "/api/conversations");
  assert.equal(bloqueada.estado, 403, bloqueada.texto);
  assert.ok(bloqueada.texto.includes("password_change_required"));
  await sinDesborde(persona.page);
  await tocable(persona.page.getByRole("button", { name: "Cambiar contraseña" }));
  await captura(persona.page, "cambio-obligatorio-movil");
  await cambiar(persona.page, "Contraseña temporal", temporal, PROPIA);
  await persona.page.waitForURL("**/inbox**");
  paso("con la temporal solo puede crear la suya (páginas y API bloqueadas)");

  const extrano = await sesion({ width: 1440, height: 900 });
  for (const vieja of [PERSONA.password, INICIAL, temporal]) {
    assert.equal((await extrano.api("POST", "/api/auth/sign-in/email", { email: PERSONA.email, password: vieja })).estado, 401);
  }
  paso("ni la vieja ni la temporal valen");

  await persona.page.goto(`${base}/settings/password`);
  await cambiar(persona.page, "Contraseña actual", "no-es-la-actual", SEGUNDA);
  await persona.page.getByText("La contraseña actual no es correcta").waitFor();
  await cambiar(persona.page, "Contraseña actual", PROPIA, SEGUNDA);
  await persona.page.getByText("Contraseña cambiada. Se cerraron tus otras sesiones.").waitFor();
  assert.equal((await persona.api("GET", "/api/conversations")).estado, 200, "perdió la sesión actual");
  await sinDesborde(persona.page);
  await captura(persona.page, "mi-cuenta-movil");
  paso("Mi cuenta → Contraseña: cambia la suya y conserva la sesión");

  // Un cobro pendiente a su cargo, para el traspaso.
  const miembro = async (correo) => (await sql`
    select m.id, m.organization_id as org from member m join "user" u on u.id = m.user_id where u.email = ${correo}`)[0];
  const suya = await miembro(PERSONA.email);
  const contacto = `ct_${sufijo}`;
  await sql`insert into contact (id, organization_id, wa_identity, name) values (${contacto}, ${suya.org}, ${contacto}, 'Cliente ficticio')`;
  await sql`insert into customer_order (id, organization_id, contact_id, status, currency, subtotal_minor, tax_minor, total_minor, collection_mode, collection_responsible_member_id)
    values (${`ord_${sufijo}`}, ${suya.org}, ${contacto}, 'confirmado', 'USD', 1000, 0, 1000, 'credito', ${suya.id})`;

  await equipo.setViewportSize(MOVIL);
  await abrirPersona(PERSONA.name);
  const quitar = equipo.getByRole("button", { name: "Quitar del equipo" });
  await tocable(quitar);
  await quitar.click();
  const dialogo = equipo.getByRole("dialog", { name: `Quitar del equipo a ${PERSONA.name}` });
  await dialogo.getByText("Perderá el acceso ahora mismo. Sus ventas y mensajes se conservan con su nombre.").waitFor();
  await dialogo.getByText("Tiene 1 cobro pendiente a su cargo.").waitFor();
  await dialogo.getByRole("button", { name: "Quitar del equipo" }).click();
  await dialogo.getByText("Elige a quién pasan los cobros pendientes").waitFor();
  await dialogo.getByLabel("¿Quién se hace cargo?").selectOption({ label: RELEVO.name });
  await sinDesborde(equipo);
  await captura(equipo, "quitar-movil");
  await dialogo.getByRole("button", { name: "Quitar del equipo" }).click();
  await equipo.getByText(`${PERSONA.name} ya no está en el equipo.`).waitFor();
  const [pedido] = await sql`select collection_responsible_member_id as r from customer_order where id = ${`ord_${sufijo}`}`;
  assert.equal(pedido.r, (await miembro(RELEVO.email)).id);
  paso("en móvil: la quita y traspasa el cobro pendiente");

  assert.equal((await persona.api("GET", "/api/conversations")).estado, 401);
  await persona.page.goto(`${base}/inbox`);
  await persona.page.waitForURL("**/login**");
  await entrar(persona.page, PERSONA.email, SEGUNDA);
  await persona.page.getByText("Correo o contraseña incorrectos.").waitFor();
  paso("con la sesión abierta queda fuera y no vuelve a entrar");

  await equipo.setViewportSize({ width: 1440, height: 900 });
  await equipo.goto(`${base}/settings/team`);
  await equipo.getByRole("button", { name: "Añadir persona" }).click();
  await equipo.locator("#team-name").fill("Nombre distinto");
  await equipo.locator("#team-email").fill(PERSONA.email);
  await equipo.locator("#team-password").fill(VUELTA);
  await equipo.locator("#team-profile").selectOption("sistema:vendedor");
  await equipo.getByRole("button", { name: "Crear", exact: true }).click();
  await equipo.getByText("Cuenta reactivada ✓").waitFor();
  await equipo.getByText(`conserva el nombre «${PERSONA.name}»`).waitFor();
  await equipo.getByText("Al entrar por primera vez se le pedirá crear su propia contraseña.").waitFor();
  await equipo.getByRole("button", { name: "Entendido" }).click();
  await entrar(persona.page, PERSONA.email, VUELTA);
  await persona.page.waitForURL("**/cambiar-contrasena");
  await cambiar(persona.page, "Contraseña temporal", VUELTA, `${VUELTA}-propia`);
  await persona.page.waitForURL("**/inbox**");
  paso("se la vuelve a añadir con el mismo correo y entra con la contraseña nueva");

  const actividad = await dueno.api("GET", "/api/settings/activity?limite=100&area=equipo");
  for (const frase of ["restableció la contraseña de", "quitó del equipo a", "volvió a añadir a"]) {
    assert.ok(actividad.texto.includes(`${frase} ${PERSONA.name}`), `falta en Actividad: ${frase}`);
  }
  for (const secreto of [temporal, PROPIA, SEGUNDA, VUELTA]) assert.ok(!actividad.texto.includes(secreto));
  paso("Actividad dice quién y a quién, sin contraseñas");
  fallo = false;
} finally {
  await sql.end();
  await cerrarNavegador(browser, { fallo });
}
