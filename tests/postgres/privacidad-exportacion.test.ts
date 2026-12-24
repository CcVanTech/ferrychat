import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/lib/db";
import { newId, newOrderId } from "@/lib/db/ids";
import { requireSession } from "@/lib/auth/session";
import type { Efectivos } from "@/server/permisos/efectivos";
import { usarPostgresDePedidos } from "./fixture-pedidos";
import { GET as vistaPrevia } from "@/app/api/contacts/[id]/privacidad/route";
import { GET as exportar } from "@/app/api/contacts/[id]/privacidad/export/route";
import { DELETE as eliminarConversacionRoute } from "@/app/api/conversations/[id]/route";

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
    deliveryAddress: "Calle Ficticia 1",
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
    reference: "Portón azul",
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
    const r2 = await exportar(new Request(`http://localhost/api/contacts/${contact1}/privacidad/export`), ctx(contact1));
    expect(r2.status).toBe(403);
    expect(r2.headers.get("content-disposition")).toBeNull();
    expect(await r2.text()).not.toContain("Persona Ficticia");
  });

  it("owner exporta solo su organización, con cabeceras seguras, sin fugas y con auditoría sin PII", async () => {
    vi.mocked(requireSession).mockResolvedValue(sesion("owner", org1) as never);
    const r = await exportar(new Request(`http://localhost/api/contacts/${contact1}/privacidad/export`), ctx(contact1));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("application/json");
    expect(r.headers.get("content-disposition")).toBe('attachment; filename="datos-personales.json"');
    expect(r.headers.get("cache-control")).toContain("no-store");
    const texto = await r.text();
    const body = JSON.parse(texto) as {
      alcance: { esExportacionLegalCompleta: boolean };
      contacto: { nombre: string; telefono: string };
      direcciones: unknown[];
      consentimientos: unknown[];
      pedidos: Array<{ folio: string; lineas: unknown[]; abonos: unknown[]; devoluciones: unknown[] }>;
    };
    expect(body.alcance.esExportacionLegalCompleta).toBe(false);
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
    expect(auditoria!.after).toBeNull();
    const fila = JSON.stringify(auditoria);
    expect(fila).not.toContain("Persona Ficticia");
    expect(fila).not.toContain("5215500000001");
  });

  it("otra organización no encuentra el contacto (404) y no deja auditoría", async () => {
    vi.mocked(requireSession).mockResolvedValue(sesion("owner", org2) as never);
    const r = await vistaPrevia(new Request(`http://localhost/api/contacts/${contact1}/privacidad`), ctx(contact1));
    expect(r.status).toBe(404);
    const e = await exportar(new Request(`http://localhost/api/contacts/${contact1}/privacidad/export`), ctx(contact1));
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
      sesion("member", org1, efectos({ rolBase: "member", perfil: "admin", permitidos: ["datos.exportar"] })) as never
    );
    const r = await vistaPrevia(new Request(`http://localhost/api/contacts/${contact1}/privacidad`), ctx(contact1));
    expect(r.status).toBe(200);
    const v = (await r.json()) as { pedidos: { puedeVerPedidos: boolean; bloqueantes: Array<{ folio: string | null; enlace: string | null; estado: string | null; motivos: string[] }> } };
    expect(v.pedidos.puedeVerPedidos).toBe(false);
    expect(v.pedidos.bloqueantes).toHaveLength(3);
    expect(v.pedidos.bloqueantes.every((p) => p.folio === null && p.enlace === null && p.estado === null && p.motivos.length > 0)).toBe(true);
  });

  it("la ruta antigua ?contacto=1 no se elude con perfil personalizado; borrar solo el hilo sigue funcionando", async () => {
    vi.mocked(requireSession).mockResolvedValue(
      sesion("admin", org1, efectos({
        rolBase: "admin", perfil: "personalizado",
        permitidos: ["conversaciones.eliminar", "pedidos.ver"],
      })) as never
    );
    const denegado = await eliminarConversacionRoute(
      new Request(`http://localhost/api/conversations/${conv1}?contacto=1`, { method: "DELETE" }),
      ctx(conv1)
    );
    expect(denegado.status).toBe(403);
    const [sigue] = await db().select({ id: schema.conversation.id }).from(schema.conversation).where(eq(schema.conversation.id, conv1));
    expect(sigue).toBeTruthy();

    // Borrar solo el hilo conserva su regla histórica y no borra al contacto.
    const hilo = await eliminarConversacionRoute(
      new Request(`http://localhost/api/conversations/${conv1}`, { method: "DELETE" }),
      ctx(conv1)
    );
    expect(hilo.status).toBe(200);
    const [contactoVivo] = await db().select({ id: schema.contact.id }).from(schema.contact).where(eq(schema.contact.id, contact1));
    expect(contactoVivo).toBeTruthy();
  });

  it("el contacto sin pedidos sí se elimina por la ruta 026 solo con Propietario/Administrador", async () => {
    const contactoSinPedidos = await contacto(org1);
    const conv2 = newId("conversation");
    await db().insert(schema.conversation).values({
      id: conv2, organizationId: org1, contactId: contactoSinPedidos, channel: "whatsapp",
    });
    vi.mocked(requireSession).mockResolvedValue(sesion("owner", org1) as never);
    const ok = await eliminarConversacionRoute(
      new Request(`http://localhost/api/conversations/${conv2}?contacto=1`, { method: "DELETE" }),
      ctx(conv2)
    );
    expect(ok.status).toBe(200);
    const [borrado] = await db().select({ id: schema.contact.id }).from(schema.contact).where(eq(schema.contact.id, contactoSinPedidos));
    expect(borrado).toBeUndefined();
  });
});
