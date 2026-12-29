import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, request } from "playwright";
import postgres from "postgres";
import { asignarPerfilSiAplica } from "./aux-permisos.mjs";
import { primeraEntrada, temporalDe } from "./aux-primera-entrada.mjs";

const base = new URL(process.env.FISCAL_E2E_BASE ?? "");
if (base.protocol !== "http:" || base.hostname !== "127.0.0.1" || !base.port || base.port === "3100") {
  throw new Error("Usa FISCAL_E2E_BASE apuntando a una app efímera en 127.0.0.1 con puerto dedicado distinto de 3100.");
}
const clave = "fiscal099-sintetico";
const sufijo = randomUUID().slice(0, 8);
const zona = "America/Guayaquil";
const tarifa = (tarifaBps, desde = "2020-01-01", hasta = null) => ({
  desde, hasta, tratamiento: { tipo: "gravado", tarifaBps },
});
const contextos = [];
let browser;

async function contexto() {
  const cliente = await request.newContext({ baseURL: base.origin, extraHTTPHeaders: { origin: base.origin }, timeout: 28_000 });
  contextos.push(cliente);
  return cliente;
}

async function api(cliente, metodo, ruta, estado, data) {
  const respuesta = await cliente.fetch(ruta, { method: metodo, ...(data === undefined ? {} : { data }) });
  const json = await respuesta.json().catch(() => null);
  const codigo = json?.error?.code ?? "";
  assert.equal(respuesta.status(), estado, `${metodo} ${ruta}: ${codigo}`);
  return json;
}

try {
  const anonimo = await contexto();
  await api(anonimo, "GET", "/api/inventory/sin-sesion/impuestos", 401);
  const dueno = await contexto();
  await api(dueno, "POST", "/api/auth/sign-up/email", 200, {
    email: `fiscal-${sufijo}@ferrychat.test`, name: "Dueño fiscal", password: clave,
  });

  const articulo = async (nombre, precio, taxRateBps) => (await api(dueno, "POST", "/api/inventory", 201, {
    sku: `${nombre}-${sufijo}`, name: nombre, unit: "pieza", priceMinor: precio, taxRateBps, stock: 10, minimumStock: 0,
  })).item.id;
  const a = await articulo("Artículo quince", 10000, 1500);
  const b = await articulo("Artículo cero", 5000, 0);
  const legado = await articulo("Artículo sin configurar", 100, null);
  const contacto = (await api(dueno, "POST", "/api/contacts", 201, {
    name: "Comprador sintético", phone: `1555${parseInt(sufijo, 16).toString().padStart(10, "0").slice(-8)}`,
  })).contact.id;

  const fiscal = (id) => `/api/inventory/${id}/impuestos`;
  const pedido = (id) => `/api/orders/${id}`;
  const borrador = async (ids = [a, b]) => (await api(dueno, "POST", "/api/orders", 201, {
    contactId: contacto, deliveryType: "retiro", lines: ids.map((inventoryItemId) => ({ inventoryItemId, quantity: 1 })),
  })).order.id;
  const detalles = (id) => api(dueno, "GET", pedido(id), 200);
  const guardar = async (id, periodos, revision, estado = 200) =>
    api(dueno, "PUT", fiscal(id), estado, { zona, periodos, revision });

  const anterior = await borrador([legado]);
  assert.equal((await detalles(anterior)).fiscal.preview, null);
  await api(dueno, "POST", `${pedido(anterior)}/confirm`, 200);
  assert.deepEqual((await detalles(anterior)).fiscal.historial, []);

  browser = await chromium.launch();
  const page = await browser.newPage({ storageState: await dueno.storageState(), viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(25_000);
  await page.goto(`${base.origin}/inventory#articulo=${a}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "Impuestos", exact: true }).click();
  await page.getByLabel("Zona tributaria del negocio").fill(zona);
  await page.getByRole("button", { name: "Añadir vigencia" }).click();
  await page.getByLabel("Desde (incluido)", { exact: true }).fill("2020-01-01");
  await page.getByLabel("Tarifa (%)", { exact: true }).fill("15");
  await page.getByRole("button", { name: "Guardar impuestos" }).click();
  await page.getByText("Configuración tributaria guardada.").waitFor();
  const a15 = await api(dueno, "GET", fiscal(a), 200);
  assert.deepEqual(a15.periodos, [tarifa(1500)]);
  assert.equal(a15.zona, zona);

  const sinConfigB = await api(dueno, "GET", fiscal(b), 200);
  await guardar(b, [tarifa(0)], sinConfigB.revision);
  const solape = await guardar(a, [tarifa(1500), tarifa(1800, "2022-01-01")], a15.revision, 422);
  assert.equal(solape.error.code, "periodos_solapados");
  assert.deepEqual(await api(dueno, "GET", fiscal(a), 200), a15);
  assert.equal((await api(dueno, "GET", fiscal("articulo-inexistente"), 404)).error.code, "not_found");
  console.log("✓ Configuración en navegador, 0 % explícito, guardado y solapes");

  const miembroEmail = `fiscal-miembro-${sufijo}@ferrychat.test`;
  await api(dueno, "POST", "/api/settings/team", 201, { name: "Miembro fiscal", email: miembroEmail, password: temporalDe(clave), perfil: { tipo: "sistema", clave: "vendedor" } });
  const conPerfiles = await asignarPerfilSiAplica(async (method, ruta, data) => {
    const r = await dueno.fetch(ruta, { method, ...(data === undefined ? {} : { data }) });
    return { status: r.status(), json: await r.json().catch(() => null) };
  }, miembroEmail);
  const miembro = await contexto();
  assert.equal(await primeraEntrada(async (ruta, data) => (await miembro.fetch(ruta, { method: "POST", data, headers: { origin: base.origin } })).status(), miembroEmail, clave), 200);
  // 098 — Con perfiles, ver las vigencias exige el permiso de precios.
  if (conPerfiles) await api(miembro, "GET", fiscal(a), 403);
  else assert.deepEqual(await api(miembro, "GET", fiscal(a), 200), a15);
  await api(miembro, "PUT", fiscal(a), 403, a15);

  const code = `FISCAL-${sufijo.toUpperCase()}`;
  await api(dueno, "POST", "/api/promos", 201, { code, kind: "percent", percentBps: 1000, appliesToAll: true });
  async function conDescuento() {
    const id = await borrador();
    await api(dueno, "PUT", `${pedido(id)}/promo`, 200, { code });
    return id;
  }
  const primero = await conDescuento();
  const segundo = await conDescuento();
  const viejo = await detalles(segundo);
  const detalleInicial = await detalles(primero);
  const inicial = detalleInicial.fiscal.preview;
  assert.equal(inicial.estado, "revisable");
  assert.equal(inicial.fotografia.totalMinor, 14850);
  assert.deepEqual(inicial.fotografia.lineas.map((l) => l.netBaseMinor).sort((x, y) => x - y), [4500, 9000]);
  assert.equal((await api(dueno, "POST", `${pedido(primero)}/confirm`, 409, {
    promoToken: detalleInicial.promo.preview.previewToken,
  })).error.code, "fiscal_requiere_revision");

  await page.goto(`${base.origin}/orders?pedido=${primero}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Estimación tributaria" }).waitFor();
  await page.getByRole("button", { name: "Confirmar pedido", exact: true }).click();
  await page.getByRole("alertdialog", { name: "Revisar impuestos del pedido" }).waitFor();
  await page.getByRole("button", { name: "Confirmar pedido revisado", exact: true }).click();
  await page.getByRole("heading", { name: "Fotografías de confirmación" }).waitFor();
  const historico = (await detalles(primero)).fiscal.historial;
  assert.equal(historico[0].fotografia.totalMinor, 14850);
  console.log("✓ Revisión y confirmación en navegador; fotografía de 148,50");

  const nuevo = await guardar(a, [tarifa(1500, "2020-01-01", "2022-01-01"), tarifa(1800, "2022-01-01")], a15.revision);
  assert.equal((await guardar(a, [tarifa(1500)], a15.revision, 409)).error.code, "configuracion_desactualizada");
  const discrepante = (await detalles(segundo)).fiscal.preview;
  assert.equal(discrepante.estado, "bloqueada");
  assert.equal(discrepante.fotografia.totalMinor, 15120);
  const rechazo = await api(dueno, "POST", `${pedido(segundo)}/confirm`, 409, {
    fiscalToken: viejo.fiscal.preview.token, promoToken: viejo.promo.preview.previewToken,
  });
  assert.equal(rechazo.error.code, "fiscal_incoherente");
  const sinConfirmar = await detalles(segundo);
  assert.equal(sinConfirmar.order.status, "borrador");
  assert.deepEqual(sinConfirmar.promo.redemptions, []);
  const inventario = await api(dueno, "GET", "/api/inventory", 200);
  assert.equal(inventario.items.find((i) => i.id === a).stock, 9);
  assert.deepEqual((await detalles(primero)).fiscal.historial, historico);

  await api(dueno, "PATCH", `/api/inventory/${a}`, 200, { taxRateBps: 1800 });
  const actual = await detalles(segundo);
  assert.equal(actual.fiscal.preview.estado, "revisable");
  assert.equal((await api(dueno, "POST", `${pedido(segundo)}/confirm`, 409, {
    fiscalToken: viejo.fiscal.preview.token, promoToken: actual.promo.preview.previewToken,
  })).error.code, "fiscal_requiere_revision");
  await api(dueno, "POST", `${pedido(segundo)}/confirm`, 200, {
    fiscalToken: actual.fiscal.preview.token, promoToken: actual.promo.preview.previewToken,
  });
  assert.equal((await detalles(segundo)).order.totalMinor, 15120);

  assert.equal((await api(dueno, "GET", fiscal(a), 200)).revision, nuevo.revision);
  assert.deepEqual((await detalles(primero)).fiscal.historial, historico);
  const antesDeCambioDeMoneda = await conDescuento();
  await api(dueno, "PUT", "/api/settings/branding", 200, { name: "Negocio fiscal", accent: "#0d5bff", currency: "MXN" });
  assert.equal((await detalles(antesDeCambioDeMoneda)).fiscal.preview.codigo, "moneda_invalida");
  assert.equal((await detalles(primero)).order.totalMinor, 14850);
  assert.deepEqual((await detalles(primero)).fiscal.historial, historico);
  await api(dueno, "PUT", "/api/settings/branding", 200, { name: "Negocio fiscal", accent: "#0d5bff", currency: "USD" });

  await api(dueno, "PATCH", `${pedido(primero)}/status`, 200, { status: "cancelado" });
  assert.equal((await detalles(primero)).order.totalMinor, 14850);
  assert.deepEqual((await detalles(primero)).fiscal.historial, historico);
  await api(dueno, "PATCH", `${pedido(primero)}/status`, 200, { status: "borrador", desde: "cancelado" });
  const reabierto = await detalles(primero);
  await api(dueno, "POST", `${pedido(primero)}/confirm`, 200, {
    promoToken: reabierto.promo.preview.previewToken, fiscalToken: reabierto.fiscal.preview.token,
  });
  assert.deepEqual((await detalles(primero)).fiscal.historial.map((x) => x.fotografia.totalMinor), [14850, 15120]);

  const respuestas = await Promise.all([
    dueno.put(fiscal(a), { data: { revision: nuevo.revision, zona, periodos: [tarifa(1900)] } }),
    dueno.put(fiscal(a), { data: { revision: nuevo.revision, zona, periodos: [tarifa(2000)] } }),
  ]);
  assert.deepEqual(respuestas.map((r) => r.status()).sort(), [200, 409]);
  console.log("✓ 151,20 sin reescribir 148,50; bloqueo de discrepancia y tokens viejos sin efectos");
  console.log("✓ Cambio de moneda bloqueado, histórico tras cancelar/reabrir y protección de edición concurrente");

  if (process.env.FISCAL_E2E_DATABASE_URL) {
    // Solo el Postgres efímero creado para esta prueba. Da al miembro su propio
    // tenant luego de probar el rol real (la instalación normal crea uno solo).
    const uri = new URL(process.env.FISCAL_E2E_DATABASE_URL);
    assert.equal(uri.hostname, "127.0.0.1");
    assert.equal(uri.username, "fiscal099");
    assert.match(uri.pathname, /^\/e2e_fiscal_\d+$/);
    const sql = postgres(uri.href, { max: 1 });
    try {
      await sql.begin(async (tx) => {
        const org = `org_ajena_${sufijo}`;
        await tx`insert into organization (id,name,slug) values (${org},'Otra org sintética',${org})`;
        // La asignación de perfil pertenece al negocio anterior.
        await tx`delete from member_profile where member_id in (
          select m.id from member m join "user" u on u.id = m.user_id where u.email=${miembroEmail})`;
        const filas = await tx`update member set organization_id=${org}, role='owner'
          where user_id=(select id from "user" where email=${miembroEmail}) returning id`;
        assert.equal(filas.length, 1);
      });
      await api(miembro, "GET", fiscal(a), 404);
      await api(miembro, "PUT", fiscal(a), 404, a15);
      await api(miembro, "GET", pedido(primero), 404);
      console.log("✓ Aislamiento entre dos organizaciones (lecturas y escritura)");
    } finally {
      await sql.end();
    }
  }
} finally {
  await browser?.close();
  await Promise.all(contextos.map((c) => c.dispose()));
}
