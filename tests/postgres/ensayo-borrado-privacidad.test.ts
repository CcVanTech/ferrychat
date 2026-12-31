import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { describe, expect, it } from "vitest";
import { consentimientoVigente } from "@/lib/consentimiento";
import { schema } from "@/lib/db";
import { resolvePeriod } from "@/server/analytics/period";
import { pedidosBlock } from "@/server/analytics/pedidos";
import { evaluarBorrado, puedeSolicitarBorrado, type HechosParaBorrado } from "@/server/privacidad/evaluar-borrado";
import { detalleDePedido } from "@/server/orders/detalle";
import { pedidoConOrigenDeLaboratorio } from "@/server/orders/historial-comercial";
import { contarPedidos, listarPedidosPagina } from "@/server/orders/listado";

/**
 * 118 — Ensayo técnico aislado. Crea su propio contenedor y SU propia base,
 * ignora cualquier URL del entorno y deshace toda modificación experimental
 * con ROLLBACK. No prueba un endpoint ni un ejecutor de producción.
 */

const raiz = path.resolve(import.meta.dirname, "../..");
const numero = randomUUID().slice(0, 8);
const nombreContenedor = `ferry-ensayo-118-${numero}`;
const nombreBase = `ensayo_118_${numero}`;
const usuarioFicticio = "ensayo_ficticio";
const claveFicticia = randomBytes(18).toString("hex");

type Sql = ReturnType<typeof postgres>;
type Consulta = Sql | postgres.TransactionSql;

class RollbackEnsayo extends Error {}

function docker(...args: string[]) {
  const r = spawnSync("docker", args, { encoding: "utf8", timeout: 15_000 });
  if (r.status !== 0) throw new Error(`docker ${args[0]} falló: ${r.stderr || r.stdout}`);
  return (r.stdout ?? "").trim();
}

async function crearBaseDesechable() {
  const id = docker(
    "run", "-d", "--rm", "--name", nombreContenedor,
    "--publish", "127.0.0.1::5432",
    "--tmpfs", "/var/lib/postgresql/data:rw,size=192m",
    "--env", `POSTGRES_USER=${usuarioFicticio}`,
    "--env", `POSTGRES_PASSWORD=${claveFicticia}`,
    "--env", `POSTGRES_DB=${nombreBase}`,
    "postgres:16-alpine",
  );
  assert.match(id, /^[a-f0-9]{64}$/, "No se obtuvo el id del contenedor propio");
  try {
    assert.equal(docker("inspect", "--format", "{{.Name}}", id), `/${nombreContenedor}`);
    let port = "";
    for (let intento = 0; intento < 40; intento++) {
      const r = spawnSync("docker", ["port", id, "5432/tcp"], { encoding: "utf8", timeout: 5_000 });
      const linea = r.status === 0 ? (r.stdout ?? "").split("\n")[0] ?? "" : "";
      if (/^127\.0\.0\.1:\d+$/.test(linea)) { port = linea; break; }
      await new Promise((o) => setTimeout(o, 250));
    }
    assert.match(port, /^127\.0\.0\.1:\d+$/, "El puerto debe estar ligado solo a loopback");
    const [host, puerto] = port.split(":");
    let ultimoError = "";
    for (let intento = 0; intento < 80; intento++) {
      const listo = spawnSync("docker", ["exec", id, "pg_isready", "-U", usuarioFicticio, "-d", nombreBase], {
        encoding: "utf8", timeout: 5_000,
      });
      if (listo.status === 0) {
        const url = `postgres://${usuarioFicticio}:${claveFicticia}@${host}:${puerto}/${nombreBase}`;
        return { id, url };
      }
      ultimoError = `${listo.stderr || ""}${listo.stdout || ""}`.trim();
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(`El Postgres desechable propio no quedó listo: ${ultimoError.slice(0, 200)}`);
  } catch (err) {
    docker("rm", "-f", id);
    throw err;
  }
}

function migracionesHasta0054() {
  const carpeta = mkdtempSync(path.join(tmpdir(), "ferry-ensayo-118-mig-"));
  const journal = JSON.parse(readFileSync(path.join(raiz, "drizzle/meta/_journal.json"), "utf8")) as {
    entries: Array<{ idx: number; tag: string; [k: string]: unknown }>;
  };
  const entradas = journal.entries.filter((e) => e.idx <= 54);
  assert.equal(entradas.at(-1)?.tag, "0054_salty_vector");
  mkdirSync(path.join(carpeta, "meta"));
  writeFileSync(path.join(carpeta, "meta/_journal.json"), JSON.stringify({ ...journal, entries: entradas }));
  for (const entrada of entradas) {
    copyFileSync(path.join(raiz, `drizzle/${entrada.tag}.sql`), path.join(carpeta, `${entrada.tag}.sql`));
  }
  return carpeta;
}

const num = (valor: unknown) => Number(valor ?? 0);

async function insertarContacto(sql: Consulta, org: string, id: string, nombre: string, telefono: string, ficha: object) {
  await sql`
    INSERT INTO contact (id, organization_id, wa_identity, phone, name, name_source, notes, ficha)
    VALUES (${id}, ${org}, ${telefono}, ${telefono}, ${nombre}, 'manual', ${`Nota CENTINELA ${id}`}, ${JSON.stringify(ficha)}::jsonb)
  `;
  await sql`
    INSERT INTO contact_address (id, organization_id, contact_id, label, street, city, sector, reference, is_primary)
    VALUES (${`addr_${id}`}, ${org}, ${id}, 'Casa', ${`Calle Ficticia ${id}`}, 'Ciudad Prueba', 'Centro', 'Portón azul CENTINELA', true)
  `;
}

async function insertarConversacionConMensaje(sql: Consulta, org: string, contactoId: string, id: string, texto: string) {
  await sql`
    INSERT INTO conversation (id, organization_id, contact_id, channel)
    VALUES (${`cv_${id}`}, ${org}, ${contactoId}, 'whatsapp')
  `;
  await sql`
    INSERT INTO message (id, organization_id, conversation_id, wa_message_id, direction, text, status, origin)
    VALUES (${`msg_${id}`}, ${org}, ${`cv_${id}`}, ${`wamid_${id}_${numero}`}, 'in', ${texto}, 'delivered', 'operator')
  `;
}

async function crearPedido(sql: Consulta, datos: {
  org: string; contactoId: string; id: string; estado: "entregado" | "cancelado"; moneda: string;
  itemId: string; sku: string; nombreArticulo: string; direccionId: string; cantidad: number;
  precio: number; costo: number; subtotal: number; impuesto: number; total: number;
}) {
  const d = datos;
  await sql`
    INSERT INTO customer_order (
      id, organization_id, conversation_id, contact_id, status, delivery_address, delivery_type,
      note, currency, subtotal_minor, discount_minor, tax_minor, total_minor, confirmed_at,
      delivery_address_id, collection_mode
    ) VALUES (
      ${d.id}, ${d.org}, ${`cv_${d.contactoId}`}, ${d.contactoId}, ${d.estado},
      ${`Calle Ficticia ${d.contactoId} · CENTINELA`}, 'domicilio', ${`Entregar llamando a ${d.contactoId} CENTINELA`},
      ${d.moneda}, ${d.subtotal}, 0, ${d.impuesto}, ${d.total}, '2026-12-01T15:00:00Z',
      ${d.direccionId}, 'credito'
    )
  `;
  await sql`
    INSERT INTO customer_order_line (
      id, organization_id, order_id, inventory_item_id, quantity, sku, name, unit,
      unit_price_minor, unit_cost_minor, tax_rate_bps, line_subtotal_minor, line_discount_minor, line_tax_minor
    ) VALUES (
      ${`line_${d.id}`}, ${d.org}, ${d.id}, ${d.itemId}, ${d.cantidad}, ${d.sku}, ${d.nombreArticulo},
      'pieza', ${d.precio}, ${d.costo}, ${d.impuesto > 0 ? 1600 : 0}, ${d.subtotal}, 0, ${d.impuesto}
    )
  `;
  await sql`
    INSERT INTO order_status_event (id, organization_id, order_id, from_status, to_status)
    VALUES (${`ost_${d.id}_1`}, ${d.org}, ${d.id}, 'borrador', 'confirmado')
  `;
  await sql`
    INSERT INTO order_status_event (id, organization_id, order_id, from_status, to_status)
    VALUES (${`ost_${d.id}_2`}, ${d.org}, ${d.id}, 'confirmado', ${d.estado})
  `;
  await sql`
    INSERT INTO order_change_event (id, organization_id, order_id, kind)
    VALUES (${`och_${d.id}`}, ${d.org}, ${d.id}, 'nota')
  `;
  await sql`
    INSERT INTO inventory_movement (id, organization_id, inventory_item_id, order_id, kind, quantity_delta, stock_after, reason, idempotency_key)
    VALUES (${`imv_${d.id}_conf`}, ${d.org}, ${d.itemId}, ${d.id}, 'confirmacion', ${-d.cantidad}, 8, 'Venta confirmada', ${`idem_${d.id}_conf`})
  `;
  if (d.estado === "cancelado") {
    await sql`
      INSERT INTO inventory_movement (id, organization_id, inventory_item_id, order_id, kind, quantity_delta, stock_after, reason, idempotency_key)
      VALUES (${`imv_${d.id}_canc`}, ${d.org}, ${d.itemId}, ${d.id}, 'cancelacion', ${d.cantidad}, 9, 'Reposición por cancelación', ${`idem_${d.id}_canc`})
    `;
  }
}

type Pago = { id: string; monto: number; metodo: string; ref: string | null; anulado: boolean; motivo?: string };

async function insertarPago(sql: Consulta, org: string, orderId: string, p: Pago) {
  await sql`
    INSERT INTO order_payment (id, organization_id, order_id, amount_minor, method, reference, paid_at, voided_at, void_reason, idempotency_key)
    VALUES (${p.id}, ${org}, ${orderId}, ${p.monto}, ${p.metodo}, ${p.ref}, '2026-12-02T12:00:00Z',
      ${p.anulado ? "2026-12-03T12:00:00Z" : null}, ${p.motivo ?? null}, ${`idem_${p.id}`})
  `;
}

async function insertarDevolucion(sql: Consulta, org: string, orderId: string, r: { id: string; monto: number; ref: string | null; anulado?: boolean; motivoAnulacion?: string }) {
  await sql`
    INSERT INTO order_refund (id, organization_id, order_id, amount_minor, method, reference, reason, paid_at, voided_at, void_reason, idempotency_key)
    VALUES (${r.id}, ${org}, ${orderId}, ${r.monto}, 'transferencia', ${r.ref}, 'Devolución total de pedido de ensayo', '2026-12-04T12:00:00Z',
      ${r.anulado ? "2026-12-05T12:00:00Z" : null}, ${r.motivoAnulacion ?? null}, ${`idem_${r.id}`})
  `;
}

async function fotoFinanciera(sql: Consulta, org: string) {
  const ordenes = await sql`
    SELECT currency, count(*)::int AS cantidad, coalesce(sum(subtotal_minor),0)::text AS subtotal,
      coalesce(sum(discount_minor),0)::text AS descuento, coalesce(sum(tax_minor),0)::text AS impuesto,
      coalesce(sum(total_minor),0)::text AS total
    FROM customer_order WHERE organization_id=${org} GROUP BY currency ORDER BY currency
  `;
  const lineas = await sql`
    SELECT count(*)::int AS cantidad, coalesce(sum(quantity),0)::int AS unidades,
      coalesce(sum(line_subtotal_minor),0)::text AS subtotal, coalesce(sum(line_tax_minor),0)::text AS impuesto,
      coalesce(sum(line_discount_minor),0)::text AS descuento,
      coalesce(sum(unit_cost_minor * quantity),0)::text AS costo
    FROM customer_order_line WHERE organization_id=${org}
  `;
  const pagos = await sql`
    SELECT count(*)::int AS cantidad, coalesce(sum(amount_minor),0)::text AS total,
      count(*) FILTER (WHERE voided_at IS NULL)::int AS activos,
      coalesce(sum(amount_minor) FILTER (WHERE voided_at IS NULL),0)::text AS activo
    FROM order_payment WHERE organization_id=${org}
  `;
  const devoluciones = await sql`
    SELECT count(*)::int AS cantidad, coalesce(sum(amount_minor),0)::text AS total,
      count(*) FILTER (WHERE voided_at IS NULL)::int AS activos,
      coalesce(sum(amount_minor) FILTER (WHERE voided_at IS NULL),0)::text AS activo
    FROM order_refund WHERE organization_id=${org}
  `;
  const inventario = await sql`
    SELECT count(*)::int AS articulos, coalesce(sum(stock),0)::int AS existencia,
      coalesce(sum(cost_minor),0)::text AS costo, coalesce(sum(price_minor),0)::text AS precio
    FROM inventory_item WHERE organization_id=${org}
  `;
  const movimientos = await sql`
    SELECT count(*)::int AS cantidad, coalesce(sum(quantity_delta),0)::int AS delta
    FROM inventory_movement WHERE organization_id=${org}
  `;
  const historial = await sql`
    SELECT
      (SELECT count(*)::int FROM order_status_event WHERE organization_id=${org}) AS estados,
      (SELECT count(*)::int FROM order_change_event WHERE organization_id=${org}) AS cambios
  `;
  const promos = await sql`
    SELECT
      (SELECT count(*)::int FROM promo_code WHERE organization_id=${org}) AS codigos,
      (SELECT count(*)::int FROM promo_redemption WHERE organization_id=${org}) AS canjes,
      (SELECT count(*)::int FROM promo_award WHERE organization_id=${org}) AS premios,
      (SELECT count(*)::int FROM order_cost_authorization WHERE organization_id=${org}) AS autorizaciones_pedido,
      (SELECT count(*)::int FROM price_cost_authorization WHERE organization_id=${org}) AS autorizaciones_precio
  `;
  return {
    ordenes: ordenes.map((o) => ({
      currency: o.currency as string, cantidad: num(o.cantidad), subtotal: num(o.subtotal),
      descuento: num(o.descuento), impuesto: num(o.impuesto), total: num(o.total),
    })),
    lineas: lineas.map((l) => ({
      cantidad: num(l.cantidad), unidades: num(l.unidades), subtotal: num(l.subtotal),
      impuesto: num(l.impuesto), descuento: num(l.descuento), costo: num(l.costo),
    })),
    pagos: pagos.map((p) => ({
      cantidad: num(p.cantidad), total: num(p.total), activos: num(p.activos), activo: num(p.activo),
    })),
    devoluciones: devoluciones.map((d) => ({
      cantidad: num(d.cantidad), total: num(d.total), activos: num(d.activos), activo: num(d.activo),
    })),
    inventario: inventario.map((i) => ({
      articulos: num(i.articulos), existencia: num(i.existencia), costo: num(i.costo), precio: num(i.precio),
    })),
    movimientos: movimientos.map((m) => ({ cantidad: num(m.cantidad), delta: num(m.delta) })),
    historial: historial.map((h) => ({ estados: num(h.estados), cambios: num(h.cambios) })),
    promociones: promos.map((p) => ({
      codigos: num(p.codigos), canjes: num(p.canjes), premios: num(p.premios),
      autorizacionesPedido: num(p.autorizaciones_pedido), autorizacionesPrecio: num(p.autorizaciones_precio),
    })),
  };
}

describe("118 — ensayo de borrado con pedidos conservados", () => {
  it("demuestra el rechazo del borrado directo y ensaya desvinculación con rollback obligatorio", async () => {
    const propio = await crearBaseDesechable();
    let sql: Sql | null = null;
    let carpetaMigraciones: string | null = null;
    try {
      carpetaMigraciones = migracionesHasta0054();
      sql = postgres(propio.url, { max: 2, onnotice: () => {}, connection: { TimeZone: "UTC" } });
      let conectado = false;
      for (let intento = 0; intento < 80 && !conectado; intento++) {
        try {
          await sql`SELECT 1`;
          conectado = true;
        } catch (e) {
          if ((e as { code?: string }).code === "57P03") {
            await new Promise((o) => setTimeout(o, 250));
          } else {
            throw e;
          }
        }
      }
      assert.equal(conectado, true, "La base desechable no aceptó conexiones");
      await migrate(drizzle(sql), { migrationsFolder: carpetaMigraciones });
      const [version] = await sql`SELECT version()`;
      expect(version).toBeDefined();
      const versionPostgres = String(version?.version ?? "");
      expect(versionPostgres).toMatch(/PostgreSQL 16\./);
      const migraciones = await sql`
        SELECT count(*)::int AS total FROM drizzle.__drizzle_migrations
      `;
      const totalMigraciones = migraciones[0]?.total ?? 0;
      expect(totalMigraciones).toBe(55);
      process.env.DATABASE_URL = propio.url;
      process.env.APP_BASE_URL = "http://localhost:3000";
      process.env.BETTER_AUTH_SECRET = "ensayo-secreto-sintetico-123456";
      process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
      process.env.META_WEBHOOK_VERIFY_TOKEN = "ensayo-verify-token";

      const orgA = `org_ens_a_${numero}`;
      const orgB = `org_ens_b_${numero}`;
      await sql`INSERT INTO organization (id,name,slug) VALUES (${orgA}, 'Negocio ficticio A', ${orgA})`;
      await sql`INSERT INTO organization (id,name,slug) VALUES (${orgB}, 'Negocio ficticio B', ${orgB})`;

      const ctA = `ct_a_${numero}`;
      const ctATercero = `ct_a_tercero_${numero}`;
      const ctB = `ct_b_${numero}`;
      const ctBAbierto = `ct_b_abierto_${numero}`;
      const telefonoA = "525555000116";
      const telefonoB = "525555000117";
      const nombreA = `Cliente CENTINELA A ${numero}`;
      const nombreB = `Cliente CENTINELA B ${numero}`;
      await insertarContacto(sql, orgA, ctA, nombreA, telefonoA, { interes: "CENTINELA ficha A" });
      await insertarContacto(sql, orgA, ctATercero, "Tercero ficticio A", "525555000118", {});
      await insertarContacto(sql, orgB, ctB, nombreB, telefonoB, { interes: "ficha B" });
      await insertarContacto(sql, orgB, ctBAbierto, "Cliente B con pedido abierto", "525555000119", {});

      const itemA = `sku_a_${numero}`;
      const itemB = `sku_b_${numero}`;
      await sql`
        INSERT INTO inventory_item (id, organization_id, sku, name, unit, price_minor, tax_rate_bps, cost_minor, stock)
        VALUES (${itemA}, ${orgA}, 'SKU-A-116', 'Artículo genérico A', 'pieza', 10000, 1600, 8000, 9)
      `;
      await sql`
        INSERT INTO inventory_item (id, organization_id, sku, name, unit, price_minor, tax_rate_bps, cost_minor, stock)
        VALUES (${itemB}, ${orgB}, 'SKU-B-116', 'Artículo genérico B', 'pieza', 10000, 1600, 8000, 9)
      `;

      const ordADel = `ord_a_del_${numero}`;
      const ordACan = `ord_a_can_${numero}`;
      const ordBDel = `ord_b_del_${numero}`;
      const ordBCan = `ord_b_can_${numero}`;
      const ordBAbierto = `ord_b_abierto_${numero}`;
      await insertarConversacionConMensaje(sql, orgA, ctA, ctA, `Hola, soy ${nombreA} al ${telefonoA}`);
      await insertarConversacionConMensaje(sql, orgA, ctATercero, ctATercero, `Reenvío: escribir a ${nombreA} (${telefonoA})`);
      await insertarConversacionConMensaje(sql, orgB, ctB, ctB, `Hola, soy ${nombreB} al ${telefonoB}`);

      await crearPedido(sql, {
        org: orgA, contactoId: ctA, id: ordADel, estado: "entregado", moneda: "MXN",
        itemId: itemA, sku: "SKU-A-116", nombreArticulo: "Artículo genérico A", direccionId: `addr_${ctA}`,
        cantidad: 2, precio: 10000, costo: 8000, subtotal: 20000, impuesto: 3200, total: 23200,
      });
      await crearPedido(sql, {
        org: orgA, contactoId: ctA, id: ordACan, estado: "cancelado", moneda: "MXN",
        itemId: itemA, sku: "SKU-A-116", nombreArticulo: "Artículo genérico A", direccionId: `addr_${ctA}`,
        cantidad: 1, precio: 5000, costo: 4000, subtotal: 5000, impuesto: 0, total: 5000,
      });
      await crearPedido(sql, {
        org: orgB, contactoId: ctB, id: ordBDel, estado: "entregado", moneda: "USD",
        itemId: itemB, sku: "SKU-B-116", nombreArticulo: "Artículo genérico B", direccionId: `addr_${ctB}`,
        cantidad: 2, precio: 10000, costo: 8000, subtotal: 20000, impuesto: 3200, total: 23200,
      });
      await crearPedido(sql, {
        org: orgB, contactoId: ctB, id: ordBCan, estado: "cancelado", moneda: "USD",
        itemId: itemB, sku: "SKU-B-116", nombreArticulo: "Artículo genérico B", direccionId: `addr_${ctB}`,
        cantidad: 1, precio: 5000, costo: 4000, subtotal: 5000, impuesto: 0, total: 5000,
      });
      // Pedido abierto de otro contacto de la misma organización, para probar la guarda de desvinculación.
      await sql`
        INSERT INTO customer_order (id, organization_id, contact_id, status, currency, subtotal_minor, tax_minor, total_minor)
        VALUES (${ordBAbierto}, ${orgB}, ${ctBAbierto}, 'borrador', 'USD', 10000, 1600, 11600)
      `;
      await sql`
        INSERT INTO customer_order_line (id, organization_id, order_id, inventory_item_id, quantity, sku, name, unit, unit_price_minor, tax_rate_bps, line_subtotal_minor, line_tax_minor)
        VALUES (${`line_${ordBAbierto}`}, ${orgB}, ${ordBAbierto}, ${itemB}, 1, 'SKU-B-116', 'Artículo genérico B', 'pieza', 10000, 1600, 10000, 1600)
      `;

      await insertarPago(sql, orgA, ordADel, { id: `pay_a_del_${numero}`, monto: 23200, metodo: "efectivo", ref: "REF-CENTINELA-A", anulado: false });
      await insertarPago(sql, orgA, ordACan, { id: `pay_a_can_1_${numero}`, monto: 5000, metodo: "tarjeta", ref: "REF-CENTINELA-A-CAN", anulado: false });
      await insertarPago(sql, orgA, ordACan, { id: `pay_a_can_void_${numero}`, monto: 700, metodo: "tarjeta", ref: "REF-ANULADA-A", anulado: true, motivo: "Error CENTINELA A" });
      await insertarDevolucion(sql, orgA, ordACan, { id: `rfd_a_can_${numero}`, monto: 5000, ref: "DEV-CENTINELA-A" });
      await insertarPago(sql, orgB, ordBDel, { id: `pay_b_del_${numero}`, monto: 23200, metodo: "efectivo", ref: "REF-CENTINELA-B", anulado: false });
      await insertarPago(sql, orgB, ordBCan, { id: `pay_b_can_1_${numero}`, monto: 3000, metodo: "tarjeta", ref: "REF-CENTINELA-B-1", anulado: false });
      await insertarPago(sql, orgB, ordBCan, { id: `pay_b_can_2_${numero}`, monto: 2000, metodo: "transferencia", ref: "REF-CENTINELA-B-2", anulado: false });
      await insertarPago(sql, orgB, ordBCan, { id: `pay_b_can_void_${numero}`, monto: 700, metodo: "tarjeta", ref: "REF-ANULADA-B", anulado: true, motivo: "Error CENTINELA B" });
      await insertarDevolucion(sql, orgB, ordBCan, { id: `rfd_b_can_1_${numero}`, monto: 2000, ref: "DEV-CENTINELA-B-1" });
      await insertarDevolucion(sql, orgB, ordBCan, { id: `rfd_b_can_2_${numero}`, monto: 3000, ref: "DEV-CENTINELA-B-2" });
      await insertarDevolucion(sql, orgB, ordBCan, { id: `rfd_b_can_void_${numero}`, monto: 300, ref: "DEV-ANULADA-B", anulado: true, motivoAnulacion: "Anulación CENTINELA B" });

      // 0054 — pedidos activos (confirmado/preparando) del contacto abierto y rastros 117.
      const ordBConf = `ord_b_conf_${numero}`;
      const ordBPrep = `ord_b_prep_${numero}`;
      await sql`
        INSERT INTO customer_order (id, organization_id, contact_id, status, delivery_type, currency,
          subtotal_minor, discount_minor, tax_minor, total_minor, confirmed_at)
        VALUES
          (${ordBConf}, ${orgB}, ${ctBAbierto}, 'confirmado', 'retiro', 'USD', 5000, 0, 0, 5000, '2026-12-01T16:00:00Z'),
          (${ordBPrep}, ${orgB}, ${ctBAbierto}, 'preparando', 'retiro', 'USD', 4000, 0, 0, 4000, '2026-12-01T17:00:00Z')
      `;
      await sql`
        INSERT INTO customer_order_line (id, organization_id, order_id, inventory_item_id, quantity, sku, name, unit, unit_price_minor, unit_cost_minor, tax_rate_bps, line_subtotal_minor, line_discount_minor, line_tax_minor)
        VALUES
          (${`line_${ordBConf}`}, ${orgB}, ${ordBConf}, ${itemB}, 1, 'SKU-B-116', 'Artículo genérico B', 'pieza', 5000, 4000, 0, 5000, 0, 0),
          (${`line_${ordBPrep}`}, ${orgB}, ${ordBPrep}, ${itemB}, 1, 'SKU-B-116', 'Artículo genérico B', 'pieza', 4000, 3200, 0, 4000, 0, 0)
      `;
      await sql`
        INSERT INTO order_status_event (id, organization_id, order_id, from_status, to_status) VALUES
          (${`ost_${ordBConf}_1`}, ${orgB}, ${ordBConf}, 'borrador', 'confirmado'),
          (${`ost_${ordBPrep}_1`}, ${orgB}, ${ordBPrep}, 'borrador', 'confirmado'),
          (${`ost_${ordBPrep}_2`}, ${orgB}, ${ordBPrep}, 'confirmado', 'preparando')
      `;
      const promoB = `promo_b_${numero}`;
      await sql`
        INSERT INTO promo_code (id, organization_id, code, code_key, description, kind, percent_bps, active, origin, time_zone)
        VALUES (${promoB}, ${orgB}, 'CENTINELA10', ${`centinela10_${numero}`}, 'Promo CENTINELA B', 'percent', 1000, true, 'codigo', 'UTC')
      `;
      await sql`
        INSERT INTO promo_redemption (id, organization_id, promo_id, order_id, cycle, code, kind, percent_bps, currency, subtotal_minor, discount_minor, tax_minor, total_minor, breakdown, status)
        VALUES (${`red_b_${numero}`}, ${orgB}, ${promoB}, ${ordBDel}, 0, 'CENTINELA10', 'percent', 1000, 'USD', 20000, 0, 3200, 23200, '{}'::jsonb, 'activo')
      `;
      await sql`
        INSERT INTO promo_award (id, organization_id, promo_id, order_id, cycle, code, origin, kind, percent_bps, currency, subtotal_minor, discount_minor, tax_minor, total_minor, breakdown, status)
        VALUES (${`award_b_${numero}`}, ${orgB}, ${promoB}, ${ordBDel}, 0, 'CENTINELA10', 'codigo', 'percent', 1000, 'USD', 20000, 0, 3200, 23200, '{}'::jsonb, 'activo')
      `;
      await sql`
        INSERT INTO order_cost_authorization (id, organization_id, order_id, reason)
        VALUES (${`oca_b_${numero}`}, ${orgB}, ${ordBDel}, 'Autorización CENTINELA B')
      `;
      await sql`
        INSERT INTO price_cost_authorization (id, organization_id, inventory_item_id, price_minor, cost_minor, reason)
        VALUES (${`pca_b_${numero}`}, ${orgB}, ${itemB}, 10000, 8000, 'Precio CENTINELA B')
      `;

      // Señales de riesgo reales en A; la baja activa no tiene continuidad aprobada.
      await sql`
        INSERT INTO contact_consent_event (id, organization_id, contact_id, estado, occurred_at, origen, nota, recorded_by_user_id, idempotency_key)
        VALUES
          (${`cons_a_1_${numero}`}, ${orgA}, ${ctA}, 'otorgado', '2026-12-01T12:00:00Z', 'whatsapp', NULL, 'op_ensayo', ${`cons_a_1_${numero}`}),
          (${`cons_a_2_${numero}`}, ${orgA}, ${ctA}, 'retirado', '2026-12-02T12:00:00Z', 'whatsapp', 'Pidió baja CENTINELA A', 'op_ensayo', ${`cons_a_2_${numero}`})
      `;
      await sql`
        INSERT INTO contact_consent_event (id, organization_id, contact_id, estado, occurred_at, origen, recorded_by_user_id, idempotency_key)
        VALUES (${`cons_b_1_${numero}`}, ${orgB}, ${ctB}, 'otorgado', '2026-12-01T12:00:00Z', 'formulario', 'op_ensayo', ${`cons_b_1_${numero}`})
      `;
      await sql`
        INSERT INTO webhook_event (id, organization_id, fuente, payload, huella, status)
        VALUES (${`whe_a_${numero}`}, ${orgA}, 'whatsapp',
          ${JSON.stringify({ entry: [{ changes: [{ value: { contacts: [{ wa_id: telefonoA, profile: { name: nombreA } }], messages: [{ text: { body: "Hola CENTINELA" } }] } }] }] })}::jsonb,
          ${`huella_a_${numero}`}, 'pendiente')
      `;

      const baseA = await fotoFinanciera(sql, orgA);
      const baseB = await fotoFinanciera(sql, orgB);
      expect(baseA).toEqual({
        ordenes: [{ currency: "MXN", cantidad: 2, subtotal: 25000, descuento: 0, impuesto: 3200, total: 28200 }],
        lineas: [{ cantidad: 2, unidades: 3, subtotal: 25000, impuesto: 3200, descuento: 0, costo: 20000 }],
        pagos: [{ cantidad: 3, total: 28900, activos: 2, activo: 28200 }],
        devoluciones: [{ cantidad: 1, total: 5000, activos: 1, activo: 5000 }],
        inventario: [{ articulos: 1, existencia: 9, costo: 8000, precio: 10000 }],
        movimientos: [{ cantidad: 3, delta: -2 }],
        historial: [{ estados: 4, cambios: 2 }],
        promociones: [{ codigos: 0, canjes: 0, premios: 0, autorizacionesPedido: 0, autorizacionesPrecio: 0 }],
      });
      expect(baseB).toEqual({
        ordenes: [{ currency: "USD", cantidad: 5, subtotal: 44000, descuento: 0, impuesto: 4800, total: 48800 }],
        lineas: [{ cantidad: 5, unidades: 6, subtotal: 44000, impuesto: 4800, descuento: 0, costo: 27200 }],
        pagos: [{ cantidad: 4, total: 28900, activos: 3, activo: 28200 }],
        devoluciones: [{ cantidad: 3, total: 5300, activos: 2, activo: 5000 }],
        inventario: [{ articulos: 1, existencia: 9, costo: 8000, precio: 10000 }],
        movimientos: [{ cantidad: 3, delta: -2 }],
        historial: [{ estados: 7, cambios: 2 }],
        promociones: [{ codigos: 1, canjes: 1, premios: 1, autorizacionesPedido: 1, autorizacionesPrecio: 1 }],
      });

      // 1. El borrado directo del contacto con pedidos falla por FK y no altera nada.
      for (const contacto of [ctA, ctB]) {
        let codigo: string | null = null;
        try {
          await sql.begin(async (tx) => { await tx`DELETE FROM contact WHERE id=${contacto}`; });
        } catch (e) {
          codigo = (e as { code?: string }).code ?? "sin_codigo";
        }
        expect(codigo).toBe("23503");
      }
      expect(await fotoFinanciera(sql, orgA)).toEqual(baseA);
      expect(await fotoFinanciera(sql, orgB)).toEqual(baseB);
      const [ctBIntacto] = await sql`SELECT id FROM contact WHERE id=${ctB}`;
      expect(ctBIntacto?.id).toBe(ctB);

      // 2. Boost de la evaluación: A queda bloqueada por baja, webhook y reenvío; B no simula resueltos.
      const hechosA = await (async (): Promise<HechosParaBorrado> => {
        const cons = await sql`
          SELECT estado, occurred_at FROM contact_consent_event
          WHERE organization_id=${orgA} AND contact_id=${ctA}
        `;
        const estadoCons = consentimientoVigente(cons.map((c) => ({
          estado: c.estado as "otorgado" | "retirado", ocurridoEn: new Date(c.occurred_at),
        })), new Date("2026-12-23T23:00:00Z"));
        const [whe] = await sql`
          SELECT count(*)::int AS total FROM webhook_event
          WHERE organization_id=${orgA} AND payload::text ILIKE ${`%${telefonoA}%`}
        `;
        const [reenvio] = await sql`
          SELECT count(*)::int AS total
          FROM message m JOIN conversation c ON c.id=m.conversation_id AND c.organization_id=m.organization_id
          WHERE c.organization_id=${orgA} AND c.contact_id<>${ctA} AND m.text ILIKE ${`%${telefonoA}%`}
        `;
        return {
          pedidos: [
            { estado: "entregado", envio: "resuelta_o_no_aplica", cobro: "resuelta_o_no_aplica", devolucion: "resuelta_o_no_aplica" },
            { estado: "cancelado", envio: "resuelta_o_no_aplica", cobro: "resuelta_o_no_aplica", devolucion: "resuelta_o_no_aplica" },
          ],
          citas: [],
          otrasOperaciones: "resuelta_o_no_aplica",
          retencion: "por_determinar",
          bajaPromocional: estadoCons === "baja" ? "sin_continuidad" : "sin_baja_vigente",
          fuentesLocales: {
            identidad_y_consentimiento: "sin_revisar",
            pedidos_y_envios: "sin_revisar",
            pagos_y_devoluciones: "sin_revisar",
            enlaces_e_historial_comercial: "sin_revisar",
            agenda: "sin_rastros",
            chats_medios_y_reenvios: num(reenvio?.total) > 0 ? "rastro_sin_resolver" : "sin_revisar",
            webhooks_y_reingreso: num(whe?.total) > 0 ? "rastro_sin_resolver" : "sin_rastros",
            eventos_y_otras_copias_locales: "sin_revisar",
          },
        };
      })();
      const evalA = evaluarBorrado(hechosA);
      expect(puedeSolicitarBorrado({ rolBase: "member", politicaAplicada: true, perfilEfectivo: "personalizado" })).toBe(false);
      expect(puedeSolicitarBorrado({ rolBase: "admin", politicaAplicada: true, perfilEfectivo: "admin" })).toBe(true);
      expect(evalA.resultado).toBe("bloqueado");
      expect(evalA.bloqueos).toEqual(expect.arrayContaining([
        { motivo: "retencion_por_determinar" },
        { motivo: "baja_sin_continuidad" },
        { motivo: "riesgo_de_identificacion_o_reingreso", fuente: "webhooks_y_reingreso" },
        { motivo: "riesgo_de_identificacion_o_reingreso", fuente: "chats_medios_y_reenvios" },
      ]));

      // 3. Variante experimental SOLO dentro de transacción con rollback.
      let resumenVariante: Record<string, unknown> | null = null;
      let errorEsperadoRollback = false;
      try {
        await sql.begin(async (tx) => {
          const antesA = await fotoFinanciera(tx, orgA);
          const antesB = await fotoFinanciera(tx, orgB);
          expect(antesB.ordenes.find((o) => o.currency === "USD")?.cantidad).toBe(5);
          (tx as unknown as { options: unknown }).options = (sql as unknown as { options: unknown }).options;
          // 133 — El listado actual lee la nota de cobro; el esquema del ensayo se queda en 0054 (se revierte con todo).
          await tx`ALTER TABLE customer_order ADD COLUMN payment_follow_up_note text`;
          const dbTx = drizzle(tx as unknown as postgres.Sql, { schema }) as unknown as ReturnType<typeof import("@/lib/db").getDb>;
          const corteServicio = "2100-01-01T00:00:00Z";
          const periodoMes = resolvePeriod({
            from: "2026-12-01", to: "2026-12-31", timezone: "America/Mexico_City",
            now: new Date("2026-12-23T12:00:00Z"),
          });
          const listadoAntes = await listarPedidosPagina({
            organizationId: orgB, limite: 2, pagina: 1, filtros: {}, corte: corteServicio, db: dbTx,
          });
          expect(listadoAntes.total).toBe(5);
          const detalleAntes = await detalleDePedido(orgB, ordBDel, "owner", true, false, dbTx as unknown as Parameters<typeof detalleDePedido>[5]);
          expect(detalleAntes?.order.contactId).toBe(ctB);
          expect(detalleAntes?.order.deliveryAddress).toContain("Calle Ficticia");
          expect(detalleAntes?.payments.some((p) => p.reference === "REF-CENTINELA-B")).toBe(true);
          const bloqueAntes = await pedidosBlock(orgB, periodoMes, "USD", dbTx);
          const monedaAntes = bloqueAntes.monedas.find((m) => m.currency === "USD");
          expect(monedaAntes).toMatchObject({ vendidoMinor: 32200, cobradoMinor: 23200, porCobrarMinor: 9000, porDevolverMinor: 0 });
          expect(bloqueAntes.series.some((p) => p.bucket.startsWith("2026-12"))).toBe(true);

          await tx.unsafe("ALTER TABLE customer_order ALTER COLUMN contact_id DROP NOT NULL");
          await tx.unsafe(`ALTER TABLE customer_order ADD CONSTRAINT ensayo_cerrado_contacto_chk
            CHECK (contact_id IS NOT NULL OR status IN ('entregado','cancelado'))`);

          // Un pedido abierto no puede quedar huérfano.
          await tx.unsafe("SAVEPOINT intento_abierto");
          let codigoAbierto: string | null = null;
          try {
            await tx`UPDATE customer_order SET contact_id=NULL WHERE id=${ordBAbierto}`;
          } catch (e) {
            codigoAbierto = (e as { code?: string }).code ?? "sin_codigo";
          }
          await tx.unsafe("ROLLBACK TO SAVEPOINT intento_abierto");
          expect(codigoAbierto).toBe("23514");

          // Retirar copias identificativas solo de B.
          const centinela = () => tx`
            UPDATE customer_order SET payment_follow_up_note='CENTINELA-NOTA'
            WHERE organization_id=${orgB} AND (contact_id=${ctB} OR id IN (${ordBDel}, ${ordBCan}))
            RETURNING id
          `;
          const conNota = () => tx`
            SELECT id FROM customer_order WHERE organization_id=${orgB} AND payment_follow_up_note IS NOT NULL
          `;
          expect(await centinela()).toHaveLength(2);
          const ordTratados = await tx`
            UPDATE customer_order
            SET contact_id=NULL, delivery_address=NULL, note=NULL, delivery_address_id=NULL, payment_follow_up_note=NULL
            WHERE organization_id=${orgB} AND contact_id=${ctB}
            RETURNING id
          `;
          expect(ordTratados).toHaveLength(2);
          expect(await conNota()).toHaveLength(0);
          const pagosTratados = await tx`
            UPDATE order_payment SET reference=NULL, void_reason=NULL
            WHERE organization_id=${orgB}
            RETURNING id, amount_minor, method, paid_at, voided_at, reference, void_reason
          `;
          expect(pagosTratados).toHaveLength(4);
          const devolucionesTratadas = await tx`
            UPDATE order_refund SET reference=NULL, void_reason=NULL
            WHERE organization_id=${orgB}
            RETURNING id, amount_minor, method, paid_at, voided_at, reason, reference, void_reason
          `;
          expect(devolucionesTratadas).toHaveLength(3);
          expect(pagosTratados.every((p) => p.reference === null && p.void_reason === null)).toBe(true);
          expect(devolucionesTratadas.every((d) => d.reference === null && d.void_reason === null)).toBe(true);
          expect(devolucionesTratadas.every((d) => typeof d.reason === "string" && d.reason.length > 0)).toBe(true);
          expect(await tx`SELECT id,status FROM customer_order WHERE contact_id=${ctB}`).toEqual([]);

          const contactoBorrado = await tx`DELETE FROM contact WHERE organization_id=${orgB} AND id=${ctB} RETURNING id`;
          expect(contactoBorrado).toHaveLength(1);
          expect(await tx`SELECT id FROM contact WHERE organization_id=${orgB} AND id=${ctB}`).toHaveLength(0);
          expect(await tx`SELECT id FROM contact_address WHERE organization_id=${orgB} AND contact_id=${ctB}`).toHaveLength(0);
          expect(await tx`SELECT id FROM conversation WHERE organization_id=${orgB} AND contact_id=${ctB}`).toHaveLength(0);
          expect(await tx`SELECT id FROM contact_consent_event WHERE organization_id=${orgB} AND contact_id=${ctB}`).toHaveLength(0);

          // Pedidos conservados, sin contacto; los INNER JOIN actuales los ocultan.
          const sinContacto = await tx`
            SELECT id, status, currency, total_minor FROM customer_order
            WHERE organization_id=${orgB} AND contact_id IS NULL ORDER BY id
          `;
          expect(sinContacto).toHaveLength(2);
          const leidosConInner = await tx`
            SELECT o.id FROM customer_order o
            JOIN contact c ON c.organization_id=o.organization_id AND c.id=o.contact_id
            WHERE o.organization_id=${orgB} AND o.id IN (${ordBDel}, ${ordBCan})
          `;
          expect(leidosConInner).toHaveLength(0);
          const leidosConLeft = await tx`
            SELECT o.id, c.name FROM customer_order o
            LEFT JOIN contact c ON c.organization_id=o.organization_id AND c.id=o.contact_id
            WHERE o.organization_id=${orgB} AND o.id IN (${ordBDel}, ${ordBCan}) ORDER BY o.id
          `;
          expect(leidosConLeft).toHaveLength(2);
          expect(leidosConLeft.every((o) => o.name === null)).toBe(true);

          const despuesB = await fotoFinanciera(tx, orgB);
          expect(despuesB).toEqual(antesB);
          expect(await fotoFinanciera(tx, orgA)).toEqual(antesA);
          const [abierto] = await tx`SELECT contact_id FROM customer_order WHERE id=${ordBAbierto}`;
          expect(abierto?.contact_id).toBe(ctBAbierto);
          const [tercero] = await tx`SELECT id FROM contact WHERE organization_id=${orgA} AND id=${ctATercero}`;
          expect(tercero?.id).toBe(ctATercero);
          const [mensajeTercero] = await tx`
            SELECT id FROM message WHERE organization_id=${orgA} AND id=${`msg_${ctATercero}`}
          `;
          expect(mensajeTercero?.id).toBe(`msg_${ctATercero}`);

          // Repetición: volver a intentar el tratamiento de B no cambia importes ni duplica.
          expect(await tx`DELETE FROM contact WHERE organization_id=${orgB} AND id=${ctB}`).toHaveLength(0);
          expect(await centinela()).toHaveLength(2);
          await tx`
            UPDATE customer_order SET delivery_address=NULL, note=NULL, delivery_address_id=NULL, payment_follow_up_note=NULL
            WHERE organization_id=${orgB} AND id IN (${ordBDel}, ${ordBCan})
          `;
          expect(await conNota()).toHaveLength(0);
          expect(await fotoFinanciera(tx, orgB)).toEqual(antesB);
          expect(await tx`SELECT count(*)::int AS total FROM customer_order WHERE organization_id=${orgB} AND contact_id IS NULL`).toEqual([{ total: 2 }]);

          // Lectura real del servicio después de desvincular (todo dentro de la transacción con rollback).
          const listadoDespues = await listarPedidosPagina({
            organizationId: orgB, limite: 2, pagina: 1, filtros: {}, corte: corteServicio, db: dbTx,
          });
          expect(listadoDespues.total).toBe(5);
          expect(listadoDespues.totalGeneral).toBe(5);
          expect(listadoDespues.paginas).toBe(3);
          expect((await listarPedidosPagina({
            organizationId: orgB, limite: 2, pagina: 2, filtros: {}, corte: corteServicio, db: dbTx,
          })).filas.map((f) => f.order.id)).not.toEqual(listadoDespues.filas.map((f) => f.order.id));
          const listadoDespuesTodo = await listarPedidosPagina({
            organizationId: orgB, limite: 10, pagina: 1, filtros: {}, corte: corteServicio, db: dbTx,
          });
          const filaDel = listadoDespuesTodo.filas.find((f) => f.order.id === ordBDel);
          const filaCan = listadoDespuesTodo.filas.find((f) => f.order.id === ordBCan);
          for (const fila of [filaDel, filaCan]) {
            expect(fila).toBeDefined();
            expect(fila?.contactName).toBeNull();
            expect(fila?.order.contactId).toBeNull();
            expect(fila?.order.conversationId).toBeNull();
            expect(fila?.order.deliveryAddress).toBeNull();
            expect(fila?.order.deliveryAddressId).toBeNull();
            expect(fila?.order.note).toBeNull();
            expect(fila?.order.promoCode).toBeNull();
          }
          expect(await contarPedidos({ organizationId: orgB, filtros: {}, corte: corteServicio, soloPropios: true, db: dbTx })).toBe(5);
          expect(await contarPedidos({
            organizationId: orgB, filtros: { estado: "entregado" }, corte: corteServicio, soloPropios: true, db: dbTx,
          })).toBe(1);
          expect(await contarPedidos({
            organizationId: orgB, filtros: { q: nombreB }, corte: corteServicio, soloPropios: true, db: dbTx,
          })).toBe(0);
          expect(await contarPedidos({
            organizationId: orgB, filtros: { contactId: ctB }, corte: corteServicio, soloPropios: true, db: dbTx,
          })).toBe(0);
          const detalleDespuesRaw = await detalleDePedido(orgB, ordBDel, "owner", true, true, dbTx as unknown as Parameters<typeof detalleDePedido>[5]);
          expect(detalleDespuesRaw).not.toBeNull();
          const detalleDespues = detalleDespuesRaw as unknown as {
            order: Record<string, unknown>;
            payments: Array<{ reference: string | null; voidReason: string | null; amountMinor: number }>;
            puedeAnular: boolean;
            puedeRegistrarDevolucion?: boolean;
            puedeAnularDevolucion?: boolean;
            promo: { puedeAutorizarCosto: boolean; redemptions: unknown[] };
            refunds?: unknown;
          };
          expect(detalleDespues.order.contactId).toBeNull();
          expect(detalleDespues.order.contactName).toBeNull();
          expect(detalleDespues.order.conversationId).toBeNull();
          expect(detalleDespues.order.deliveryAddress).toBeNull();
          expect(detalleDespues.order.deliveryAddressId).toBeNull();
          expect(detalleDespues.order.note).toBeNull();
          expect(detalleDespues.order.promoCode).toBeNull();
          expect(detalleDespues.payments).toHaveLength(1);
          expect(detalleDespues.payments[0]?.reference).toBeNull();
          expect(detalleDespues.payments[0]?.voidReason).toBeNull();
          expect(detalleDespues.payments[0]?.amountMinor).toBe(23200);
          expect(detalleDespues.puedeAnular).toBe(false);
          expect(detalleDespues.puedeRegistrarDevolucion).toBe(false);
          expect(detalleDespues.puedeAnularDevolucion).toBe(false);
          expect(detalleDespues.promo.puedeAutorizarCosto).toBe(false);
          expect(detalleDespues.promo.redemptions).toEqual([]);
          expect("refunds" in detalleDespues).toBe(false);
          const textoDetalle = JSON.stringify(detalleDespuesRaw);
          for (const centinela of [nombreB, telefonoB, "Calle Ficticia", "CENTINELA", "REF-CENTINELA", "CENTINELA10"]) {
            expect(textoDetalle).not.toContain(centinela);
          }
          // Pedido abierto con contacto corrupto/ajeno y pedido de Laboratorio: no cuentan como reales.
          const ctBLab = `ct_b_lab_${numero}`;
          const ordBLab = `ord_b_lab_${numero}`;
          await tx`INSERT INTO contact (id, organization_id, wa_identity, phone, name) VALUES (${ctBLab}, ${orgB}, ${`lab-id-${numero}`}, '525555009999', 'Cliente Laboratorio CENTINELA')`;
          await tx`INSERT INTO conversation (id, organization_id, contact_id, channel, is_test) VALUES (${`cv_${ctBLab}`}, ${orgB}, ${ctBLab}, 'whatsapp', true)`;
          await tx`
            INSERT INTO customer_order (id, organization_id, contact_id, conversation_id, status, currency,
              subtotal_minor, discount_minor, tax_minor, total_minor, confirmed_at)
            VALUES (${ordBLab}, ${orgB}, ${ctBLab}, ${`cv_${ctBLab}`}, 'entregado', 'USD', 7000, 0, 0, 7000, '2026-12-02T12:00:00Z')
          `;
          await tx`
            INSERT INTO customer_order_line (id, organization_id, order_id, inventory_item_id, quantity, sku, name, unit, unit_price_minor, unit_cost_minor, tax_rate_bps, line_subtotal_minor, line_discount_minor, line_tax_minor)
            VALUES (${`line_${ordBLab}`}, ${orgB}, ${ordBLab}, ${itemB}, 1, 'SKU-B-116', 'Artículo genérico B', 'pieza', 7000, 5600, 0, 7000, 0, 0)
          `;
          const ordBForeign = `ord_b_foreign_${numero}`;
          await tx`
            INSERT INTO customer_order (id, organization_id, contact_id, status, currency,
              subtotal_minor, discount_minor, tax_minor, total_minor, confirmed_at)
            VALUES (${ordBForeign}, ${orgB}, ${ctA}, 'entregado', 'USD', 99900, 0, 0, 99900, '2026-12-02T12:00:00Z')
          `;
          expect(await pedidoConOrigenDeLaboratorio(dbTx, orgB, ordBLab)).toBe(true);
          expect(await pedidoConOrigenDeLaboratorio(dbTx, orgB, ordBDel)).toBe(false);
          const bloqueDespues = await pedidosBlock(orgB, periodoMes, "USD", dbTx);
          const monedaDespues = bloqueDespues.monedas.find((m) => m.currency === "USD");
          expect(monedaDespues).toEqual(monedaAntes);
          expect(bloqueDespues.series).toEqual(bloqueAntes.series);
          const listadoConCorrupto = await listarPedidosPagina({
            organizationId: orgB, limite: 10, pagina: 1, filtros: {}, corte: corteServicio, db: dbTx,
          });
          expect(listadoConCorrupto.filas.some((f) => f.order.id === ordBForeign)).toBe(false);
          expect(await contarPedidos({
            organizationId: orgB, filtros: { estado: "entregado" }, corte: corteServicio, soloPropios: true, db: dbTx,
          })).toBe(2);

          // Evaluación de B tras el ensayo: no se certifica anonimización ni se simula resuelto.
          const hechosB: HechosParaBorrado = {
            pedidos: [
              { estado: "entregado", envio: "resuelta_o_no_aplica", cobro: "resuelta_o_no_aplica", devolucion: "resuelta_o_no_aplica" },
              { estado: "cancelado", envio: "resuelta_o_no_aplica", cobro: "resuelta_o_no_aplica", devolucion: "resuelta_o_no_aplica" },
            ],
            citas: [],
            otrasOperaciones: "resuelta_o_no_aplica",
            retencion: "por_determinar",
            bajaPromocional: "sin_baja_vigente",
            fuentesLocales: {
              identidad_y_consentimiento: "tratamiento_verificado",
              pedidos_y_envios: "tratamiento_verificado",
              pagos_y_devoluciones: "tratamiento_verificado",
              enlaces_e_historial_comercial: "sin_revisar",
              agenda: "sin_rastros",
              chats_medios_y_reenvios: "sin_revisar",
              webhooks_y_reingreso: "sin_rastros",
              eventos_y_otras_copias_locales: "sin_revisar",
            },
          };
          const evalB = evaluarBorrado(hechosB);
          expect(evalB.resultado).toBe("bloqueado");
          expect(evalB.bloqueos).toEqual(expect.arrayContaining([
            { motivo: "retencion_por_determinar" },
            { motivo: "fuente_sin_revisar", fuente: "enlaces_e_historial_comercial" },
            { motivo: "fuente_sin_revisar", fuente: "chats_medios_y_reenvios" },
            { motivo: "fuente_sin_revisar", fuente: "eventos_y_otras_copias_locales" },
          ]));
          resumenVariante = {
            versionPostgres,
            migracionesAplicadas: totalMigraciones,
            organizaciones: 2,
            pedidosBDesvinculados: sinContacto.length,
            innerJoinVisibles: leidosConInner.length,
            pagosProtegidos: pagosTratados.length,
            devolucionesProtegidas: devolucionesTratadas.length,
            fotoFinancieraB: despuesB,
            bloqueoA: evalA.bloqueos.map((b) => ("fuente" in b ? `${b.motivo}:${b.fuente}` : b.motivo)),
            bloqueoB: evalB.bloqueos.map((b) => ("fuente" in b ? `${b.motivo}:${b.fuente}` : b.motivo)),
          };
          // Todo el ensayo debe desaparecer al final.
          throw new RollbackEnsayo("rollback deliberado");
        });
      } catch (e) {
        if (!(e instanceof RollbackEnsayo)) throw e;
        errorEsperadoRollback = true;
      }
      expect(errorEsperadoRollback).toBe(true);

      // 4. Tras el rollback: esquema original, datos originales, DDL experimental ausente.
      const [columna] = await sql`
        SELECT is_nullable FROM information_schema.columns
        WHERE table_schema='public' AND table_name='customer_order' AND column_name='contact_id'
      `;
      expect(columna?.is_nullable).toBe("NO");
      const [check] = await sql`
        SELECT count(*)::int AS total FROM pg_constraint WHERE conname='ensayo_cerrado_contacto_chk'
      `;
      expect(check?.total).toBe(0);
      expect(await fotoFinanciera(sql, orgA)).toEqual(baseA);
      expect(await fotoFinanciera(sql, orgB)).toEqual(baseB);
      const [ctBDespuesRollback] = await sql`SELECT id FROM contact WHERE id=${ctB}`;
      expect(ctBDespuesRollback?.id).toBe(ctB);
      const [pagoBDespuesRollback] = await sql`SELECT reference FROM order_payment WHERE id=${`pay_b_can_1_${numero}`}`;
      expect(pagoBDespuesRollback?.reference).toBe("REF-CENTINELA-B-1");
      const [pedidoBDespuesRy] = await sql`SELECT contact_id FROM customer_order WHERE id=${ordBCan}`;
      expect(pedidoBDespuesRy?.contact_id).toBe(ctB);
      expect(resumenVariante).not.toBeNull();
      console.log("ENSAYO_118_RESULTADO", JSON.stringify(resumenVariante));
    } finally {
      if (sql) await sql.end({ timeout: 3 }).catch(() => {});
      if (carpetaMigraciones) rmSync(carpetaMigraciones, { recursive: true, force: true });
      try {
        const inspeccion = spawnSync("docker", ["inspect", "--format", "{{.Name}}", propio.id], {
          encoding: "utf8", timeout: 5_000,
        });
        if (inspeccion.status === 0 && inspeccion.stdout.trim() === `/${nombreContenedor}`) {
          spawnSync("docker", ["rm", "-f", propio.id], { encoding: "utf8", timeout: 15_000 });
        }
      } catch {
        // Solo se intenta limpiar el contenedor cuyo id exacto se creó aquí.
      }
    }
  }, 120_000);
});
