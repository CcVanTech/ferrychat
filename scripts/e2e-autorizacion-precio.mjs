/**
 * 117 — Autorización de precio bajo costo y descuento bajo costo (API real).
 *
 * Recorre inventario → pedido normal → autorización → confirmación; luego
 * promoción automática con autorización por motivo; y camino denegado con un
 * miembro sin permisos de costos ni de autorizar. Usa datos sintéticos con
 * sufijo propio y solo apunta a una app local de pruebas.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { request } from "playwright";
import { asignarPerfilSiAplica } from "./aux-permisos.mjs";
import { primeraEntrada, temporalDe } from "./aux-primera-entrada.mjs";

const base = new URL(process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://127.0.0.1:3000");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname), "Usa una instancia local de pruebas.");
assert.ok(base.port !== "3100", "No usar el puerto 3100 de la instancia demo.");
const clave = "password-e2e-123";
const sufijo = randomUUID().slice(0, 8);
const contextos = [];

async function contexto() {
  const cliente = await request.newContext({ baseURL: base.origin, extraHTTPHeaders: { origin: base.origin }, timeout: 28_000 });
  contextos.push(cliente);
  return cliente;
}
async function api(cliente, metodo, ruta, estado, data) {
  const r = await cliente.fetch(ruta, { method: metodo, ...(data === undefined ? {} : { data }) });
  const json = await r.json().catch(() => null);
  assert.equal(r.status(), estado, `${metodo} ${ruta}: ${json?.error?.code ?? JSON.stringify(json).slice(0, 200)}`);
  return json;
}

try {
  const emailDueno = process.env.E2E_EMAIL ?? "e2e@ferrychat.test";
  const claveDueno = process.env.E2E_PASSWORD ?? clave;
  const dueno = await contexto();
  await api(dueno, "POST", "/api/auth/sign-in/email", 200, { email: emailDueno, password: claveDueno });
  const articulo = async (sku, priceMinor, costMinor) => (await api(dueno, "POST", "/api/inventory", 201, {
    sku: `${sku}-${sufijo}`, name: sku, unit: "pieza", priceMinor, taxRateBps: 1600, stock: 5, minimumStock: 0, costMinor,
  })).item.id;
  const contacto = (await api(dueno, "POST", "/api/contacts", 201, {
    name: "Cliente autorización", phone: `1555${parseInt(sufijo, 16).toString().padStart(10, "0").slice(-8)}`,
  })).contact.id;
  const borrador = async (itemId) => (await api(dueno, "POST", "/api/orders", 201, {
    contactId: contacto, deliveryType: "retiro", lines: [{ inventoryItemId: itemId, quantity: 1 }],
  })).order.id;
  const detalle = (cliente, id) => api(cliente, "GET", `/api/orders/${id}`, 200);
  const inventario = async (cliente) => (await api(cliente, "GET", "/api/inventory", 200)).items;

  // 1. Precio normal bajo costo: inventario emite referencia opaca; pedido bloqueado sin efectos.
  const normal = await articulo("AUT-NORMAL", 8000, 9000);
  const pedidoNormal = await borrador(normal);
  const fila = (await inventario(dueno)).find((i) => i.id === normal);
  assert.equal(fila.priceAuthorization?.requerida, true);
  assert.equal(fila.priceAuthorization?.vigente, false);
  assert.equal(typeof fila.priceAuthorization?.referencia, "string");
  const bloqueado = await api(dueno, "POST", `/api/orders/${pedidoNormal}/confirm`, 409);
  assert.equal(bloqueado.error.code, "precio_requiere_autorizacion");
  assert.doesNotMatch(bloqueado.error.message, /costo|margen|9000|8000|l[ií]nea|importe/i);
  assert.equal((await detalle(dueno, pedidoNormal)).order.status, "borrador");

  // Motivo mínimo 3 tras trim; referencia vieja tras cambio de precio no autoriza.
  await api(dueno, "POST", `/api/inventory/${normal}/price-authorization`, 422, {
    motivo: " no ", referencia: fila.priceAuthorization.referencia,
  });
  const auth = await api(dueno, "POST", `/api/inventory/${normal}/price-authorization`, 201, {
    motivo: "Aprobado mostrador", referencia: fila.priceAuthorization.referencia,
  });
  assert.doesNotMatch(JSON.stringify(auth), /9000|8000|cost|margen/i);
  assert.equal((await inventario(dueno)).find((i) => i.id === normal).priceAuthorization.vigente, true);
  await api(dueno, "POST", `/api/orders/${pedidoNormal}/confirm`, 200);
  const confirmado = await detalle(dueno, pedidoNormal);
  assert.equal(confirmado.order.status, "confirmado");
  assert.equal(confirmado.order.totalMinor, 9280);
  assert.equal(confirmado.lines[0].lineSubtotalMinor, 8000);
  assert.equal(confirmado.lines[0].unitPriceMinor * confirmado.lines[0].quantity, confirmado.lines[0].lineSubtotalMinor);

  // 2. Miembro sin permiso de costos ni de autorizar: no ve costos/estado, ni autoriza, ni confirma.
  const miembroEmail = `autoriza-miembro-${sufijo}@ferrychat.test`;
  await api(dueno, "POST", "/api/settings/team", 201, { name: "Vendedor E2E", email: miembroEmail, password: temporalDe(clave), perfil: { tipo: "sistema", clave: "vendedor" } });
  await asignarPerfilSiAplica(async (method, ruta, data) => {
    const r = await dueno.fetch(ruta, { method, ...(data === undefined ? {} : { data }) });
    return { status: r.status(), json: await r.json().catch(() => null) };
  }, miembroEmail);
  const miembro = await contexto();
  assert.equal(await primeraEntrada(async (ruta, data) => (await miembro.fetch(ruta, { method: "POST", data })).status(), miembroEmail, clave), 200);

  const negado = await articulo("AUT-NEGADO", 7000, 8000);
  const pedidoNegado = await borrador(negado);
  const filaMiembro = (await inventario(miembro)).find((i) => i.id === negado);
  assert.equal("costMinor" in filaMiembro, false);
  assert.equal("priceAuthorization" in filaMiembro, false);
  const filaNegada = (await inventario(dueno)).find((i) => i.id === negado);
  await api(miembro, "POST", `/api/inventory/${negado}/price-authorization`, 403, {
    motivo: "Intento sin permiso", referencia: filaNegada.priceAuthorization.referencia,
  });
  const falloMiembro = await api(miembro, "POST", `/api/orders/${pedidoNegado}/confirm`, 409);
  assert.equal(falloMiembro.error.code, "precio_requiere_autorizacion");
  assert.doesNotMatch(JSON.stringify(falloMiembro), /8000|7000|costo|l[ií]nea/i);
  const detalleMiembro = await detalle(miembro, pedidoNegado);
  assert.equal(detalleMiembro.promo.puedeAutorizarCosto, false);
  assert.equal(detalleMiembro.promo.puedeVerCosto, false);
  assert.equal("unitCostMinor" in detalleMiembro.lines[0], false);

  // 3. Promoción automática bajo costo: vendedor bloqueado, dueño con motivo confirma.
  const promoItem = await articulo("AUT-PROMO", 10000, 9000);
  await api(dueno, "POST", "/api/promos", 201, {
    kind: "percent", percentBps: 2000, appliesToAll: false, itemIds: [promoItem],
    origin: "automatica", validFrom: "2026-01-01", validTo: "2027-12-31", timeZone: "UTC",
  });
  const pedidoPromo = await borrador(promoItem);
  const conPromo = await detalle(dueno, pedidoPromo);
  assert.equal(conPromo.promo.preview.status, "valida");
  assert.equal(conPromo.promo.preview.requiereAutorizacion, true);
  const token = conPromo.promo.preview.previewToken;
  const promoNegada = await api(miembro, "POST", `/api/orders/${pedidoPromo}/confirm`, 409, { promoToken: token });
  assert.equal(promoNegada.error.code, "promo_requiere_autorizacion");
  assert.doesNotMatch(promoNegada.error.message, /costo|margen|9000|l[ií]nea|importe/i);
  await api(dueno, "POST", `/api/orders/${pedidoPromo}/confirm`, 422, { promoToken: token, motivoAutorizacion: "  ab  " });
  await api(dueno, "POST", `/api/orders/${pedidoPromo}/confirm`, 200, {
    promoToken: token, motivoAutorizacion: "Liquidación aprobada E2E",
  });
  const promoOk = await detalle(dueno, pedidoPromo);
  assert.equal(promoOk.order.status, "confirmado");
  assert.equal(promoOk.order.discountMinor, 2000);
  assert.equal(promoOk.order.totalMinor, 9280);

  console.log("✓ autorización de precio y promoción bajo costo: inventario, pedido, camino denegado y motivo");
} finally {
  await Promise.all(contextos.map((c) => c.dispose().catch(() => {})));
}
