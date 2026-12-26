import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/lib/db";
import { newId, newOrderId } from "@/lib/db/ids";
import { requireSession } from "@/lib/auth/session";
import type { Efectivos } from "@/server/permisos/efectivos";
import { usarPostgresDePedidos } from "./fixture-pedidos";
import { GET as vistaPrevia } from "@/app/api/contacts/[id]/privacidad/route";
import { POST as exportar } from "@/app/api/contacts/[id]/privacidad/export/route";
import { CONFIRMACION_COPIA } from "@/lib/privacidad-exportacion";
import { DELETE as eliminarConversacionRoute } from "@/app/api/conversations/[id]/route";
import { eliminarConversacion } from "@/server/inbox/eliminar";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));

const { db, organizacion, contacto, usuario } = usarPostgresDePedidos();

function efectos(parcial: Partial<Efectivos>): Efectivos {
  return {
    organizationId: "org",
    userId: "u",
    miembroId: "mem",
    membresiaVigenteId: "mem",
    rolBase: "member",
    perfil: "vendedor",
    modulos: { pedidos: true, agenda: true, api: true },
    credencial: null,
    permitidos: [],
    detalle: [],
    ...parcial,
  };
}

let org1: string;
let org2: string;
let userId: string;
let contact1: string;
let contact2: string;
let conv1: string;

const sesion = (role: string, organizationId: string, ef?: Efectivos) => ({
  userId,
  organizationId,
  role,
  ...(ef ? { efectivos: ef } : {}),
});

async function pedido(input: {
  organizationId: string;
  contactId: string;
  status: "borrador" | "confirmado" | "preparando" | "entregado" | "cancelado";
  totalMinor: number;
  note?: string;
}) {
  const id = newOrderId();
  await db().insert(schema.customerOrder).values({
    id,
    organizationId: input.organizationId,
    contactId: input.contactId,
    status: input.status,
    currency: "MXN",
    totalMinor: input.totalMinor,
    subtotalMinor: input.totalMinor,
    note: input.note ?? "NOTA_INTERNA_SENTINELA",
    promoCode: "PROMO_SENTINELA",
    deliveryAddress: "DIRECCION_COPIA_TERCERO_SENTINELA",
    deliveryType: "domicilio",
  });
  return id;
}
async function pago(orderId: string, org: string, amount: number, opts: { voided?: boolean } = {}) {
  await db().insert(schema.orderPayment).values({
    id: newId("orderPayment"),
    organizationId: org,
    orderId,
    amountMinor: amount,
    method: "efectivo",
    reference: "REF_SENTINELA",
    paidAt: new Date("2026-12-01T12:00:00Z"),
    voidedAt: opts.voided ? new Date("2026-12-02T12:00:00Z") : null,
    voidReason: opts.voided ? "MOTIVO_SENTINELA" : null,
    idempotencyKey: "IDEM_SENTINELA",
  });
}
async function devolucion(orderId: string, org: string, amount: number) {
  await db().insert(schema.orderRefund).values({
    id: newId("orderRefund"),
    organizationId: org,
    orderId,
    amountMinor: amount,
    method: "efectivo",
    reference: "REF_DEV_SENTINELA",
    reason: "RAZON_SENTINELA",
    paidAt: new Date("2026-12-03T12:00:00Z"),
    voidReason: "VOID_SENTINELA",
    idempotencyKey: "IDEM_DEV_SENTINELA",
  });
}

beforeEach(async () => {
  org1 = await organizacion();
  org2 = await organizacion();
  userId = await usuario();
  contact1 = await contacto(org1);
  contact2 = await contacto(org2);

  await db().update(schema.contact).set({
    name: "Persona Ficticia Uno",
    phone: "5215500000001",
    waIdentity: "5215500000001",
    notes: "Nota propia del contacto",
    ficha: { interes: "pintura" },
  }).where(eq(schema.contact.id, contact1));
  await db().update(schema.contact).set({
    name: "Persona Ficticia Dos",
    phone: "5215500000002",
    waIdentity: "5215500000002",
  }).where(eq(schema.contact.id, contact2));

  await db().insert(schema.contactAddress).values({
    id: newId("contactAddress"),
    organizationId: org1,
    contactId: contact1,
    label: "Casa",
    street: "Calle Ficticia 1",
    city: "Ciudad",
    sector: "Centro",
    reference: "REFERENCIA_DIRECCION_SENTINELA",
    isPrimary: true,
  });
  await db().insert(schema.contactConsentEvent).values({
    id: newId("consentimientoContacto"),
    organizationId: org1,
    contactId: contact1,
    finalidad: "promocional",
    estado: "retirado",
    ocurridoEn: new Date("2026-12-20T12:00:00Z"),
    origen: "whatsapp",
    nota: "Baja por chat",
    registradoPor: "u_empleado_sentinela",
    registradoEn: new Date("2026-12-20T12:00:05Z"),
    clave: "clave_idem_sentinela",
  });

  // Pedido en curso, con abono parcial.
  const enCurso = await pedido({ organizationId: org1, contactId: contact1, status: "confirmado", totalMinor: 2000 });
  await pago(enCurso, org1, 500);
  // Pedido entregado con saldo pendiente.
  const entregado = await pedido({ organizationId: org1, contactId: contact1, status: "entregado", totalMinor: 1000 });
  await pago(entregado, org1, 400);
  // Pedido cancelado con devolución pendiente.
  const cancelado = await pedido({ organizationId: org1, contactId: contact1, status: "cancelado", totalMinor: 1000 });
  await pago(cancelado, org1, 1000);
  await devolucion(cancelado, org1, 400);
  // Borrador: solo advierte.
  await pedido({ organizationId: org1, contactId: contact1, status: "borrador", totalMinor: 0 });
  // Pedido de la otra organización: nunca debe salir.
  await pedido({ organizationId: org2, contactId: contact2, status: "entregado", totalMinor: 7777, note: "NOTA_OTRA_ORG" });

  // Costos y líneas: el costo es sentinela y no debe exportarse.
  await db().insert(schema.inventoryItem).values({
    id: newId("inventoryItem"),
    organizationId: org1,
    sku: "ART-1",
    name: "Artículo ficticio",
    unit: "pieza",
    priceMinor: 500,
    taxRateBps: 1600,
    stock: 10,
    minimumStock: 0,
  });
  const [item] = await db().select().from(schema.inventoryItem).where(eq(schema.inventoryItem.organizationId, org1)).limit(1);
  await db().insert(schema.customerOrderLine).values({
    id: newId("orderLine"),
    organizationId: org1,
    orderId: entregado,
    inventoryItemId: item!.id,
    quantity: 2,
    sku: "ART-1",
    name: "Artículo ficticio",
    unit: "pieza",
    unitPriceMinor: 500,
    unitCostMinor: 99999,
    taxRateBps: 1600,
    lineSubtotalMinor: 1000,
    lineDiscountMinor: 0,
    lineTaxMinor: 160,
  });

  conv1 = newId("conversation");
  await db().insert(schema.conversation).values({
    id: conv1,
    organizationId: org1,
    contactId: contact1,
    channel: "whatsapp",
  });
  await db().insert(schema.message).values({
    id: newId("message"),
    organizationId: org1,
    conversationId: conv1,
    direction: "in",
    text: "MENSAJE_PRIVADO_SENTINELA",
    waMessageId: `wamid_${newId("message")}`,
  });
  await db().insert(schema.booking).values({
    id: newId("booking"),
    organizationId: org1,
    contactId: contact1,
    scheduledAt: new Date("2026-12-30T15:00:00Z"),
    durationMinutes: 30,
    status: "agendada",
    isTest: false,
    kind: "session",
  });
});

const ORIGEN = process.env.APP_BASE_URL ?? "http://localhost:3000";
function pedirCopia(
  contactId: string,
  formato: "json" | "pdf" = "json",
  motivo: "solicitud_cliente" | "requerimiento_legal" | "revision_administrativa" | "otro_autorizado" = "solicitud_cliente"
) {
  return new Request(`http://localhost/api/contacts/${contactId}/privacidad/export`, {
    method: "POST",
    headers: { origin: ORIGEN, "content-type": "application/json" },
    body: JSON.stringify({ formato, motivo, confirmacion: CONFIRMACION_COPIA }),
  });
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

describe("118 — rutas directas de privacidad sobre Postgres", () => {
  it("niega a member sin política y a perfil personalizado con permisos amplios (403 neutro, no-store)", async () => {
    vi.mocked(requireSession).mockResolvedValue(sesion("member", org1) as never);
    const r1 = await vistaPrevia(new Request(`http://localhost/api/contacts/${contact1}/privacidad`), ctx(contact1));
    expect(r1.status).toBe(403);
    expect(r1.headers.get("cache-control")).toContain("no-store");
    expect(await r1.text()).not.toContain("Persona Ficticia");

    vi.mocked(requireSession).mockResolvedValue(
      sesion("admin", org1, efectos({
        rolBase: "admin", perfil: "personalizado",
        permitidos: ["datos.exportar", "conversaciones.eliminar", "pedidos.ver"],
      })) as never
    );
    const r2 = await exportar(pedirCopia(contact1), ctx(contact1));
    expect(r2.status).toBe(403);
    expect(r2.headers.get("content-disposition")).toBeNull();
    expect(await r2.text()).not.toContain("Persona Ficticia");
  });

  it("owner exporta solo su organización, con cabeceras seguras, sin fugas y con auditoría sin PII", async () => {
    vi.mocked(requireSession).mockResolvedValue(sesion("owner", org1) as never);
    const r = await exportar(pedirCopia(contact1), ctx(contact1));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("application/json");
    expect(r.headers.get("content-disposition")).toBe('attachment; filename="datos-personales.json"');
    expect(r.headers.get("cache-control")).toContain("no-store");
    const texto = await r.text();
    const body = JSON.parse(texto) as {
      etiqueta: string;
      alcance: { esExportacionLegalCompleta: boolean; esCopiaParcial: boolean; comoLeer: { importes: string; moneda: string; fechas: string } };
      contacto: { nombre: string; telefono: string };
      direcciones: unknown[];
      consentimientos: unknown[];
      pedidos: Array<{ folio: string; lineas: unknown[]; abonos: unknown[]; devoluciones: unknown[] }>;
    };
    expect(body.etiqueta).toBe("Copia parcial");
    expect(body.alcance.esExportacionLegalCompleta).toBe(false);
    expect(body.alcance.esCopiaParcial).toBe(true);
    expect(body.alcance.comoLeer.importes).toContain("centavos");
    expect(body.alcance.comoLeer.moneda).toContain("ISO-4217");
    expect(body.alcance.comoLeer.fechas).toContain("ISO 8601");
    expect(body.contacto.nombre).toBe("Persona Ficticia Uno");
    expect(body.contacto.telefono).toBe("5215500000001");
    expect(body.direcciones).toHaveLength(1);
    expect(body.consentimientos).toHaveLength(1);
    expect(body.pedidos).toHaveLength(4);
    for (const sentinela of [
      "Persona Ficticia Dos", "NOTA_OTRA_ORG", "MENSAJE_PRIVADO_SENTINELA",
      "NOTA_INTERNA_SENTINELA", "PROMO_SENTINELA", "REF_SENTINELA", "MOTIVO_SENTINELA",
      "IDEM_SENTINELA", "RAZON_SENTINELA", "REF_DEV_SENTINELA", "VOID_SENTINELA",
      "u_empleado_sentinela", "clave_idem_sentinela", "unitCostMinor", "99999",
      "registradoPor", "voidReason", "promoCode", "conversationId",
      "Nota propia del contacto", "pintura", "Baja por chat",
      "REFERENCIA_DIRECCION_SENTINELA", "DIRECCION_COPIA_TERCERO_SENTINELA",
    ]) {
      expect(texto).not.toContain(sentinela);
    }

    const [auditoria] = await db()
      .select()
      .from(schema.authorizationAudit)
      .where(and(
        eq(schema.authorizationAudit.organizationId, org1),
        eq(schema.authorizationAudit.action, "privacidad.exportar")
      ));
    expect(auditoria).toBeTruthy();
    expect(auditoria!.result).toBe("permitido");
    expect(auditoria!.actorType).toBe("sesion");
    expect(auditoria!.actorId).toBe(userId);
    expect(auditoria!.targetType).toBe("contacto");
    expect(auditoria!.targetId).toBe(contact1);
    expect(auditoria!.before).toBeNull();
    expect(auditoria!.after).toEqual({ formato: "json", motivoOperativo: "solicitud_cliente" });
    const fila = JSON.stringify(auditoria);
    expect(fila).not.toContain("Persona Ficticia");
    expect(fila).not.toContain("5215500000001");
  });

  it("PDF real multipágina desde la ruta, misma lista positiva, cabeceras y auditoría de formato/motivo", async () => {
    vi.mocked(requireSession).mockResolvedValue(sesion("owner", org1) as never);
    const r = await exportar(pedirCopia(contact1, "pdf", "revision_administrativa"), ctx(contact1));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("application/pdf");
    expect(r.headers.get("content-disposition")).toBe('attachment; filename="datos-personales.pdf"');
    expect(r.headers.get("cache-control")).toContain("no-store");
    const bytes = Buffer.from(await r.arrayBuffer());
    const latin = bytes.toString("latin1");
    expect(latin.startsWith("%PDF-1.4")).toBe(true);
    expect(latin).toContain("%%EOF");
    for (const sentinela of [
      "Persona Ficticia Dos", "NOTA_OTRA_ORG", "MENSAJE_PRIVADO_SENTINELA",
      "NOTA_INTERNA_SENTINELA", "PROMO_SENTINELA", "REF_SENTINELA", "MOTIVO_SENTINELA",
      "REF_DEV_SENTINELA", "RAZON_SENTINELA", "u_empleado_sentinela",
      "clave_idem_sentinela", "unitCostMinor", "99999",
      "REFERENCIA_DIRECCION_SENTINELA", "DIRECCION_COPIA_TERCERO_SENTINELA",
      "Nota propia del contacto", "pintura", "Baja por chat",
    ]) {
      expect(latin).not.toContain(sentinela);
    }
    const [auditoria] = await db()
      .select()
      .from(schema.authorizationAudit)
      .where(and(
        eq(schema.authorizationAudit.organizationId, org1),
        eq(schema.authorizationAudit.action, "privacidad.exportar")
      ));
    expect(auditoria).toBeTruthy();
    expect(auditoria!.actorId).toBe(userId);
    expect(auditoria!.after).toEqual({ formato: "pdf", motivoOperativo: "revision_administrativa" });
    expect(JSON.stringify(auditoria)).not.toContain("Persona Ficticia");
  });

  it("PDF con caracteres no representables: 422 sin entregar ni auditar; JSON conserva el dato y audita", async () => {
    vi.mocked(requireSession).mockResolvedValue(sesion("owner", org1) as never);
    const nombre = "李雷 💬";
    await db().update(schema.contact).set({ name: nombre }).where(eq(schema.contact.id, contact1));
    const rPdf = await exportar(pedirCopia(contact1, "pdf"), ctx(contact1));
    expect(rPdf.status).toBe(422);
    expect(rPdf.headers.get("cache-control")).toContain("no-store");
    expect(rPdf.headers.get("content-disposition")).toBeNull();
    const error = await rPdf.json();
    expect(error.error.code).toBe("pdf_caracter_no_soportado");
    expect(error.error.message).toMatch(/JSON/);
    expect(JSON.stringify(error)).not.toContain(nombre);
    expect(await db().select().from(schema.authorizationAudit).where(and(
      eq(schema.authorizationAudit.organizationId, org1),
      eq(schema.authorizationAudit.action, "privacidad.exportar")
    ))).toHaveLength(0);

    const rJson = await exportar(pedirCopia(contact1, "json"), ctx(contact1));
    expect(rJson.status).toBe(200);
    const body = await rJson.json();
    expect(body.contacto.nombre).toBe(nombre);
    const auditoria = await db().select().from(schema.authorizationAudit).where(and(
      eq(schema.authorizationAudit.organizationId, org1),
      eq(schema.authorizationAudit.action, "privacidad.exportar")
    ));
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]!.after).toEqual({ formato: "json", motivoOperativo: "solicitud_cliente" });
    expect(JSON.stringify(auditoria)).not.toContain(nombre);
  });

  it("otra organización no encuentra el contacto (404) y no deja auditoría", async () => {
    vi.mocked(requireSession).mockResolvedValue(sesion("owner", org2) as never);
    const r = await vistaPrevia(new Request(`http://localhost/api/contacts/${contact1}/privacidad`), ctx(contact1));
    expect(r.status).toBe(404);
    const e = await exportar(pedirCopia(contact1), ctx(contact1));
    expect(e.status).toBe(404);
    const [aud] = await db().select().from(schema.authorizationAudit).where(eq(schema.authorizationAudit.organizationId, org2));
    expect(aud).toBeUndefined();
  });

  it("vista previa real: bloqueos, borrador advertido, desconocido vs cero, enlaces según permiso y sin PII", async () => {
    vi.mocked(requireSession).mockResolvedValue(sesion("owner", org1) as never);
    const r = await vistaPrevia(new Request(`http://localhost/api/contacts/${contact1}/privacidad`), ctx(contact1));
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("no-store");
    const texto = await r.text();
    const v = JSON.parse(texto) as {
      ejecucionDisponible: boolean;
      mensajeEjecucion: string;
      evaluacion: { resultado: string; bloqueos: Array<{ motivo: string; fuente?: string }>; advertencias: string[] };
      pedidos: { total: number; puedeVerPedidos: boolean; bloqueantes: Array<{ motivos: string[]; folio: string | null; enlace: string | null }>; borradores: Array<{ folio: string | null }>; advertenciaBorrador: string | null };
      fuentes: Array<{ fuente: string; conocido: boolean; conteo: number | null; revision: string }>;
      propuesta: { sinGarantia: string[] };
      retencion: { respaldos: string };
    };
    expect(v.ejecucionDisponible).toBe(false);
    expect(v.mensajeEjecucion).toContain("026");
    expect(v.evaluacion.resultado).toBe("bloqueado");
    const motivos = v.evaluacion.bloqueos.map((b) => b.motivo);
    expect(motivos).toEqual(expect.arrayContaining([
      "pedido_abierto", "cobro_pendiente", "devolucion_pendiente", "cita_pendiente",
      "retencion_por_determinar", "baja_sin_continuidad", "fuente_sin_revisar",
    ]));
    expect(v.evaluacion.advertencias).toContain("pedido_borrador_se_tratara_en_vista_previa");
    expect(v.pedidos.total).toBe(4);
    expect(v.pedidos.borradores).toHaveLength(1);
    expect(v.pedidos.advertenciaBorrador).toBe("pedido_borrador_se_tratara_en_vista_previa");
    expect(v.pedidos.bloqueantes).toHaveLength(3);
    expect(v.pedidos.bloqueantes.flatMap((p) => p.motivos)).toEqual(expect.arrayContaining([
      "pedido_en_curso", "saldo_pendiente", "devolucion_pendiente",
    ]));
    expect(v.pedidos.puedeVerPedidos).toBe(true);
    expect(v.pedidos.bloqueantes.every((p) => p.folio && p.enlace?.startsWith("/orders?pedido="))).toBe(true);

    const webhooks = v.fuentes.find((f) => f.fuente === "webhooks_y_reingreso")!;
    expect(webhooks.conocido).toBe(false);
    expect(webhooks.conteo).toBeNull();
    expect(webhooks.revision).toBe("sin_revisar");
    const agenda = v.fuentes.find((f) => f.fuente === "agenda")!;
    expect(agenda.conocido).toBe(true);
    expect(agenda.conteo).toBe(1);
    expect(v.propuesta.sinGarantia).toContain("respaldos_y_restauraciones_del_operador");
    expect(v.retencion.respaldos.toLowerCase()).toContain("caducar");

    for (const sentinela of [
      "Persona Ficticia Uno", "5215500000001", "Calle Ficticia 1", "Portón azul",
      "Nota propia del contacto", "pintura", "Baja por chat", "MENSAJE_PRIVADO_SENTINELA",
      "NOTA_INTERNA_SENTINELA", "REF_SENTINELA", "RAZON_SENTINELA", "u_empleado_sentinela",
      "unitCostMinor", "99999",
    ]) {
      expect(texto).not.toContain(sentinela);
    }

    const [audVista] = await db()
      .select()
      .from(schema.authorizationAudit)
      .where(and(
        eq(schema.authorizationAudit.organizationId, org1),
        eq(schema.authorizationAudit.action, "privacidad.vista_previa")
      ));
    expect(audVista).toBeTruthy();
    expect(audVista!.result).toBe("permitido");
    expect(audVista!.actorId).toBe(userId);
    expect(audVista!.targetType).toBe("contacto");
    expect(audVista!.targetId).toBe(contact1);
    expect(audVista!.before).toBeNull();
    expect(audVista!.after).toBeNull();
  });

  it("con perfil admin (política) sin pedidos.ver no expone folio, detalle ni enlaces", async () => {
    vi.mocked(requireSession).mockResolvedValue(
      sesion("member", org1, efectos({
        rolBase: "member", perfil: "admin", permitidos: ["datos.exportar", "contactos.ver"],
      })) as never
    );
    const r = await vistaPrevia(new Request(`http://localhost/api/contacts/${contact1}/privacidad`), ctx(contact1));
    expect(r.status).toBe(200);
    const v = (await r.json()) as { pedidos: { puedeVerPedidos: boolean; pedidosOmitidos: boolean; bloqueantes: Array<{ folio: string | null; enlace: string | null; estado: string | null; motivos: string[] }> }; alcanceExportacion: { incluye: string[]; excluye: string[] } };
    expect(v.pedidos.puedeVerPedidos).toBe(false);
    expect(v.pedidos.pedidosOmitidos).toBe(true);
    expect(v.alcanceExportacion.incluye.some((x) => x.startsWith("Pedidos propios") || x.startsWith("Líneas de pedido"))).toBe(false);
    expect(v.alcanceExportacion.excluye).toContain(
      "Pedidos, abonos y devoluciones: no incluidos por los permisos de quien generó la copia"
    );
    expect(v.pedidos.bloqueantes).toHaveLength(3);
    expect(v.pedidos.bloqueantes.every((p) => p.folio === null && p.enlace === null && p.estado === null && p.motivos.length > 0)).toBe(true);
  });

  it("con PEDIDOS apagado la vista previa no marca pedidosOmitidos (la copia histórica los incluye)", async () => {
    vi.stubEnv("PEDIDOS", "");
    try {
      vi.mocked(requireSession).mockResolvedValue(sesion("owner", org1) as never);
      const r = await vistaPrevia(new Request(`http://localhost/api/contacts/${contact1}/privacidad`), ctx(contact1));
      expect(r.status).toBe(200);
      const v = (await r.json()) as { pedidos: { puedeVerPedidos: boolean; pedidosOmitidos: boolean } };
      expect(v.pedidos.puedeVerPedidos).toBe(false);
      expect(v.pedidos.pedidosOmitidos).toBe(false);
    } finally {
      vi.stubEnv("PEDIDOS", "on");
    }
  });

  it("sin contactos.ver responde 403 en vista previa y exportación aunque sea Administrador", async () => {
    vi.mocked(requireSession).mockResolvedValue(
      sesion("member", org1, efectos({
        rolBase: "member", perfil: "admin", permitidos: ["datos.exportar", "pedidos.ver"],
      })) as never
    );
    const previa = await vistaPrevia(new Request(`http://localhost/api/contacts/${contact1}/privacidad`), ctx(contact1));
    expect(previa.status).toBe(403);
    expect(previa.headers.get("cache-control")).toContain("no-store");
    expect(await previa.text()).not.toContain("Persona Ficticia");
    const copia = await exportar(pedirCopia(contact1), ctx(contact1));
    expect(copia.status).toBe(403);
    expect(copia.headers.get("content-disposition")).toBeNull();
    expect(await copia.text()).not.toContain("Persona Ficticia");
    const denegadas = await db().select().from(schema.authorizationAudit).where(and(
      eq(schema.authorizationAudit.organizationId, org1),
      eq(schema.authorizationAudit.result, "denegado")
    ));
    expect(denegadas.map((d) => d.action).sort()).toEqual(["privacidad.exportar", "privacidad.vista_previa"]);
    for (const fila of denegadas) {
      expect(JSON.stringify(fila)).not.toContain("Persona Ficticia");
      expect(JSON.stringify(fila)).not.toContain("5215500000001");
    }
  });

  it("admin sin pedidos.ver: la copia sale sin pedidos, abonos ni devoluciones y lo declara en JSON y PDF", async () => {
    vi.mocked(requireSession).mockResolvedValue(
      sesion("member", org1, efectos({
        rolBase: "member", perfil: "admin", permitidos: ["datos.exportar", "contactos.ver"],
      })) as never
    );
    const sinPermiso = await exportar(pedirCopia(contact1, "json"), ctx(contact1));
    expect(sinPermiso.status).toBe(200);
    const texto = await sinPermiso.text();
    const body = JSON.parse(texto) as {
      contacto: { nombre: string };
      direcciones: unknown[];
      consentimientos: unknown[];
      pedidos: unknown;
      pedidosIncluidos: boolean;
      declaracionPedidos: string | null;
      alcance: { incluye: string[]; excluye: string[]; comoLeer?: unknown };
    };
    expect(body.contacto.nombre).toBe("Persona Ficticia Uno");
    expect(body.direcciones).toHaveLength(1);
    expect(body.consentimientos).toHaveLength(1);
    expect(body.pedidos).toBeNull();
    expect(body.pedidosIncluidos).toBe(false);
    expect(body.declaracionPedidos).toBe(
      "Pedidos, abonos y devoluciones: no incluidos por los permisos de quien generó la copia"
    );
    expect(body.alcance.incluye.some((x) => x.startsWith("Pedidos propios") || x.startsWith("Líneas de pedido"))).toBe(false);
    expect(body.alcance.excluye).toContain(
      "Pedidos, abonos y devoluciones: no incluidos por los permisos de quien generó la copia"
    );
    expect(body.alcance.comoLeer).toBeUndefined();
    for (const sentinela of [
      "NOTA_INTERNA_SENTINELA", "PROMO_SENTINELA", "REF_SENTINELA", "REF_DEV_SENTINELA",
      "ART-1", "Artículo ficticio", "PED-",
    ]) {
      expect(texto).not.toContain(sentinela);
    }

    const pdf = await exportar(pedirCopia(contact1, "pdf"), ctx(contact1));
    expect(pdf.status).toBe(200);
    const bytes = Buffer.from(await pdf.arrayBuffer());
    const latin = bytes.toString("latin1");
    const textoPdf = Array.from(latin.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g))
      .map((m) => (m[1] ?? "")
        .replace(/\\([0-7]{3})/g, (_, octal: string) => String.fromCharCode(Number.parseInt(octal, 8)))
        .replace(/\\([()\\])/g, "$1"))
      .join(" ")
      .replace(/\u00a0/g, " ")
      .replace(/\s+/g, " ");
    expect(textoPdf).toContain(
      "Pedidos, abonos y devoluciones: no incluidos por los permisos de quien generó la copia"
    );
    expect(textoPdf).toContain("Persona Ficticia Uno");
    expect(textoPdf).not.toContain("Pedidos propios: folio, estado, fechas");
    expect(textoPdf).not.toContain("Líneas de pedido:");
    expect(textoPdf).not.toContain("Los importes se muestran en la moneda");
    expect(textoPdf).not.toContain("ART-1");
    expect(textoPdf).not.toContain("Sin pedidos registrados");
    expect(latin).not.toContain("REF_SENTINELA");

    const [auditoria] = await db().select().from(schema.authorizationAudit).where(and(
      eq(schema.authorizationAudit.organizationId, org1),
      eq(schema.authorizationAudit.action, "privacidad.exportar"),
      eq(schema.authorizationAudit.result, "permitido")
    ));
    expect(auditoria).toBeTruthy();
    expect(JSON.stringify(auditoria)).not.toContain("Persona Ficticia");
  });

  async function personaConHistorial(org: string) {
    const id = await contacto(org);
    await db().update(schema.contact).set({
      name: "Persona Sin Pedidos",
      phone: "5215599999999",
      waIdentity: "5215599999999",
      notes: "Nota privada sintética",
      ficha: { secreto: "sentinela" },
    }).where(eq(schema.contact.id, id));
    const addressId = newId("contactAddress");
    await db().insert(schema.contactAddress).values({
      id: addressId, organizationId: org, contactId: id, street: "Calle Sintética 9", isPrimary: true,
    });
    const consentId = newId("consentimientoContacto");
    await db().insert(schema.contactConsentEvent).values({
      id: consentId, organizationId: org, contactId: id, finalidad: "promocional",
      estado: "retirado", ocurridoEn: new Date("2026-12-20T12:00:00Z"),
      origen: "whatsapp", nota: "Nota de baja sintética",
      registradoPor: "u_empleado_sentinela", registradoEn: new Date("2026-12-20T12:00:05Z"),
      clave: `clave_${id}`,
    });
    const stageId = newId("stage");
    await db().insert(schema.pipelineStage).values({
      id: stageId, organizationId: org, name: "Nuevo", position: 0, kind: "open",
    });
    const leadId = newId("lead");
    await db().insert(schema.lead).values({
      id: leadId, organizationId: org, contactId: id, stageId, position: 0,
    });
    const eventId = newId("leadStageEvent");
    await db().insert(schema.leadStageEvent).values({
      id: eventId, organizationId: org, leadId, contactId: id,
      toStageId: stageId, toStageName: "Nuevo", toStageKind: "open",
    });
    const conversationId = newId("conversation");
    await db().insert(schema.conversation).values({
      id: conversationId, organizationId: org, contactId: id, channel: "whatsapp",
    });
    const messageId = newId("message");
    await db().insert(schema.message).values({
      id: messageId, organizationId: org, conversationId, direction: "in",
      text: "Mensaje sintético", waMessageId: `wamid_${messageId}`,
    });
    return { id, addressId, consentId, stageId, leadId, eventId, conversationId, messageId };
  }

  it("ni Propietario puede eliminar persona sin pedidos/citas: 409, conserva todo y audita denegación", async () => {
    const p = await personaConHistorial(org1);
    vi.mocked(requireSession).mockResolvedValue(sesion("owner", org1) as never);

    const rechazo = await eliminarConversacionRoute(
      new Request(`http://localhost/api/conversations/${p.conversationId}?contacto=1`, { method: "DELETE" }),
      ctx(p.conversationId)
    );
    expect(rechazo.status).toBe(409);
    const cuerpo = await rechazo.text();
    expect(cuerpo).toContain("eliminacion_contacto_no_disponible");
    expect(cuerpo).not.toContain("Persona Sin Pedidos");
    expect(cuerpo).not.toContain("5215599999999");

    // Servicio directo: también rechaza, sin transacción ni efectos.
    const directo = await eliminarConversacion(org1, p.conversationId, "contacto");
    expect(directo).toEqual({ ok: false, motivo: "eliminacion_contacto_no_disponible" });

    for (const [tabla, id] of [
      [schema.contact, p.id],
      [schema.conversation, p.conversationId],
      [schema.message, p.messageId],
      [schema.lead, p.leadId],
      [schema.leadStageEvent, p.eventId],
      [schema.contactAddress, p.addressId],
      [schema.contactConsentEvent, p.consentId],
    ] as const) {
      const filas = await db().select().from(tabla).where(eq((tabla as typeof schema.contact).id, id));
      expect(filas, `no debe desaparecer ${id}`).toHaveLength(1);
    }

    const [audDenegada] = await db().select().from(schema.authorizationAudit).where(and(
      eq(schema.authorizationAudit.organizationId, org1),
      eq(schema.authorizationAudit.action, "privacidad.eliminar_contacto")
    ));
    expect(audDenegada).toBeTruthy();
    expect(audDenegada!.result).toBe("denegado");
    expect(audDenegada!.actorId).toBe(userId);
    expect(audDenegada!.targetId).toBeNull();
    expect(audDenegada!.before).toBeNull();
    expect(audDenegada!.after).toBeNull();
    const filaAud = JSON.stringify(audDenegada);
    expect(filaAud).not.toContain("Persona Sin Pedidos");
    expect(filaAud).not.toContain("5215599999999");

    // Revisión y exportación siguen disponibles para Propietario.
    expect((await vistaPrevia(new Request(`http://localhost/api/contacts/${p.id}/privacidad`), ctx(p.id))).status).toBe(200);
    expect((await exportar(pedirCopia(p.id), ctx(p.id))).status).toBe(200);
  });

  it("query inválida o duplicada no degrada a hilo; no autorizados 403; solo hilo conserva contacto, lead, etapas y baja", async () => {
    const p = await personaConHistorial(org1);
    vi.mocked(requireSession).mockResolvedValue(sesion("owner", org1) as never);

    for (const query of ["?contacto=1&contacto=0", "?contacto=0&contacto=1", "?contacto=2", "?contacto="]) {
      const r = await eliminarConversacionRoute(
        new Request(`http://localhost/api/conversations/${p.conversationId}${query}`, { method: "DELETE" }),
        ctx(p.conversationId)
      );
      expect(r.status, query).toBe(422);
      expect((await r.json()).error.code).toBe("invalid_query");
    }
    const [convIntacta] = await db().select().from(schema.conversation).where(eq(schema.conversation.id, p.conversationId));
    expect(convIntacta).toBeTruthy();

    // Perfil personalizado con permiso de borrado: 403 por la guardia de privacidad.
    vi.mocked(requireSession).mockResolvedValue(
      sesion("admin", org1, efectos({
        rolBase: "admin", perfil: "personalizado",
        permitidos: ["conversaciones.eliminar", "pedidos.ver"],
      })) as never
    );
    const denegado = await eliminarConversacionRoute(
      new Request(`http://localhost/api/conversations/${p.conversationId}?contacto=1`, { method: "DELETE" }),
      ctx(p.conversationId)
    );
    expect(denegado.status).toBe(403);
    const [sigueConv] = await db().select().from(schema.conversation).where(eq(schema.conversation.id, p.conversationId));
    expect(sigueConv).toBeTruthy();

    // Otra organización no puede borrar el hilo ajeno (404) ni alcanzar el contacto.
    vi.mocked(requireSession).mockResolvedValue(sesion("owner", org2) as never);
    const ajena = await eliminarConversacionRoute(
      new Request(`http://localhost/api/conversations/${p.conversationId}`, { method: "DELETE" }),
      ctx(p.conversationId)
    );
    expect(ajena.status).toBe(404);
    const [sigueAjena] = await db().select().from(schema.conversation).where(eq(schema.conversation.id, p.conversationId));
    expect(sigueAjena).toBeTruthy();

    // Solo hilo (contacto=0) conserva contacto, lead, etapas, baja y dirección.
    vi.mocked(requireSession).mockResolvedValue(sesion("owner", org1) as never);
    const hilo = await eliminarConversacionRoute(
      new Request(`http://localhost/api/conversations/${p.conversationId}?contacto=0`, { method: "DELETE" }),
      ctx(p.conversationId)
    );
    expect(hilo.status).toBe(200);
    expect((await hilo.json()).alcance).toBe("hilo");
    for (const [tabla, id] of [
      [schema.contact, p.id],
      [schema.lead, p.leadId],
      [schema.leadStageEvent, p.eventId],
      [schema.contactAddress, p.addressId],
      [schema.contactConsentEvent, p.consentId],
    ] as const) {
      const filas = await db().select().from(tabla).where(eq((tabla as typeof schema.contact).id, id));
      expect(filas, `solo hilo no borra ${id}`).toHaveLength(1);
    }
    const [convBorrada] = await db().select().from(schema.conversation).where(eq(schema.conversation.id, p.conversationId));
    expect(convBorrada).toBeUndefined();
    const [msgBorrado] = await db().select().from(schema.message).where(eq(schema.message.id, p.messageId));
    expect(msgBorrado).toBeUndefined();
  });
});
