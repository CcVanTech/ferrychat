/**
 * 092: capturas de Envíos, etiquetas y Ajustes (claro/oscuro × 1440/390).
 * Siembra sus propios pedidos con direcciones de Guayaquil (el demo no las trae)
 * por la API. Uso (instancia con PEDIDOS y WA_MOCK_ENABLED, de preferencia recién
 * vaciada con `pnpm db:reset`):
 *   CAPTURAS_T3=<carpeta> node --env-file=.env scripts/capturas-envios.mjs
 */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { cerrarAvisoEsperando } from "./aux-pedidos-cajones.mjs";

const base = (process.env.BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const email = process.env.E2E_EMAIL ?? "e2e-pedidos@ferrychat.test";
const password = process.env.E2E_PASSWORD ?? "password-e2e-pedidos";
const salida = process.env.CAPTURAS_T3;
assert.ok(salida, "Define CAPTURAS_T3 (carpeta de salida)");
await mkdir(salida, { recursive: true });
const run = Date.now().toString(36).toUpperCase();
const pn = `PN-CAP-${run}`;
const browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
const iso = (dias) => {
  const d = new Date(); d.setDate(d.getDate() + dias);
  const dos = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
};

const CLIENTES = [
  ["María Fernanda Zambrano", "Av. 9 de Octubre 1234 y Pichincha", "Guayaquil", "Centro", "Edificio Torres del Río, piso 3", 1, "Llamar al llegar"],
  ["Carlos Intriago", "Cdla. Kennedy Norte, Mz 112 Villa 5", "Guayaquil", "Kennedy", "Frente al parque", 1, null],
  ["Ferretería La Esquina", "Calle Quito 802 y Av. Machala", "Guayaquil", "Sur", null, 1, "Entregar en bodega"],
  ["Lucía Mendoza", "Urdesa Central, Circunvalación Sur 405", "Guayaquil", "Urdesa", "Casa blanca con portón negro", 2, null],
  ["Constructora Andes S.A.", "Km 12 vía a la Costa, Lote 7", "Guayaquil", "Vía a la Costa", "Junto a la gasolinera", 2, "Descargar con apoyo de dos personas"],
  ["Pedro Villacís", "Samborondón, Av. Samborondón Km 4.5", "Samborondón", "La Puntilla", null, 3, null],
  ["Rosa Elena Paredes", "Alborada 10ma etapa, Mz 14 Villa 22", "Guayaquil", "Alborada", "Detrás del colegio", null, null],
  ["Taller Mecánico Los Ríos", "Av. Domingo Comín 2301 y la 29", "Guayaquil", "Suburbio", null, null, "Pedir por Jorge"],
  ["Jorge Alvarado", "Cdla. Guayacanes Mz 8 Villa 3", "Guayaquil", "Norte", "Cerca de la farmacia", 1, null],
  ["Ana Belén Cedeño", "Ceibos Norte, Calle 3 #120", "Guayaquil", "Los Ceibos", null, 2, null],
];

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { origin: base } });
  async function api(metodo, ruta, datos, esperado) {
    const r = await ctx.request.fetch(`${base}${ruta}`, { method: metodo, data: datos });
    assert.equal(r.status(), esperado, `${metodo} ${ruta}: ${r.status()} ${r.ok() ? "" : await r.text()}`);
    return r.json();
  }
  const sesion = await ctx.request.post(`${base}/api/auth/sign-in/email`, { data: { email, password } });
  if (!sesion.ok()) await api("POST", "/api/auth/sign-up/email", { email, password, name: "Dueña QA Envíos" }, 200);
  await api("PUT", "/api/settings/whatsapp", { wabaId: `WABA-${run}`, phoneNumberId: pn, token: "tok-cap-envios" }, 200);
  await api("PUT", "/api/settings/company", { tradeName: "Ferretería El Martillo", address: "Av. de las Américas 450, Guayaquil", senderPhone: "04 260 1122" }, 200);
  const { item } = await api("POST", "/api/inventory", { sku: `CAP-${run}`, name: "Cemento Holcim 50 kg", unit: "saco", priceMinor: 880, taxRateBps: null, stock: 500 }, 201);

  const ids = [];
  for (const [i, [nombre, calle, ciudad, sector, ref, dias, nota]] of CLIENTES.entries()) {
    const r = await ctx.request.post(`${base}/api/dev/wa-mock/inbound`, { data: {
      phoneNumberId: pn, from: `59399${String(7000000 + i * 1111 + Number(String(Date.now()).slice(-4)))}`, name: nombre, text: "Hola", waMessageId: `wamid.cap.${run}.${i}`,
    } });
    assert.ok(r.ok(), await r.text());
    let chat;
    for (let k = 0; k < 40 && !chat; k++) {
      const { conversations } = await api("GET", "/api/conversations", undefined, 200);
      chat = conversations.find((c) => c.contact.name === nombre);
      if (!chat) await new Promise((x) => setTimeout(x, 300));
    }
    assert.ok(chat, `conversación de ${nombre}`);
    const direccion = [calle, sector, ciudad, ref].filter(Boolean).join("\n");
    const { order } = await api("POST", "/api/orders", {
      contactId: chat.contact.id, lines: [{ inventoryItemId: item.id, quantity: 2 + i }],
      deliveryType: "domicilio", deliveryAddress: direccion, ...(dias ? { deliveryDate: iso(dias) } : {}), ...(nota ? { note: nota } : {}),
    }, 201);
    await api("POST", `/api/orders/${order.id}/confirm`, undefined, 200);
    ids.push(order.id);
  }
  // Un abono parcial y uno pagado para que el chip de pago se vea; dos ya en camino; uno con día de despacho propio.
  await api("POST", `/api/orders/${ids[0]}/payments`, { amountMinor: 500, method: "efectivo" }, 201).catch(() => {});
  await api("PATCH", "/api/orders/shipments", { orderIds: [ids[1], ids[2]], shipmentState: "en_camino" }, 200);
  await api("PATCH", "/api/orders/shipments", { orderIds: [ids[8]], shipDate: iso(0) }, 200);

  async function capturar(tema, ancho) {
    const alto = ancho === 390 ? 844 : 900;
    const c = await browser.newContext({ viewport: { width: ancho, height: alto }, extraHTTPHeaders: { origin: base } });
    await c.addCookies([{ name: "ferrychat-theme", value: tema, url: base }, ...(await ctx.cookies())]);
    const p = await c.newPage();
    p.setDefaultTimeout(20_000);
    const nombre = (n) => join(salida, `${n}-${tema}-${ancho}.png`);

    await p.goto(`${base}/orders?vista=envios`);
    await cerrarAvisoEsperando(p);
    await p.getByRole("tabpanel", { name: "Envíos" }).getByRole("list").first().waitFor();
    await p.screenshot({ path: nombre("envios") });
    // Con selección y acciones en bloque.
    for (const id of ids.slice(0, 4)) await p.getByRole("checkbox", { name: `Seleccionar PED-${id.slice(id.indexOf("_") + 1).toUpperCase()}` }).check();
    await p.screenshot({ path: nombre("envios-seleccion") });
    await p.getByRole("tabpanel", { name: "Envíos" }).evaluate((el) => { const s = el.querySelector("[class*='overflow-y-auto']"); if (s) s.scrollTop = s.scrollHeight; });
    await p.screenshot({ path: nombre("envios-abajo") });

    await p.goto(`${base}/imprimir/etiquetas?ids=${ids[0]}`);
    await p.getByRole("article").first().waitFor();
    await p.screenshot({ path: nombre("etiqueta-previa"), fullPage: true });

    await p.goto(`${base}/imprimir/etiquetas?ids=${ids.join(",")}`);
    await p.getByRole("article").first().waitFor();
    await p.getByRole("radio", { name: "Hoja A4" }).click();
    await p.getByRole("radio", { name: "10", exact: true }).click();
    await p.getByText(/10 etiquetas en 1 hoja/).waitFor();
    await p.screenshot({ path: nombre("hoja-a4-10"), fullPage: true });
    await p.getByRole("radio", { name: "6", exact: true }).click();
    await p.getByText(/10 etiquetas en 2 hojas/).waitFor();
    await p.screenshot({ path: nombre("hoja-a4-6"), fullPage: true });

    await p.goto(`${base}/settings/company`);
    await p.getByRole("heading", { name: "Empresa", exact: true }).waitFor();
    await p.screenshot({ path: nombre("ajustes-empresa") });
    await p.goto(`${base}/settings/printing`);
    await p.getByRole("heading", { name: "Impresión", exact: true }).waitFor();
    await p.getByRole("radio", { name: "Hoja A4" }).click();
    await p.screenshot({ path: nombre("ajustes-impresion") });
    await c.close();
  }
  for (const tema of ["light", "dark"]) for (const ancho of [1440, 390]) await capturar(tema, ancho);
  await api("PUT", "/api/settings/printing", { labelFormat: "etiqueta", labelSize: "10x15", labelsPerSheet: 8 }, 200);
  console.log(`✓ capturas en ${salida}`);
} finally {
  await browser.close();
}
